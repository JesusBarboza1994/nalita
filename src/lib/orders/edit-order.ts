import "server-only";
import { setFilaments } from "@/config/filaments";
import { formatPrice } from "@/lib/format";
import { toFilament, toProduct } from "@/lib/db/catalog-map";
import { clientPromise, collections } from "@/lib/db/mongo";
import type { OrderLineDoc, OrderStatus, PaymentStatus, StockMovementDoc } from "@/lib/db/schema";
import { describeColors } from "@/lib/model3d";
import { resolveVariant } from "@/lib/product-utils";
import { colorKey, stockTarget } from "@/lib/stock-colors";
import type { LabelValue, Model3D, PartColors, Product, TextLabelOption } from "@/lib/types";
import { orderSlugs, rebalanceStock, type Rebalanced } from "./allocate";
import { PAYMENT_LABEL, paymentInfo } from "./payment";
import { checkColors, checkLabel, clean, describeLabel, OrderError } from "./place-order";
import { stockTaken } from "./status";

/** Pedidos que se pueden editar: todavía esperan piezas (en "listo" ya están armados) */
export const EDITABLE_STATUSES: OrderStatus[] = ["pendiente", "confirmado", "en_produccion"];

/* ------------------------------ Catálogo admin ----------------------------- */

export interface EditPart {
  id: string;
  label: string;
  defaultColor: string;
  /** Colores permitidos (vacío = parte fija) */
  palette: string[];
}

export interface EditVariant {
  id: string;
  name: string;
  sku: string;
  price: number;
  /** false = bloqueada o sin stock/producción posible (el admin igual puede elegirla) */
  available: boolean;
  parts: EditPart[];
  label?: TextLabelOption;
}

export interface EditProduct {
  slug: string;
  name: string;
  published: boolean;
  available: boolean;
  variants: EditVariant[];
}

/** Variantes de un producto como las ve el pedido ("default" si no tiene variantes visibles) */
function productVariants(product: Product, skuDefault: string) {
  const list =
    product.variants.length === 0
      ? [{ id: "default", name: "", sku: skuDefault, price: product.price, model3d: product.model3d, available: product.available !== false }]
      : product.variants.map((v) => {
          const r = resolveVariant(product, v);
          return { id: r.id, name: r.name, sku: r.sku, price: r.price, model3d: r.model3d ?? product.model3d, available: r.available };
        });
  return list.map((v) => ({
    ...v,
    labelOption: v.model3d?.labelMount || v.model3d?.nameMount ? product.labelOption : undefined,
  }));
}

/** Productos sueltos (no packs) con sus variantes, partes y etiquetas, para el editor de pedidos */
export async function getEditCatalog(): Promise<EditProduct[]> {
  const db = await collections();
  const [docs, filamentDocs] = await Promise.all([
    db.products.find({ bundle: { $exists: false } }).sort({ name: 1 }).toArray(),
    db.filaments.find().toArray(),
  ]);
  return docs.map((doc) => {
    const product = toProduct(doc, filamentDocs);
    return {
      slug: doc.slug,
      name: doc.name,
      published: doc.published,
      available: doc.active,
      variants: productVariants(product, doc.variants[0]?.sku ?? doc.slug.toUpperCase()).map((v) => ({
        id: v.id,
        name: v.name,
        sku: v.sku,
        price: v.price,
        available: v.available,
        parts: (v.model3d?.parts ?? []).map((p) => ({
          id: p.id,
          label: p.label,
          defaultColor: p.defaultColor,
          palette: p.editable ? (p.palette ?? []) : [],
        })),
        ...(v.labelOption ? { label: v.labelOption } : {}),
      })),
    };
  });
}

/* --------------------------------- Edición -------------------------------- */

