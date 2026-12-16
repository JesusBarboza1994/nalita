import "server-only";
import type { ClientSession, ObjectId } from "mongodb";
import { collections } from "@/lib/db/mongo";
import type { OrderDoc, OrderStatus, ProductDoc, StockMovementDoc } from "@/lib/db/schema";
import { colorKey, stockTarget } from "@/lib/stock-colors";

/** Pedidos que todavía esperan piezas por imprimir (en "listo" ya están armados y no se tocan) */
const WAITING: OrderStatus[] = ["pendiente", "confirmado", "en_produccion"];

/** Stock (colorKey o "" para los originales) que corresponde a unos colores de pedido */
export function stockKeyFor(product: Pick<ProductDoc, "variants" | "model3d">, variantId: string, colors: Record<string, string> | undefined) {
  if (!colors) return "";
  const variant = product.variants.find((v) => v.id === variantId);
  const model = variant?.model3d ?? product.model3d;
  // Si los colores elegidos coinciden con los originales actuales, es stock original
  if (model && model.parts.every((p) => (colors[p.id] ?? p.defaultColor) === p.defaultColor)) return "";
  return colorKey(colors);
}

/** Una línea (o componente de pack) de un pedido en espera que puede salir del almacén */
interface Slot {
  orderId: ObjectId;
  code: string;
  /** Ruta en el documento, ej. "items.0" o "items.2.bundleItems.1" */
  path: string;
  name: string;
  quantity: number;
  fromStock: number;
  force: boolean;
  date: Date;
  createdAt: Date;
}

export interface Rebalanced {
  code: string;
  name: string;
  /** Positivo = pasó a salir del almacén; negativo = volvió a producir */
  qty: number;
}

/**
 * Reparte el stock de cada pieza entre los pedidos en espera:
 *  1. primero las líneas con asignación forzada desde el admin,
 *  2. después por fecha de entrega del pedido más próxima (y, a igual fecha, el más antiguo).
 * El stock que se reparte es el libre más el que ya tienen reservado esos pedidos, así que
 * un pedido con fecha más próxima puede quitarle la pieza a otro (que vuelve a "a producir").
 * Las piezas con etiqueta personalizada no se asignan: se imprimen para ese pedido.
 *
 * @param slugs productos a repartir (sin valor = todos)
 * @param reason qué disparó el reparto, para el historial del pedido (ej. "ingreso de stock")
 */
