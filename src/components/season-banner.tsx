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
 * Bloque de una categoría en temporada (ej. Navidad de octubre a diciembre): una foto
 * y la lista de packs con sus precios, como en una tienda física.
 */
export function SeasonBanner({ category, packs = [] }: { category: NavCategory; packs?: Product[] }) {
  const photo = packs.find((p) => p.bundle?.preset)?.images[0] ?? packs[0]?.images[0];

  return (
    <div className="grid overflow-hidden rounded-brand bg-accent/45 md:grid-cols-[1.1fr_1fr]">
      {photo && (
        <div className="relative min-h-64 md:min-h-full">
          <ProductImage image={photo} sizes="(min-width: 768px) 50vw, 100vw" className="h-full md:absolute md:inset-0 md:aspect-auto" />
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-3 p-5 sm:p-8">
        <p className="text-[13px] font-medium text-highlight">{category.season?.label ?? "Temporada"}</p>
        <h2 className="text-2xl font-semibold tracking-tight text-balance">
          {packs.length ? `Packs de ${category.name}` : category.name}
        </h2>
        <p className="max-w-prose text-muted-foreground">{category.description}</p>

        {packs.length > 0 && (
          <ul className="mt-1 border-t border-foreground/10">
            {packs.map((p) => {
              const builder = !p.bundle!.preset;
              const { min, max } = getPriceRange(p);
              return (
                <li key={p.id} className="border-b border-foreground/10">
                  <Link href={`/producto/${p.slug}`} className="group flex items-baseline justify-between gap-4 py-3">
                    <span className="min-w-0">
                      <span className="font-medium underline-offset-4 group-hover:underline">{p.name}</span>
                      <span className="block text-[13px] text-muted-foreground">
                        {builder ? "Eliges la bandeja y las piezas" : p.shortDescription}
                      </span>
                    </span>
                    <span className="shrink-0 text-muted-foreground">
                      {min !== max ? "desde " : ""}
                      {formatPrice(min)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        <Link href={`/categoria/${category.slug}`} className="mt-1 self-start font-medium underline underline-offset-4 hover:text-primary">
          Ver todo {category.name}
        </Link>
      </div>
    </div>
  );
}