/** Una línea del pedido editado. `from` = índice de la línea original (sin valor = nueva) */
export interface EditLineInput {
  from?: number;
  productSlug?: string;
  variantId?: string;
  quantity: number;
  /** Sólo si difieren de los originales del modelo (como en el pedido) */
  colors?: PartColors;
  label?: LabelValue;
  /** Precio por unidad; sin valor = el de la línea original o el de la tienda */
  unitPrice?: number;
  /**
   * Packs: colores de cada pieza de UNA unidad del pack. `component` = índice en
   * `bundleItems` de la línea original. Sin valor = mismo contenido que antes.
   */
  pieces?: { component: number; colors?: PartColors }[];
}

export interface EditOrderInput {
  items: EditLineInput[];
  /** updatedAt del pedido que vio el admin (evita pisar cambios simultáneos) */
  version: string;
  note?: string;
}

const lineName = (l: Pick<OrderLineDoc, "name" | "variantName">) => (l.variantName ? `${l.name} (${l.variantName})` : l.name);
const sameLabel = (a?: LabelValue, b?: LabelValue) =>
  (!a && !b) || (!!a && !!b && a.kind === b.kind && a.text === b.text && a.plateColor === b.plateColor && a.textColor === b.textColor);
const round = (n: number) => Math.round(n * 100) / 100;

function checkPrice(value: unknown, name: string) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = round(Number(value));
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) throw new OrderError(`Precio inválido en "${name}"`);
  return n;
}

function checkQuantity(value: unknown, name: string) {
  const q = Math.floor(Number(value));
  if (!(q >= 1 && q <= 99)) throw new OrderError(`Cantidad inválida en "${name}"`);
  return q;
}

/**
 * Edita los productos de un pedido en espera: quitar, cambiar cantidades, cambiar por otro
 * producto o variante, colores, etiqueta y precio. En una transacción:
 *  1. libera todo lo que el pedido tenía reservado del almacén,
 *  2. guarda las líneas nuevas (todo "a producir"),
 *  3. vuelve a repartir el stock de esas piezas (forzados primero, después por fecha).
 * Si cambia el total se ajusta el estado de pago (pagado → parcial si ahora falta cobrar).
 */
