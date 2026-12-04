import "server-only";
import { clientPromise, collections } from "@/lib/db/mongo";
import type { OrderDoc, OrderStatus, StockMovementDoc } from "@/lib/db/schema";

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

/** Unidades tomadas del almacén por un pedido, por "slug|variantId" */
export function stockTaken(order: Pick<OrderDoc, "items">) {
  const taken = new Map<string, number>();
  const add = (slug: string, variantId: string, n: number) => {
    if (n > 0) taken.set(`${slug}|${variantId}`, (taken.get(`${slug}|${variantId}`) ?? 0) + n);
  };
  for (const line of order.items) {
    add(line.productSlug, line.variantId, line.fromStock);
    line.bundleItems?.forEach((b) => add(b.productSlug, b.variantId, b.fromStock));
  }
  return taken;
}

export class StatusError extends Error {}

/**
 * Cambia el estado de un pedido y aplica el efecto en el stock:
 *  - despachado: lo reservado sale del almacén (onHand y reserved bajan)
 *  - cancelado:  se libera la reserva (reserved baja)
 *  - entregado:  se marca como pagado (contra entrega)
 */
export async function changeOrderStatus(code: string, to: OrderStatus, by: string, note?: string) {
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
          const [productSlug, variantId] = key.split("|");
          const inc =
            to === "despachado"
              ? { "variants.$[v].stock.onHand": -qty, "variants.$[v].stock.reserved": -qty }
              : { "variants.$[v].stock.reserved": -qty };
          await db.products.updateOne(
            { slug: productSlug },
            { $inc: inc, $set: { updatedAt: now } },
            { arrayFilters: [{ "v.id": variantId }], session },
          );
          movements.push({
            productSlug,
            variantId,
            type: to === "despachado" ? "salida" : "liberacion",
            qty: -qty,
            orderCode: code,
            by,
            at: now,
          });
        }
      }
      await db.orders.updateOne(
        { _id: order._id },
        {
          $set: { status: to, updatedAt: now, ...(to === "entregado" ? { "payment.paid": true } : {}) },
          $push: { statusHistory: { status: to, at: now, by, ...(note ? { note } : {}) } },
        },
        { session },
      );
      if (movements.length) await db.stockMovements.insertMany(movements, { session });
    });
  } finally {
    await session.endSession();
  }
}
