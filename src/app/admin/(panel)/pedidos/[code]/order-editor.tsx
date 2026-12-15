"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { formatPrice } from "@/lib/format";
import type { EditProduct, EditVariant } from "@/lib/orders/edit-order";
import type { LabelValue } from "@/lib/types";
import { saveOrderEdit, type ActionState } from "../../../actions";
import { FormMessage, type FilamentLookup } from "../../../_components/ui";

/** Línea original del pedido, tal como la necesita el editor */
export interface EditorLine {
  productSlug: string;
  variantId: string;
  name: string;
  variantName?: string;
  quantity: number;
  unitPrice: number;
  colors?: Record<string, string>;
  label?: LabelValue;
  /** Packs: componentes (piezas por unidad del pack y sus colores) */
  bundle?: { productSlug: string; variantId: string; name: string; perUnit: number; colors?: Record<string, string> }[];
}

interface Piece {
  key: string;
  /** Índice del componente original del pack */
  component: number;
  productSlug: string;
  variantId: string;
  name: string;
  colors: Record<string, string>;
}

interface Draft {
  key: string;
  from?: number;
  productSlug: string;
  variantId: string;
  quantity: number;
  /** Colores de todas las partes (con los originales completados) */
  colors: Record<string, string>;
  label?: LabelValue;
  /** Precio c/u escrito por el admin ("" = el de la tienda) */
  price: string;
  bundle?: { name: string; variantName?: string; pieces: Piece[] };
}

let seq = 0;
const newKey = () => `n${++seq}`;

const defaults = (v?: EditVariant) => Object.fromEntries((v?.parts ?? []).map((p) => [p.id, p.defaultColor]));

/** Etiqueta inicial: obligatoria si es un nombre sobre la pieza */
const initialLabel = (v?: EditVariant): LabelValue | undefined =>
  v?.label?.kind === "name" ? { kind: "name", text: "", plateColor: v.label.plateColor, textColor: v.label.textColor } : undefined;

/**
 * Productos del pedido con modo edición: quitar líneas, cambiar producto o variante,
 * cantidad, colores por pieza, etiqueta / nombre y precio, y agregar productos.
 */
export function OrderItemsEditor({
  code,
  version,
  editable,
  lines,
  catalog,
  filaments,
  children,
}: {
  code: string;
  version: string;
  /** false = el pedido ya no se puede editar (listo, despachado…) */
  editable: boolean;
  lines: EditorLine[];
  catalog: EditProduct[];
  filaments: FilamentLookup;
  /** Vista de sólo lectura */
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [state, setState] = useState<ActionState>();

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">Productos</h2>
        {editable && !editing && (
          <button
            type="button"
            onClick={() => {
              setState(undefined);
              setEditing(true);
            }}
            className="text-sm font-medium text-primary hover:underline"
          >
            ✏️ Editar pedido
          </button>
        )}
      </div>
      {editing ? (
        <Editor
          code={code}
          version={version}
          lines={lines}
          catalog={catalog}
          filaments={filaments}
          onDone={(s) => {
            setState(s);
            if (s?.ok) setEditing(false);
          }}
        />
      ) : (
        <>
          {state?.ok && <div className="mt-2"><FormMessage state={state} /></div>}
          {children}
        </>
      )}
    </>
  );
}

