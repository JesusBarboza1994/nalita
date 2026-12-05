// Sube a Cloudinary las fotos y modelos 3D que usa la web, ordenados por producto:
//
//   nalita3d/<categoria>/<producto>/<archivo>
//
// La categoría es la primera de `categorySlugs`. La lista de archivos sale del
// catálogo (src/lib/data/*.ts): imágenes del producto, de variantes y de packs, y
// modelos 3D. Se saltan los placeholders .svg.
//
// Genera data/cloudinary-manifest.json (ruta local → public_id + secure_url).
//
// Uso:  pnpm upload:cloudinary            (salta lo ya subido sin cambios)
//       pnpm upload:cloudinary --force    (vuelve a subir todo)
//       pnpm upload:cloudinary --prune    (además borra de Cloudinary lo que ya no está en el manifest)
//
// Requiere en .env.local: CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET y
// CLOUDINARY_CLOUD_NAME (o CLOUD_NAME).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { createJiti } from "jiti";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const manifestPath = join(root, "data/cloudinary-manifest.json");
const force = process.argv.includes("--force");
const prune = process.argv.includes("--prune");

const cloudName = process.env.CLOUDINARY_CLOUD_NAME || process.env.CLOUD_NAME;
const apiKey = process.env.CLOUDINARY_API_KEY;
const apiSecret = process.env.CLOUDINARY_API_SECRET;
if (!cloudName || !apiKey || !apiSecret) {
  console.error("Faltan CLOUDINARY_CLOUD_NAME/CLOUD_NAME, CLOUDINARY_API_KEY o CLOUDINARY_API_SECRET");
  process.exit(1);
}

export const ROOT_FOLDER = "nalita3d";
const IMAGE_EXTS = [".png", ".jpg", ".jpeg", ".webp", ".avif"];

/* ---------------- Lista de archivos desde el catálogo ---------------- */

const jiti = createJiti(import.meta.url, { alias: { "@": join(root, "src") } });
const { products } = await jiti.import(join(root, "src/lib/data/products.ts"));

/** Rutas web (/products/x.png, /models/y.glb) usadas por un producto */
function productSrcs(p) {
  const srcs = [];
  const add = (src) => src && !srcs.includes(src) && srcs.push(src);
  p.images.forEach((i) => add(i.src));
  add(p.model3d?.src);
  for (const v of p.variants) {
    (v.images ?? []).forEach((i) => add(i.src));
    add(v.model3d?.src);
  }
  for (const s of p.bundle?.sizes ?? []) (s.images ?? []).forEach((i) => add(i.src));
  return srcs;
}

const previous = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : { assets: [] };
const prevByPath = new Map(previous.assets.map((a) => [a.path, a]));

function collect() {
  const items = new Map(); // por ruta local: un archivo pertenece a un solo producto (el primero que lo usa)
  for (const p of products) {
    const category = p.categorySlugs[0];
    for (const src of productSrcs(p)) {
      if (src.endsWith(".svg")) continue;
      const path = join("public", src);
      if (items.has(path)) continue;
      const file = join(root, path);
      if (!existsSync(file)) {
        // Los archivos ya subidos no se guardan en el repo: se conservan tal cual en el manifest
        const prev = prevByPath.get(path);
        if (prev?.secureUrl) items.set(path, { path, remote: prev });
        else console.warn(`! ${path} no existe y no está en Cloudinary (producto ${p.slug})`);
        continue;
      }
      const ext = extname(src).toLowerCase();
      const isImage = IMAGE_EXTS.includes(ext);
      const folder = `${ROOT_FOLDER}/${category}/${p.slug}`;
      items.set(path, {
        path,
        file,
        productSlug: p.slug,
        category,
        kind: isImage ? "image" : "model",
        resourceType: isImage ? "image" : "raw",
        folder,
        // En recursos raw el public_id debe incluir la extensión.
        publicId: `${folder}/${isImage ? basename(src, ext) : basename(src)}`,
        bytes: statSync(file).size,
      });
    }
  }
  return [...items.values()];
}

/* ---------------- API de Cloudinary ---------------- */

