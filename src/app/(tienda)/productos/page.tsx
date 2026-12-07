import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductGrid } from "@/components/product-card";
import { SeasonBanner, seasonPacks } from "@/components/season-banner";
import { getCategories, getNavCategories, getProducts } from "@/lib/catalog";
import { CatalogView } from "./catalog-view";

export const metadata: Metadata = {
  title: "Todos los productos",
};

export default async function ProductsPage() {
  const [products, categories, nav] = await Promise.all([getProducts(), getCategories(), getNavCategories()]);
  // Packs de temporada: van en el banner, no en la lista (salvo al buscar)
  const seasons = nav
    .filter((c) => c.highlighted)
    .map((category) => {
      const packs = seasonPacks(products.filter((p) => p.categorySlugs.includes(category.slug)));
      return { slug: category.slug, packSlugs: packs.map((p) => p.slug), banner: <SeasonBanner category={category} packs={packs} /> };
    })
    .filter((s) => s.packSlugs.length);
  const packSlugs = new Set(seasons.flatMap((s) => s.packSlugs));

  return (
    <div className="container-page py-6 sm:py-10">
      <Suspense
        fallback={
          <>
            <h1 className="text-3xl font-semibold tracking-tight">Todos los productos</h1>
            <div className="mt-8">
              <ProductGrid products={products.filter((p) => !packSlugs.has(p.slug))} />
            </div>
          </>
        }
      >
        <CatalogView products={products} categories={categories} seasons={seasons} />
      </Suspense>
    </div>
  );
}
