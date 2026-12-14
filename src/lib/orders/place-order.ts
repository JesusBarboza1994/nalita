import "server-only";
import type { ClientSession } from "mongodb";
import { getFilament, setFilaments } from "@/config/filaments";
import { siteConfig } from "@/config/site";
import { bundlePrice, resolveBundle } from "@/lib/bundle";
import { availableStock, toFilament, toProduct } from "@/lib/db/catalog-map";
import { clientPromise, collections } from "@/lib/db/mongo";
import type { OrderDoc, OrderLineDoc, StockMovementDoc } from "@/lib/db/schema";
import { colorsSummary, describeColors } from "@/lib/model3d";
import { colorKey, stockTarget } from "@/lib/stock-colors";
import { resolveVariant } from "@/lib/product-utils";
import type { CartItem, CheckoutCustomer, LabelValue, Model3D, PartColors, Product, TextLabelOption } from "@/lib/types";
import { buildOrderMessage, whatsappLink } from "@/lib/whatsapp";
import { addWorkDays } from "./dates";

/** Lo que manda el navegador. Precios y textos se recalculan acá: no se confía en el cliente */
export interface OrderLineInput {
  productSlug: string;
  variantId: string;
  quantity: number;
  colors?: PartColors;
  label?: LabelValue;
  bundle?: CartItem["bundle"];
}

export interface PlaceOrderInput {
  customer: CheckoutCustomer;
  items: OrderLineInput[];
}

type TakeStock = (slug: string, variantId: string, qty: number, colors?: PartColors) => number;

/** Error con mensaje para mostrar al cliente */
export class OrderError extends Error {}

const LABEL_NOT_ALLOWED = /[^\p{L}\p{N} .,:;!¡?¿'"&()\-+#@♥❤★]/gu;

function cleanCustomer(c: CheckoutCustomer): CheckoutCustomer {
  const field = (v: unknown, max: number, required: boolean, name: string) => {
    const s = typeof v === "string" ? v.trim().slice(0, max) : "";
    if (required && !s) throw new OrderError(`Falta completar: ${name}`);
    return s || undefined;
  };
  return {
    name: field(c?.name, 120, true, "nombre")!,
    phone: field(c?.phone, 30, true, "teléfono")!,
    address: field(c?.address, 250, true, "dirección")!,
    city: field(c?.city, 120, true, "ciudad")!,
    reference: field(c?.reference, 250, false, ""),
    notes: field(c?.notes, 1000, false, ""),
  };
}

/** Colores completos y válidos para un modelo. `customized` = alguno difiere del original */
export function checkColors(model: Model3D | undefined, colors: PartColors | undefined, productName: string) {
  if (!model) return { colors: undefined, customized: false };
  const result: PartColors = {};
  let customized = false;
  for (const part of model.parts) {
    const color = colors?.[part.id] ?? part.defaultColor;
    const ok = color === part.defaultColor || (part.editable && part.palette?.includes(color));
    if (!ok) {
      throw new OrderError(
        `El color ${getFilament(color)?.name ?? color} ya no está disponible para "${productName}" (${part.label}). Elige otro.`,
      );
    }
    if (color !== part.defaultColor) customized = true;
    result[part.id] = color;
  }
  return { colors: result, customized };
}

export function checkLabel(option: TextLabelOption | undefined, label: LabelValue | undefined, productName: string): LabelValue | undefined {
  const isName = option?.kind === "name";
  if (!label) {
    if (isName) throw new OrderError(`Falta el nombre de "${productName}"`);
    return undefined;
  }
  if (!option) throw new OrderError(`"${productName}" no admite etiqueta personalizada`);
  const text = String(label.text ?? "").replace(LABEL_NOT_ALLOWED, "").trim().slice(0, option.maxLength);
  if (!text) throw new OrderError(isName ? `Falta el nombre de "${productName}"` : `Falta el texto de la etiqueta de "${productName}"`);
  // Nombre sobre la pieza: usa los colores de la pieza, no tiene colores propios
  if (isName) return { kind: "name", text, plateColor: option.plateColor, textColor: option.textColor };
  const palette = option.palette ?? [];
  if (!palette.includes(label.plateColor) || !palette.includes(label.textColor)) {
    throw new OrderError(`Uno de los colores de la etiqueta de "${productName}" ya no está disponible`);
  }
  return { text, plateColor: label.plateColor, textColor: label.textColor };
}

export const describeLabel = (l: LabelValue) =>
  l.kind === "name"
    ? [{ label: "Nombre", value: `“${l.text}”` }]
    : [
  { label: "Etiqueta", value: `“${l.text}”` },
  { label: "Color etiqueta", value: getFilament(l.plateColor)?.name ?? l.plateColor },
  { label: "Color texto", value: getFilament(l.textColor)?.name ?? l.textColor },
      ];

function randomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 5; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `${siteConfig.orderPrefix}-${s}`;
}

