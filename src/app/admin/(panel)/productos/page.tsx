import Link from "next/link";
import { formatPrice } from "@/lib/format";
import { getProductDocs } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { Card, PageTitle } from "../../_components/ui";
import { Toggle } from "../../_components/toggle";

export const metadata = { title: "Productos" };

export default async function ProductsPage() {
  await requireAdmin();
  const products = await getProductDocs();
  return (
    <>
      <PageTitle title="Productos" subtitle="Publica productos, edita precios (entra al producto) y bloquea productos, variantes o colores. Un producto bloqueado se ve en la tienda pero no se puede comprar." />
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
            {products.map((p) => {
              const blockedVariants = p.variants.filter((v) => !v.active).length;
              return (
                <tr key={p.slug} className="align-top">
                  <td className="px-4 py-3">
                    <Link href={`/admin/productos/${p.slug}`} className="font-semibold hover:text-primary">
                      {p.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {p.bundle ? "Pack" : p.variants.length > 1 || p.variants[0]?.id !== "default" ? `${p.variants.length} variantes` : "Sin variantes"}
                      {blockedVariants > 0 && <span className="text-danger"> · {blockedVariants} bloqueada(s)</span>}
                    </p>
                  </td>
                  <td className="px-3 py-3 text-xs text-muted-foreground">{p.categorySlugs.join(", ")}</td>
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
              );
            })}
          </tbody>
        </table>
      </Card>
    </>
  );
}
