"use server";

import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { createSession, deleteSession, requireAdmin, verifyPassword } from "@/lib/auth/session";
import { CATALOG_TAG } from "@/lib/catalog";
import { formatPrice } from "@/lib/format";
import { TRANSLUCENT_OPACITY } from "@/config/filaments";
import { allowedFilaments, toModel } from "@/lib/db/catalog-map";
import { clientPromise, collections } from "@/lib/db/mongo";
import { orderSlugs, rebalanceStock, type Rebalanced } from "@/lib/orders/allocate";
import { ORDER_STATUSES, PAYMENT_STATUSES, type OrderStatus, type PaymentStatus } from "@/lib/db/schema";
import { PAYMENT_LABEL, paymentInfo } from "@/lib/orders/payment";
import { changeOrderStatus, StatusError } from "@/lib/orders/status";
import { editOrder, type EditOrderInput } from "@/lib/orders/edit-order";
import { OrderError } from "@/lib/orders/place-order";
import { colorKey, stockTarget } from "@/lib/stock-colors";
import { destroyImage, isOwnImageUrl, ROOT_FOLDER, signUpload } from "@/lib/admin/cloudinary";
import type { ImageDoc, ProductDoc } from "@/lib/db/schema";


export type ActionState = { error?: string; ok?: string } | undefined;

/** Tras un cambio: la tienda ve los datos nuevos y el panel se vuelve a renderizar */
function changed(catalog = true) {
  if (catalog) updateTag(CATALOG_TAG);
  refresh();
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const int = (f: FormData, k: string) => {
  const n = Number(f.get(k));
  return Number.isFinite(n) ? Math.trunc(n) : NaN;
};

/* --------------------------------- Sesión --------------------------------- */

/** Hash de relleno: si el email no existe se calcula igual un scrypt completo */
const DUMMY_HASH = `scrypt$${"00".repeat(16)}$${"00".repeat(64)}`;

export async function login(_: ActionState, form: FormData): Promise<ActionState> {
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  const { users } = await collections();
  const user = email ? await users.findOne({ email, active: true }) : null;
  // Misma demora con o sin usuario, para no revelar cuáles existen
  const ok = verifyPassword(password, user?.passwordHash ?? DUMMY_HASH) && !!user;
  if (!user || !ok) {
    await new Promise((r) => setTimeout(r, 600));
    return { error: "Email o contraseña incorrectos" };
  }
  await users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
  await createSession(String(user._id));
  redirect("/admin");
}

export async function logout() {
  await deleteSession();
  redirect("/admin/login");
}

/* -------------------------------- Pedidos --------------------------------- */

export async function setOrderStatus(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const code = str(form, "code");
  const to = str(form, "status") as OrderStatus;
  if (!ORDER_STATUSES.includes(to)) return { error: "Estado inválido" };
  try {
    await changeOrderStatus(code, to, admin.email, str(form, "note") || undefined, {
      producedToStock: to === "cancelado" && form.get("producedToStock") === "on",
    });
  } catch (err) {
    if (err instanceof StatusError) return { error: err.message };
    throw err;
  }
  // Al cancelar se libera su reserva (y entran las piezas ya impresas): pasa a los pedidos que esperan esas piezas
  let note = "";
  if (to === "cancelado") {
    const order = await (await collections()).orders.findOne({ code });
    if (order) note = await rebalance(admin.email, orderSlugs(order), `cancelación del pedido ${code}`);
  }
  changed();
  return { ok: `Estado actualizado${note}` };
}

/** Estado de pago del pedido (independiente del estado de envío) */
export async function setOrderPayment(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const code = str(form, "code");
  const status = str(form, "payment") as PaymentStatus;
  if (!PAYMENT_STATUSES.includes(status)) return { error: "Estado de pago inválido" };

  const { orders } = await collections();
  const order = await orders.findOne({ code });
  if (!order) return { error: "Pedido no encontrado" };

  let amountPaid = 0;
  if (status === "pagado") amountPaid = order.total;
  if (status === "parcial") {
    const raw = str(form, "amount").replace(",", ".");
    amountPaid = Math.round(Number(raw) * 100) / 100;
    if (raw === "" || !Number.isFinite(amountPaid) || amountPaid <= 0) return { error: "Ingresa el monto recibido" };
    if (amountPaid >= order.total) return { error: "Si cubre el total, márcalo como pagado" };
  }

  const before = paymentInfo(order);
  if (before.status === status && before.paid === amountPaid) return { ok: "Sin cambios" };

  const now = new Date();
  const detail = status === "parcial" ? ` (${formatPrice(amountPaid)} de ${formatPrice(order.total)})` : "";
  await orders.updateOne(
    { _id: order._id },
    {
      $set: {
        "payment.status": status,
        "payment.amountPaid": amountPaid,
        "payment.paid": status === "pagado",
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: order.status,
          at: now,
          by: admin.email,
          note: `💰 ${PAYMENT_LABEL[before.status]} → ${PAYMENT_LABEL[status]}${detail}`,
        },
      },
    },
  );
  changed(false);
  return { ok: "Pago actualizado" };
}

