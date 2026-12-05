"use client";

import { useActionState, useState } from "react";
import type { StockPart } from "@/lib/admin/queries";
import { addColorStock } from "../../actions";
import { FormMessage, Swatch, type FilamentLookup } from "../../_components/ui";

/** Ingreso de piezas ya impresas en otra combinación de colores */
export function ColorStockForm({
  slug,
  variantId,
  parts,
  filaments,
}: {
  slug: string;
  variantId: string;
  parts: StockPart[];
  filaments: FilamentLookup;
}) {
  const [state, action, pending] = useActionState(addColorStock, undefined);
  const [open, setOpen] = useState(false);
  const [colors, setColors] = useState(() =>
    Object.fromEntries(parts.map((p) => [p.id, p.defaultColor])),
  );

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs font-semibold text-primary hover:underline"
      >
        + Stock en otro color
      </button>
    );
  }
  return (
    <form
      action={action}
      className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3"
    >
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="variantId" value={variantId} />
      {parts.map((part) => (
        <label
          key={part.id}
          className="flex flex-wrap items-center gap-2 text-xs"
        >
          <span className="w-24 shrink-0 text-muted-foreground">
            {part.label}
          </span>
          {part.palette.length ? (
            <select
              name={`color:${part.id}`}
              value={colors[part.id]}
              onChange={(e) =>
                setColors((c) => ({ ...c, [part.id]: e.target.value }))
              }
              className="input h-8 w-auto px-2 py-0 text-xs"
            >
              {[...new Set([part.defaultColor, ...part.palette])].map((id) => (
                <option key={id} value={id}>
                  {filaments[id]?.name ?? id}
                  {id === part.defaultColor ? " (original)" : ""}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-muted-foreground">fijo</span>
          )}
          <Swatch hex={filaments[colors[part.id]]?.hex ?? "#ccc"} name="" />
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          name="qty"
          type="number"
          min={1}
          placeholder="Cant."
          required
          className="input h-8 w-20 px-2 py-0 text-xs"
          aria-label="Unidades a ingresar"
        />
        <input
          name="note"
          placeholder="Nota (opcional)"
          className="input h-8 w-32 px-2 py-0 text-xs"
          aria-label="Nota"
        />
        <button
          disabled={pending}
          className="btn-primary h-8 px-3 py-0 text-xs disabled:opacity-60"
        >
          {pending ? "…" : "Ingresar"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          Cerrar
        </button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