function Editor({
  code,
  version,
  lines,
  catalog,
  filaments,
  onDone,
}: {
  code: string;
  version: string;
  lines: EditorLine[];
  catalog: EditProduct[];
  filaments: FilamentLookup;
  onDone: (s: ActionState) => void;
}) {
  const bySlug = useMemo(() => new Map(catalog.map((p) => [p.slug, p])), [catalog]);
  const findVariant = (slug: string, id: string) => bySlug.get(slug)?.variants.find((v) => v.id === id);

  const [drafts, setDrafts] = useState<Draft[]>(() =>
    lines.map((l, i) => ({
      key: `o${i}`,
      from: i,
      productSlug: l.productSlug,
      variantId: l.variantId,
      quantity: l.quantity,
      colors: { ...defaults(findVariant(l.productSlug, l.variantId)), ...l.colors },
      label: l.label,
      price: String(l.unitPrice),
      bundle: l.bundle && {
        name: l.name,
        variantName: l.variantName,
        // Una fila por pieza de una unidad del pack, para poder cambiar el color de cada una
        pieces: l.bundle.flatMap((b, j) =>
          Array.from({ length: b.perUnit }, (_, k) => ({
            key: `o${i}-${j}-${k}`,
            component: j,
            productSlug: b.productSlug,
            variantId: b.variantId,
            name: b.name,
            colors: { ...defaults(findVariant(b.productSlug, b.variantId)), ...b.colors },
          })),
        ),
      },
    })),
  );
  const [note, setNote] = useState("");
  const [error, setError] = useState<ActionState>();
  const [pending, start] = useTransition();

  const update = (key: string, patch: Partial<Draft>) => setDrafts((list) => list.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const setPieceColors = (key: string, pieceKey: string, colors: Record<string, string>) =>
    setDrafts((list) =>
      list.map((d) =>
        d.key === key && d.bundle
          ? { ...d, bundle: { ...d.bundle, pieces: d.bundle.pieces.map((p) => (p.key === pieceKey ? { ...p, colors } : p)) } }
          : d,
      ),
    );
  /** Sólo si algún color difiere del original del modelo: el mapa completo (como en el pedido) */
  const customColors = (slug: string, variantId: string, colors: Record<string, string>) => {
    const parts = findVariant(slug, variantId)?.parts ?? [];
    return parts.some((p) => colors[p.id] && colors[p.id] !== p.defaultColor)
      ? Object.fromEntries(parts.map((p) => [p.id, colors[p.id] ?? p.defaultColor]))
      : undefined;
  };
  const remove = (key: string) => setDrafts((list) => list.filter((d) => d.key !== key));

  const storePrice = (d: Draft) => {
    const v = findVariant(d.productSlug, d.variantId);
    return v ? v.price + (d.label && v.label ? v.label.price : 0) : 0;
  };
  const unitPrice = (d: Draft) => (d.price.trim() === "" ? storePrice(d) : Number(d.price.replace(",", ".")) || 0);
  const total = drafts.reduce((s, d) => s + unitPrice(d) * d.quantity, 0);
  const originalTotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);

  const firstProduct = catalog.find((p) => p.available && p.variants.some((v) => v.available)) ?? catalog[0];
  const pickProduct = (slug: string) => {
    const p = bySlug.get(slug);
    const v = p?.variants.find((x) => x.available) ?? p?.variants[0];
    return { productSlug: slug, variantId: v?.id ?? "default", colors: defaults(v), label: initialLabel(v), price: "" };
  };

  const add = () => firstProduct && setDrafts((list) => [...list, { key: newKey(), quantity: 1, ...pickProduct(firstProduct.slug) }]);

  const save = () => {
    setError(undefined);
    const items = drafts.map((d) => {
      if (d.bundle) {
        return {
          from: d.from,
          quantity: d.quantity,
          unitPrice: d.price.trim() === "" ? undefined : unitPrice(d),
          pieces: d.bundle.pieces.map((p) => ({ component: p.component, colors: customColors(p.productSlug, p.variantId, p.colors) })),
        };
      }
      return {
        from: d.from,
        productSlug: d.productSlug,
        variantId: d.variantId,
        quantity: d.quantity,
        colors: customColors(d.productSlug, d.variantId, d.colors),
        label: d.label,
        unitPrice: d.price.trim() === "" ? undefined : unitPrice(d),
      };
    });
    start(async () => {
      const r = await saveOrderEdit(code, { items, version, note });
      if (r?.error) setError(r);
      else onDone(r);
    });
  };

  return (
    <div className="mt-3 flex flex-col gap-3">
      <p className="rounded-lg bg-muted p-2.5 text-xs text-muted-foreground">
        Al guardar se libera lo que este pedido tenía del almacén y el stock se vuelve a repartir por prioridad y fecha de
        entrega. Lo que no alcance pasa a <b>producir</b>.
      </p>

      <ul className="flex flex-col gap-3">
        {drafts.map((d) => (
          <li key={d.key} className="rounded-lg border border-border p-3 text-sm">
            {d.bundle ? (
              <BundleDraft
                d={d}
                filaments={filaments}
                findVariant={findVariant}
                onColors={(pieceKey, colors) => setPieceColors(d.key, pieceKey, colors)}
              />
            ) : (
              <LineDraft
                d={d}
                catalog={catalog}
                filaments={filaments}
                variant={findVariant(d.productSlug, d.variantId)}
                onProduct={(slug) => update(d.key, pickProduct(slug))}
                onVariant={(id) => {
                  const v = findVariant(d.productSlug, id);
                  // Conserva los colores de las partes que siguen existiendo y están permitidos
                  const colors = defaults(v);
                  for (const p of v?.parts ?? []) {
                    const c = d.colors[p.id];
                    if (c && (c === p.defaultColor || p.palette.includes(c))) colors[p.id] = c;
                  }
                  update(d.key, { variantId: id, colors, label: v?.label ? (d.label ?? initialLabel(v)) : undefined, price: "" });
                }}
                onColors={(colors) => update(d.key, { colors })}
                onLabel={(label) => update(d.key, { label, ...(!!label !== !!d.label ? { price: "" } : {}) })}
              />
            )}

            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-xs">
                Cantidad
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={d.quantity}
                  onChange={(e) => update(d.key, { quantity: Math.max(1, Math.min(99, Math.trunc(Number(e.target.value)) || 1)) })}
                  className="input h-8 w-20 px-2 py-0 text-xs"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Precio c/u (S/)
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={d.price}
                  placeholder={d.bundle ? "" : String(storePrice(d))}
                  onChange={(e) => update(d.key, { price: e.target.value })}
                  className="input h-8 w-28 px-2 py-0 text-xs"
                />
              </label>
              <span className="pb-1.5 text-xs text-muted-foreground">
                Subtotal <b className="text-foreground">{formatPrice(unitPrice(d) * d.quantity)}</b>
                {!d.bundle && d.price.trim() === "" && " · precio de tienda"}
              </span>
              <button
                type="button"
                onClick={() => remove(d.key)}
                className="ml-auto pb-1.5 text-xs font-medium text-danger hover:underline"
              >
                🗑 Quitar
              </button>
            </div>
          </li>
        ))}
      </ul>

      <button type="button" onClick={add} className="btn-outline self-start px-3 py-1.5 text-sm">
        + Agregar producto
      </button>

      <label className="flex flex-col gap-1 text-xs">
        Motivo del cambio (opcional, queda en el historial)
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="input h-9 text-sm" placeholder="Ej. el cliente cambió de color por WhatsApp" />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <p className="text-sm">
          Total{" "}
          {Math.abs(total - originalTotal) > 0.001 && (
            <span className="mr-1 text-xs text-muted-foreground line-through">{formatPrice(originalTotal)}</span>
          )}
          <b>{formatPrice(total)}</b>
        </p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onDone(undefined)} className="px-2 text-sm text-muted-foreground hover:text-foreground">
            Cancelar
          </button>
          <button type="button" onClick={save} disabled={pending || drafts.length === 0} className="btn-primary px-4 py-1.5 text-sm disabled:opacity-60">
            {pending ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      </div>
      {drafts.length === 0 && <p className="text-xs text-danger">El pedido debe tener al menos un producto. Si ya no va, cancélalo.</p>}
      <FormMessage state={error} />
    </div>
  );
}

