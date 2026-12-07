// Carga el catálogo del código (src/lib/data, src/config/filaments.ts) en MongoDB,
// con las URLs de Cloudinary de data/cloudinary-manifest.json, y crea los índices.
//
// Uso:  pnpm db:seed             inserta lo que falta; no toca lo que ya existe
//       pnpm db:seed --update    además actualiza el contenido de lo existente
//                                (nunca toca stock, bloqueos ni filamentos ya creados)
//
// Requiere MONGO_URI en .env.local (y opcional MONGO_DB). Correr antes
// `pnpm upload:cloudinary` para que el manifest esté al día.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createJiti } from "jiti";
import { MongoClient } from "mongodb";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const update = process.argv.includes("--update");

if (!process.env.MONGO_URI) {
  console.error("Falta MONGO_URI");
  process.exit(1);
}

const jiti = createJiti(import.meta.url, { alias: { "@": join(root, "src") } });
const { products } = await jiti.import(join(root, "src/lib/data/products.ts"));
const { categories } = await jiti.import(join(root, "src/lib/data/categories.ts"));
const { seedFilaments: filaments } = await jiti.import(join(root, "src/config/filaments.ts"));

const manifestPath = join(root, "data/cloudinary-manifest.json");
if (!existsSync(manifestPath)) {
  console.error("Falta data/cloudinary-manifest.json: corré antes `pnpm upload:cloudinary`");
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const assetByPath = new Map(manifest.assets.map((a) => [a.path, a]));

/* --------------------------- Conversión de datos --------------------------- */

const missing = new Set();
function asset(src) {
  const a = assetByPath.get(join("public", src));
  if (!a) {
    missing.add(src);
    return { url: src, publicId: "" };
  }
  return { url: a.secureUrl, publicId: a.publicId, width: a.width, height: a.height };
}

const image = (i) => {
  const { width, height, ...a } = asset(i.src);
  return clean({ ...a, alt: i.alt, fit: i.fit, width, height });
};
const images = (list) => (list?.length ? list.map(image) : undefined);
const model = (m) => {
  if (!m) return undefined;
  const { src, ...rest } = m;
  const { url, publicId } = asset(src);
  return clean({ url, publicId, ...rest });
};

/** Quita las claves undefined (Mongo las guardaría como null) */
function clean(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

const emptyStock = () => ({ onHand: 0, reserved: 0 });

function toProductDoc(p, now) {
  // Todo producto tiene al menos una variante: ahí vive el stock.
  const variants = p.variants.length
    ? p.variants.map((v) =>
        clean({
          id: v.id,
          sku: v.sku,
          name: v.name,
          options: v.options,
          price: v.price,
          compareAtPrice: v.compareAtPrice,
          images: images(v.images),
          keywords: v.keywords,
          model3d: model(v.model3d),
          active: v.available !== false,
          stock: emptyStock(),
        }),
      )
    : [{ id: "default", sku: p.slug.toUpperCase(), name: "", options: {}, active: true, stock: emptyStock() }];

  return clean({
    slug: p.slug,
    name: p.name,
    shortDescription: p.shortDescription,
    description: p.description,
    categorySlugs: p.categorySlugs,
    price: p.price,
    compareAtPrice: p.compareAtPrice,
    images: p.images.map(image),
    options: p.options,
    variants,
    model3d: model(p.model3d),
    keywords: p.keywords,
    specs: p.specs,
    featured: p.featured,
    isNew: p.isNew,
    customizable: p.customizable,
    leadTimeDays: p.leadTimeDays,
    bundle: p.bundle && {
      ...p.bundle,
      sizes: p.bundle.sizes.map((s) => clean({ ...s, images: images(s.images) })),
    },
    labelOption: p.labelOption,
    published: p.published !== false,
    active: true,
    blockedFilaments: [],
    createdAt: new Date(p.createdAt),
    updatedAt: now,
  });
}

/* --------------------------------- Seed ---------------------------------- */

const now = new Date();
const productDocs = products.map((p) => toProductDoc(p, now));
if (missing.size) {
  console.error("Archivos sin subir a Cloudinary (corré `pnpm upload:cloudinary`):");
  missing.forEach((s) => console.error("  " + s));
  process.exit(1);
}

const client = new MongoClient(process.env.MONGO_URI);
await client.connect();
const db = client.db(process.env.MONGO_DB || undefined);
console.log(`Base de datos: ${db.databaseName}`);

const col = {
  categories: db.collection("categories"),
  products: db.collection("products"),
  filaments: db.collection("filaments"),
  orders: db.collection("orders"),
  stockMovements: db.collection("stock_movements"),
  users: db.collection("users"),
};

try {
  /* Índices */
  await col.categories.createIndex({ slug: 1 }, { unique: true });
  await col.products.createIndex({ slug: 1 }, { unique: true });
  await col.products.createIndex({ "variants.sku": 1 }, { unique: true });
  await col.products.createIndex({ categorySlugs: 1, published: 1 });
  await col.filaments.createIndex({ order: 1 });
  await col.orders.createIndex({ code: 1 }, { unique: true });
  await col.orders.createIndex({ status: 1, dispatchBy: 1, createdAt: 1 });
  await col.orders.createIndex({ "customer.phone": 1 });
  await col.stockMovements.createIndex({ productSlug: 1, variantId: 1, at: -1 });
  await col.stockMovements.createIndex({ orderCode: 1 });
  await col.users.createIndex({ email: 1 }, { unique: true });

  /* Categorías */
  for (const c of categories) {
    const { id, ...data } = c;
    const doc = clean({ ...data, updatedAt: now });
    const r = await col.categories.updateOne(
      { slug: c.slug },
      update ? { $set: doc, $setOnInsert: { createdAt: now } } : { $setOnInsert: { ...doc, createdAt: now } },
      { upsert: true },
    );
    log("categoría", c.slug, r);
  }

  /* Filamentos: el seed sólo agrega los que faltan; después se gestionan desde el admin */
  for (const [order, f] of filaments.entries()) {
    const r = await col.filaments.updateOne(
      { _id: f.id },
      { $setOnInsert: { name: f.name, hex: f.hex, ...(f.opacity ? { opacity: f.opacity } : {}), active: true, order, createdAt: now, updatedAt: now } },
      { upsert: true },
    );
    log("filamento", f.id, r);
  }

  /* Productos */
  for (const doc of productDocs) {
    const existing = await col.products.findOne({ slug: doc.slug });
    if (!existing) {
      await col.products.insertOne(doc);
      console.log(`+ producto ${doc.slug}`);
      continue;
    }
    if (!update) {
      console.log(`= producto ${doc.slug}`);
      continue;
    }
    // Conserva lo que se gestiona desde el admin: stock (también el de otros colores), bloqueos,
    // y lo editado en el admin (adminFields: publicado, precios y fotos)
    const admin = new Set(existing.adminFields ?? []);
    const keep = (target, key, from) => {
      if (from[key] === undefined) delete target[key];
      else target[key] = from[key];
    };
    const prevVariants = new Map(existing.variants.map((v) => [v.id, v]));
    const variants = doc.variants.map((v) => {
      const prev = prevVariants.get(v.id);
      if (!prev) return v;
      const merged = { ...v, active: prev.active, stock: prev.stock, ...(prev.colorStock ? { colorStock: prev.colorStock } : {}) };
      if (admin.has(`variant:${v.id}:price`)) keep(merged, "price", prev);
      if (admin.has(`variant:${v.id}:images`)) keep(merged, "images", prev);
      return merged;
    });
    const { createdAt, active, blockedFilaments, ...content } = doc;
    for (const field of ["published", "price", "compareAtPrice", "images"]) if (admin.has(field)) keep(content, field, existing);
    if (content.bundle && existing.bundle) {
      const prevSizes = new Map(existing.bundle.sizes.map((s) => [s.id, s]));
      content.bundle = {
        ...content.bundle,
        sizes: content.bundle.sizes.map((s) => (admin.has(`size:${s.id}:price`) && prevSizes.has(s.id) ? { ...s, price: prevSizes.get(s.id).price } : s)),
      };
    }
    const $unset = Object.fromEntries(["compareAtPrice"].filter((k) => !(k in content) && k in existing).map((k) => [k, ""]));
    await col.products.updateOne({ _id: existing._id }, { $set: { ...content, variants }, ...(Object.keys($unset).length ? { $unset } : {}) });
    console.log(`~ producto ${doc.slug}`);
  }
} finally {
  await client.close();
}

function log(kind, id, r) {
  const mark = r.upsertedCount ? "+" : r.modifiedCount ? "~" : "=";
  console.log(`${mark} ${kind} ${id}`);
}