/** Cambia el precio por unidad de un ítem (descuentos) y recalcula el total */
export async function setItemPrice(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const code = str(form, "code");
  const index = int(form, "index");
  const raw = str(form, "price").replace(",", ".");
  const price = Math.round(Number(raw) * 100) / 100;
  if (raw === "" || !Number.isFinite(price) || price < 0 || price > 1_000_000) return { error: "Precio inválido" };

  const { orders } = await collections();
  const order = await orders.findOne({ code });
  const line = order?.items[index];
  if (!order || !line) return { error: "Ítem no encontrado" };
  if (order.status === "cancelado") return { error: "El pedido está cancelado" };
  if (price === line.unitPrice) return { ok: "Sin cambios" };

  const listPrice = line.listPrice ?? line.unitPrice;
  const items = order.items.map((l, i) => (i === index ? { ...l, unitPrice: price } : l));
  const total = items.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const now = new Date();
  // El filtro por updatedAt evita pisar un cambio simultáneo
  const r = await orders.updateOne(
    { _id: order._id, updatedAt: order.updatedAt },
    {
      $set: {
        [`items.${index}.unitPrice`]: price,
        ...(price === listPrice ? {} : { [`items.${index}.listPrice`]: listPrice }),
        total,
        updatedAt: now,
      },
      ...(price === listPrice ? { $unset: { [`items.${index}.listPrice`]: "" } } : {}),
      $push: {
        statusHistory: {
          status: order.status,
          at: now,
          by: admin.email,
          note: `Precio de ${line.name}${line.variantName ? ` (${line.variantName})` : ""}: ${formatPrice(line.unitPrice)} → ${formatPrice(price)} c/u. Total ${formatPrice(total)}`,
        },
      },
    },
  );
  if (!r.modifiedCount) return { error: "El pedido cambió mientras tanto. Recarga e intenta de nuevo." };
  changed(false);
  return { ok: "Precio actualizado" };
}

/** Estados en los que el pedido todavía espera piezas (se puede repartir su stock) */
const WAITING_STATUSES: OrderStatus[] = ["pendiente", "confirmado", "en_produccion"];

/** "2026-12-24" → mediodía de ese día en Lima (evita saltos de día por zona horaria) */
function parseDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00-05:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Cambia la fecha de entrega del pedido y vuelve a repartir el stock de sus piezas por fecha */
export async function setOrderDispatch(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const code = str(form, "code");
  const date = parseDay(str(form, "date"));
  if (!date) return { error: "Fecha inválida" };

  const { orders } = await collections();
  const order = await orders.findOne({ code });
  if (!order) return { error: "Pedido no encontrado" };
  if (!["pendiente", "confirmado", "en_produccion", "listo"].includes(order.status)) {
    return { error: "El pedido ya no está activo" };
  }
  if (fmtDay(order.dispatchBy) === fmtDay(date)) return { ok: "Sin cambios" };

  const now = new Date();
  const r = await orders.updateOne(
    { _id: order._id, updatedAt: order.updatedAt },
    {
      $set: { dispatchBy: date, updatedAt: now },
      $push: { statusHistory: { status: order.status, at: now, by: admin.email, note: `📅 Fecha de entrega: ${fmtDay(order.dispatchBy)} → ${fmtDay(date)}` } },
    },
  );
  if (!r.modifiedCount) return { error: "El pedido cambió mientras tanto. Recarga e intenta de nuevo." };
  const note = WAITING_STATUSES.includes(order.status)
    ? await rebalance(admin.email, orderSlugs(order), `cambio de fecha de entrega en ${code}`)
    : "";
  changed();
  return { ok: `Fecha guardada${note}` };
}

