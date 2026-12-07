import Link from "next/link";
import { formatPrice } from "@/lib/format";
import { getCategoryDocs, getProductDocs } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { Card, PageTitle } from "../../_components/ui";
import { Toggle } from "../../_components/toggle";
import { FilterBar, FilterEmpty, FilterItem, ListFilter } from "../../_components/list-filter";

export const metadata = { title: "Productos" };

export default async function ProductsPage() {
  await requireAdmin();
  const [products, categoryDocs] = await Promise.all([getProductDocs(), getCategoryDocs()]);
  const categories = categoryDocs.map((c) => ({ slug: c.slug, name: c.name }));
  const categoryName = Object.fromEntries(categories.map((c) => [c.slug, c.name]));
  // El buscador mira nombre y slug
  const items = products.map((p) => ({ name: `${p.name} ${p.slug}`, categorySlugs: p.categorySlugs }));
  return (
    <ListFilter>
      <PageTitle title="Productos" subtitle="Publica productos, edita precios (entra al producto) y bloquea productos, variantes o colores. Un producto bloqueado se ve en la tienda pero no se puede comprar." />
      <FilterBar categories={categories} total={products.length} items={items} placeholder="Buscar producto…" />
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Producto</th>
              <th className="px-3 py-3">Categorías</th>
              <th className="px-3 py-3 text-right">Precio</th>
              <th className="px-3 py-3">Colores bloqueados</th>
              <th className="px-3 py-3">En tienda</th>
              <th className="px-3 py-3">Venta</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {products.map((p, i) => {
              const blockedVariants = p.variants.filter((v) => !v.active).length;
              return (
                <FilterItem key={p.slug} name={items[i].name} categorySlugs={p.categorySlugs}>
                <tr className="align-top">
                  <td className="px-4 py-3">
                    <Link href={`/admin/productos/${p.slug}`} className="font-semibold hover:text-primary">
                      {p.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {p.bundle ? "Pack" : p.variants.length > 1 || p.variants[0]?.id !== "default" ? `${p.variants.length} variantes` : "Sin variantes"}
                      {blockedVariants > 0 && <span className="text-danger"> · {blockedVariants} bloqueada(s)</span>}
                    </p>
                  </td>
                  <td className="px-3 py-3 text-xs text-muted-foreground">{p.categorySlugs.map((c) => categoryName[c] ?? c).join(", ")}</td>
                  <td className="px-3 py-3 text-right">
                    {formatPrice(p.price)}
                    <Link href={`/admin/productos/${p.slug}`} className="block text-xs font-medium text-primary hover:underline">
                      Editar
                    </Link>
                  </td>
                  <td className="px-3 py-3 text-xs">{p.blockedFilaments.length ? p.blockedFilaments.join(", ") : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-3 py-3">
                    <Toggle slug={p.slug} field="published" value={p.published} on="Publicado" off="Borrador" onAction="Publicar" offAction="Pasar a borrador" />
                  </td>
                  <td className="px-3 py-3">
                    <Toggle slug={p.slug} field="active" value={p.active} on="Activo" off="Bloqueado" onAction="Desbloquear" offAction="Bloquear" />
                  </td>
                </tr>
                </FilterItem>
              );
            })}
          </tbody>
        </table>
        <FilterEmpty items={items}>
          <p className="p-8 text-center text-sm text-muted-foreground">Ningún producto coincide con el filtro.</p>
        </FilterEmpty>
      </Card>
    </ListFilter>
  );
}
