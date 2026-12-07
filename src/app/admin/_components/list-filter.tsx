"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * Filtro de listas del admin: buscador por nombre + selector múltiple de categorías.
 * Filtra en el navegador (sin recargar): `ListFilter` envuelve la página,
 * `FilterBar` dibuja los controles y cada fila se envuelve en `FilterItem`.
 */

interface Filter {
  query: string;
  categories: string[];
}

const FilterContext = createContext<{
  filter: Filter;
  setFilter: (f: Filter) => void;
  visible: (name: string, categorySlugs: string[]) => boolean;
} | null>(null);

/** Minúsculas y sin tildes, para que "muneco" encuentre "Muñeco" */
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export function ListFilter({ children }: { children: ReactNode }) {
  const [filter, setFilter] = useState<Filter>({ query: "", categories: [] });
  const value = useMemo(() => {
    const words = normalize(filter.query).split(/\s+/).filter(Boolean);
    const visible = (name: string, categorySlugs: string[]) => {
      const text = normalize(name);
      return (
        words.every((w) => text.includes(w)) &&
        (filter.categories.length === 0 || filter.categories.some((c) => categorySlugs.includes(c)))
      );
    };
    return { filter, setFilter, visible };
  }, [filter]);
  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
}

function useFilter() {
  const ctx = useContext(FilterContext);
  if (!ctx) throw new Error("FilterBar / FilterItem deben ir dentro de <ListFilter>");
  return ctx;
}

export function FilterBar({
  categories,
  placeholder = "Buscar por nombre…",
  total,
  items,
}: {
  categories: { slug: string; name: string }[];
  placeholder?: string;
  /** Para el contador "x de y" */
  total: number;
  /** Nombre y categorías de cada fila, para contar las visibles */
  items: { name: string; categorySlugs: string[] }[];
}) {
  const { filter, setFilter, visible } = useFilter();
  const shown = items.filter((i) => visible(i.name, i.categorySlugs)).length;
  const active = filter.query.trim() !== "" || filter.categories.length > 0;
  const toggle = (slug: string) =>
    setFilter({
      ...filter,
      categories: filter.categories.includes(slug) ? filter.categories.filter((c) => c !== slug) : [...filter.categories, slug],
    });

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-brand border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={filter.query}
          onChange={(e) => setFilter({ ...filter, query: e.target.value })}
          placeholder={placeholder}
          aria-label="Buscar por nombre"
          className="input h-9 min-w-0 flex-1 basis-56 px-3 py-0 text-sm"
        />
        <span className="text-xs text-muted-foreground">
          {active ? `${shown} de ${total}` : `${total} en total`}
        </span>
        {active && (
          <button
            type="button"
            onClick={() => setFilter({ query: "", categories: [] })}
            className="text-xs font-medium text-primary hover:underline"
          >
            Limpiar filtros
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categorías">
        {categories.map((c) => {
          const on = filter.categories.includes(c.slug);
          return (
            <button
              key={c.slug}
              type="button"
              onClick={() => toggle(c.slug)}
              aria-pressed={on}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              {on && "✓ "}
              {c.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Muestra sus hijos sólo si la fila pasa el filtro */
export function FilterItem({ name, categorySlugs, children }: { name: string; categorySlugs: string[]; children: ReactNode }) {
  const { visible } = useFilter();
  return visible(name, categorySlugs) ? children : null;
}

/** Mensaje cuando el filtro no deja ninguna fila */
export function FilterEmpty({ items, children }: { items: { name: string; categorySlugs: string[] }[]; children: ReactNode }) {
  const { visible } = useFilter();
  return items.some((i) => visible(i.name, i.categorySlugs)) ? null : children;
}
