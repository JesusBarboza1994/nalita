import "server-only";
import { allowedFilaments, availableStock, toModel } from "@/lib/db/catalog-map";
import { collections } from "@/lib/db/mongo";
import type { Filter } from "mongodb";
import { ACTIVE_ORDER_STATUSES, type OrderDoc, type OrderStatus, type PaymentStatus } from "@/lib/db/schema";
import { paymentInfo, paymentQuery } from "@/lib/orders/payment";

/** Estados en los que lo "a producir" todavía no se imprimió */
const PRODUCING_STATUSES: OrderStatus[] = ["pendiente", "confirmado", "en_produccion"];

/**
 * Pedidos filtrados por estado (envío / fase) y estado de pago. Listas vacías = sin filtro.
 * Si sólo se ven pedidos activos se ordenan por fecha de despacho (el primero es el que toca);
 * si no, del más reciente al más antiguo.
 */
export async function getOrders(statuses: OrderStatus[], payments: PaymentStatus[] = []) {
  const { orders } = await collections();
  const query: Filter<OrderDoc> = {};
  if (statuses.length) query.status = { $in: statuses };
  if (payments.length) Object.assign(query, paymentQuery(payments));
  const byDispatch = statuses.length > 0 && statuses.every((s) => ACTIVE_ORDER_STATUSES.includes(s));
  const cursor = orders.find(query);
  return byDispatch
    ? cursor.sort({ dispatchBy: 1, createdAt: 1 }).toArray()
    : cursor.sort({ createdAt: -1 }).limit(300).toArray();
}

export interface MoneySummary {
  orders: number;
  total: number;
  paid: number;
  due: number;
}

const emptySummary = (): MoneySummary => ({ orders: 0, total: 0, paid: 0, due: 0 });

/** Suma total, cobrado y por cobrar de una lista de pedidos */
export function summarize(list: Pick<OrderDoc, "payment" | "total">[]): MoneySummary {
  return list.reduce((acc, o) => {
    const p = paymentInfo(o);
    acc.orders += 1;
    acc.total += o.total;
    acc.paid += p.paid;
    acc.due += p.due;
    return acc;
  }, emptySummary());
}

/** Montos a la fecha (sin cancelados): todo el histórico y el mes en curso (hora de Lima) */
export async function getMoneyTotals() {
  const { orders } = await collections();
  const docs = await orders
    .find({ status: { $ne: "cancelado" } }, { projection: { total: 1, payment: 1, createdAt: 1 } })
    .toArray();
  const month = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit" }).format(d);
  const thisMonth = month(new Date());
  return {
    all: summarize(docs),
    month: summarize(docs.filter((o) => month(o.createdAt) === thisMonth)),
  };
}

export async function getOrder(code: string) {
  const { orders } = await collections();
  return orders.findOne({ code });
}

/** Unidades del pedido que aún hay que imprimir */
export function unitsToProduce(order: Pick<OrderDoc, "items">) {
  return order.items.reduce(
    (n, l) => n + l.toProduce + (l.bundleItems ?? []).reduce((m, b) => m + b.toProduce, 0),
    0,
  );
}

export async function countOrdersByStatus() {
  const { orders } = await collections();
  const rows = await orders.aggregate<{ _id: OrderStatus; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }]).toArray();
  return Object.fromEntries(rows.map((r) => [r._id, r.n])) as Partial<Record<OrderStatus, number>>;
}

/** Unidades a producir por "slug|variantId" en pedidos que aún no están listos */
async function pendingProductionByVariant() {
  const { orders } = await collections();
  const active = await orders.find({ status: { $in: PRODUCING_STATUSES } }, { projection: { items: 1 } }).toArray();
  const map = new Map<string, number>();
  const add = (slug: string, variantId: string, n: number) => {
    if (n > 0) map.set(`${slug}|${variantId}`, (map.get(`${slug}|${variantId}`) ?? 0) + n);
  };
  for (const o of active) {
    for (const l of o.items) {
      add(l.productSlug, l.variantId, l.toProduce);
      l.bundleItems?.forEach((b) => add(b.productSlug, b.variantId, b.toProduce));
    }
  }
  return map;
}

export interface InventoryRow {
  productSlug: string;
  productName: string;
  productActive: boolean;
  published: boolean;
  categorySlugs: string[];
  isBundle: boolean;
  variantId: string;
  variantName: string;
  sku: string;
  variantActive: boolean;
  onHand: number;
  reserved: number;
  available: number;
  toProduce: number;
  lowStockAt?: number;
  /** Stock en otros colores (sólo piezas con modelo 3D y partes editables) */
  colorStock: ColorStockRow[];
  /** Partes del modelo, para cargar stock en otra combinación */
  parts?: StockPart[];
  /** Colores originales { partId: filamentId } (lo que cuenta el stock principal) */
  defaultColors?: Record<string, string>;
}

export interface ColorStockRow {
  key: string;
  colors: Record<string, string>;
  onHand: number;
  reserved: number;
  available: number;
  lowStockAt?: number;
}

export interface StockPart {
  id: string;
  label: string;
  defaultColor: string;
  /** Colores permitidos (vacío = parte fija) */
  palette: string[];
}

