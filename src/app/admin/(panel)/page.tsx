import Link from "next/link";
import { formatPrice } from "@/lib/format";
import { countOrdersByStatus, getMoneyTotals, getOrders, summarize, unitsToProduce, type MoneySummary } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { ACTIVE_ORDER_STATUSES, ORDER_STATUSES, PAYMENT_STATUSES, type OrderStatus, type PaymentStatus } from "@/lib/db/schema";
import { PAYMENT_LABEL, paymentInfo } from "@/lib/orders/payment";
import { STATUS_LABEL } from "@/lib/orders/status";
import { Card, fmtDate, fmtDateTime, PageTitle, PaymentBadge, relativeDay, StatusBadge } from "../_components/ui";
import { QuickStatus } from "./quick-status";

export const metadata = { title: "Pedidos" };

/** Atajos de filtro por estado del pedido */
const PRESETS: { label: string; statuses: OrderStatus[] }[] = [
  { label: "Por despachar", statuses: ACTIVE_ORDER_STATUSES },
  { label: "Despachados", statuses: ["despachado"] },
  { label: "Entregados y cancelados", statuses: ["entregado", "cancelado"] },
  { label: "Todos", statuses: [] },
];

/** Siguiente paso habitual de cada estado (botón rápido en la lista) */
const NEXT_STEP = {
  pendiente: "confirmado",
  confirmado: "en_produccion",
  en_produccion: "listo",
  listo: "despachado",
  despachado: "entregado",
} as const;

/** "a,b,c" → valores válidos. Sin parámetro → `fallback`; vacío → sin filtro */
function parseList<T extends string>(raw: string | string[] | undefined, valid: readonly T[], fallback: T[]): T[] {
  if (raw === undefined) return fallback;
  const parts = String(raw).split(",");
  return valid.filter((v) => parts.includes(v));
}

function href(statuses: OrderStatus[], payments: PaymentStatus[]) {
  const params = new URLSearchParams();
  const isDefault = statuses.length === ACTIVE_ORDER_STATUSES.length && ACTIVE_ORDER_STATUSES.every((s) => statuses.includes(s));
  if (!isDefault) params.set("estado", statuses.join(","));
  if (payments.length) params.set("pago", payments.join(","));
  const qs = params.toString().replace(/%2C/g, ",");
  return qs ? `/admin?${qs}` : "/admin";
}

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const sameSet = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((x) => b.includes(x));

