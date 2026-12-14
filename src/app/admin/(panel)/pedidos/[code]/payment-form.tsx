"use client";

import { useActionState, useState } from "react";
import type { PaymentStatus } from "@/lib/db/schema";
import { setOrderPayment } from "../../../actions";

const OPTIONS: { id: PaymentStatus; label: string }[] = [
  { id: "pendiente", label: "Pendiente" },
  { id: "parcial", label: "Parcial / adelanto" },
  { id: "pagado", label: "Pagado" },
];

/** Cambia el estado de pago del pedido; con "parcial" pide el monto recibido */
export function PaymentForm({ code, status, amountPaid }: { code: string; status: PaymentStatus; amountPaid: number }) {
  const [state, action, pending] = useActionState(setOrderPayment, undefined);
  const [choice, setChoice] = useState<PaymentStatus>(status);
  return (
    <form action={action} className="mt-3 flex flex-col gap-2">
      <input type="hidden" name="code" value={code} />
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Estado de pago">
        {OPTIONS.map((o) => (
          <label
            key={o.id}
            className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium ${
              choice === o.id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted"
            }`}
          >
            <input
              type="radio"
              name="payment"
              value={o.id}
              checked={choice === o.id}
              onChange={() => setChoice(o.id)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
      {choice === "parcial" && (
        <label className="flex items-center gap-2 text-xs">
          Monto recibido
          <input
            name="amount"
            inputMode="decimal"
            defaultValue={status === "parcial" ? amountPaid : ""}
            placeholder="0.00"
            className="input h-8 w-28 px-2 py-0 text-sm"
          />
        </label>
      )}
      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className="btn-outline px-3 py-1.5 text-xs disabled:opacity-60">
          {pending ? "…" : "Guardar pago"}
        </button>
        {state?.error && <span className="text-xs text-danger">{state.error}</span>}
        {state?.ok && <span className="text-xs text-success">{state.ok}</span>}
      </div>
    </form>
  );
}
