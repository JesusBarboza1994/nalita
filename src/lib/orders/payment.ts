import type { OrderDoc, PaymentStatus } from "@/lib/db/schema";

export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  pendiente: "Pago pendiente",
  parcial: "Pago parcial",
  pagado: "Pagado",
};

/** Estado de pago y montos de un pedido (los pedidos antiguos sólo tienen `paid`) */
export function paymentInfo(order: Pick<OrderDoc, "payment" | "total">) {
  const status: PaymentStatus = order.payment.status ?? (order.payment.paid ? "pagado" : "pendiente");
  const paid =
    status === "pagado" ? order.total : status === "parcial" ? Math.min(order.payment.amountPaid ?? 0, order.total) : 0;
  return { status, paid, due: Math.max(order.total - paid, 0) };
}

/** Filtro de MongoDB por estado de pago (contempla pedidos sin `payment.status`) */
export function paymentQuery(statuses: PaymentStatus[]) {
  return {
    $or: statuses.map((s) =>
      s === "parcial"
        ? { "payment.status": "parcial" }
        : {
            $or: [
              { "payment.status": s },
              { "payment.status": { $exists: false }, "payment.paid": s === "pagado" },
            ],
          },
    ),
  };
}
