"use client";

import { useActionState } from "react";
import { setBlockedFilaments } from "../../../actions";
import { FormMessage } from "../../../_components/ui";

export function BlockedFilamentsForm({
  slug,
  blocked,
  filaments,
}: {
  slug: string;
  blocked: string[];
  filaments: { id: string; name: string; hex: string; active: boolean; fixed: boolean }[];
}) {
  const [state, action, pending] = useActionState(setBlockedFilaments, undefined);
  return (
    <form action={action} className="mt-3">
      <input type="hidden" name="slug" value={slug} />
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {filaments.map((f) => (
          <label
            key={f.id}
            className={`flex cursor-pointer items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs has-[:checked]:border-danger has-[:checked]:bg-danger/5 ${
              f.active ? "" : "opacity-50"
            }`}
          >
            <input type="checkbox" name="blocked" value={f.id} defaultChecked={blocked.includes(f.id)} className="accent-[var(--danger)]" />
            <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10" style={{ backgroundColor: f.hex }} />
            <span className="truncate">{f.name}</span>
            {f.fixed && <span className="ml-auto text-[10px] font-semibold text-muted-foreground">fijo</span>}
            {!f.active && <span className="ml-auto text-[10px] text-muted-foreground">inactivo</span>}
          </label>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button disabled={pending} className="btn-primary px-4 py-1.5 text-sm disabled:opacity-60">
          {pending ? "Guardando…" : "Guardar colores"}
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
