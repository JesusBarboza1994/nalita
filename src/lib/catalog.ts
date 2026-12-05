/**
 * Capa de acceso a datos del catálogo (lee de MongoDB).
 *
 * Todo sale de `loadCatalog()`, que se cachea con la etiqueta CATALOG_TAG.
 * Las acciones del admin y los pedidos llaman a updateTag/revalidateTag(CATALOG_TAG)
 * para que la tienda vea los cambios (bloqueos, stock, filamentos).
 */
import { cacheLife, cacheTag } from "next/cache";
import { siteConfig } from "@/config/site";
import type { Filament } from "@/config/filaments";
import { resolveBundle } from "@/lib/bundle";
import { toCategory, toFilament, toProduct } from "@/lib/db/catalog-map";
import { collections } from "@/lib/db/mongo";
import { currentMonth, isInSeason } from "@/lib/season";
import type { Category, NavCategory, Product, ResolvedBundle } from "@/lib/types";

export const CATALOG_TAG = "catalog";

async function loadCatalog(): Promise<{ categories: Category[]; products: Product[]; filaments: Filament[] }> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const db = await collections();
  const [categoryDocs, productDocs, filamentDocs] = await Promise.all([
    db.categories.find().sort({ order: 1 }).toArray(),
    db.products.find({ published: true }).toArray(),
    db.filaments.find().sort({ order: 1 }).toArray(),
  ]);
  return {
    categories: categoryDocs.map(toCategory),
    products: productDocs.map((p) => toProduct(p, filamentDocs)),
    filaments: filamentDocs.map(toFilament),
  };
}

const published = async () => (await loadCatalog()).products;

/** Todos los filamentos (activos e inactivos), para registrar en el layout */
export async function getFilaments(): Promise<Filament[]> {
  "use cache";
  return (await loadCatalog()).filaments;
}

export async function getCategories(): Promise<Category[]> {
  "use cache";
  return (await loadCatalog()).categories;
}

/**
 * Categorías con su estado de temporada. Las que están en temporada se marcan
 * como destacadas y van primero. Se recalcula cada pocas horas.
 */
export async function getNavCategories(): Promise<NavCategory[]> {
  "use cache";
  cacheLife("hours");
  const month = currentMonth(siteConfig.timeZone);
  const { products } = await loadCatalog();
  // Sólo categorías con productos publicados
  return (await getCategories())
    .filter((c) => products.some((p) => p.categorySlugs.includes(c.slug)))
    .map((c) => ({ ...c, highlighted: isInSeason(c.season, month) }))
    .sort((a, b) => Number(b.highlighted) - Number(a.highlighted));
}

export async function getCategoryBySlug(slug: string): Promise<Category | undefined> {
  "use cache";
  return (await getCategories()).find((c) => c.slug === slug);
}

export async function getProducts(): Promise<Product[]> {
  "use cache";
  return [...(await published())].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getProductBySlug(slug: string): Promise<Product | undefined> {
  "use cache";
  return (await published()).find((p) => p.slug === slug);
}

/** En cada categoría, los packs se muestran primero */
export async function getProductsByCategory(slug: string): Promise<Product[]> {
  "use cache";
  return (await getProducts())
    .filter((p) => p.categorySlugs.includes(slug))
    .sort((a, b) => Number(!!b.bundle) - Number(!!a.bundle));
}

export async function getFeaturedProducts(): Promise<Product[]> {
  "use cache";
  return (await getProducts()).filter((p) => p.featured);
}

export async function getRelatedProducts(product: Product, limit = 4): Promise<Product[]> {
  "use cache";
  return (await getProducts())
    .filter((p) => p.id !== product.id && p.categorySlugs.some((c) => product.categorySlugs.includes(c)))
    .slice(0, limit);
}

/** Datos del pack resueltos contra el catálogo (nombres, precios, fotos) */
export async function getBundle(product: Product): Promise<ResolvedBundle | undefined> {
  "use cache";
  return resolveBundle(product, await getProducts());
}

/** Packs que incluyen este producto (como unidad elegible o como base) */
export async function getBundlesContaining(slug: string): Promise<Product[]> {
  "use cache";
  return (await getProducts()).filter(
    (p) =>
      p.bundle &&
      (p.bundle.items.some((i) => i.productSlug === slug) || p.bundle.sizes.some((s) => s.base?.productSlug === slug)),
  );
}
