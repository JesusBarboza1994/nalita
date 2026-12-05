"use client";

import { useActionState, useState } from "react";
import { moveStock, setLowStock } from "../../actions";
import { FormMessage } from "../../_components/ui";

/** Ingreso de piezas impresas o ajuste por conteo, más el umbral de stock bajo */
export function StockForm({
  slug,
  variantId,
  colorKey,
  onHand,
  lowStockAt,
}: {
  slug: string;
  variantId: string;
  /** Combinación de colores (sin valor = colores originales) */
  colorKey?: string;
  onHand: number;
  lowStockAt?: number;
}) {
  const [state, action, pending] = useActionState(moveStock, undefined);
  const [type, setType] = useState<"ingreso" | "ajuste">("ingreso");
  return (
    <div className="flex flex-col gap-1.5">
      <form action={action} className="flex flex-wrap items-center gap-1.5">
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="variantId" value={variantId} />
        {colorKey && <input type="hidden" name="colorKey" value={colorKey} />}
        <select
          name="type"
          value={type}
          onChange={(e) => setType(e.target.value as "ingreso" | "ajuste")}
          className="input h-8 w-auto px-2 py-0 text-xs"
          aria-label="Tipo de movimiento"
        >
          <option value="ingreso">+ Ingreso</option>
          <option value="ajuste">= Conteo</option>
        </select>
        <input
          key={`${type}-${onHand}`}
          name="qty"
          type="number"
          min={type === "ingreso" ? 1 : 0}
          defaultValue={type === "ajuste" ? onHand : undefined}
          placeholder={type === "ingreso" ? "Cant." : undefined}
          required
          className="input h-8 w-20 px-2 py-0 text-xs"
          aria-label={
            type === "ingreso" ? "Unidades a ingresar" : "Stock contado"
          }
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
          {pending ? "…" : "Guardar"}
        </button>
      </form>
      <form
        action={setLowStock}
        className="flex items-center gap-1.5 text-xs text-muted-foreground"
      >
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="variantId" value={variantId} />
        {colorKey && <input type="hidden" name="colorKey" value={colorKey} />}
        Alertar con ≤
        <input
          name="lowStockAt"
          type="number"
          min={0}
          defaultValue={lowStockAt}
          placeholder="—"
          className="input h-7 w-14 px-1.5 py-0 text-xs"
          aria-label="Umbral de stock bajo"
        />
        <button className="font-medium hover:text-foreground">OK</button>
      </form>
      <FormMessage state={state} />
    </div>
  );
}