/**
 * Fuerza (o deja de forzar) que un producto del pedido salga del almacén: toma stock
 * antes que los demás pedidos, aunque su fecha de entrega sea más lejana.
 */
export async function setLineForce(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const code = str(form, "code");
  const index = int(form, "index");
  const force = form.get("force") === "1";

  const { orders } = await collections();
  const order = await orders.findOne({ code });
  const line = order?.items[index];
  if (!order || !line) return { error: "Ítem no encontrado" };
  if (!WAITING_STATUSES.includes(order.status)) return { error: "Sólo en pedidos que aún esperan piezas" };
  if (line.label && !line.bundleItems) return { error: "Lleva etiqueta personalizada: se imprime para este pedido" };
  if (!!line.forceStock === force) return { ok: "Sin cambios" };

  const now = new Date();
  const name = line.variantName ? `${line.name} (${line.variantName})` : line.name;
  await orders.updateOne(
    { _id: order._id },
    {
      ...(force ? { $set: { [`items.${index}.forceStock`]: true, updatedAt: now } } : { $set: { updatedAt: now }, $unset: { [`items.${index}.forceStock`]: "" } }),
      $push: {
        statusHistory: {
          status: order.status,
          at: now,
          by: admin.email,
          note: force ? `📌 ${name}: asignación del almacén forzada` : `${name}: ya no tiene asignación forzada (vuelve a repartirse por fecha)`,
        },
      },
    },
  );
  const note = await rebalance(admin.email, orderSlugs({ items: [line] }), force ? `asignación forzada en ${code}` : `${code} dejó de estar forzado`);
  // Forzado sin stock suficiente: avisar cuánto quedó por producir
  const after = (await orders.findOne({ _id: order._id }))?.items[index];
  const missing = after ? (after.bundleItems ? after.bundleItems.reduce((s, b) => s + b.toProduce, 0) : after.toProduce) : 0;
  changed();
  if (force && missing > 0) return { ok: `Forzado${note}. Ojo: no hay stock suficiente, quedan ${missing} por producir` };
  return { ok: (force ? "Forzado" : "Sin forzar") + note };
}

/** Edita los productos del pedido (quitar, cambiar, colores, etiqueta, precio) y reparte el stock */
export async function saveOrderEdit(code: string, input: EditOrderInput): Promise<ActionState> {
  const admin = await requireAdmin();
  try {
    const { changes } = await editOrder(String(code), input, admin.email);
    changed();
    return { ok: `Pedido actualizado${describeRebalance(changes)}` };
  } catch (err) {
    if (err instanceof OrderError) return { error: err.message };
    throw err;
  }
}

const CUSTOMER_FIELDS = [
  { key: "name", label: "nombre", max: 120, required: true },
  { key: "phone", label: "teléfono", max: 30, required: true },
  { key: "address", label: "dirección", max: 250, required: true },
  { key: "city", label: "ciudad", max: 120, required: true },
  { key: "reference", label: "referencia", max: 250, required: false },
  { key: "notes", label: "notas", max: 1000, required: false },
] as const;

