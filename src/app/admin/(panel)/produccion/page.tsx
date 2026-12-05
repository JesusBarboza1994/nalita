import Link from "next/link";
import { getFilamentDocs, getPartLabels, getProductionQueue } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { STATUS_LABEL } from "@/lib/orders/status";
import { Card, ColorList, fmtDate, PageTitle, relativeDay, type FilamentLookup } from "../../_components/ui";

export const metadata = { title: "Producción" };

export default async function ProductionPage() {
  await requireAdmin();
  const [groups, filamentDocs, partLabels] = await Promise.all([getProductionQueue(), getFilamentDocs(), getPartLabels()]);
  const filaments: FilamentLookup = Object.fromEntries(filamentDocs.map((f) => [f._id, { name: f.name, hex: f.hex }]));
  const total = groups.reduce((n, g) => n + g.quantity, 0);

  return (
    <>
      <PageTitle
        title="Producción"
        subtitle="Piezas por imprimir de pedidos pendientes, confirmados y en producción, agrupadas por pieza y colores. Las más urgentes primero."
      >
        <span className="rounded-full bg-primary px-3 py-1 text-sm font-bold text-primary-foreground">{total} piezas</span>
      </PageTitle>

      {groups.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground">No hay nada por imprimir. 🎉</Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Pieza</th>
                <th className="px-4 py-3 text-right">Cantidad</th>
                <th className="px-4 py-3">Para</th>
                <th className="px-4 py-3">Pedidos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {groups.map((g) => {
                const due = relativeDay(g.dispatchBy);
                return (
                  <tr key={g.key} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{g.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">{g.sku}</p>
                      {g.colors ? (
                        <ColorList colors={g.colors} filaments={filaments} parts={partLabels[`${g.productSlug}|${g.variantId}`]} />
                      ) : (
                        <p className="text-xs text-muted-foreground">Colores originales</p>
                      )}
                      {g.label && (
                        <p className="mt-1 text-xs">
                          {g.label.kind === "name" ? "✏️ Nombre" : "🏷️ Etiqueta"} “<b>{g.label.text}</b>”
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-lg font-bold">{g.quantity}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {fmtDate(g.dispatchBy)}{" "}
                      <span className={`text-xs ${due.tone === "danger" ? "font-bold text-danger" : "text-muted-foreground"}`}>({due.text})</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {g.orders.map((o) => (
                          <Link
                            key={o.code}
                            href={`/admin/pedidos/${o.code}`}
                            title={STATUS_LABEL[o.status]}
                            className="rounded-full border border-border px-2 py-0.5 font-mono text-xs hover:border-primary hover:text-primary"
                          >
                            {o.code} ×{o.quantity}
                          </Link>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