/**
 * Crea el pedido en una transacción: valida productos, colores y bloqueos,
 * recalcula precios, decide qué sale del almacén y qué se produce, reserva
 * stock y registra los movimientos. Devuelve el código y el link de WhatsApp.
 */
export async function placeOrder(input: PlaceOrderInput): Promise<{ code: string; link: string; total: number }> {
  const customer = cleanCustomer(input.customer);
  const lines = Array.isArray(input.items) ? input.items : [];
  if (lines.length === 0) throw new OrderError("Tu carrito está vacío");
  if (lines.length > 50) throw new OrderError("Demasiados productos en un pedido");

  const client = await clientPromise;
  const db = await collections();

  for (let attempt = 0; attempt < 3; attempt++) {
    const session = client.startSession();
    try {
      let result: { code: string; link: string; total: number } | undefined;
      await session.withTransaction(async () => {
        result = await createOrder(session, db, customer, lines);
      });
      return result!;
    } catch (err) {
      // Código de pedido repetido: reintentar con otro
      if ((err as { code?: number }).code === 11000 && attempt < 2) continue;
      throw err;
    } finally {
      await session.endSession();
    }
  }
  throw new OrderError("No se pudo crear el pedido, intenta de nuevo");
}

async function createOrder(
  session: ClientSession,
  db: Awaited<ReturnType<typeof collections>>,
  customer: CheckoutCustomer,
  lines: OrderLineInput[],
) {
  const now = new Date();

  // Productos y filamentos frescos (dentro de la transacción, sin caché)
  const slugs = new Set<string>();
  for (const l of lines) {
    slugs.add(String(l.productSlug));
    l.bundle?.items?.forEach((i) => slugs.add(String(i.productSlug)));
  }
  const filamentDocs = await db.filaments.find({}, { session }).toArray();
  setFilaments(filamentDocs.map(toFilament));
  const productDocs = await db.products.find({ published: true }, { session }).toArray();
  const docBySlug = new Map(productDocs.map((d) => [d.slug, d]));
  const catalog = productDocs.map((d) => toProduct(d, filamentDocs));
  const bySlug = new Map(catalog.map((p) => [p.slug, p]));

  /** Stock ya tomado por este pedido, por "slug|variantId|colorKey" */
  const taken = new Map<string, number>();
  /**
   * Toma del almacén lo que haya (hasta `qty`) y devuelve cuánto tomó.
   * `colors` (sólo si difieren de los originales): usa el stock de esa combinación.
   */
  const takeStock: TakeStock = (slug, variantId, qty, colors) => {
    const variant = docBySlug.get(slug)?.variants.find((v) => v.id === variantId);
    const ck = colors ? colorKey(colors) : "";
    const stock = ck ? variant?.colorStock?.find((c) => c.key === ck)?.stock : variant?.stock;
    if (!stock) return 0;
    const key = `${slug}|${variantId}|${ck}`;
    const free = availableStock(stock) - (taken.get(key) ?? 0);
    const n = Math.max(0, Math.min(qty, free));
    if (n) taken.set(key, (taken.get(key) ?? 0) + n);
    return n;
  };

  const getProduct = (slug: string) => {
    const p = bySlug.get(slug);
    if (!p) throw new OrderError(`Un producto de tu carrito ya no está disponible. Revisa el carrito.`);
    return p;
  };

  /** Variante a comprar (o "default" si el producto no tiene variantes) */
  const getVariant = (product: Product, variantId: string) => {
    if (product.variants.length === 0) {
      if (product.available === false) throw new OrderError(`"${product.name}" no está disponible por ahora`);
      return { id: "default", name: "", price: product.price, model3d: product.model3d, sku: docBySlug.get(product.slug)!.variants[0].sku };
    }
    const v = product.variants.find((x) => x.id === variantId);
    if (!v || v.available === false) throw new OrderError(`"${product.name}" no está disponible en la opción elegida`);
    const r = resolveVariant(product, v);
    return { id: r.id, name: r.name, price: r.price, model3d: r.model3d ?? product.model3d, sku: r.sku };
  };

  const orderLines: OrderLineDoc[] = [];
  const messageItems: CartItem[] = [];
  let slowestLeadTime = 0;
  const needsProduction = (p: Product) => {
    slowestLeadTime = Math.max(slowestLeadTime, p.leadTimeDays ?? siteConfig.defaultLeadTimeDays);
  };

  for (const line of lines) {
    const quantity = Math.floor(Number(line.quantity));
    if (!(quantity >= 1 && quantity <= 99)) throw new OrderError("Cantidad inválida");
    const product = getProduct(String(line.productSlug));

    if (product.bundle) {
      const built = buildBundleLine(product, line, quantity, catalog, getProduct, getVariant, takeStock, needsProduction);
      orderLines.push(built.line);
      messageItems.push(built.message);
      continue;
    }

    const variant = getVariant(product, String(line.variantId));
    const { colors, customized } = checkColors(variant.model3d, line.colors, product.name);
    const labelOption = variant.model3d?.labelMount || variant.model3d?.nameMount ? product.labelOption : undefined;
    const label = checkLabel(labelOption, line.label, product.name);
    const unitPrice = variant.price + (label && labelOption ? labelOption.price : 0);
    const fromStock = label ? 0 : takeStock(product.slug, variant.id, quantity, customized ? colors : undefined);
    const toProduce = quantity - fromStock;
    if (toProduce) needsProduction(product);

    const customizations = [...describeColors(variant.model3d, colors), ...(label ? describeLabel(label) : [])];
    const image = docBySlug.get(product.slug)!.variants.find((v) => v.id === variant.id)?.images?.[0] ?? docBySlug.get(product.slug)!.images[0];
    orderLines.push(
      clean({
        productSlug: product.slug,
        variantId: variant.id,
        sku: variant.sku,
        name: product.name,
        variantName: variant.name || undefined,
        unitPrice,
        quantity,
        image,
        colors: customized ? colors : undefined,
        customizations: customizations.length ? customizations : undefined,
        label,
        fromStock,
        toProduce,
        stockKey: fromStock && customized && colors ? colorKey(colors) : undefined,
      }),
    );
    messageItems.push({
      key: "",
      productId: product.id,
      productSlug: product.slug,
      variantId: variant.id,
      name: product.name,
      variantName: variant.name,
      price: unitPrice,
      quantity,
      customizations,
    });
  }

  const total = orderLines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const days = slowestLeadTime || siteConfig.stockDispatchDays;
  const code = randomCode();
  const order: OrderDoc = {
    code,
    status: "pendiente",
    customer,
    items: orderLines,
    total,
    payment: { method: "contra_entrega", paid: false, status: "pendiente", amountPaid: 0 },
    dispatchBy: addWorkDays(now, days),
    statusHistory: [{ status: "pendiente", at: now }],
    createdAt: now,
    updatedAt: now,
  };
  await db.orders.insertOne(order, { session });

  // Reservas de stock + historial
  const movements: StockMovementDoc[] = [];
  for (const [key, qty] of taken) {
    const [productSlug, variantId, ck] = key.split("|");
    const target = stockTarget(variantId, ck || undefined);
    await db.products.updateOne(
      { slug: productSlug },
      { $inc: { [`${target.path}.reserved`]: qty }, $set: { updatedAt: now } },
      { arrayFilters: target.arrayFilters, session },
    );
    movements.push({ productSlug, variantId, ...(ck ? { colorKey: ck } : {}), type: "reserva", qty, orderCode: code, at: now });
  }
  if (movements.length) await db.stockMovements.insertMany(movements, { session });

  return { code, total, link: whatsappLink(buildOrderMessage(code, messageItems, customer)) };
}

