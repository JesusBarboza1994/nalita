import "server-only";
import { clientPromise, collections } from "@/lib/db/mongo";
import type { OrderDoc, OrderStatus, StockMovementDoc } from "@/lib/db/schema";
import { stockTarget } from "@/lib/stock-colors";
import { stockKeyFor } from "@/lib/orders/allocate";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pendiente: "Pendiente",
  confirmado: "Confirmado",
  en_produccion: "En producción",
  listo: "Listo",
  despachado: "Despachado",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

/** Cambios de estado permitidos */
export const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  pendiente: ["confirmado", "cancelado"],
  confirmado: ["en_produccion", "listo", "despachado", "cancelado"],
  en_produccion: ["listo", "despachado", "cancelado"],
  listo: ["despachado", "cancelado"],
  despachado: ["entregado"],
  entregado: [],
  cancelado: [],
};

/**
 * Unidades tomadas del almacén por un pedido, por "slug|variantId|stockKey"
 * (stockKey vacío = colores originales)
 */
export function stockTaken(order: Pick<OrderDoc, "items">) {
  const taken = new Map<string, number>();
  const add = (slug: string, variantId: string, stockKey: string | undefined, n: number) => {
    const key = `${slug}|${variantId}|${stockKey ?? ""}`;
    if (n > 0) taken.set(key, (taken.get(key) ?? 0) + n);
  };
  for (const line of order.items) {
    add(line.productSlug, line.variantId, line.stockKey, line.fromStock);
    line.bundleItems?.forEach((b) => add(b.productSlug, b.variantId, b.stockKey, b.fromStock));
  }
  return taken;
}

/**
 * Piezas "por producir" de un pedido que pueden ir al almacén si ya se imprimieron
 * (las que llevan etiqueta/nombre personalizado no: son sólo de ese pedido)
 */
export function producedPieces(order: Pick<OrderDoc, "items">) {
  const out: { productSlug: string; variantId: string; colors?: Record<string, string>; qty: number }[] = [];
  for (const line of order.items) {
    if (line.bundleItems) {
      line.bundleItems.forEach((b, j) => {
        if (b.toProduce > 0 && !(line.label && j === 0)) {
          out.push({ productSlug: b.productSlug, variantId: b.variantId, colors: b.colors, qty: b.toProduce });
        }
      });
    } else if (line.toProduce > 0 && !line.label) {
      out.push({ productSlug: line.productSlug, variantId: line.variantId, colors: line.colors, qty: line.toProduce });
    }
  }
  return out;
}

export class StatusError extends Error {}

/**
 * Cambia el estado de un pedido y aplica el efecto en el stock:
 *  - despachado: lo reservado sale del almacén (onHand y reserved bajan)
 *  - cancelado:  se libera la reserva (reserved baja) y, con `producedToStock`, las piezas
 *                "por producir" que ya se imprimieron entran al almacén (onHand sube)
 *  El pago va aparte (setOrderPayment): entregar no lo marca como pagado.
 */
export async function changeOrderStatus(
  code: string,
  to: OrderStatus,
  by: string,
  note?: string,
  opts: { producedToStock?: boolean } = {},
) {
  const client = await clientPromise;
  const db = await collections();
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      const order = await db.orders.findOne({ code }, { session });
      if (!order) throw new StatusError("Pedido no encontrado");
      if (!NEXT_STATUSES[order.status].includes(to)) {
        throw new StatusError(`No se puede pasar de ${STATUS_LABEL[order.status]} a ${STATUS_LABEL[to]}`);
      }
      const now = new Date();
      const movements: StockMovementDoc[] = [];
      if (to === "despachado" || to === "cancelado") {
        for (const [key, qty] of stockTaken(order)) {
          const [productSlug, variantId, ck] = key.split("|");
          const target = stockTarget(variantId, ck || undefined);
          const inc =
            to === "despachado"
              ? { [`${target.path}.onHand`]: -qty, [`${target.path}.reserved`]: -qty }
              : { [`${target.path}.reserved`]: -qty };
          await db.products.updateOne(
            { slug: productSlug },
            { $inc: inc, $set: { updatedAt: now } },
            { arrayFilters: target.arrayFilters, session },
          );
          movements.push({
            productSlug,
            variantId,
            ...(ck ? { colorKey: ck } : {}),
            type: to === "despachado" ? "salida" : "liberacion",
            qty: -qty,
            orderCode: code,
            by,
            at: now,
          });
        }
      }
      let produced = 0;
      if (to === "cancelado" && opts.producedToStock) {
        for (const piece of producedPieces(order)) {
          const product = await db.products.findOne({ slug: piece.productSlug }, { session });
          const variant = product?.variants.find((v) => v.id === piece.variantId);
          if (!product || !variant) continue;
          const ck = stockKeyFor(product, piece.variantId, piece.colors);
          const exists = !ck || variant.colorStock?.some((c) => c.key === ck);
          const target = stockTarget(piece.variantId, ck || undefined);
          await db.products.updateOne(
            { slug: piece.productSlug },
            exists
              ? { $inc: { [`${target.path}.onHand`]: piece.qty }, $set: { updatedAt: now } }
              : {
                  $push: { "variants.$[v].colorStock": { key: ck, colors: piece.colors!, stock: { onHand: piece.qty, reserved: 0 } } },
                  $set: { updatedAt: now },
                },
            { arrayFilters: exists ? target.arrayFilters : [{ "v.id": piece.variantId }], session },
          );
          // Si el mismo pedido trae dos líneas con la misma combinación nueva, la segunda ya la encuentra
          if (!exists) (variant.colorStock ??= []).push({ key: ck, colors: piece.colors!, stock: { onHand: piece.qty, reserved: 0 } });
          produced += piece.qty;
          movements.push({
            productSlug: piece.productSlug,
            variantId: piece.variantId,
            ...(ck ? { colorKey: ck } : {}),
            type: "ingreso",
            qty: piece.qty,
            orderCode: code,
            note: "Piezas ya impresas de un pedido cancelado",
            by,
            at: now,
          });
        }
      }
      const historyNote = [note, produced && `🏬 ${produced} pieza(s) ya impresa(s) pasan al almacén`].filter(Boolean).join(" · ");
      await db.orders.updateOne(
        { _id: order._id },
        {
          $set: { status: to, updatedAt: now },
          $push: { statusHistory: { status: to, at: now, by, ...(historyNote ? { note: historyNote } : {}) } },
        },
        { session },
      );
      if (movements.length) await db.stockMovements.insertMany(movements, { session });
    });
  } finally {
    await session.endSession();
  }
}