function sign(params) {
  const str = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(str + apiSecret).digest("hex");
}

async function upload(item) {
  const params = {
    asset_folder: item.folder,
    overwrite: "true",
    public_id: item.publicId,
    timestamp: Math.floor(Date.now() / 1000),
  };
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.append(k, String(v));
  form.append("api_key", apiKey);
  form.append("signature", sign(params));
  form.append("file", new Blob([readFileSync(item.file)]), basename(item.file));

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${item.resourceType}/upload`, {
    method: "POST",
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `HTTP ${res.status}`);
  return json;
}

const adminAuth = "Basic " + Buffer.from(`${apiKey}:${apiSecret}`).toString("base64");
const admin = (path, init = {}) =>
  fetch(`https://api.cloudinary.com/v1_1/${cloudName}${path}`, {
    ...init,
    headers: { Authorization: adminAuth, ...init.headers },
  }).then(async (r) => {
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(json?.error?.message || `HTTP ${r.status}`);
    return json;
  });

/** public_ids bajo ROOT_FOLDER en Cloudinary, por resource_type */
async function listRemote(resourceType) {
  const ids = [];
  let cursor;
  do {
    const q = new URLSearchParams({ prefix: `${ROOT_FOLDER}/`, max_results: "500" });
    if (cursor) q.set("next_cursor", cursor);
    const r = await admin(`/resources/${resourceType}/upload?${q}`);
    ids.push(...r.resources.map((x) => x.public_id));
    cursor = r.next_cursor;
  } while (cursor);
  return ids;
}

async function deleteRemote(resourceType, ids) {
  for (let i = 0; i < ids.length; i += 100) {
    const q = new URLSearchParams();
    ids.slice(i, i + 100).forEach((id) => q.append("public_ids[]", id));
    await admin(`/resources/${resourceType}/upload?${q}`, { method: "DELETE" });
  }
}

/* ---------------- Subida ---------------- */

const items = collect();
const results = [];
const failures = [];
const CONCURRENCY = 3;
let next = 0;

async function worker() {
  while (next < items.length) {
    const item = items[next++];
    if (item.remote) {
      results.push(item.remote);
      console.log(`= ${item.remote.publicId} (sólo en Cloudinary)`);
      continue;
    }
    const prev = prevByPath.get(item.path);
    if (!force && prev?.secureUrl && prev.bytes === item.bytes && prev.publicId === item.publicId) {
      results.push(prev);
      console.log(`= ${item.publicId} (ya subido)`);
      continue;
    }
    const mb = (item.bytes / 1024 / 1024).toFixed(1);
    try {
      const r = await upload(item);
      results.push({
        path: item.path,
        productSlug: item.productSlug,
        category: item.category,
        kind: item.kind,
        resourceType: r.resource_type,
        publicId: r.public_id,
        secureUrl: r.secure_url,
        format: r.format ?? extname(item.path).slice(1).toLowerCase(),
        bytes: item.bytes,
        width: r.width,
        height: r.height,
        version: r.version,
      });
      console.log(`✓ ${item.publicId} (${mb} MB)`);
    } catch (err) {
      failures.push({ path: item.path, bytes: item.bytes, error: err.message });
      console.error(`✗ ${item.path} (${mb} MB): ${err.message}`);
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, worker));

results.sort((a, b) => a.publicId.localeCompare(b.publicId));
mkdirSync(dirname(manifestPath), { recursive: true });
writeFileSync(
  manifestPath,
  JSON.stringify({ cloudName, generatedAt: new Date().toISOString(), assets: results, failures }, null, 2) + "\n",
);
console.log(`\n${results.length} subidos/al día, ${failures.length} fallidos → ${relative(root, manifestPath)}`);

if (prune && !failures.length) {
  const keep = new Set(results.map((a) => a.publicId));
  for (const type of ["image", "raw"]) {
    const stale = (await listRemote(type)).filter((id) => !keep.has(id));
    if (!stale.length) continue;
    await deleteRemote(type, stale);
    stale.forEach((id) => console.log(`- ${id} (borrado)`));
  }
}

if (failures.length) process.exitCode = 1;
