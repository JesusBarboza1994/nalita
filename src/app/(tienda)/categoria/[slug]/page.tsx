import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductGrid } from "@/components/product-card";
import { SeasonBanner, seasonPacks } from "@/components/season-banner";
import { getCategories, getCategoryBySlug, getNavCategories, getProductsByCategory } from "@/lib/catalog";

export async function generateStaticParams() {
  const categories = await getCategories();
  return categories.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/categoria/[slug]">): Promise<Metadata> {
  const category = await getCategoryBySlug((await params).slug);
  return category ? { title: category.name, description: category.description } : {};
}

export default async function CategoryPage({ params }: PageProps<"/categoria/[slug]">) {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) notFound();
  const products = await getProductsByCategory(slug);
  const navCategory = (await getNavCategories()).find((c) => c.slug === slug);
  // En temporada, los packs van como opciones dentro del banner y no en la lista
  const packs = navCategory?.highlighted ? seasonPacks(products) : [];
  const listed = packs.length ? products.filter((p) => !p.bundle) : products;

  return (
    <div className="container-page py-6 sm:py-10">
      <nav className="text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">Inicio</Link> /{" "}
        <Link href="/productos" className="hover:text-foreground">Todos los productos</Link> / {category.name}
      </nav>
      <div className="mt-4">
        <h1 className="text-3xl font-semibold tracking-tight">{category.name}</h1>
        {!packs.length && <p className="mt-1 max-w-prose text-muted-foreground">{category.description}</p>}
      </div>
      {navCategory?.highlighted && packs.length > 0 && (
        <div className="mt-6">
          <SeasonBanner category={navCategory} packs={packs} />
        </div>
      )}
      <div className="mt-10">
        {packs.length > 0 && <h2 className="mb-5 text-xl font-semibold">Piezas sueltas y más</h2>}
        {listed.length > 0 ? (
          <ProductGrid products={listed} />
        ) : (
          <p className="text-muted-foreground">Pronto vamos a sumar productos a esta categoría.</p>
        )}
      </div>
    </div>
  );
}
