import Link from "next/link";
import { ProductImage } from "@/components/product-image";
import { formatPrice } from "@/lib/format";
import { getPriceRange } from "@/lib/product-utils";
import type { NavCategory, Product } from "@/lib/types";

/** Packs de una categoría: los prearmados primero y el "arma tu pack" al final */
export function seasonPacks(products: Product[]) {
  const packs = products.filter((p) => p.bundle);
  return [...packs.filter((p) => p.bundle!.preset), ...packs.filter((p) => !p.bundle!.preset)];
}

/**
 * Banner para una categoría en temporada (ej. Navidad de octubre a diciembre).
 * Los packs van dentro del banner como opciones para elegir (no en la lista de productos).
 */
export function SeasonBanner({ category, packs = [] }: { category: NavCategory; packs?: Product[] }) {
  return (
    <div className="relative overflow-hidden rounded-brand bg-highlight p-5 text-highlight-foreground sm:p-8">
      <div className="pointer-events-none absolute -right-6 -top-8 select-none text-[9rem] leading-none opacity-20 sm:text-[12rem]">
        {category.icon}
      </div>
      {/* En pantallas chicas el botón baja debajo del texto; en grandes, todo en una línea */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="relative min-w-0 md:flex-1">
          <p className="text-xs font-bold uppercase tracking-widest opacity-90">{category.season?.label ?? "Temporada"}</p>
          <h2 className="mt-2 text-3xl font-extrabold sm:text-4xl">{category.name}</h2>
          <p className="mt-2 opacity-90">{category.description}</p>
        </div>
        <Link
          href={`/categoria/${category.slug}`}
          className="btn relative shrink-0 self-start border md:self-auto border-highlight-foreground/60 px-5 py-2 text-sm hover:bg-highlight-foreground/10"
        >
          Ver todo {category.name}
        </Link>
      </div>

      {packs.length > 0 && (
        <>
          <p className="relative mt-6 text-sm font-semibold">Elige tu pack</p>
          <div className="relative -mx-5 mt-2 flex snap-x gap-3 overflow-x-auto px-5 pb-1 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] sm:overflow-visible sm:px-0">
            {packs.map((p) => {
              const builder = !p.bundle!.preset;
              const { min, max } = getPriceRange(p);
              return (
                <Link
                  key={p.id}
                  href={`/producto/${p.slug}`}
                  className={`group flex w-40 shrink-0 snap-start flex-col overflow-hidden rounded-xl bg-surface text-foreground shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg sm:w-auto ${
                    builder ? "ring-2 ring-highlight-foreground/70" : ""
                  }`}
                >
                  <ProductImage image={p.images[0]} sizes="(min-width: 640px) 20vw, 160px" className="transition duration-300 group-hover:scale-[1.03]" />
                  <div className="flex flex-1 flex-col gap-0.5 p-3">
                    <span className="text-sm font-semibold leading-snug group-hover:text-primary">{p.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {min !== max ? "Desde " : ""}
                      {formatPrice(min)}
                    </span>
                    {builder && <span className="mt-1 text-xs font-semibold text-primary">Elige tus piezas →</span>}
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
