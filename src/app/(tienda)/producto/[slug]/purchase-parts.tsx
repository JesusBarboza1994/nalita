"use client";

import Link from "next/link";
import { WhatsAppIcon } from "@/components/icons";
import { buildProductInquiryMessage, whatsappLink } from "@/lib/whatsapp";
import type { Category, Product } from "@/lib/types";

/** Piezas compartidas entre la ficha de producto normal y la de packs */

export function ProductHeader({ product, categories }: { product: Product; categories: Category[] }) {
  return (
    <div>
      {categories.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {categories.map((c, i) => (
            <span key={c.id}>
              {i > 0 && " · "}
              <Link href={`/categoria/${c.slug}`} className="hover:text-foreground hover:underline">{c.name}</Link>
            </span>
          ))}
        </p>
      )}
      <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-balance">{product.name}</h1>
      <p className="mt-2 text-muted-foreground">{product.shortDescription}</p>
    </div>
  );
}

export function QuantityStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center rounded-md border border-border bg-surface">
      <button type="button" className="h-11 w-11 text-lg" onClick={() => onChange(Math.max(1, value - 1))} aria-label="Restar">−</button>
      <span className="w-8 text-center font-semibold" aria-live="polite">{value}</span>
      <button type="button" className="h-11 w-11 text-lg" onClick={() => onChange(value + 1)} aria-label="Sumar">+</button>
    </div>
  );
}

export function WhatsAppInquiry({ productName, detail }: { productName: string; detail?: string }) {
  return (
    <a
      href={whatsappLink(buildProductInquiryMessage(productName, detail))}
      target="_blank"
      rel="noopener noreferrer"
      className="btn-outline h-11"
      onClick={(e) => {
        e.currentTarget.href = whatsappLink(buildProductInquiryMessage(productName, detail, window.location.href));
      }}
    >
      <WhatsAppIcon width={18} height={18} className="text-whatsapp" /> Consultar por WhatsApp
    </a>
  );
}

/** Cómo sigue el pedido después de agregarlo (la entrega y el pago se coordinan por WhatsApp) */
export function OrderNote({ extra, leadTimeDays }: { extra?: string; leadTimeDays?: number }) {
  return (
    <p className="border-t border-border pt-4 text-sm text-muted-foreground">
      {leadTimeDays ? `Lo imprimimos a pedido: tarda unos ${leadTimeDays} días hábiles. ` : "Lo imprimimos a pedido. "}
      Te escribimos por WhatsApp para confirmar y coordinar la entrega y el pago.{extra ? ` ${extra}` : ""}
    </p>
  );
}

export function AddedToCartLink({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <Link href="/carrito" className="-mt-2 text-sm font-medium underline underline-offset-4 hover:text-primary">
      Ver carrito y finalizar compra
    </Link>
  );
}

/**
 * Barra fija inferior en móvil: precio + botón de compra siempre a mano
 * mientras el cliente personaliza. En pantallas grandes no se muestra.
 */
export function MobileBuyBar({
  price,
  note,
  label,
  disabled,
  onClick,
}: {
  price: string;
  note?: string;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <>
      {/* espacio para que la barra no tape el final de la página */}
      <div className="h-20 md:hidden" aria-hidden />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] backdrop-blur md:hidden">
        <div className="flex items-center gap-3">
          <div className="min-w-0">
            <p className="text-lg font-semibold leading-tight">{price}</p>
            {note && <p className="truncate text-[11px] font-semibold text-success">{note}</p>}
          </div>
          <button type="button" onClick={onClick} disabled={disabled} className="btn-primary ml-auto h-11 min-w-0 flex-1 px-4">
            <span className="truncate">{label}</span>
          </button>
        </div>
      </div>
    </>
  );
}