/** Datos de contacto y entrega del cliente */
export async function setOrderCustomer(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const code = str(form, "code");
  const { orders } = await collections();
  const order = await orders.findOne({ code });
  if (!order) return { error: "Pedido no encontrado" };

  const customer: Record<string, string> = {};
  const diff: string[] = [];
  for (const f of CUSTOMER_FIELDS) {
    const value = str(form, f.key).slice(0, f.max);
    if (f.required && !value) return { error: `Falta completar: ${f.label}` };
    if (value) customer[f.key] = value;
    if ((order.customer[f.key] ?? "") !== value) diff.push(f.label);
  }
  if (!diff.length) return { ok: "Sin cambios" };

  const now = new Date();
  const r = await orders.updateOne(
    { _id: order._id, updatedAt: order.updatedAt },
    {
      $set: { customer: customer as typeof order.customer, updatedAt: now },
      $push: { statusHistory: { status: order.status, at: now, by: admin.email, note: `👤 Datos del cliente: ${diff.join(", ")}` } },
    },
  );
  if (!r.modifiedCount) return { error: "El pedido cambió mientras tanto. Recarga e intenta de nuevo." };
  changed(false);
  return { ok: "Datos guardados" };
}

const fmtDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(d);

/* ------------------------------- Inventario ------------------------------- */

/**
 * Reparte el stock de esas piezas entre los pedidos en espera (forzados primero, después
 * por fecha de entrega). Devuelve el texto para el admin.
 */
async function rebalance(by: string, slugs: string[] | undefined, reason: string) {
  const client = await clientPromise;
  const db = await collections();
  const session = client.startSession();
  let changes: Rebalanced[] = [];
  try {
    await session.withTransaction(async () => {
      changes = await rebalanceStock(db, session, by, slugs, reason);
    });
  } finally {
    await session.endSession();
  }
  return describeRebalance(changes);
}

function describeRebalance(changes: Rebalanced[]) {
  const given = changes.filter((c) => c.qty > 0).map((c) => `${c.code} +${c.qty}`);
  const taken = changes.filter((c) => c.qty < 0).map((c) => `${c.code} ${c.qty}`);
  return [given.length && ` · asignado a ${given.join(", ")}`, taken.length && ` · vuelve a producir en ${taken.join(", ")}`]
    .filter(Boolean)
    .join("");
}

/** Tras un ingreso de stock: se reparte entre los pedidos que esperan esa pieza */
const allocate = (slug: string, by: string, reason: string) => rebalance(by, [slug], reason);

/**
 * Movimiento de stock manual:
 *  - ingreso: suma unidades impresas al almacén
 *  - ajuste:  fija el stock físico al valor contado (registra la diferencia)
 */