function buildBundleLine(
  product: Product,
  line: OrderLineInput,
  quantity: number,
  catalog: Product[],
  getProduct: (slug: string) => Product,
  getVariant: (p: Product, variantId: string) => { id: string; name: string; sku: string; model3d?: Model3D },
  takeStock: TakeStock,
  needsProduction: (p: Product) => void,
) {
  const bundle = resolveBundle(product, catalog)!;
  const input = line.bundle;
  const size = bundle.sizes.find((s) => s.id === input?.sizeId);
  if (!input || !size) throw new OrderError(`Elige el tamaño de "${product.name}"`);

  const picks = (Array.isArray(input.items) ? input.items : []).map((i) => {
    const item = bundle.items.find((b) => b.productSlug === i.productSlug && b.variantId === i.variantId);
    if (!item || !item.available) throw new OrderError(`Una de las piezas de "${product.name}" ya no está disponible`);
    return { item, colors: i.colors };
  });
  const used = picks.reduce((s, p) => s + p.item.slots, 0);
  if (used !== size.slots) throw new OrderError(`El pack "${product.name}" no está completo`);
  if (!bundle.allowRepeats && new Set(picks.map((p) => p.item.key)).size !== picks.length) {
    throw new OrderError(`"${product.name}" no admite piezas repetidas`);
  }
  if (bundle.preset) {
    const want = bundle.preset.items.map((i) => i.key).sort().join();
    if (picks.map((p) => p.item.key).sort().join() !== want || size.id !== bundle.preset.sizeId) {
      throw new OrderError(`El contenido de "${product.name}" cambió. Vuelve a agregarlo al carrito.`);
    }
  }

  // Base (ej. bandeja) con sus colores y la etiqueta
  const ref = product.bundle!.sizes.find((s) => s.id === size.id)!.base;
  const baseProduct = ref ? getProduct(ref.productSlug) : undefined;
  const baseVariant = baseProduct && ref ? getVariant(baseProduct, ref.variantId ?? "default") : undefined;
  const base = baseVariant ? checkColors(baseVariant.model3d, input.baseColors, baseProduct!.name) : undefined;
  const labelOption = baseVariant?.model3d?.labelMount ? bundle.labelOption : undefined;
  const label = checkLabel(labelOption, line.label, product.name);

  const unitPrice = bundlePrice(size.price, picks.map((p) => p.item)) + (label && labelOption ? labelOption.price : 0);

  // Componentes: cada uno sale del stock o va a producción por separado
  type Component = NonNullable<OrderLineDoc["bundleItems"]>[number];
  const components = new Map<string, Component>();
  const addComponent = (
    p: Product,
    variant: { id: string; sku: string; name: string },
    colors: PartColors | undefined,
    customized: boolean,
    qty: number,
    /** Con etiqueta: siempre se produce */
    produce = false,
  ) => {
    const key = `${p.slug}|${variant.id}|${customized ? JSON.stringify(colors) : ""}|${produce}`;
    const fromStock = produce ? 0 : takeStock(p.slug, variant.id, qty, customized ? colors : undefined);
    if (qty - fromStock) needsProduction(p);
    const prev = components.get(key);
    if (prev) {
      prev.quantity += qty;
      prev.fromStock += fromStock;
      prev.toProduce += qty - fromStock;
      if (fromStock && customized && colors) prev.stockKey = colorKey(colors);
    } else {
      components.set(
        key,
        clean({
          productSlug: p.slug,
          variantId: variant.id,
          sku: variant.sku,
          name: variant.name ? `${p.name} – ${variant.name}` : p.name,
          quantity: qty,
          colors: customized ? colors : undefined,
          fromStock,
          toProduce: qty - fromStock,
          stockKey: fromStock && customized && colors ? colorKey(colors) : undefined,
        }),
      );
    }
  };

  if (baseProduct && baseVariant) addComponent(baseProduct, baseVariant, base?.colors, !!base?.customized || !!label, quantity, !!label);

  const contents = new Map<string, { name: string; quantity: number; details?: string }>();
  for (const pick of picks) {
    const p = getProduct(pick.item.productSlug);
    const variant = getVariant(p, pick.item.variantId);
    const { colors, customized } = checkColors(pick.item.model3d, pick.colors, p.name);
    addComponent(p, variant, colors, customized, quantity);
    const details = colorsSummary(pick.item.model3d, colors);
    const k = `${pick.item.key}|${details}`;
    const entry = contents.get(k) ?? { name: pick.item.name, quantity: 0, details: details || undefined };
    entry.quantity++;
    contents.set(k, entry);
  }

  const baseCustomizations = [
    ...(baseVariant ? describeColors(baseVariant.model3d, base?.colors) : []),
    ...(label ? describeLabel(label) : []),
  ];
  // Se cuentan piezas, no lugares (el nacimiento ocupa 2 lugares pero es 1 pieza)
  const variantName = `${size.name} · ${picks.length} ${picks.length === 1 ? bundle.itemLabel.singular : bundle.itemLabel.plural}`;
  const doc = docImage(product);

  return {
    line: clean({
      productSlug: product.slug,
      variantId: size.id,
      sku: `${product.slug.toUpperCase()}-${size.id.toUpperCase()}`,
      name: product.name,
      variantName,
      unitPrice,
      quantity,
      image: doc,
      customizations: baseCustomizations.length ? baseCustomizations : undefined,
      label,
      bundleItems: [...components.values()],
      fromStock: 0,
      toProduce: 0,
    }) as OrderLineDoc,
    message: {
      key: "",
      productId: product.id,
      productSlug: product.slug,
      variantId: size.id,
      name: product.name,
      variantName,
      price: unitPrice,
      quantity,
      bundleItems: [...contents.values()],
      customizations: baseCustomizations,
    } satisfies CartItem,
  };
}

function docImage(product: Product) {
  const i = product.images[0];
  return i ? { url: i.src, publicId: "", alt: i.alt, fit: i.fit } : undefined;
}

/** Quita claves undefined */
export function clean<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

