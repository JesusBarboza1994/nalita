"use client";

import { useActionState } from "react";
import { allocateAll, type ActionState } from "../../actions";
import { FormMessage } from "../../_components/ui";

/** Asigna el stock libre a los pedidos que esperan esas piezas */
export function AllocateButton() {
  const [state, action, pending] = useActionState<ActionState>(() => allocateAll(), undefined);
  return (
    <form action={action} className="flex max-w-md flex-col items-end gap-1">
      <button disabled={pending} className="btn-outline px-3 py-1.5 text-xs disabled:opacity-60" title="Pasa a 'del almacén' las piezas de pedidos pendientes que ya tienes en stock">
        {pending ? "Asignando…" : "Asignar stock libre a pedidos"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
