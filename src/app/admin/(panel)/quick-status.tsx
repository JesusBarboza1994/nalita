"use client";

import { useActionState, useState } from "react";
import type { OrderStatus } from "@/lib/db/schema";
import { setOrderStatus } from "../actions";

/** Botón que cambia el estado de un pedido (con confirmación para cancelar) */
export function QuickStatus({
  code,
  to,
  label,
  variant = "primary",
  confirm,
}: {
  code: string;
  to: OrderStatus;
  label: string;
  variant?: "primary" | "outline" | "danger";
  confirm?: string;
}) {
  const [state, action, pending] = useActionState(setOrderStatus, undefined);
  const style =
    variant === "primary"
      ? "btn-primary"
      : variant === "danger"
        ? "btn-outline border-danger/40 text-danger hover:bg-danger/5"
        : "btn-outline";
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className="flex items-center gap-2"
    >
      <input type="hidden" name="code" value={code} />
      <input type="hidden" name="status" value={to} />
      {state?.error && <span className="text-xs text-danger">{state.error}</span>}
      <button type="submit" disabled={pending} className={`${style} px-3 py-1.5 text-xs disabled:opacity-60`}>
        {pending ? "…" : label}
      </button>
    </form>
  );
}

/**
 * Cancelar un pedido: libera lo reservado y, si marcas la casilla, las piezas "por producir"
 * que ya imprimiste entran al almacén (y se reparten entre los pedidos en espera)
 */
export function CancelOrder({ code, toProduce, printedByDefault }: { code: string; toProduce: number; printedByDefault: boolean }) {
  const [state, action, pending] = useActionState(setOrderStatus, undefined);
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-outline border-danger/40 px-3 py-1.5 text-xs text-danger hover:bg-danger/5"
      >
        Cancelar pedido
      </button>
    );
  }
  return (
    <form action={action} className="flex w-full flex-col gap-2 rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs">
      <input type="hidden" name="code" value={code} />
      <input type="hidden" name="status" value="cancelado" />
      <p className="font-semibold">¿Cancelar el pedido {code}? Se libera el stock reservado.</p>
      {toProduce > 0 && (
        <label className="flex items-start gap-2">
          <input type="checkbox" name="producedToStock" defaultChecked={printedByDefault} className="mt-0.5" />
          <span>
            Ya imprimí {toProduce === 1 ? "la pieza" : `las ${toProduce} piezas`} por producir: pasar{toProduce === 1 ? "la" : "las"} al almacén
          </span>
        </label>
      )}
      {state?.error && <span className="text-danger">{state.error}</span>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="btn-outline border-danger/40 px-3 py-1.5 text-xs text-danger hover:bg-danger/10 disabled:opacity-60"
        >
          {pending ? "…" : "Sí, cancelar"}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={pending} className="btn-outline px-3 py-1.5 text-xs">
          No
        </button>
      </div>
    </form>
  );
}
