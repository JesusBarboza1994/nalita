import "server-only";
import type { ClientSession } from "mongodb";
import { availableStock } from "@/lib/db/catalog-map";
import { collections } from "@/lib/db/mongo";
import type { OrderStatus, ProductDoc, StockMovementDoc } from "@/lib/db/schema";
import { colorKey, stockTarget } from "@/lib/stock-colors";

/** Pedidos que todavía esperan piezas por imprimir (en "listo" ya están impresas) */
const WAITING: OrderStatus[] = ["pendiente", "confirmado", "en_produccion"];

/** Stock (colorKey o "" para los originales) que corresponde a unos colores de pedido */
function stockKeyFor(product: ProductDoc, variantId: string, colors: Record<string, string> | undefined) {
  if (!colors) return "";
  const variant = product.variants.find((v) => v.id === variantId);
  const model = variant?.model3d ?? product.model3d;
  // Si los colores elegidos coinciden con los originales actuales, es stock original
  if (model && model.parts.every((p) => (colors[p.id] ?? p.defaultColor) === p.defaultColor)) return "";
  return colorKey(colors);
}

/**
 * Asigna stock libre a pedidos que esperan esa pieza (los que vencen primero),
 * pasando unidades de "a producir" a "del almacén" y reservándolas.
 * Las piezas con etiqueta personalizada no se asignan: se imprimen para ese pedido.
 *
 * @param key colorKey del stock (sin valor = colores originales)
 * @returns pedidos y unidades asignadas
 */
export async function allocateToOrders(
  db: Awaited<ReturnType<typeof collections>>,
  session: ClientSession,
  slug: string,
  variantId: string,
  key: string | undefined,
  by: string,
) {
  const product = await db.products.findOne({ slug }, { session });
  const variant = product?.variants.find((v) => v.id === variantId);
  const stock = key ? variant?.colorStock?.find((c) => c.key === key)?.stock : variant?.stock;
  if (!product || !stock) return [];
  let free = availableStock(stock);
  if (free <= 0) return [];

  const orders = await db.orders
    .find(
      { status: { $in: WAITING }, $or: [{ "items.productSlug": slug }, { "items.bundleItems.productSlug": slug }] },
      { session },
    )
    .sort({ dispatchBy: 1, createdAt: 1 })
    .toArray();

  const now = new Date();
  const assigned: { code: string; qty: number }[] = [];
  const movements: StockMovementDoc[] = [];
  const want = key ?? "";

  for (const order of orders) {
    if (free <= 0) break;
    const $inc: Record<string, number> = {};
    const $set: Record<string, unknown> = {};
    let n = 0;
    const take = (path: string, p: { productSlug: string; variantId: string; colors?: Record<string, string>; toProduce: number; fromStock: number; stockKey?: string }) => {
      if (free <= 0 || p.toProduce <= 0 || p.productSlug !== slug || p.variantId !== variantId) return;
      if (stockKeyFor(product, variantId, p.colors) !== want) return;
      // Una línea sale de un solo stock
      if (p.fromStock > 0 && (p.stockKey ?? "") !== want) return;
      const q = Math.min(p.toProduce, free);
      free -= q;
      n += q;
      $inc[`${path}.toProduce`] = -q;
      $inc[`${path}.fromStock`] = q;
      if (want) $set[`${path}.stockKey`] = want;
    };
    order.items.forEach((line, i) => {
      if (line.bundleItems) {
        // Con etiqueta, la base del pack (primer componente) se imprime para el pedido
        line.bundleItems.forEach((b, j) => !(line.label && j === 0) && take(`items.${i}.bundleItems.${j}`, b));
      } else if (!line.label) take(`items.${i}`, line);
    });
    if (!n) continue;
    await db.orders.updateOne(
      { _id: order._id },
      {
        $inc,
        $set: { ...$set, updatedAt: now },
        $push: { statusHistory: { status: order.status, at: now, by, note: `🏬 ${n}× ${product.name} asignada(s) desde el almacén` } },
      },
      { session },
    );
    assigned.push({ code: order.code, qty: n });
    movements.push({ productSlug: slug, variantId, ...(key ? { colorKey: key } : {}), type: "reserva", qty: n, orderCode: order.code, note: "Asignado desde el almacén", by, at: now });
  }

  const total = assigned.reduce((s, a) => s + a.qty, 0);
  if (total) {
    const target = stockTarget(variantId, key);
    await db.products.updateOne(
      { slug },
      { $inc: { [`${target.path}.reserved`]: total }, $set: { updatedAt: now } },
      { arrayFilters: target.arrayFilters, session },
    );
    await db.stockMovements.insertMany(movements, { session });
  }
  return assigned;
}
