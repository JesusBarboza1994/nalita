import Link from "next/link";
import { siteConfig } from "@/config/site";
import { ProductImage } from "@/components/product-image";
import { ProductGrid } from "@/components/product-card";
import { SeasonBanner, seasonPacks } from "@/components/season-banner";
import { getFeaturedProducts, getNavCategories, getProducts, getProductsByCategory } from "@/lib/catalog";

const STEPS = [
  { title: "Haces tu pedido en la web", text: "Eliges el producto, los colores y la cantidad." },
  { title: "Te escribimos por WhatsApp", text: "Confirmamos tu pedido y te decimos cuándo estará listo." },
  { title: "Te lo llevamos", text: "Acordamos el día, la zona de entrega y el pago." },
];

export default async function HomePage() {
  const [categories, featured, all] = await Promise.all([getNavCategories(), getFeaturedProducts(), getProducts()]);

  // Categorías en temporada (ej. Navidad oct-dic): bloque con sus packs
  const seasonal = await Promise.all(
    categories
      .filter((c) => c.highlighted)
      .map(async (category) => ({ category, packs: seasonPacks(await getProductsByCategory(category.slug)) })),
  );
  const inSeasonBlock = new Set(seasonal.flatMap((s) => s.packs.map((p) => p.slug)));

  // Productos: primero los nuevos, después los destacados; sin los packs que ya están en el bloque
  const featuredSlugs = new Set(featured.map((p) => p.slug));
  const products = all
    .filter((p) => !inSeasonBlock.has(p.slug) && (p.isNew || featuredSlugs.has(p.slug)))
    .sort((a, b) => Number(!!b.isNew) - Number(!!a.isNew))
    .slice(0, 8);

  const photoProduct = all.find((p) => p.slug === siteConfig.homePhotoSlug) ?? featured[0];

  return (
    <>
      {/* Presentación */}
      <section className="border-b border-border">
        <div className="container-page grid items-center gap-8 py-8 md:grid-cols-2 md:gap-12 md:py-14">
          <div className="order-2 flex flex-col gap-4 md:order-1">
            <h1 className="max-w-[20ch] text-3xl font-semibold leading-tight tracking-tight text-balance sm:text-4xl">
              Hacemos piezas impresas en 3D, a pedido y en tus colores
            </h1>
            <p className="max-w-[46ch] text-base text-muted-foreground sm:text-lg">
              Figuras, lámparas, macetas y adornos. Imprimimos cada pedido cuando lo haces y te escribimos por WhatsApp
              para coordinar la entrega.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-5">
              <Link href="/productos" className="btn-primary px-6 py-3 text-[15px]">Ver productos</Link>
              <a href="#como-pedir" className="font-medium underline underline-offset-4 hover:text-primary">Cómo pedir</a>
            </div>
          </div>
          {photoProduct && (
            <Link href={`/producto/${photoProduct.slug}`} className="order-1 overflow-hidden rounded-brand md:order-2">
              <ProductImage image={photoProduct.images[0]} priority sizes="(min-width: 768px) 50vw, 100vw" />
            </Link>
          )}
        </div>
      </section>

      {seasonal.map(({ category, packs }) => (
        <section key={category.id} className="container-page mt-10 sm:mt-14">
          <SeasonBanner category={category} packs={packs} />
        </section>
      ))}

      {products.length > 0 && (
        <section className="container-page mt-12 sm:mt-16">
          <div className="mb-5 flex items-baseline justify-between gap-4">
            <h2 className="text-xl font-semibold sm:text-2xl">Nuevos en la tienda</h2>
            <Link href="/productos" className="text-sm font-medium underline underline-offset-4 hover:text-primary">Ver todo</Link>
          </div>
          <ProductGrid products={products} />
        </section>
      )}

      {/* Cómo pedir */}
      <section id="como-pedir" className="container-page mt-14 scroll-mt-32 sm:mt-20">
        <div className="grid gap-6 border-t border-border pt-8 sm:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.title}>
              <h3 className="font-semibold">{s.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
