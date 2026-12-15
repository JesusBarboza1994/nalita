"use client";

import { useActionState, useState, type ReactNode } from "react";
import type { OrderDoc } from "@/lib/db/schema";
import { setOrderCustomer } from "../../../actions";
import { FormMessage } from "../../../_components/ui";

const FIELDS: { key: keyof OrderDoc["customer"]; label: string; required?: boolean; textarea?: boolean }[] = [
  { key: "name", label: "Nombre", required: true },
  { key: "phone", label: "Teléfono", required: true },
  { key: "address", label: "Dirección", required: true },
  { key: "city", label: "Ciudad", required: true },
  { key: "reference", label: "Referencia" },
  { key: "notes", label: "Notas", textarea: true },
];

/** Datos del cliente con modo edición (nombre, teléfono, dirección, notas) */
export function CustomerCard({ code, customer, children }: { code: string; customer: OrderDoc["customer"]; children: ReactNode }) {
  const [state, action, pending] = useActionState(setOrderCustomer, undefined);
  const [editing, setEditing] = useState(false);

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">Cliente</h2>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="text-xs font-medium text-primary hover:underline">
            Editar
          </button>
        )}
      </div>
      {editing ? (
        <form
          action={async (form) => {
            await action(form);
            setEditing(false);
          }}
          className="mt-2 flex flex-col gap-2"
        >
          <input type="hidden" name="code" value={code} />
          {FIELDS.map((f) => (
            <label key={f.key} className="flex flex-col gap-1 text-xs">
              {f.label}
              {f.textarea ? (
                <textarea name={f.key} defaultValue={customer[f.key] ?? ""} rows={3} className="input text-sm" />
              ) : (
                <input name={f.key} defaultValue={customer[f.key] ?? ""} required={f.required} className="input h-9 text-sm" />
              )}
            </label>
          ))}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className="px-2 text-xs text-muted-foreground hover:text-foreground">
              Cancelar
            </button>
            <button disabled={pending} className="btn-primary px-3 py-1 text-xs disabled:opacity-60">
              {pending ? "…" : "Guardar"}
            </button>
          </div>
        </form>
      ) : (
        children
      )}
      <FormMessage state={state} />
    </>
  );
}
