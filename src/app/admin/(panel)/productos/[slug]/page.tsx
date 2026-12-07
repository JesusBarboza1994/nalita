import Link from "next/link";
import { notFound } from "next/navigation";
import { formatPrice } from "@/lib/format";
import { getFilamentDocs, getProductDoc } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { availableStock } from "@/lib/db/catalog-map";
import { setVariantActive } from "../../../actions";
import { Card, PageTitle } from "../../../_components/ui";
import { Toggle } from "../../../_components/toggle";
import { BlockedFilamentsForm } from "./blocked-filaments-form";
import { ImageManager, type ImageGroup } from "./image-manager";
import { PriceForm } from "./price-form";

export default async function ProductAdminPage({ params }: PageProps<"/admin/productos/[slug]">) {
  await requireAdmin();
  const { slug } = await params;
  const [product, filaments] = await Promise.all([getProductDoc(slug), getFilamentDocs()]);
  if (!product) notFound();

  // Colores que usa el producto por defecto en partes que el cliente no puede cambiar
  const models = [product.model3d, ...product.variants.map((v) => v.model3d)].filter((m) => !!m);
  const fixedColors = new Set(models.flatMap((m) => m.parts.filter((p) => !p.editable).map((p) => p.defaultColor)));

  // Fotos: las del producto y, si tiene variantes reales, las de cada una
  const hasVariants = !product.bundle && !(product.variants.length === 1 && product.variants[0].id === "default");
  const pics = (list?: { url: string; alt: string }[]) => (list ?? []).map(({ url, alt }) => ({ url, alt }));
  const imageGroups: ImageGroup[] = [
    { id: "product", label: "Producto", images: pics(product.images) },
    ...(hasVariants ? product.variants.map((v) => ({ id: v.id, label: v.name || v.id, images: pics(v.images) })) : []),
  ];

  return (
    <>
      <Link href="/admin/productos" className="text-sm text-muted-foreground hover:text-foreground">← Productos</Link>
      <PageTitle title={product.name} subtitle={`/${product.slug} · ${product.categorySlugs.join(", ")}`}>
        <div className="flex gap-2">
          <Toggle slug={product.slug} field="published" value={product.published} on="Publicado" off="Borrador" onAction="Publicar" offAction="Pasar a borrador" />
          <Toggle slug={product.slug} field="active" value={product.active} on="Activo" off="Bloqueado" onAction="Desbloquear" offAction="Bloquear" />
        </div>
      </PageTitle>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4 lg:col-span-2">
          <h2 className="font-bold">Fotos</h2>
          <ImageManager slug={product.slug} groups={imageGroups} />
        </Card>

        <Card className="p-4">
          <h2 className="font-bold">Precios</h2>
          <PriceForm
            slug={product.slug}
            price={product.price}
            compareAtPrice={product.compareAtPrice}
            variants={product.bundle || (product.variants.length === 1 && product.variants[0].id === "default") ? [] : product.variants.map((v) => ({ id: v.id, name: v.name, price: v.price }))}
            sizes={product.bundle?.sizes.map((s) => ({ id: s.id, name: s.name, price: s.price })) ?? []}
          />
        </Card>

        <Card className="p-4">
          <h2 className="font-bold">Variantes</h2>
          {product.bundle ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Es un pack: no tiene stock propio. Se descuentan las piezas que lo componen. Para bloquearlo usa el botón de arriba.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {product.variants.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div>
                    <p className="font-medium">{v.name || "Única"}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono">{v.sku}</span> · {formatPrice(v.price ?? product.price)} · almacén {v.stock.onHand}, disponible{" "}
                      {availableStock(v.stock)}
                    </p>
                  </div>
                  <form action={setVariantActive}>
                    <input type="hidden" name="slug" value={product.slug} />
                    <input type="hidden" name="variantId" value={v.id} />
                    <input type="hidden" name="active" value={v.active ? "0" : "1"} />
                    <button className={`rounded-full px-2.5 py-1 text-xs font-semibold ${v.active ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
                      {v.active ? "Activa" : "Bloqueada"}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="font-bold">Colores de este producto</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Marca los colores con los que <b>no</b> se fabrica este producto. Los filamentos desactivados en
            <Link href="/admin/filamentos" className="text-primary hover:underline"> Filamentos</Link> ya no se ofrecen en ningún producto.
          </p>
          <BlockedFilamentsForm
            slug={product.slug}
            blocked={product.blockedFilaments}
            filaments={filaments.map((f) => ({ id: f._id, name: f.name, hex: f.hex, active: f.active, fixed: fixedColors.has(f._id) }))}
          />
          {fixedColors.size > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              ⚠️ Los colores marcados como <b>fijo</b> los usa una parte que el cliente no puede cambiar (ej. los ojos). Si
              los bloqueas, la pieza solo se vende mientras quede stock.
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
