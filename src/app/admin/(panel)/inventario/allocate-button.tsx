"use client";

import { useActionState } from "react";
import { allocateAll, type ActionState } from "../../actions";
import { FormMessage } from "../../_components/ui";

/** Vuelve a repartir el stock entre los pedidos que esperan piezas (forzados primero, después por fecha) */
export function AllocateButton() {
  const [state, action, pending] = useActionState<ActionState>(() => allocateAll(), undefined);
  return (
    <form action={action} className="flex max-w-md flex-col items-end gap-1">
      <button disabled={pending} className="btn-outline px-3 py-1.5 text-xs disabled:opacity-60" title="Reparte las piezas del almacén entre los pedidos en espera: primero los forzados, después por fecha de entrega más próxima">
        {pending ? "Repartiendo…" : "Repartir stock por fecha de entrega"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
