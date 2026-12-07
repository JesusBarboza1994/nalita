"use client";

import { useActionState, useState } from "react";
import { setLineForce, setOrderDispatch } from "../../../actions";
import { FormMessage } from "../../../_components/ui";

/**
 * Fecha de entrega del pedido (editable). El stock del almacén se reparte entre
 * pedidos por esta fecha: la más próxima primero.
 */
export function OrderDate({
  code,
  day,
  dayLabel,
  due,
  editable,
}: {
  code: string;
  /** "2026-12-24" (para el input) */
  day: string;
  /** "24-dic." */
  dayLabel: string;
  /** "en 3 días", "atrasado 1 día"… (sin valor si el pedido ya no está activo) */
  due?: { text: string; tone: "warn" | "normal" | "danger" };
  editable: boolean;
}) {
  const [state, action, pending] = useActionState(setOrderDispatch, undefined);
  const [editing, setEditing] = useState(false);

  return (
    <div className="mt-2 flex flex-col gap-1 text-sm">
      {editing ? (
        <form
          action={async (form) => {
            await action(form);
            setEditing(false);
          }}
          className="flex flex-wrap items-center gap-1.5"
        >
          <input type="hidden" name="code" value={code} />
          <span>Fecha de entrega</span>
          <input name="date" type="date" defaultValue={day} required autoFocus className="input h-8 px-2 py-0 text-xs" aria-label="Fecha de entrega" />
          <button type="button" onClick={() => setEditing(false)} className="px-1.5 text-xs text-muted-foreground hover:text-foreground">
            Cancelar
          </button>
          <button disabled={pending} className="btn-primary h-7 px-3 py-0 text-xs disabled:opacity-60">
            {pending ? "…" : "Guardar"}
          </button>
        </form>
      ) : (
        <p className="flex flex-wrap items-center gap-1.5">
          Fecha de entrega: <b>{dayLabel}</b>
          {due && <span className={due.tone === "danger" ? "font-bold text-danger" : "text-muted-foreground"}>({due.text})</span>}
          {editable && (
            <button type="button" onClick={() => setEditing(true)} className="text-xs font-medium text-primary hover:underline">
              Cambiar
            </button>
          )}
        </p>
      )}
      <FormMessage state={state} />
    </div>
  );
}

/**
 * Asignación forzada de un producto del pedido: toma las piezas del almacén antes
 * que los demás pedidos, aunque la entrega de este pedido sea más lejana.
 */
export function ForceStock({ code, index, forced }: { code: string; index: number; forced: boolean }) {
  const [state, action, pending] = useActionState(setLineForce, undefined);
  return (
    <div className="mt-1.5 flex flex-col gap-1 text-xs">
      <form action={action} className="flex flex-wrap items-center gap-1.5">
        <input type="hidden" name="code" value={code} />
        <input type="hidden" name="index" value={index} />
        <input type="hidden" name="force" value={forced ? "0" : "1"} />
        {forced && <span className="rounded bg-accent/30 px-1.5 py-0.5 font-semibold">📌 Asignación forzada</span>}
        <button
          disabled={pending}
          className={`font-medium hover:underline disabled:opacity-60 ${forced ? "text-muted-foreground" : "text-primary"}`}
          title={
            forced
              ? "Vuelve a repartirse por fecha de entrega"
              : "Toma las piezas del almacén antes que los demás pedidos, aunque su entrega sea más lejana"
          }
        >
          {pending ? "…" : forced ? "Quitar prioridad" : "📌 Forzar del almacén"}
        </button>
      </form>
      <FormMessage state={state} />
    </div>
  );
}