export async function editOrder(code: string, input: EditOrderInput, by: string) {
  const client = await clientPromise;
  const db = await collections();
  const session = client.startSession();
  let result: { total: number; changes: Rebalanced[]; summary: string } | undefined;
  try {
    await session.withTransaction(async () => {
      const order = await db.orders.findOne({ code }, { session });
      if (!order) throw new OrderError("Pedido no encontrado");
      if (!EDITABLE_STATUSES.includes(order.status)) {
        throw new OrderError("Sólo se pueden editar pedidos pendientes, confirmados o en producción");
      }
      if (order.updatedAt.toISOString() !== input.version) {
        throw new OrderError("El pedido cambió mientras lo editabas. Recarga e intenta de nuevo.");
      }
      const inputs = Array.isArray(input.items) ? input.items : [];
      if (!inputs.length) throw new OrderError("El pedido debe tener al menos un producto. Si ya no va, cancélalo.");
      if (inputs.length > 50) throw new OrderError("Demasiados productos en un pedido");

      const filamentDocs = await db.filaments.find({}, { session }).toArray();
      setFilaments(filamentDocs.map(toFilament));
      const productDocs = await db.products.find({}, { session }).toArray();
      const docBySlug = new Map(productDocs.map((d) => [d.slug, d]));
      const productCache = new Map<string, Product>();
      const getProduct = (slug: string) => {
        const doc = docBySlug.get(slug);
        if (!doc || doc.bundle) throw new OrderError(`Producto no encontrado: ${slug}`);
        if (!productCache.has(slug)) productCache.set(slug, toProduct(doc, filamentDocs));
        return productCache.get(slug)!;
      };
      /** Variante con su modelo 3D (paletas ya filtradas por bloqueos) */
      const variantOf = (slug: string, variantId: string) => {
        const doc = docBySlug.get(slug);
        if (!doc || doc.bundle) return undefined;
        return productVariants(getProduct(slug), doc.variants[0]?.sku ?? slug.toUpperCase()).find((v) => v.id === variantId);
      };

      const items: OrderLineDoc[] = [];
      const notes: string[] = [];
      const used = new Set<number>();

      for (const raw of inputs) {
        const orig = raw.from !== undefined ? order.items[Number(raw.from)] : undefined;
        if (raw.from !== undefined && (!orig || used.has(Number(raw.from)))) throw new OrderError("Línea del pedido inválida");
        if (orig) used.add(Number(raw.from));

        // Packs: cantidad, precio y colores de cada pieza (las piezas en sí no cambian)
        if (orig?.bundleItems) {
          const quantity = checkQuantity(raw.quantity, orig.name);
          const listPrice = orig.listPrice ?? orig.unitPrice;
          const unitPrice = checkPrice(raw.unitPrice, orig.name) ?? orig.unitPrice;
          const comps = orig.bundleItems;
          /** Piezas por unidad del pack de cada componente */
          const per = comps.map((b) => Math.round(b.quantity / orig.quantity));
          const pieces = Array.isArray(raw.pieces)
            ? raw.pieces
            : per.flatMap((n, j) => Array.from({ length: n }, () => ({ component: j, colors: comps[j].colors })));
          const counts = comps.map(() => 0);
          for (const piece of pieces) {
            const j = Number(piece?.component);
            if (!Number.isInteger(j) || !comps[j]) throw new OrderError(`El contenido de "${orig.name}" no es válido`);
            counts[j]++;
          }
          if (counts.some((n, j) => n !== per[j])) throw new OrderError(`El contenido de "${orig.name}" no coincide con el pedido`);

          // Con base (ej. bandeja) el primer componente es la base; con etiqueta se imprime para el pedido
          const bundleDoc = docBySlug.get(orig.productSlug)?.bundle;
          const hasBase = !!bundleDoc?.sizes.find((sz) => sz.id === orig.variantId)?.base;
          type Component = NonNullable<OrderLineDoc["bundleItems"]>[number];
          const groups = new Map<string, Component>();
          const changedPieces: string[] = [];
          let baseColors: PartColors | undefined;
          let baseModel: Model3D | undefined;
          for (const piece of pieces) {
            const j = Number(piece.component);
            const b = comps[j];
            const labelBase = j === 0 && hasBase && !!orig.label;
            let colors = b.colors;
            if (colorKey(piece.colors ?? {}) !== colorKey(b.colors ?? {})) {
              const variant = variantOf(b.productSlug, b.variantId);
              const r = checkColors(variant?.model3d, piece.colors, b.name);
              colors = r.customized || labelBase ? r.colors : undefined;
              if (colorKey(colors ?? {}) !== colorKey(b.colors ?? {})) {
                const desc = describeColors(variant?.model3d, colors);
                changedPieces.push(`${b.name} → ${desc.length ? desc.map((c) => `${c.label} ${c.value}`).join(", ") : "colores originales"}`);
              }
            }
            if (j === 0 && hasBase && baseModel === undefined) {
              baseColors = colors;
              baseModel = variantOf(b.productSlug, b.variantId)?.model3d;
            }
            const key = `${b.productSlug}|${b.variantId}|${colorKey(colors ?? {})}|${labelBase}`;
            const g = groups.get(key);
            if (g) {
              g.quantity += quantity;
              g.toProduce += quantity;
            } else {
              groups.set(key, clean({ ...b, colors, quantity, fromStock: 0, toProduce: quantity, stockKey: undefined }));
            }
          }

          const line: OrderLineDoc = clean({
            ...orig,
            quantity,
            unitPrice,
            listPrice: unitPrice !== listPrice ? listPrice : undefined,
            bundleItems: [...groups.values()],
            fromStock: 0,
            toProduce: 0,
          });
          // Colores de la base: se muestran en la línea del pack (junto a la etiqueta)
          if (hasBase && colorKey(baseColors ?? {}) !== colorKey(comps[0].colors ?? {})) {
            const customizations = [...describeColors(baseModel, baseColors), ...(orig.label ? describeLabel(orig.label) : [])];
            if (customizations.length) line.customizations = customizations;
            else delete line.customizations;
          }
          items.push(line);
          if (quantity !== orig.quantity) notes.push(`${lineName(orig)}: cantidad ${orig.quantity} → ${quantity}`);
          if (unitPrice !== orig.unitPrice) notes.push(`${lineName(orig)}: precio ${formatPrice(orig.unitPrice)} → ${formatPrice(unitPrice)} c/u`);
          if (changedPieces.length) notes.push(`${lineName(orig)}: ${changedPieces.join("; ")}`);
          continue;
        }

        const slug = String(raw.productSlug ?? orig?.productSlug ?? "");
        const product = getProduct(slug);
        const doc = docBySlug.get(slug)!;
        const variants = productVariants(product, doc.variants[0]?.sku ?? slug.toUpperCase());
        const variant = variants.find((v) => v.id === String(raw.variantId ?? orig?.variantId));
        if (!variant) throw new OrderError(`Elige la variante de "${product.name}"`);
        const quantity = checkQuantity(raw.quantity, product.name);

        const sameProduct = !!orig && orig.productSlug === slug && orig.variantId === variant.id;
        const sameDesign =
          sameProduct && colorKey(orig.colors ?? {}) === colorKey(raw.colors ?? {}) && sameLabel(orig.label, raw.label);

        let line: OrderLineDoc;
        if (sameDesign) {
          // Mismo diseño: se conservan los textos guardados aunque el catálogo haya cambiado
          line = { ...orig, quantity, fromStock: 0, toProduce: quantity };
          delete line.stockKey;
        } else {
          const { colors, customized } = checkColors(variant.model3d, raw.colors, product.name);
          const label = checkLabel(variant.labelOption, raw.label, product.name);
          const customizations = [...describeColors(variant.model3d, colors), ...(label ? describeLabel(label) : [])];
          const variantDoc = doc.variants.find((v) => v.id === variant.id);
          line = clean({
            productSlug: slug,
            variantId: variant.id,
            sku: variant.sku,
            name: product.name,
            variantName: variant.name || undefined,
            unitPrice: 0,
            quantity,
            image: variantDoc?.images?.[0] ?? doc.images[0],
            colors: customized ? colors : undefined,
            customizations: customizations.length ? customizations : undefined,
            label,
            fromStock: 0,
            toProduce: quantity,
            // La prioridad del almacén sigue con la pieza mientras no lleve etiqueta
            forceStock: sameProduct && orig.forceStock && !label ? true : undefined,
          });
        }

        // Precio: el de la línea original si es la misma variante y no cambió la etiqueta; si no, el de la tienda
        const storePrice = variant.price + (line.label && variant.labelOption ? variant.labelOption.price : 0);
        const keepPrice = sameProduct && !!orig.label === !!line.label;
        const listPrice = keepPrice ? (orig.listPrice ?? orig.unitPrice) : storePrice;
        const unitPrice = checkPrice(raw.unitPrice, product.name) ?? (keepPrice ? orig.unitPrice : storePrice);
        line.unitPrice = unitPrice;
        if (unitPrice !== listPrice) line.listPrice = listPrice;
        else delete line.listPrice;
        items.push(line);

        const name = lineName(line);
        if (!orig) notes.push(`+ ${quantity}× ${name}`);
        else if (!sameProduct) notes.push(`${quantity}× ${lineName(orig)} → ${name}`);
        else {
          if (quantity !== orig.quantity) notes.push(`${name}: cantidad ${orig.quantity} → ${quantity}`);
          if (!sameDesign) {
            if (colorKey(orig.colors ?? {}) !== colorKey(line.colors ?? {})) {
              const desc = (line.customizations ?? []).filter((c) => !["Etiqueta", "Nombre", "Color etiqueta", "Color texto"].includes(c.label));
              notes.push(`${name}: colores → ${desc.length ? desc.map((c) => `${c.label} ${c.value}`).join(", ") : "originales"}`);
            }
            if (!sameLabel(orig.label, line.label)) {
              notes.push(`${name}: ${line.label ? `${line.label.kind === "name" ? "nombre" : "etiqueta"} “${line.label.text}”` : "sin etiqueta"}`);
            }
          }
        }
        if (orig && unitPrice !== orig.unitPrice) notes.push(`${name}: precio ${formatPrice(orig.unitPrice)} → ${formatPrice(unitPrice)} c/u`);
      }

      order.items.forEach((l, i) => !used.has(i) && notes.push(`− ${l.quantity}× ${lineName(l)}`));
      if (!notes.length) throw new OrderError("No hay cambios");

      const total = round(items.reduce((s, l) => s + l.unitPrice * l.quantity, 0));
      if (total !== order.total) notes.push(`total ${formatPrice(order.total)} → ${formatPrice(total)}`);
      if (input.note?.trim()) notes.push(`motivo: ${input.note.trim().slice(0, 300)}`);

      const now = new Date();

      // 1. Liberar lo que el pedido tenía reservado
      const movements: StockMovementDoc[] = [];
      for (const [key, qty] of stockTaken(order)) {
        const [productSlug, variantId, ck] = key.split("|");
        const target = stockTarget(variantId, ck || undefined);
        await db.products.updateOne(
          { slug: productSlug },
          { $inc: { [`${target.path}.reserved`]: -qty }, $set: { updatedAt: now } },
          { arrayFilters: target.arrayFilters, session },
        );
        movements.push({
          productSlug,
          variantId,
          ...(ck ? { colorKey: ck } : {}),
          type: "liberacion",
          qty: -qty,
          orderCode: code,
          note: "Edición del pedido",
          by,
          at: now,
        });
      }
      if (movements.length) await db.stockMovements.insertMany(movements, { session });

      // Pago: si cambió el total, se mantiene lo cobrado
      const pay = paymentInfo(order);
      const paidBefore = pay.status === "pagado" ? order.total : pay.paid;
      let payStatus: PaymentStatus = pay.status;
      let amountPaid = order.payment.amountPaid ?? paidBefore;
      if (pay.status !== "pendiente" && total !== order.total) {
        payStatus = paidBefore >= total ? "pagado" : paidBefore > 0 ? "parcial" : "pendiente";
        amountPaid = Math.min(paidBefore, total);
        if (payStatus !== pay.status) notes.push(`💰 ${PAYMENT_LABEL[pay.status]} → ${PAYMENT_LABEL[payStatus]}`);
        if (paidBefore > total) notes.push(`💰 ojo: se cobró ${formatPrice(paidBefore)}, hay ${formatPrice(paidBefore - total)} a favor del cliente`);
      }

      // 2. Guardar las líneas nuevas
      const summary = notes.join(" · ");
      await db.orders.updateOne(
        { _id: order._id },
        {
          $set: {
            items,
            total,
            "payment.status": payStatus,
            "payment.amountPaid": amountPaid,
            "payment.paid": payStatus === "pagado",
            updatedAt: now,
          },
          $push: { statusHistory: { status: order.status, at: now, by, note: `✏️ Pedido editado: ${summary}` } },
        },
        { session },
      );

      // 3. Repartir el stock de las piezas de antes y de ahora
      const slugs = [...new Set([...orderSlugs(order), ...orderSlugs({ items })])];
      const changes = await rebalanceStock(db, session, by, slugs, `edición del pedido ${code}`);
      result = { total, changes, summary };
    });
  } finally {
    await session.endSession();
  }
  return result!;
}
