import Link from "next/link";
import { formatPrice } from "@/lib/format";
import { countOrdersByStatus, getOrders, unitsToProduce } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { STATUS_LABEL } from "@/lib/orders/status";
import { Card, fmtDate, fmtDateTime, PageTitle, relativeDay, StatusBadge } from "../_components/ui";
import { QuickStatus } from "./quick-status";

export const metadata = { title: "Pedidos" };

const TABS = [
  { id: "activos", label: "Por despachar" },
  { id: "despachados", label: "Despachados" },
  { id: "historial", label: "Entregados y cancelados" },
] as const;

/** Siguiente paso habitual de cada estado (botón rápido en la lista) */
const NEXT_STEP = {
  pendiente: "confirmado",
  confirmado: "en_produccion",
  en_produccion: "listo",
  listo: "despachado",
  despachado: "entregado",
} as const;

export default async function OrdersPage({ searchParams }: PageProps<"/admin">) {
  await requireAdmin();
  const ver = String((await searchParams).ver ?? "activos");
  const tab = TABS.find((t) => t.id === ver)?.id ?? "activos";
  const [orders, counts] = await Promise.all([getOrders(tab), countOrdersByStatus()]);
  const activeCount = (counts.pendiente ?? 0) + (counts.confirmado ?? 0) + (counts.en_produccion ?? 0) + (counts.listo ?? 0);

  return (
    <>
      <PageTitle
        title="Pedidos"
        subtitle={tab === "activos" ? "Ordenados por fecha límite de despacho: el primero es el que toca." : undefined}
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === "activos" ? "/admin" : `/admin?ver=${t.id}`}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${
              tab === t.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface hover:border-foreground/30"
            }`}
          >
            {t.label}
            {t.id === "activos" && activeCount > 0 && <span className="ml-1.5 opacity-80">{activeCount}</span>}
          </Link>
        ))}
      </div>

      {tab === "activos" && (
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          {(["pendiente", "confirmado", "en_produccion", "listo"] as const).map((s) => (
            <span key={s} className="rounded-full bg-surface px-2.5 py-1 text-muted-foreground">
              {STATUS_LABEL[s]}: <b className="text-foreground">{counts[s] ?? 0}</b>
            </span>
          ))}
        </div>
      )}

      {orders.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground">No hay pedidos en esta vista.</Card>
      ) : (
        <div className="flex flex-col gap-3">
          {orders.map((o, i) => {
            const produce = unitsToProduce(o);
            const due = relativeDay(o.dispatchBy);
            const next = NEXT_STEP[o.status as keyof typeof NEXT_STEP];
            return (
              <Card key={o.code} className={`p-4 ${tab === "activos" && i === 0 ? "border-primary ring-1 ring-primary/30" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/admin/pedidos/${o.code}`} className="font-mono text-base font-bold hover:text-primary">
                        {o.code}
                      </Link>
                      <StatusBadge status={o.status} label={STATUS_LABEL[o.status]} />
                      {tab === "activos" && i === 0 && (
                        <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">SIGUIENTE</span>
                      )}
                    </div>
                    <p className="mt-1 text-sm">
                      <b>{o.customer.name}</b> · {o.customer.phone} · {o.customer.city}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {o.items.map((l) => `${l.quantity}× ${l.name}${l.variantName ? ` (${l.variantName})` : ""}`).join(" · ")}
                    </p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-bold">{formatPrice(o.total)}</p>
                    <p className="text-xs text-muted-foreground">{o.payment.paid ? "Pagado" : "Contra entrega"}</p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {tab === "activos" ? (
                      <span>
                        Despachar: <b>{fmtDate(o.dispatchBy)}</b>{" "}
                        <span className={due.tone === "danger" ? "font-bold text-danger" : due.tone === "warn" ? "font-bold text-primary" : "text-muted-foreground"}>
                          ({due.text})
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Actualizado {fmtDateTime(o.updatedAt)}</span>
                    )}
                    {tab === "activos" &&
                      (produce > 0 ? (
                        <span className="font-medium text-primary">🖨️ {produce} por imprimir</span>
                      ) : (
                        <span className="font-medium text-success">✓ Todo en almacén</span>
                      ))}
                    <span className="text-muted-foreground">Creado {fmtDateTime(o.createdAt)}</span>
                  </div>
                  {next && <QuickStatus code={o.code} to={next} label={`Marcar ${STATUS_LABEL[next].toLowerCase()}`} />}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