export async function moveStock(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const slug = str(form, "slug");
  const variantId = str(form, "variantId");
  const ck = str(form, "colorKey") || undefined;
  const type = str(form, "type");
  const qty = int(form, "qty");
  const note = str(form, "note") || undefined;
  if (!["ingreso", "ajuste"].includes(type)) return { error: "Movimiento inválido" };
  if (Number.isNaN(qty) || (type === "ingreso" ? qty <= 0 : qty < 0) || qty > 100000) {
    return { error: type === "ingreso" ? "Ingresa una cantidad mayor a 0" : "El stock contado no puede ser negativo" };
  }

  const { products, stockMovements } = await collections();
  const product = await products.findOne({ slug, "variants.id": variantId });
  const variant = product?.variants.find((v) => v.id === variantId);
  const stock = ck ? variant?.colorStock?.find((c) => c.key === ck)?.stock : variant?.stock;
  if (!product || !variant || !stock) return { error: "Variante no encontrada" };

  const delta = type === "ingreso" ? qty : qty - stock.onHand;
  if (delta === 0) return { ok: "Sin cambios" };
  const now = new Date();
  // El filtro por onHand evita pisar un cambio simultáneo (ej. un despacho)
  const match = ck
    ? { id: variantId, colorStock: { $elemMatch: { key: ck, "stock.onHand": stock.onHand } } }
    : { id: variantId, "stock.onHand": stock.onHand };
  const target = stockTarget(variantId, ck);
  const movement = {
    productSlug: slug,
    variantId,
    ...(ck ? { colorKey: ck } : {}),
    type: type as "ingreso" | "ajuste",
    qty: delta,
    note,
    by: admin.email,
    at: now,
  };
  const done = (assignedNote: string) => {
    changed();
    return { ok: (type === "ingreso" ? `+${qty} en almacén` : `Stock ajustado (${delta > 0 ? "+" : ""}${delta})`) + assignedNote };
  };

  if (delta > 0) {
    const r = await products.updateOne(
      { slug, variants: { $elemMatch: match } },
      { $inc: { [`${target.path}.onHand`]: delta }, $set: { updatedAt: now } },
      { arrayFilters: target.arrayFilters },
    );
    if (!r.modifiedCount) return { error: "El stock cambió mientras tanto. Recarga e intenta de nuevo." };
    await stockMovements.insertOne(movement);
    return done(await allocate(slug, admin.email, type === "ingreso" ? "ingreso de stock" : "ajuste de stock"));
  }

  // Bajó el stock: en la misma transacción, los pedidos en espera que tenían esas piezas
  // reservadas las devuelven (primero los de entrega más lejana) y vuelven a "a producir".
  // Sólo se rechaza si lo que falta está apartado por pedidos ya armados ("listo").
  const client = await clientPromise;
  const db = await collections();
  const session = client.startSession();
  let changes: Rebalanced[] = [];
  try {
    await session.withTransaction(async () => {
      const r = await db.products.updateOne(
        { slug, variants: { $elemMatch: match } },
        { $inc: { [`${target.path}.onHand`]: delta }, $set: { updatedAt: now } },
        { arrayFilters: target.arrayFilters, session },
      );
      if (!r.modifiedCount) throw new StatusError("El stock cambió mientras tanto. Recarga e intenta de nuevo.");
      await db.stockMovements.insertOne(movement, { session });
      changes = await rebalanceStock(db, session, admin.email, [slug], "baja de stock en almacén");
      const after = await db.products.findOne({ slug }, { session });
      const v = after?.variants.find((x) => x.id === variantId);
      const s = ck ? v?.colorStock?.find((c) => c.key === ck)?.stock : v?.stock;
      if (s && s.reserved > s.onHand) {
        throw new StatusError(
          `Hay ${s.reserved} reservada(s) en pedidos ya listos para despachar: el conteo no puede ser menor. Despacha o cancela esos pedidos primero.`,
        );
      }
    });
  } catch (e) {
    if (e instanceof StatusError) return { error: e.message };
    throw e;
  } finally {
    await session.endSession();
  }
  return done(describeRebalance(changes));
}

export async function setLowStock(form: FormData) {
  await requireAdmin();
  const value = str(form, "lowStockAt");
  const n = value === "" ? null : Math.max(0, int(form, "lowStockAt"));
  const target = stockTarget(str(form, "variantId"), str(form, "colorKey") || undefined);
  const { products } = await collections();
  await products.updateOne(
    { slug: str(form, "slug") },
    n === null || Number.isNaN(n) ? { $unset: { [`${target.path}.lowStockAt`]: "" } } : { $set: { [`${target.path}.lowStockAt`]: n } },
    { arrayFilters: target.arrayFilters },
  );
  changed(false);
}

/**
 * Ingreso de piezas impresas en otra combinación de colores.
 * Campos: slug, variantId, qty, note y `color:<partId>` por cada parte.
 */
export async function addColorStock(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const slug = str(form, "slug");
  const variantId = str(form, "variantId");
  const qty = int(form, "qty");
  const note = str(form, "note") || undefined;
  if (Number.isNaN(qty) || qty <= 0 || qty > 100000) return { error: "Ingresa una cantidad mayor a 0" };

  const { products, filaments, stockMovements } = await collections();
  const product = await products.findOne({ slug, "variants.id": variantId });
  const variant = product?.variants.find((v) => v.id === variantId);
  const modelDoc = variant?.model3d ?? product?.model3d;
  if (!product || !variant || !modelDoc) return { error: "Variante no encontrada" };

  // Combinación completa y válida (los colores bloqueados no se aceptan)
  const { model } = toModel(modelDoc, allowedFilaments(product, await filaments.find().toArray()));
  const colors: Record<string, string> = {};
  for (const part of model.parts) {
    const color = str(form, `color:${part.id}`) || part.defaultColor;
    if (color !== part.defaultColor && !(part.editable && part.palette?.includes(color))) {
      return { error: `Color no permitido en ${part.label}` };
    }
    colors[part.id] = color;
  }
  if (model.parts.every((part) => colors[part.id] === part.defaultColor)) {
    return { error: "Son los colores originales: usa el ingreso de la fila principal" };
  }

  const ck = colorKey(colors);
  const now = new Date();
  const exists = variant.colorStock?.some((c) => c.key === ck);
  const target = stockTarget(variantId, ck);
  await products.updateOne(
    { slug },
    exists
      ? { $inc: { [`${target.path}.onHand`]: qty }, $set: { updatedAt: now } }
      : { $push: { "variants.$[v].colorStock": { key: ck, colors, stock: { onHand: qty, reserved: 0 } } }, $set: { updatedAt: now } },
    { arrayFilters: exists ? target.arrayFilters : [{ "v.id": variantId }] },
  );
  await stockMovements.insertOne({ productSlug: slug, variantId, colorKey: ck, type: "ingreso", qty, note, by: admin.email, at: now });
  const assignedNote = await allocate(slug, admin.email, "ingreso de stock en otros colores");
  changed();
  return { ok: `+${qty} en almacén${assignedNote}` };
}

