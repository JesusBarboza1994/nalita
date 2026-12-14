import type { ReactNode } from "react";
import type { OrderStatus, PaymentStatus } from "@/lib/db/schema";

const TZ = "America/Lima";

export const fmtDate = (d: Date) =>
  new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "short", timeZone: TZ }).format(d);
export const fmtDateTime = (d: Date) =>
  new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(d);

/** "hoy", "mañana", "en 3 días", "atrasado 2 días" (por día calendario en Lima) */
export function relativeDay(d: Date, now = new Date()) {
  const day = (x: Date) => new Date(new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(x)).getTime();
  const diff = Math.round((day(d) - day(now)) / 86_400_000);
  if (diff === 0) return { text: "hoy", tone: "warn" as const };
  if (diff === 1) return { text: "mañana", tone: "normal" as const };
  if (diff > 1) return { text: `en ${diff} días`, tone: "normal" as const };
  return { text: `atrasado ${-diff} día${diff === -1 ? "" : "s"}`, tone: "danger" as const };
}

const STATUS_STYLE: Record<OrderStatus, string> = {
  pendiente: "bg-accent/30 text-accent-foreground",
  confirmado: "bg-secondary/15 text-secondary",
  en_produccion: "bg-primary/15 text-primary",
  listo: "bg-success/15 text-success",
  despachado: "bg-muted text-foreground",
  entregado: "bg-muted text-muted-foreground",
  cancelado: "bg-danger/10 text-danger",
};

export function StatusBadge({ status, label }: { status: OrderStatus; label: string }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>{label}</span>;
}

const PAYMENT_STYLE: Record<PaymentStatus, string> = {
  pendiente: "border border-danger/30 text-danger",
  parcial: "border border-primary/40 text-primary",
  pagado: "border border-success/40 bg-success/10 text-success",
};

/** Estado de pago: con borde, para no confundirlo con el estado del pedido */
export function PaymentBadge({ status, label }: { status: PaymentStatus; label: string }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${PAYMENT_STYLE[status]}`}>💰 {label}</span>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-brand border border-border bg-surface ${className}`}>{children}</div>;
}

export function PageTitle({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

/** Muestra de color con su nombre */
export function Swatch({ hex, name }: { hex: string; name: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <span className="inline-block h-3 w-3 rounded-full border border-black/10" style={{ backgroundColor: hex }} />
      {name}
    </span>
  );
}

export type FilamentLookup = Record<string, { name: string; hex: string }>;

/** Colores personalizados de una pieza: { partId: filamentId } → muestras */
export function ColorList({
  colors,
  filaments,
  parts,
}: {
  colors?: Record<string, string>;
  filaments: FilamentLookup;
  /** Nombres de las partes { partId: "Nariz" } */
  parts?: Record<string, string>;
}) {
  if (!colors || !Object.keys(colors).length) return null;
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {Object.entries(colors).map(([part, id]) => (
        <span key={part} className="inline-flex items-center gap-1">
          <span className="opacity-70">{parts?.[part] ?? part}:</span>
          <Swatch hex={filaments[id]?.hex ?? "#ccc"} name={filaments[id]?.name ?? id} />
        </span>
      ))}
    </span>
  );
}

export function FormMessage({ state }: { state?: { error?: string; ok?: string } }) {
  if (!state) return null;
  if (state.error) return <p className="text-xs font-medium text-danger">{state.error}</p>;
  if (state.ok) return <p className="text-xs font-medium text-success">{state.ok}</p>;
  return null;
}
