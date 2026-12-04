import Link from "next/link";
import { getInventory } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { setVariantActive } from "../../actions";
import { Card, PageTitle } from "../../_components/ui";
import { StockForm } from "./stock-form";

export const metadata = { title: "Inventario" };

export default async function InventoryPage() {
  await requireAdmin();
  const rows = await getInventory();
  const totals = rows.reduce(
    (t, r) => ({ onHand: t.onHand + r.onHand, reserved: t.reserved + r.reserved, toProduce: t.toProduce + r.toProduce }),
    { onHand: 0, reserved: 0, toProduce: 0 },
  );
  const low = rows.filter((r) => r.lowStockAt !== undefined && r.available <= r.lowStockAt);

  return (
    <>
      <PageTitle
        title="Inventario"
        subtitle="Stock físico por variante. Disponible = en almacén − reservado por pedidos. A producir = piezas de pedidos que aún no se imprimieron."
      />

      <div className="mb-4 grid grid-cols-3 gap-3">
        {[
          { label: "En almacén", value: totals.onHand },
          { label: "Reservado", value: totals.reserved },
          { label: "A producir", value: totals.toProduce, accent: true },
        ].map((s) => (
          <Card key={s.label} className="p-3 sm:p-4">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className={`text-2xl font-bold ${s.accent ? "text-primary" : ""}`}>{s.value}</p>
          </Card>
        ))}
      </div>

      {low.length > 0 && (
        <Card className="mb-4 border-accent bg-accent/10 p-3 text-sm">
          ⚠️ Stock bajo: {low.map((r) => `${r.productName}${r.variantName ? ` (${r.variantName})` : ""}: ${r.available}`).join(" · ")}
        </Card>
      )}

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Producto</th>
              <th className="px-3 py-3 text-right">Almacén</th>
              <th className="px-3 py-3 text-right">Reservado</th>
              <th className="px-3 py-3 text-right">Disponible</th>
              <th className="px-3 py-3 text-right">A producir</th>
              <th className="px-4 py-3">Movimiento</th>
              <th className="px-3 py-3">Venta</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => {
              const isLow = r.lowStockAt !== undefined && r.available <= r.lowStockAt;
              return (
                <tr key={`${r.productSlug}|${r.variantId}`} className={`align-top ${!r.variantActive || !r.productActive ? "opacity-60" : ""}`}>
                  <td className="px-4 py-3">
                    <Link href={`/admin/productos/${r.productSlug}`} className="font-semibold hover:text-primary">
                      {r.productName}
                    </Link>
                    {r.variantName && <span className="text-muted-foreground"> · {r.variantName}</span>}
                    <p className="font-mono text-xs text-muted-foreground">{r.sku}</p>
                    {!r.published && <p className="text-xs text-muted-foreground">Borrador</p>}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold">{r.onHand}</td>
                  <td className="px-3 py-3 text-right text-muted-foreground">{r.reserved}</td>
                  <td className={`px-3 py-3 text-right font-bold ${isLow ? "text-danger" : ""}`}>{r.available}</td>
                  <td className={`px-3 py-3 text-right font-bold ${r.toProduce ? "text-primary" : "text-muted-foreground"}`}>{r.toProduce}</td>
                  <td className="px-4 py-3">
                    <StockForm slug={r.productSlug} variantId={r.variantId} onHand={r.onHand} lowStockAt={r.lowStockAt} />
                  </td>
                  <td className="px-3 py-3">
                    {!r.productActive ? (
                      <span className="text-xs text-danger">Producto bloqueado</span>
                    ) : (
                      <form action={setVariantActive}>
                        <input type="hidden" name="slug" value={r.productSlug} />
                        <input type="hidden" name="variantId" value={r.variantId} />
                        <input type="hidden" name="active" value={r.variantActive ? "0" : "1"} />
                        <button className={`rounded-full px-2.5 py-1 text-xs font-semibold ${r.variantActive ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
                          {r.variantActive ? "Activa" : "Bloqueada"}
                        </button>
                      </form>
                    )}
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