/**
 * Revisa todo el stock libre y lo asigna a los pedidos que esperan esas piezas
 * (ej. stock cargado antes de un cambio de color por defecto)
 */
/** Vuelve a repartir todo el stock entre los pedidos en espera (forzados primero, después por fecha) */
export async function allocateAll(): Promise<ActionState> {
  const admin = await requireAdmin();
  const note = await rebalance(admin.email, undefined, "reparto manual desde Inventario");
  changed();
  return { ok: note ? `Stock repartido${note}` : "El stock ya está repartido según las fechas de entrega" };
}

/** Quita una combinación de colores sin stock ni reservas */
export async function removeColorStock(form: FormData) {
  await requireAdmin();
  const { products } = await collections();
  await products.updateOne(
    { slug: str(form, "slug") },
    { $pull: { "variants.$[v].colorStock": { key: str(form, "colorKey"), "stock.onHand": 0, "stock.reserved": 0 } } },
    { arrayFilters: [{ "v.id": str(form, "variantId") }] },
  );
  changed();
}

/* ------------------------- Productos y bloqueos ---------------------------- */

export async function setVariantActive(form: FormData) {
  await requireAdmin();
  const { products } = await collections();
  await products.updateOne(
    { slug: str(form, "slug") },
    { $set: { "variants.$[v].active": form.get("active") === "1", updatedAt: new Date() } },
    { arrayFilters: [{ "v.id": str(form, "variantId") }] },
  );
  changed();
}

export async function setProductFlag(form: FormData) {
  await requireAdmin();
  const field = str(form, "field");
  if (field !== "active" && field !== "published") return;
  const { products } = await collections();
  await products.updateOne(
    { slug: str(form, "slug") },
    { $set: { [field]: form.get("value") === "1", updatedAt: new Date() }, ...(field === "published" ? { $addToSet: { adminFields: "published" } } : {}) },
  );
  changed();
}

/**
 * Precios de un producto: precio, precio anterior (oferta), precio por variante (vacío = el del
 * producto) y precio de cada tamaño de pack. Quedan marcados para que el seed no los pise.
 */