/** Una fila por variante, con su stock en otros colores (los packs no tienen stock propio y no se listan) */
export async function getInventory(): Promise<InventoryRow[]> {
  const { products, filaments } = await collections();
  const [docs, pending, filamentDocs] = await Promise.all([
    products.find().sort({ name: 1 }).toArray(),
    pendingProductionByVariant(),
    filaments.find().toArray(),
  ]);
  return docs
    .filter((p) => !p.bundle)
    .flatMap((p) => {
      const allowed = allowedFilaments(p, filamentDocs);
      return p.variants.map((v) => {
        const modelDoc = v.model3d ?? p.model3d;
        const model = modelDoc ? toModel(modelDoc, allowed).model : undefined;
        const parts = model?.parts.map((part) => ({
          id: part.id,
          label: part.label,
          defaultColor: part.defaultColor,
          palette: part.editable ? (part.palette ?? []) : [],
        }));
        return {
          productSlug: p.slug,
          productName: p.name,
          productActive: p.active,
          published: p.published,
          categorySlugs: p.categorySlugs,
          isBundle: !!p.bundle,
          variantId: v.id,
          variantName: v.name,
          sku: v.sku,
          variantActive: v.active,
          onHand: v.stock.onHand,
          reserved: v.stock.reserved,
          available: availableStock(v.stock),
          toProduce: pending.get(`${p.slug}|${v.id}`) ?? 0,
          lowStockAt: v.stock.lowStockAt,
          colorStock: (v.colorStock ?? []).map((c) => ({
            key: c.key,
            colors: c.colors,
            onHand: c.stock.onHand,
            reserved: c.stock.reserved,
            available: availableStock(c.stock),
            lowStockAt: c.stock.lowStockAt,
          })),
          parts: parts?.some((part) => part.palette.length) ? parts : undefined,
          defaultColors: parts && Object.fromEntries(parts.map((part) => [part.id, part.defaultColor])),
        };
      });
    });
}

export interface ProductionGroup {
  key: string;
  productSlug: string;
  variantId: string;
  name: string;
  sku: string;
  colors?: Record<string, string>;
  label?: { kind?: "name"; text: string; plateColor: string; textColor: string };
  quantity: number;
  orders: { code: string; quantity: number; status: OrderStatus; dispatchBy: Date }[];
  dispatchBy: Date;
}

/**
 * Cola de producción: todo lo que hay que imprimir, agrupado por pieza y
 * combinación de colores (las etiquetas personalizadas van una por una).
 * Ordenada por la fecha de despacho más próxima.
 */
export async function getProductionQueue(): Promise<ProductionGroup[]> {
  const { orders } = await collections();
  const active = await orders.find({ status: { $in: PRODUCING_STATUSES } }).sort({ dispatchBy: 1 }).toArray();
  const groups = new Map<string, ProductionGroup>();

  const add = (
    order: OrderDoc,
    piece: { productSlug: string; variantId: string; sku: string; name: string; colors?: Record<string, string> },
    qty: number,
    /** Fecha de entrega del pedido */
    due: Date,
    label?: ProductionGroup["label"],
  ) => {
    if (qty <= 0) return;
    const key = [piece.productSlug, piece.variantId, JSON.stringify(piece.colors ?? {}), label ? `${order.code}:${label.text}` : ""].join("|");
    const g = groups.get(key) ?? {
      key,
      productSlug: piece.productSlug,
      variantId: piece.variantId,
      name: piece.name,
      sku: piece.sku,
      colors: piece.colors,
      label,
      quantity: 0,
      orders: [],
      dispatchBy: due,
    };
    g.quantity += qty;
    const entry = g.orders.find((o) => o.code === order.code);
    if (entry) entry.quantity += qty;
    else g.orders.push({ code: order.code, quantity: qty, status: order.status, dispatchBy: due });
    if (entry && due < entry.dispatchBy) entry.dispatchBy = due;
    if (due < g.dispatchBy) g.dispatchBy = due;
    groups.set(key, g);
  };

  for (const order of active) {
    for (const line of order.items) {
      const name = line.variantName ? `${line.name} – ${line.variantName}` : line.name;
      const due = order.dispatchBy;
      add(order, { ...line, name }, line.toProduce, due, line.label);
      for (const b of line.bundleItems ?? []) {
        // La etiqueta del pack va en la base (primer componente)
        const isBase = b === line.bundleItems![0] && !!line.label;
        add(order, b, b.toProduce, due, isBase ? line.label : undefined);
      }
    }
  }
  return [...groups.values()].sort((a, b) => a.dispatchBy.getTime() - b.dispatchBy.getTime());
}

export async function getFilamentDocs() {
  const { filaments } = await collections();
  return filaments.find().sort({ order: 1 }).toArray();
}

export async function getCategoryDocs() {
  const { categories } = await collections();
  return categories.find().sort({ order: 1 }).toArray();
}

export async function getProductDocs() {
  const { products } = await collections();
  return products.find().sort({ name: 1 }).toArray();
}

export async function getProductDoc(slug: string) {
  const { products } = await collections();
  return products.findOne({ slug });
}

export async function getStockMovements(productSlug: string, variantId: string, limit = 30) {
  const { stockMovements } = await collections();
  return stockMovements.find({ productSlug, variantId }).sort({ at: -1 }).limit(limit).toArray();
}

/** Nombres de las partes de cada modelo: "slug|variantId" → { partId: "Nariz" } */
export async function getPartLabels(): Promise<Record<string, Record<string, string>>> {
  const { products } = await collections();
  const docs = await products.find({}, { projection: { slug: 1, model3d: 1, variants: 1 } }).toArray();
  const out: Record<string, Record<string, string>> = {};
  for (const p of docs) {
    for (const v of p.variants) {
      const model = v.model3d ?? p.model3d;
      if (model) out[`${p.slug}|${v.id}`] = Object.fromEntries(model.parts.map((part) => [part.id, part.label]));
    }
  }
  return out;
}
