"use client";

import { useActionState } from "react";
import { saveFilament } from "../../actions";
import { FormMessage } from "../../_components/ui";

/** Alta (sin `filament`) o edición de nombre y color */
export function FilamentForm({ filament, compact }: { filament?: { id: string; name: string; hex: string; translucent?: boolean }; compact?: boolean }) {
  const [state, action, pending] = useActionState(saveFilament, undefined);
  return (
    <form action={action} className={compact ? "flex flex-wrap items-center gap-1.5" : "mt-3 flex flex-col gap-3"}>
      {filament && <input type="hidden" name="id" value={filament.id} />}
      <input
        name="name"
        defaultValue={filament?.name}
        placeholder="Nombre, ej. Azul marino"
        required
        className={compact ? "input h-8 w-36 px-2 py-0 text-xs" : "input"}
        aria-label="Nombre"
      />
      <input
        name="hex"
        type="color"
        defaultValue={filament?.hex.toLowerCase() ?? "#888888"}
        className={compact ? "h-8 w-10 cursor-pointer rounded border border-border bg-surface" : "h-10 w-full cursor-pointer rounded-lg border border-border bg-surface"}
        aria-label="Color"
      />
      <label className={`flex items-center gap-1.5 ${compact ? "text-xs" : "text-sm"}`} title="Se ve semitransparente en el visor 3D">
        <input name="translucent" type="checkbox" defaultChecked={filament?.translucent} className="accent-primary" />
        Translúcido
      </label>
      <button disabled={pending} className={`btn-primary disabled:opacity-60 ${compact ? "h-8 px-3 py-0 text-xs" : "py-2"}`}>
        {pending ? "…" : filament ? "Guardar" : "Agregar"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