export async function saveProductPrices(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const slug = str(form, "slug");
  const { products } = await collections();
  const product = await products.findOne({ slug });
  if (!product) return { error: "Producto no encontrado" };

  const money = (key: string) => {
    const raw = str(form, key).replace(",", ".");
    if (raw === "") return null;
    const n = Math.round(Number(raw) * 100) / 100;
    return Number.isFinite(n) && n >= 0 && n <= 1_000_000 ? n : NaN;
  };
  const price = money("price");
  if (price === null || Number.isNaN(price)) return { error: "Precio inválido" };
  const compareAt = money("compareAtPrice");
  if (Number.isNaN(compareAt)) return { error: "Precio anterior inválido" };
  if (compareAt !== null && compareAt <= price) return { error: "El precio anterior (tachado) debe ser mayor al precio" };

  const $set: Record<string, unknown> = { price, updatedAt: new Date() };
  const $unset: Record<string, ""> = {};
  const fields = ["price", "compareAtPrice"];
  if (compareAt === null) $unset.compareAtPrice = "";
  else $set.compareAtPrice = compareAt;

  for (const [i, v] of product.variants.entries()) {
    if (!form.has(`variant:${v.id}`)) continue;
    const p = money(`variant:${v.id}`);
    if (Number.isNaN(p)) return { error: `Precio inválido en ${v.name || v.id}` };
    if (p === null) $unset[`variants.${i}.price`] = "";
    else $set[`variants.${i}.price`] = p;
    fields.push(`variant:${v.id}:price`);
  }
  for (const [i, s] of (product.bundle?.sizes ?? []).entries()) {
    if (!form.has(`size:${s.id}`)) continue;
    const p = money(`size:${s.id}`);
    if (p === null || Number.isNaN(p)) return { error: `Precio inválido en ${s.name}` };
    $set[`bundle.sizes.${i}.price`] = p;
    fields.push(`size:${s.id}:price`);
  }

  await products.updateOne(
    { _id: product._id },
    { $set, ...(Object.keys($unset).length ? { $unset } : {}), $addToSet: { adminFields: { $each: fields } } },
  );
  changed();
  return { ok: "Precios guardados" };
}

export async function setBlockedFilaments(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const { products, filaments } = await collections();
  const known = new Set((await filaments.find({}, { projection: { _id: 1 } }).toArray()).map((f) => f._id));
  const blocked = form.getAll("blocked").map(String).filter((id) => known.has(id));
  await products.updateOne({ slug: str(form, "slug") }, { $set: { blockedFilaments: blocked, updatedAt: new Date() } });
  changed();
  return { ok: blocked.length ? `${blocked.length} color(es) bloqueado(s)` : "Todos los colores habilitados" };
}

/* ------------------------------- Filamentos ------------------------------- */

const HEX = /^#[0-9a-f]{6}$/i;
const slugify = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export async function saveFilament(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const name = str(form, "name");
  const hex = str(form, "hex");
  const id = str(form, "id") || slugify(name);
  if (!name || !id) return { error: "Falta el nombre" };
  if (!HEX.test(hex)) return { error: "Color inválido (formato #RRGGBB)" };
  const translucent = form.get("translucent") === "on";
  const { filaments } = await collections();
  const now = new Date();
  if (str(form, "id")) {
    await filaments.updateOne(
      { _id: id },
      translucent
        ? { $set: { name, hex: hex.toUpperCase(), opacity: TRANSLUCENT_OPACITY, updatedAt: now } }
        : { $set: { name, hex: hex.toUpperCase(), updatedAt: now }, $unset: { opacity: "" } },
    );
  } else {
    if (await filaments.findOne({ _id: id })) return { error: `Ya existe un filamento "${id}"` };
    const last = await filaments.find().sort({ order: -1 }).limit(1).next();
    await filaments.insertOne({ _id: id, name, hex: hex.toUpperCase(), ...(translucent ? { opacity: TRANSLUCENT_OPACITY } : {}), active: true, order: (last?.order ?? -1) + 1, createdAt: now, updatedAt: now });
  }
  changed();
  return { ok: "Guardado" };
}

export async function setFilamentActive(form: FormData) {
  await requireAdmin();
  const { filaments } = await collections();
  await filaments.updateOne({ _id: str(form, "id") }, { $set: { active: form.get("active") === "1", updatedAt: new Date() } });
  changed();
}


/* ---------------------------------- Fotos --------------------------------- */

/** "product" = fotos del producto; si no, el id de la variante */
export type ImageTarget = "product" | string;

/** Carpeta de Cloudinary del producto (igual que `pnpm upload:cloudinary`) */
const productFolder = (p: Pick<ProductDoc, "slug" | "categorySlugs">) => `${ROOT_FOLDER}/${p.categorySlugs[0] ?? "otros"}/${p.slug}`;

