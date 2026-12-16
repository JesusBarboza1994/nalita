import Link from "next/link";
import { notFound } from "next/navigation";
import { formatPrice } from "@/lib/format";
import { getFilamentDocs, getOrder, getPartLabels } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { NEXT_STATUSES, producedPieces, STATUS_LABEL } from "@/lib/orders/status";
import { whatsappLink } from "@/lib/whatsapp";
import { PAYMENT_LABEL, paymentInfo } from "@/lib/orders/payment";
import { Card, ColorList, PaymentBadge, fmtDate, fmtDateTime, PageTitle, relativeDay, StatusBadge, type FilamentLookup } from "../../../_components/ui";
import { CancelOrder, QuickStatus } from "../../quick-status";
import { ItemPrice } from "./item-price";
import { PaymentForm } from "./payment-form";
import { ForceStock, OrderDate } from "./line-controls";
import { OrderItemsEditor, type EditorLine } from "./order-editor";
import { CustomerCard } from "./customer-form";
import { EDITABLE_STATUSES, getEditCatalog } from "@/lib/orders/edit-order";

export default async function OrderPage({ params }: PageProps<"/admin/pedidos/[code]">) {
  await requireAdmin();
  const { code } = await params;
  const [order, filamentDocs, partLabels, catalog] = await Promise.all([getOrder(code), getFilamentDocs(), getPartLabels(), getEditCatalog()]);
  if (!order) notFound();
  const filaments: FilamentLookup = Object.fromEntries(filamentDocs.map((f) => [f._id, { name: f.name, hex: f.hex }]));
  const due = relativeDay(order.dispatchBy);
  const active = ["pendiente", "confirmado", "en_produccion", "listo"].includes(order.status);
  const waiting = ["pendiente", "confirmado", "en_produccion"].includes(order.status);
  const toDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(d);
  const next = NEXT_STATUSES[order.status];
  const phone = order.customer.phone.replace(/\D/g, "");
  const pay = paymentInfo(order);
  const editorLines: EditorLine[] = order.items.map((l) => ({
    productSlug: l.productSlug,
    variantId: l.variantId,
    name: l.name,
    variantName: l.variantName,
    quantity: l.quantity,
    unitPrice: l.unitPrice,
    colors: l.colors,
    label: l.label,
    bundle: l.bundleItems?.map((b) => ({
      productSlug: b.productSlug,
      variantId: b.variantId,
      name: b.name,
      perUnit: Math.round(b.quantity / l.quantity),
      colors: b.colors,
    })),
  }));

  return (
    <>
      <Link href="/admin" className="text-sm text-muted-foreground hover:text-foreground">← Pedidos</Link>
      <PageTitle title={`Pedido ${order.code}`} subtitle={`Creado ${fmtDateTime(order.createdAt)}`}>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={order.status} label={STATUS_LABEL[order.status]} />
          <PaymentBadge status={pay.status} label={PAYMENT_LABEL[pay.status]} />
        </div>
      </PageTitle>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card className="p-4">
            <OrderItemsEditor
              code={order.code}
              version={order.updatedAt.toISOString()}
              editable={EDITABLE_STATUSES.includes(order.status)}
              lines={editorLines}
              catalog={catalog}
              filaments={filaments}
            >
              <ul className="mt-3 divide-y divide-border">
                {order.items.map((l, i) => (
                  <li key={i} className="py-3 text-sm">
                    <div className="flex justify-between gap-3">
                      <p>
                        <b>{l.quantity}×</b> {l.name}
                        {l.variantName && <span className="text-muted-foreground"> · {l.variantName}</span>}
                        <span className="ml-2 font-mono text-xs text-muted-foreground">{l.sku}</span>
                      </p>
                      <ItemPrice
                        code={order.code}
                        index={i}
                        unitPrice={l.unitPrice}
                        listPrice={l.listPrice}
                        quantity={l.quantity}
                        editable={order.status !== "cancelado"}
                      />
                    </div>
                    <ColorList colors={l.colors} filaments={filaments} parts={partLabels[`${l.productSlug}|${l.variantId}`]} />
                    {l.label?.kind === "name" && (
                      <p className="mt-1 text-xs">
                        ✏️ Nombre “<b>{l.label.text}</b>”
                      </p>
                    )}
                    {l.label && l.label.kind !== "name" && (
                      <p className="mt-1 text-xs">
                        🏷️ Etiqueta “<b>{l.label.text}</b>” · {filaments[l.label.plateColor]?.name ?? l.label.plateColor} con texto{" "}
                        {filaments[l.label.textColor]?.name ?? l.label.textColor}
                      </p>
                    )}
                    {!l.bundleItems && <Split fromStock={l.fromStock} toProduce={l.toProduce} />}
                    {waiting && !(l.label && !l.bundleItems) && <ForceStock code={order.code} index={i} forced={!!l.forceStock} />}
                    {l.bundleItems && (
                      <ul className="mt-2 flex flex-col gap-1.5 rounded-lg bg-muted p-2.5">
                        {l.bundleItems.map((b, j) => (
                          <li key={j} className="text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span>
                                <b>{b.quantity}×</b> {b.name} <span className="font-mono text-muted-foreground">{b.sku}</span>
                              </span>
                              <Split fromStock={b.fromStock} toProduce={b.toProduce} inline />
                            </div>
                            <ColorList colors={b.colors} filaments={filaments} parts={partLabels[`${b.productSlug}|${b.variantId}`]} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
              {(() => {
                const list = order.items.reduce((s, l) => s + (l.listPrice ?? l.unitPrice) * l.quantity, 0);
                return (
                  list > order.total && (
                    <div className="flex justify-between border-t border-border pt-3 text-sm text-muted-foreground">
                      <span>Descuento</span>
                      <span>−{formatPrice(list - order.total)}</span>
                    </div>
                  )
                );
              })()}
              <div className="flex justify-between border-t border-border pt-3 font-bold">
                <span>Total</span>
                <span>{formatPrice(order.total)}</span>
              </div>
            </OrderItemsEditor>
          </Card>

          <Card className="p-4">
            <h2 className="font-bold">Historial</h2>
            <ol className="mt-3 flex flex-col gap-2 text-sm">
              {order.statusHistory.map((h, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={h.status} label={STATUS_LABEL[h.status]} />
                  <span className="text-muted-foreground">{fmtDateTime(h.at)}</span>
                  {h.by && <span className="text-xs text-muted-foreground">por {h.by}</span>}
                  {h.note && <span className="text-xs">— {h.note}</span>}
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="p-4">
            <h2 className="font-bold">Despacho</h2>
            <OrderDate
              code={order.code}
              day={toDay(order.dispatchBy)}
              dayLabel={fmtDate(order.dispatchBy)}
              due={active ? due : undefined}
              editable={active}
            />
            {next.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {next
                  .filter((s) => s !== "cancelado")
                  .map((s, i) => (
                    <QuickStatus key={s} code={order.code} to={s} label={STATUS_LABEL[s]} variant={i === 0 ? "primary" : "outline"} />
                  ))}
                {next.includes("cancelado") && (
                  <CancelOrder
                    code={order.code}
                    toProduce={producedPieces(order).reduce((n, p) => n + p.qty, 0)}
                    printedByDefault={order.status === "listo"}
                  />
                )}
              </div>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Al marcar <b>despachado</b>, las piezas reservadas salen del almacén. Al cancelar, la reserva se libera y pasa a
              otros pedidos; si ya imprimiste las piezas por producir, puedes pasarlas al almacén.
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              El stock del almacén se reparte entre pedidos por <b>fecha de entrega</b> (la más próxima primero). Con{" "}
              <b>📌 Forzar del almacén</b> en un producto, este pedido toma esas piezas antes que los demás.
            </p>
          </Card>

          <Card className="p-4 text-sm">
            <CustomerCard code={order.code} customer={order.customer}>
              <p className="mt-2 font-semibold">{order.customer.name}</p>
              <p>
                <a href={whatsappLink(`Hola ${order.customer.name}, te escribimos de nalita3d por tu pedido ${order.code}.`, phone)} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                  {order.customer.phone}
                </a>
              </p>
              <p className="mt-2">{order.customer.address}</p>
              <p>{order.customer.city}</p>
              {order.customer.reference && <p className="text-muted-foreground">Ref: {order.customer.reference}</p>}
              {order.customer.notes && <p className="mt-2 rounded-lg bg-accent/20 p-2">📝 {order.customer.notes}</p>}
            </CustomerCard>
          </Card>

          <Card className="p-4 text-sm">
            <h2 className="font-bold">Pago</h2>
            <div className="mt-2 flex flex-col gap-1">
              <div><PaymentBadge status={pay.status} label={PAYMENT_LABEL[pay.status]} /></div>
              <p className="flex justify-between"><span className="text-muted-foreground">Total</span> <b>{formatPrice(order.total)}</b></p>
              <p className="flex justify-between"><span className="text-muted-foreground">Cobrado</span> <span className="text-success">{formatPrice(pay.paid)}</span></p>
              <p className="flex justify-between"><span className="text-muted-foreground">Por cobrar</span> <b className={pay.due > 0 ? "text-danger" : ""}>{formatPrice(pay.due)}</b></p>
            </div>
            <PaymentForm code={order.code} status={pay.status} amountPaid={pay.paid} />
            <p className="mt-2 text-xs text-muted-foreground">El pago es independiente del estado del pedido: entregar no lo marca como pagado.</p>
          </Card>
        </div>
      </div>
    </>
  );
}

function Split({ fromStock, toProduce, inline }: { fromStock: number; toProduce: number; inline?: boolean }) {
  return (
    <span className={`${inline ? "" : "mt-1"} flex gap-2 text-xs`}>
      {fromStock > 0 && <span className="rounded bg-success/10 px-1.5 py-0.5 font-medium text-success">🏬 {fromStock} del almacén</span>}
      {toProduce > 0 && <span className="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary">🖨️ {toProduce} a producir</span>}
    </span>
  );
}