export async function rebalanceStock(
  db: Awaited<ReturnType<typeof collections>>,
  session: ClientSession,
  by: string,
  slugs?: string[],
  reason?: string,
): Promise<Rebalanced[]> {
  const productFilter = slugs ? { slug: { $in: slugs } } : { bundle: { $exists: false } };
  const products = await db.products.find(productFilter, { session }).toArray();
  if (!products.length) return [];
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const names = [...bySlug.keys()];
  const orders = await db.orders
    .find(
      { status: { $in: WAITING }, $or: [{ "items.productSlug": { $in: names } }, { "items.bundleItems.productSlug": { $in: names } }] },
      { session },
    )
    .toArray();

  // Líneas agrupadas por stock: "slug|variantId|colorKey"
  const groups = new Map<string, Slot[]>();
  const add = (
    order: OrderDoc & { _id?: ObjectId },
    path: string,
    p: { productSlug: string; variantId: string; colors?: Record<string, string>; fromStock: number; toProduce: number; stockKey?: string; name: string },
    line: OrderDoc["items"][number],
  ) => {
    const product = bySlug.get(p.productSlug);
    if (!product) return;
    // Una línea sale de un solo stock: si ya tiene reserva, sigue en ese
    const key = p.fromStock > 0 ? (p.stockKey ?? "") : stockKeyFor(product, p.variantId, p.colors);
    const group = `${p.productSlug}|${p.variantId}|${key}`;
    const list = groups.get(group) ?? [];
    list.push({
      orderId: order._id!,
      code: order.code,
      path,
      name: p.name,
      quantity: p.fromStock + p.toProduce,
      fromStock: p.fromStock,
      force: !!line.forceStock,
      date: order.dispatchBy,
      createdAt: order.createdAt,
    });
    groups.set(group, list);
  };
  for (const order of orders) {
    order.items.forEach((line, i) => {
      if (line.bundleItems) {
        // Con etiqueta, la base del pack (primer componente) se imprime para el pedido
        line.bundleItems.forEach((b, j) => !(line.label && j === 0) && add(order, `items.${i}.bundleItems.${j}`, b, line));
      } else if (!line.label) {
        // Nombre con variante y colores, ej. "Capibara Espiral (Rosado pastel)"
        const extra = [line.variantName, ...(line.colors ? (line.customizations ?? []).map((c) => c.value) : [])].filter(Boolean);
        add(order, `items.${i}`, { ...line, name: extra.length ? `${line.name} (${extra.join(", ")})` : line.name }, line);
      }
    });
  }

  const now = new Date();
  const orderUpdates = new Map<string, { id: ObjectId; $inc: Record<string, number>; $set: Record<string, unknown>; $unset: Record<string, ""> ; notes: string[] }>();
  const movements: StockMovementDoc[] = [];
  const changes: Rebalanced[] = [];

  for (const [group, slots] of groups) {
    const [slug, variantId, key] = group.split("|");
    const variant = bySlug.get(slug)!.variants.find((v) => v.id === variantId);
    const stock = key ? variant?.colorStock?.find((c) => c.key === key)?.stock : variant?.stock;
    if (!stock) continue;
    // Lo físico menos lo apartado por pedidos que no se reparten (ej. "listo"). Si el
    // stock bajó (conteo, pieza rota) el pool queda menor a lo reservado y los pedidos
    // de menor prioridad devuelven sus piezas y vuelven a "a producir".
    const reservedBySlots = slots.reduce((s, x) => s + x.fromStock, 0);
    let pool = Math.max(0, stock.onHand - (stock.reserved - reservedBySlots));

    slots.sort(
      (a, b) =>
        Number(b.force) - Number(a.force) ||
        a.date.getTime() - b.date.getTime() ||
        a.createdAt.getTime() - b.createdAt.getTime() ||
        a.code.localeCompare(b.code),
    );

    let reservedDelta = 0;
    for (const slot of slots) {
      const want = Math.min(slot.quantity, pool);
      pool -= want;
      const diff = want - slot.fromStock;
      if (!diff) continue;
      reservedDelta += diff;
      const id = String(slot.orderId);
      const u = orderUpdates.get(id) ?? { id: slot.orderId, $inc: {}, $set: {}, $unset: {}, notes: [] };
      u.$inc[`${slot.path}.fromStock`] = diff;
      u.$inc[`${slot.path}.toProduce`] = -diff;
      if (want > 0 && key) u.$set[`${slot.path}.stockKey`] = key;
      if (want === 0) u.$unset[`${slot.path}.stockKey`] = "";
      const why = reason ? ` — por ${reason}` : "";
      u.notes.push(
        diff > 0
          ? `🏬 ${diff}× ${slot.name} asignada(s) desde el almacén${why}`
          : `🖨️ ${-diff}× ${slot.name} vuelve(n) a producir: el stock pasó a un pedido con prioridad o entrega más próxima${why}`,
      );
      orderUpdates.set(id, u);
      changes.push({ code: slot.code, name: slot.name, qty: diff });
      movements.push({
        productSlug: slug,
        variantId,
        ...(key ? { colorKey: key } : {}),
        type: diff > 0 ? "reserva" : "liberacion",
        qty: diff,
        orderCode: slot.code,
        note: diff > 0 ? "Asignado desde el almacén" : "Reasignado a otro pedido",
        by,
        at: now,
      });
    }
    if (reservedDelta) {
      const target = stockTarget(variantId, key || undefined);
      await db.products.updateOne(
        { slug },
        { $inc: { [`${target.path}.reserved`]: reservedDelta }, $set: { updatedAt: now } },
        { arrayFilters: target.arrayFilters, session },
      );
    }
  }

  for (const u of orderUpdates.values()) {
    const order = orders.find((o) => String(o._id) === String(u.id))!;
    await db.orders.updateOne(
      { _id: u.id },
      {
        $inc: u.$inc,
        $set: { ...u.$set, updatedAt: now },
        ...(Object.keys(u.$unset).length ? { $unset: u.$unset } : {}),
        $push: { statusHistory: { $each: u.notes.map((note) => ({ status: order.status, at: now, by, note })) } },
      },
      { session },
    );
  }
  if (movements.length) await db.stockMovements.insertMany(movements, { session });
  return changes;
}

/** Productos (piezas) que aparecen en un pedido, para repartir sólo esos */
export function orderSlugs(order: Pick<OrderDoc, "items">) {
  const slugs = new Set<string>();
  for (const line of order.items) {
    if (line.bundleItems) line.bundleItems.forEach((b) => slugs.add(b.productSlug));
    else slugs.add(line.productSlug);
  }
  return [...slugs];
}