/** Dónde están las fotos del objetivo dentro del documento, y su lista actual */
function imageSlot(product: ProductDoc, target: ImageTarget) {
  if (target === "product") {
    return { path: "images", field: "images", label: product.name, images: product.images ?? [] };
  }
  const i = product.variants.findIndex((v) => v.id === target);
  if (i === -1) return null;
  const v = product.variants[i];
  return { path: `variants.${i}.images`, field: `variant:${v.id}:images`, label: `${product.name} – ${v.name || v.id}`, images: v.images ?? [] };
}

/** Guarda la lista de fotos del objetivo (vacía en una variante = usa las del producto) */
async function saveImages(product: ProductDoc, slot: NonNullable<ReturnType<typeof imageSlot>>, images: ImageDoc[]) {
  const { products } = await collections();
  const empty = images.length === 0 && slot.path !== "images";
  await products.updateOne(
    { _id: product._id },
    {
      ...(empty ? { $unset: { [slot.path]: "" } } : {}),
      $set: { ...(empty ? {} : { [slot.path]: images }), updatedAt: new Date() },
      // Que `pnpm db:seed --update` no pise las fotos cargadas desde el admin
      $addToSet: { adminFields: slot.field },
    },
  );
  changed();
}

/** Firma para subir fotos de este producto directo a Cloudinary desde el navegador */
export async function signProductImageUpload(slug: string) {
  await requireAdmin();
  const { products } = await collections();
  const product = await products.findOne({ slug }, { projection: { slug: 1, categorySlugs: 1 } });
  if (!product) return { error: "Producto no encontrado" } as const;
  const signed = signUpload(productFolder(product));
  if (!signed) return { error: "Faltan las variables de Cloudinary en el servidor (CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME)" } as const;
  return { ok: signed } as const;
}

/** Agrega al final las fotos ya subidas a Cloudinary */
export async function addProductImages(
  slug: string,
  target: ImageTarget,
  uploaded: { url: string; publicId: string; width?: number; height?: number }[],
): Promise<ActionState> {
  await requireAdmin();
  const { products } = await collections();
  const product = await products.findOne({ slug });
  if (!product) return { error: "Producto no encontrado" };
  const slot = imageSlot(product, target);
  if (!slot) return { error: "Variante no encontrada" };
  const folder = `${productFolder(product)}/`;
  const valid = uploaded.filter((u) => isOwnImageUrl(u.url) && u.publicId.startsWith(folder));
  if (!valid.length) return { error: "No se recibió ninguna foto válida" };

  const added: ImageDoc[] = valid.map((u) => ({
    url: u.url,
    publicId: u.publicId,
    alt: slot.label,
    ...(Number.isFinite(u.width) && Number.isFinite(u.height) ? { width: u.width, height: u.height } : {}),
  }));
  await saveImages(product, slot, [...slot.images, ...added]);
  return { ok: `${added.length} foto(s) agregada(s)` };
}

/** Borrar, mover o marcar como principal una foto (se identifica por su URL) */
export async function editProductImage(
  slug: string,
  target: ImageTarget,
  url: string,
  op: "remove" | "main" | "left" | "right",
): Promise<ActionState> {
  await requireAdmin();
  const { products } = await collections();
  const product = await products.findOne({ slug });
  if (!product) return { error: "Producto no encontrado" };
  const slot = imageSlot(product, target);
  if (!slot) return { error: "Variante no encontrada" };
  const images = [...slot.images];
  const i = images.findIndex((img) => img.url === url);
  if (i === -1) return { error: "La foto ya no está (recarga la página)" };

  const [img] = images.splice(i, 1);
  if (op === "main") images.unshift(img);
  else if (op === "left") images.splice(Math.max(0, i - 1), 0, img);
  else if (op === "right") images.splice(Math.min(images.length, i + 1), 0, img);
  await saveImages(product, slot, images);

  // Si nadie más la usa (otra variante, otro producto, un pack), se borra de Cloudinary
  if (op === "remove" && img.publicId) {
    const stillUsed = await products.countDocuments({
      $or: [
        { "images.publicId": img.publicId },
        { "variants.images.publicId": img.publicId },
        { "bundle.sizes.images.publicId": img.publicId },
      ],
    });
    if (!stillUsed) await destroyImage(img.publicId);
  }
  return { ok: op === "remove" ? "Foto eliminada" : "Orden guardado" };
}

