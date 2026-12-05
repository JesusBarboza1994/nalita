"use client";

import { useActionState } from "react";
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
