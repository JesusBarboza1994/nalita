"use client";

import { useActionState } from "react";
import { saveProductPrices } from "../../../actions";
import { FormMessage } from "../../../_components/ui";

interface Props {
  slug: string;
  price: number;
  compareAtPrice?: number;
  /** Variantes con precio propio opcional (vacío = precio del producto) */
  variants: { id: string; name: string; price?: number }[];
  /** Tamaños de pack */
  sizes: { id: string; name: string; price: number }[];
}

function Money({ name, label, value, placeholder, required, hint }: { name: string; label: string; value?: number; placeholder?: string; required?: boolean; hint?: string }) {
  return (
    <label className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        S/
        <input
          name={name}
          type="number"
          step="0.01"
          min={0}
          defaultValue={value}
          placeholder={placeholder}
          required={required}
          className="input h-9 w-28 px-2 py-0 text-right text-sm"
        />
      </span>
    </label>
  );
}

/** Edición de precios del producto, sus variantes y tamaños de pack */
export function PriceForm({ slug, price, compareAtPrice, variants, sizes }: Props) {
  const [state, action, pending] = useActionState(saveProductPrices, undefined);
  return (
    <form action={action} className="mt-3 flex flex-col gap-3">
      <input type="hidden" name="slug" value={slug} />
      <Money name="price" label="Precio" value={price} required />
      <Money name="compareAtPrice" label="Precio anterior (tachado)" value={compareAtPrice} placeholder="—" hint="Opcional: muestra la oferta" />
      {variants.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Por variante (vacío = precio del producto)</p>
          {variants.map((v) => (
            <Money key={v.id} name={`variant:${v.id}`} label={v.name || v.id} value={v.price} placeholder={String(price)} />
          ))}
        </div>
      )}
      {sizes.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Precio del pack por tamaño</p>
          {sizes.map((s) => (
            <Money key={s.id} name={`size:${s.id}`} label={s.name} value={s.price} required />
          ))}
        </div>
      )}
      <div className="flex items-center justify-end gap-3">
        <FormMessage state={state} />
        <button disabled={pending} className="btn-primary px-4 py-2 text-sm disabled:opacity-60">
          {pending ? "Guardando…" : "Guardar precios"}
        </button>
      </div>
    </form>
  );
}
