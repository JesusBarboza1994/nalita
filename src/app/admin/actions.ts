"use server";

import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { createSession, deleteSession, requireAdmin, verifyPassword } from "@/lib/auth/session";
import { CATALOG_TAG } from "@/lib/catalog";
import { formatPrice } from "@/lib/format";
import { TRANSLUCENT_OPACITY } from "@/config/filaments";
import { allowedFilaments, toModel } from "@/lib/db/catalog-map";
import { clientPromise, collections } from "@/lib/db/mongo";
import { allocateToOrders } from "@/lib/orders/allocate";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/db/schema";
import { changeOrderStatus, StatusError } from "@/lib/orders/status";
import { colorKey, stockTarget } from "@/lib/stock-colors";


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
    await changeOrderStatus(code, to, admin.email, str(form, "note") || undefined);
  } catch (err) {
    if (err instanceof StatusError) return { error: err.message };
    throw err;
  }
  changed();
  return { ok: "Estado actualizado" };
}

export async function setOrderPaid(form: FormData) {
  await requireAdmin();
  const { orders } = await collections();
  await orders.updateOne(
    { code: str(form, "code") },
    { $set: { "payment.paid": form.get("paid") === "1", updatedAt: new Date() } },
  );
  changed(false);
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

/* ------------------------------- Inventario ------------------------------- */

/** Tras un ingreso: el stock libre va a los pedidos que esperan esa pieza. Devuelve el texto para el admin */
async function allocate(slug: string, variantId: string, key: string | undefined, by: string) {
  const client = await clientPromise;
  const db = await collections();
  const session = client.startSession();
  let assigned: { code: string; qty: number }[] = [];
  try {
    await session.withTransaction(async () => {
      assigned = await allocateToOrders(db, session, slug, variantId, key, by);
    });
  } finally {
    await session.endSession();
  }
  return assigned.length ? ` · asignado a ${assigned.map((a) => `${a.code} (${a.qty})`).join(", ")}` : "";
}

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

  // Lo reservado ya está apartado para pedidos: el conteo no puede quedar por debajo
  if (type === "ajuste" && qty < stock.reserved) {
    return { error: `Hay ${stock.reserved} reservada(s) para pedidos: el conteo no puede ser menor. Cancela o despacha esos pedidos primero.` };
  }
  const delta = type === "ingreso" ? qty : qty - stock.onHand;
  if (delta === 0) return { ok: "Sin cambios" };
  const now = new Date();
  // El filtro por onHand evita pisar un cambio simultáneo (ej. un despacho)
  const match = ck
    ? { id: variantId, colorStock: { $elemMatch: { key: ck, "stock.onHand": stock.onHand } } }
    : { id: variantId, "stock.onHand": stock.onHand };
  const target = stockTarget(variantId, ck);
  const r = await products.updateOne(
    { slug, variants: { $elemMatch: match } },
    { $inc: { [`${target.path}.onHand`]: delta }, $set: { updatedAt: now } },
    { arrayFilters: target.arrayFilters },
  );
  if (!r.modifiedCount) return { error: "El stock cambió mientras tanto. Recarga e intenta de nuevo." };
  await stockMovements.insertOne({
    productSlug: slug,
    variantId,
    ...(ck ? { colorKey: ck } : {}),
    type: type as "ingreso" | "ajuste",
    qty: delta,
    note,
    by: admin.email,
    at: now,
  });
  const assignedNote = delta > 0 ? await allocate(slug, variantId, ck, admin.email) : "";
  changed();
  return { ok: (type === "ingreso" ? `+${qty} en almacén` : `Stock ajustado (${delta > 0 ? "+" : ""}${delta})`) + assignedNote };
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
  const assignedNote = await allocate(slug, variantId, ck, admin.email);
  changed();
  return { ok: `+${qty} en almacén${assignedNote}` };
}

/**
 * Revisa todo el stock libre y lo asigna a los pedidos que esperan esas piezas
 * (ej. stock cargado antes de un cambio de color por defecto)
 */
export async function allocateAll(): Promise<ActionState> {
  const admin = await requireAdmin();
  const { products } = await collections();
  const docs = await products.find({ bundle: { $exists: false } }, { projection: { slug: 1, variants: 1 } }).toArray();
  const notes: string[] = [];
  for (const p of docs) {
    for (const v of p.variants) {
      const stocks = [{ key: undefined, stock: v.stock }, ...(v.colorStock ?? []).map((c) => ({ key: c.key, stock: c.stock }))];
      for (const s of stocks) {
        if (s.stock.onHand - s.stock.reserved <= 0) continue;
        const note = await allocate(p.slug, v.id, s.key, admin.email);
        if (note) notes.push(`${p.slug}${note}`);
      }
    }
  }
  changed();
  return { ok: notes.length ? notes.join(" · ") : "No hay pedidos esperando piezas que estén en stock" };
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