export default async function OrdersPage({ searchParams }: PageProps<"/admin">) {
  await requireAdmin();
  const sp = await searchParams;
  const statuses = parseList(sp.estado, ORDER_STATUSES, ACTIVE_ORDER_STATUSES);
  const payments = parseList(sp.pago, PAYMENT_STATUSES, []);
  const [orders, counts, money] = await Promise.all([getOrders(statuses, payments), countOrdersByStatus(), getMoneyTotals()]);
  const byDispatch = statuses.length > 0 && statuses.every((s) => ACTIVE_ORDER_STATUSES.includes(s));
  const filtered = summarize(orders.filter((o) => o.status !== "cancelado"));
  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
      on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted"
    }`;

  return (
    <>
      <PageTitle
        title="Pedidos"
        subtitle={byDispatch ? "Ordenados por fecha límite de despacho: el primero es el que toca." : "Del más reciente al más antiguo."}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <MoneyCard title="Ventas a la fecha" s={money.all} />
        <MoneyCard title="Este mes" s={money.month} />
      </div>

      <div className="mb-4 flex flex-col gap-3 rounded-brand border border-border bg-surface p-3">
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <Link
              key={p.label}
              href={href(p.statuses, payments)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${
                sameSet(statuses, p.statuses) ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface hover:border-foreground/30"
              }`}
            >
              {p.label}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Estado del pedido">
          <span className="mr-1 text-xs font-semibold text-muted-foreground">Estado del pedido</span>
          {ORDER_STATUSES.map((s) => {
            const on = statuses.includes(s);
            return (
              <Link key={s} href={href(toggle(statuses, s), payments)} aria-pressed={on} className={chip(on)}>
                {on && "✓ "}
                {STATUS_LABEL[s]} <span className="opacity-70">{counts[s] ?? 0}</span>
              </Link>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Estado de pago">
          <span className="mr-1 text-xs font-semibold text-muted-foreground">Pago</span>
          {PAYMENT_STATUSES.map((s) => {
            const on = payments.includes(s);
            return (
              <Link key={s} href={href(statuses, toggle(payments, s))} aria-pressed={on} className={chip(on)}>
                {on && "✓ "}
                {PAYMENT_LABEL[s]}
              </Link>
            );
          })}
        </div>
        <p className="border-t border-border pt-2 text-xs text-muted-foreground">
          <b className="text-foreground">{orders.length}</b> pedido{orders.length === 1 ? "" : "s"} · Total{" "}
          <b className="text-foreground">{formatPrice(filtered.total)}</b> · Cobrado{" "}
          <b className="text-success">{formatPrice(filtered.paid)}</b> · Por cobrar{" "}
          <b className={filtered.due > 0 ? "text-danger" : "text-foreground"}>{formatPrice(filtered.due)}</b>
          {statuses.includes("cancelado") && " (sin contar cancelados)"}
          {(!sameSet(statuses, ACTIVE_ORDER_STATUSES) || payments.length > 0) && (
            <>
              {" · "}
              <Link href="/admin" className="font-medium text-primary hover:underline">
                Limpiar filtros
              </Link>
            </>
          )}
        </p>
      </div>

      {orders.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground">No hay pedidos en esta vista.</Card>
      ) : (
        <div className="flex flex-col gap-3">
          {orders.map((o, i) => {
            const produce = unitsToProduce(o);
            const due = relativeDay(o.dispatchBy);
            const next = NEXT_STEP[o.status as keyof typeof NEXT_STEP];
            const pay = paymentInfo(o);
            const active = ACTIVE_ORDER_STATUSES.includes(o.status);
            return (
              <Card key={o.code} className={`p-4 ${byDispatch && i === 0 ? "border-primary ring-1 ring-primary/30" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/admin/pedidos/${o.code}`} className="font-mono text-base font-bold hover:text-primary">
                        {o.code}
                      </Link>
                      <StatusBadge status={o.status} label={STATUS_LABEL[o.status]} />
                      <PaymentBadge status={pay.status} label={PAYMENT_LABEL[pay.status]} />
                      {byDispatch && i === 0 && (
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
                    {pay.status === "parcial" && (
                      <p className="text-xs text-muted-foreground">
                        Cobrado {formatPrice(pay.paid)} · falta <b className="text-danger">{formatPrice(pay.due)}</b>
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {active ? (
                      <span>
                        Despachar: <b>{fmtDate(o.dispatchBy)}</b>{" "}
                        <span className={due.tone === "danger" ? "font-bold text-danger" : due.tone === "warn" ? "font-bold text-primary" : "text-muted-foreground"}>
                          ({due.text})
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Actualizado {fmtDateTime(o.updatedAt)}</span>
                    )}
                    {active &&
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

function MoneyCard({ title, s }: { title: string; s: MoneySummary }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      <p className="mt-1 text-2xl font-bold">{formatPrice(s.total)}</p>
      <p className="text-xs text-muted-foreground">
        {s.orders} pedido{s.orders === 1 ? "" : "s"} (sin cancelados)
      </p>
      <div className="mt-3 flex gap-4 border-t border-border pt-2 text-sm">
        <span>
          Cobrado <b className="text-success">{formatPrice(s.paid)}</b>
        </span>
        <span>
          Por cobrar <b className={s.due > 0 ? "text-danger" : ""}>{formatPrice(s.due)}</b>
        </span>
      </div>
    </Card>
  );
}
