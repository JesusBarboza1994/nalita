"use client";

import { useActionState, useState } from "react";
import { formatPrice } from "@/lib/format";
import { setItemPrice } from "../../../actions";
import { FormMessage } from "../../../_components/ui";

/** Precio de un ítem del pedido, editable (descuentos) */
export function ItemPrice({
  code,
  index,
  unitPrice,
  listPrice,
  quantity,
  editable,
}: {
  code: string;
  index: number;
  unitPrice: number;
  /** Precio original de la tienda, si se cambió */
  listPrice?: number;
  quantity: number;
  editable: boolean;
}) {
  const [state, action, pending] = useActionState(setItemPrice, undefined);
  const [editing, setEditing] = useState(false);
  const discounted = listPrice !== undefined && listPrice !== unitPrice;

  if (editing) {
    return (
      <form
        action={async (form) => {
          await action(form);
          setEditing(false);
        }}
        className="flex flex-col items-end gap-1"
      >
        <input type="hidden" name="code" value={code} />
        <input type="hidden" name="index" value={index} />
        <span className="flex items-center gap-1.5 text-xs">
          S/
          <input
            name="price"
            type="number"
            step="0.01"
            min={0}
            defaultValue={unitPrice}
            required
            autoFocus
            className="input h-8 w-24 px-2 py-0 text-right text-xs"
            aria-label="Precio por unidad"
          />
          c/u
        </span>
        {listPrice !== undefined && <span className="text-xs text-muted-foreground">Original: {formatPrice(listPrice)} c/u</span>}
        <span className="flex gap-1.5">
          <button type="button" onClick={() => setEditing(false)} className="px-2 text-xs text-muted-foreground hover:text-foreground">
            Cancelar
          </button>
          <button disabled={pending} className="btn-primary h-7 px-3 py-0 text-xs disabled:opacity-60">
            {pending ? "…" : "Guardar"}
          </button>
        </span>
      </form>
    );
  }

  return (
    <div className="flex flex-col items-end">
      <p className="whitespace-nowrap font-semibold">
        {discounted && <span className="mr-1.5 text-xs font-normal text-muted-foreground line-through">{formatPrice(listPrice * quantity)}</span>}
        {formatPrice(unitPrice * quantity)}
      </p>
      {(quantity > 1 || discounted) && <p className="text-xs text-muted-foreground">{formatPrice(unitPrice)} c/u</p>}
      {editable && (
        <button type="button" onClick={() => setEditing(true)} className="text-xs font-medium text-primary hover:underline">
          Cambiar precio
        </button>
      )}
      <FormMessage state={state} />
    </div>
  );
}
