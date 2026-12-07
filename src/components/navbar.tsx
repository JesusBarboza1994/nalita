import Link from "next/link";
import { Suspense } from "react";
import { siteConfig } from "@/config/site";
import { getNavCategories } from "@/lib/catalog";
import { CartButton } from "@/components/cart-button";
import { CategoryLinks, StaticCategoryLinks } from "@/components/category-links";
import { SearchBox } from "@/components/search-box";

export async function Navbar() {
  const categories = await getNavCategories();
  const season = categories.find((c) => c.highlighted);
  const links = [
    { href: "/productos", label: "Todo" },
    ...categories.map((c) => ({ href: `/categoria/${c.slug}`, label: c.name, highlighted: c.highlighted })),
  ];

  return (
    <>
      {/* Aviso: en temporada (ej. Navidad) va en el color de la temporada */}
      <div className={`px-4 py-2 text-center text-[13px] ${season ? "bg-highlight text-highlight-foreground" : "bg-primary text-primary-foreground"}`}>
        {season ? (
          <Link href={`/categoria/${season.slug}`} className="hover:underline">
            Pedidos de {season.name}: haz tu pedido con anticipación
          </Link>
        ) : (
          "Hecho a pedido y en tus colores · Coordinamos la entrega por WhatsApp"
        )}
      </div>
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur">
        <div className="container-page flex h-14 items-center gap-3 sm:h-16 sm:gap-8">
          <Link href="/" className="shrink-0 text-xl font-bold tracking-tight">
            {siteConfig.name}
          </Link>
          <SearchBox className="flex min-w-0 flex-1 sm:max-w-sm" />
          <div className="ml-auto">
            <CartButton />
          </div>
        </div>
        <nav aria-label="Categorías" className="border-t border-border">
          <div className="container-page">
            <Suspense fallback={<StaticCategoryLinks links={links} />}>
              <CategoryLinks links={links} />
            </Suspense>
          </div>
        </nav>
      </header>
    </>
  );
}