function BundleDraft({
  d,
  filaments,
  findVariant,
  onColors,
}: {
  d: Draft;
  filaments: FilamentLookup;
  findVariant: (slug: string, id: string) => EditVariant | undefined;
  onColors: (pieceKey: string, colors: Record<string, string>) => void;
}) {
  const { name, variantName, pieces } = d.bundle!;
  return (
    <div>
      <p>
        <b>{name}</b>
        {variantName && <span className="text-muted-foreground"> · {variantName}</span>}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Colores de cada pieza (por unidad del pack{d.quantity > 1 ? `, se repiten en las ${d.quantity} unidades` : ""}).
      </p>
      <ul className="mt-2 flex flex-col gap-2 rounded-lg bg-muted p-2.5">
        {pieces.map((p) => {
          const parts = (findVariant(p.productSlug, p.variantId)?.parts ?? []).filter((part) => part.palette.length > 0);
          return (
            <li key={p.key} className="flex flex-col gap-1.5 text-xs sm:flex-row sm:flex-wrap sm:items-end">
              <span className="font-medium sm:w-44 sm:pb-2">{p.name}</span>
              {parts.length ? (
                parts.map((part) => (
                  <ColorSelect
                    key={part.id}
                    label={part.label}
                    value={p.colors[part.id] ?? part.defaultColor}
                    options={[part.defaultColor, ...part.palette.filter((c) => c !== part.defaultColor)]}
                    original={part.defaultColor}
                    filaments={filaments}
                    onChange={(c) => onColors(p.key, { ...p.colors, [part.id]: c })}
                  />
                ))
              ) : (
                <span className="text-muted-foreground sm:pb-2">Colores fijos</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function LineDraft({
  d,
  catalog,
  filaments,
  variant,
  onProduct,
  onVariant,
  onColors,
  onLabel,
}: {
  d: Draft;
  catalog: EditProduct[];
  filaments: FilamentLookup;
  variant?: EditVariant;
  onProduct: (slug: string) => void;
  onVariant: (id: string) => void;
  onColors: (colors: Record<string, string>) => void;
  onLabel: (label?: LabelValue) => void;
}) {
  const product = catalog.find((p) => p.slug === d.productSlug);
  const editableParts = (variant?.parts ?? []).filter((p) => p.palette.length > 0);
  const labelOpt = variant?.label;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs">
          Producto
          <select value={d.productSlug} onChange={(e) => onProduct(e.target.value)} className="input h-9 py-0 text-sm">
            {!product && <option value={d.productSlug}>{d.productSlug} (no encontrado)</option>}
            {catalog.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name}
                {!p.available ? " (bloqueado)" : !p.published ? " (borrador)" : ""}
              </option>
            ))}
          </select>
        </label>
        {product && product.variants.length > 1 && (
          <label className="flex min-w-0 flex-col gap-1 text-xs sm:w-56">
            Variante
            <select value={d.variantId} onChange={(e) => onVariant(e.target.value)} className="input h-9 py-0 text-sm">
              {product.variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} · {formatPrice(v.price)}
                  {!v.available ? " (no disponible)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {variant && !variant.available && (
        <p className="text-xs text-danger">Esta opción está bloqueada en la tienda: se puede agregar igual, pero revisa que se pueda fabricar.</p>
      )}

      {editableParts.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {editableParts.map((part) => (
            <ColorSelect
              key={part.id}
              label={part.label}
              value={d.colors[part.id] ?? part.defaultColor}
              options={[part.defaultColor, ...part.palette.filter((c) => c !== part.defaultColor)]}
              original={part.defaultColor}
              filaments={filaments}
              onChange={(c) => onColors({ ...d.colors, [part.id]: c })}
            />
          ))}
        </div>
      )}

      {labelOpt && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg bg-muted p-2">
          {labelOpt.kind === "name" ? (
            <label className="flex flex-col gap-1 text-xs">
              ✏️ Nombre
              <input
                value={d.label?.text ?? ""}
                maxLength={labelOpt.maxLength}
                onChange={(e) => onLabel({ kind: "name", text: e.target.value, plateColor: labelOpt.plateColor, textColor: labelOpt.textColor })}
                className="input h-8 w-48 px-2 py-0 text-xs"
              />
            </label>
          ) : (
            <>
              <label className="flex items-center gap-1.5 pb-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={!!d.label}
                  onChange={(e) =>
                    onLabel(e.target.checked ? { text: "", plateColor: labelOpt.plateColor, textColor: labelOpt.textColor } : undefined)
                  }
                />
                🏷️ {labelOpt.name} (+{formatPrice(labelOpt.price)})
              </label>
              {d.label && (
                <>
                  <label className="flex flex-col gap-1 text-xs">
                    Texto
                    <input
                      value={d.label.text}
                      maxLength={labelOpt.maxLength}
                      onChange={(e) => onLabel({ ...d.label!, text: e.target.value })}
                      className="input h-8 w-44 px-2 py-0 text-xs"
                    />
                  </label>
                  <ColorSelect
                    label="Color etiqueta"
                    value={d.label.plateColor}
                    options={labelOpt.palette ?? []}
                    filaments={filaments}
                    onChange={(c) => onLabel({ ...d.label!, plateColor: c })}
                  />
                  <ColorSelect
                    label="Color texto"
                    value={d.label.textColor}
                    options={labelOpt.palette ?? []}
                    filaments={filaments}
                    onChange={(c) => onLabel({ ...d.label!, textColor: c })}
                  />
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ColorSelect({
  label,
  value,
  options,
  original,
  filaments,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  original?: string;
  filaments: FilamentLookup;
  onChange: (id: string) => void;
}) {
  const list = options.includes(value) ? options : [value, ...options];
  return (
    <label className="flex flex-col gap-1 text-xs">
      {label}
      <span className="flex items-center gap-1.5">
        <span
          className="inline-block h-4 w-4 shrink-0 rounded-full border border-black/10"
          style={{ backgroundColor: filaments[value]?.hex ?? "#ccc" }}
        />
        <select value={value} onChange={(e) => onChange(e.target.value)} className="input h-8 py-0 text-xs">
          {list.map((id) => (
            <option key={id} value={id}>
              {filaments[id]?.name ?? id}
              {id === original ? " (original)" : ""}
            </option>
          ))}
        </select>
      </span>
    </label>
  );
}
