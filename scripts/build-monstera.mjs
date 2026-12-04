// Arma la Monstera posavasos en 3D a partir del kit de impresión
// (models-src/posavasos_arbol_imanes_v8.3mf) y la guarda como
// models-src/generated/monstera_armada.glb, con un nodo por grupo de color.
//
// El .3mf trae las piezas acostadas para imprimir: maceta, tapa (tierra),
// 2 tallos con rama (cada punta tiene una cabeza para el imán) y una hoja con
// venas incrustadas. Este script clava los tallos en la tapa, los inclina hacia
// afuera y pega una hoja en cada cabeza, perpendicular a la punta del tallo
// (como queda con el imán).
//
// Uso:  node scripts/build-monstera.mjs           → genera el .glb armado
//       node scripts/build-3d-models.mjs monstera → lo comprime a public/models/monstera.glb
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { applyMatrix, read3mf } from "./lib/3mf.mjs";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const SRC = join(root, "models-src/posavasos_arbol_imanes_v8.3mf");
const OUT = join(root, "models-src/generated/monstera_armada.glb");

/* ------------------------------ Disposición ------------------------------ */

/**
 * Tallos: tipo (A o B, los dos del kit), azimut (grados, 270 = hacia el frente),
 * inclinación hacia afuera (grados), distancia al centro de la tapa (mm) y
 * giro de la curva (+1 / -1: hacia qué lado se curva el tallo).
 */
const STEMS = [
  { type: "A", azimuth: 225, lean: 20, radius: 10, side: 1 },
  { type: "B", azimuth: 315, lean: 22, radius: 10, side: -1 },
  { type: "A", azimuth: 45, lean: 16, radius: 9, side: -1 },
  { type: "B", azimuth: 135, lean: 18, radius: 9, side: 1 },
];
/**
 * Inclinación mínima de cada hoja respecto del piso (grados). La unión con imán
 * deja girar la hoja: las de arriba no quedan horizontales como un paraguas.
 */
const MIN_LEAF_TILT = 60;
/** Hojas que van con el color "oscuro" (el resto, "claro"), en orden de aparición */
const DARK_LEAVES = new Set([0, 3, 4, 7]);
/** Punto de la hoja donde va el imán (cara trasera, sobre la vena central) */
const LEAF_ANCHOR = [0, 24, 1.3];
/** De la muesca hacia la punta de la hoja */
const LEAF_AXIS = [0, -1, 0];

/* ------------------------------ Vectores ------------------------------ */

const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, s) => a.map((v) => v * s);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => mul(a, 1 / Math.hypot(...a));
/** Rotación que lleva la base (e1, e2, e3) a (f1, f2, f3): R = F·Eᵀ */
const basisMap = (E, F) => (p) => {
  const c = E.map((e) => dot(e, p));
  return [0, 1, 2].map((k) => F[0][k] * c[0] + F[1][k] * c[1] + F[2][k] * c[2]);
};
const rad = (d) => (d * Math.PI) / 180;

/* ------------------------------ Piezas ------------------------------ */

const { pieces } = read3mf(SRC, { local: true });
const piece = (key) => {
  const p = pieces.find((x) => x.key === key);
  if (!p) throw new Error(`Falta la pieza ${key} en el .3mf`);
  const pos = [];
  for (let i = 0; i < p.mesh.positions.length; i += 3) pos.push(applyMatrix(p.transform, p.mesh.positions[i], p.mesh.positions[i + 1], p.mesh.positions[i + 2]));
  return { points: pos, indices: p.mesh.indices };
};

const pot = piece("5:4");
const plug = piece("7:6");
const leaf = piece("3:1");
const veins = piece("3:2");
const stemParts = { A: [piece("10:8"), piece("10:9")], B: [piece("13:11"), piece("13:12")] };

const centroid = (pts) => mul(pts.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / pts.length);
const flat = (v) => [v[0], v[1], 0];

/** Cabeza (para el imán) de una pieza de tallo: centro, dirección de la punta y punto de la cara */
function headOf(part) {
  const head = part.points.filter((p) => p[2] > 9);
  const h = centroid(head);
  const near = part.points.filter((p) => p[2] < 6 && Math.hypot(p[0] - h[0], p[1] - h[1]) > 15 && Math.hypot(p[0] - h[0], p[1] - h[1]) < 25);
  const tip = norm(flat(sub(h, centroid(near))));
  // La cara es el extremo de la cabeza en la dirección de la punta
  const reach = Math.max(...part.points.filter((p) => Math.hypot(p[0] - h[0], p[1] - h[1]) < 12).map((p) => dot(sub(p, h), tip)));
  const zs = head.map((p) => p[2]);
  const face = [h[0] + tip[0] * reach, h[1] + tip[1] * reach, (Math.min(...zs) + Math.max(...part.points.map((p) => p[2]))) / 2 - 3];
  return { tip, face };
}

/** Tallo armado: base (punta libre del tallo principal), su dirección y las dos cabezas */
function analyzeStem([main, branch]) {
  const heads = [headOf(main), headOf(branch)];
  const h = heads[0].face;
  // La base es el punto del tallo principal más lejano a su cabeza
  let base = main.points[0];
  for (const p of main.points) if (Math.hypot(p[0] - h[0], p[1] - h[1]) > Math.hypot(base[0] - h[0], base[1] - h[1])) base = p;
  const near = main.points.filter((p) => {
    const d = Math.hypot(p[0] - base[0], p[1] - base[1]);
    return d > 10 && d < 25;
  });
  const c = centroid(near);
  const bottom = [base[0], base[1], c[2]];
  return { bottom, dir: norm(flat(sub(c, bottom))), heads, z0: c[2] };
}

const stemInfo = { A: analyzeStem(stemParts.A), B: analyzeStem(stemParts.B) };

/* ------------------------------ Armado ------------------------------ */

/** Grupos de color: id → { color (hex de vista previa), triángulos } */
const groups = new Map();
function emit(groupId, color, mesh, transform) {
  const g = groups.get(groupId) ?? { color, positions: [], indices: [] };
  const offset = g.positions.length / 3;
  for (const p of mesh.points) g.positions.push(...transform(p));
  for (const i of mesh.indices) g.indices.push(i + offset);
  groups.set(groupId, g);
}

// Maceta con la base en z = 0
const potMinZ = Math.min(...pot.points.map((p) => p[2]));
const potTop = Math.max(...pot.points.map((p) => p[2])) - potMinZ;
emit("maceta", "#D9937A", pot, (p) => [p[0], p[1], p[2] - potMinZ]);

// Tapa (tierra): el ala ancha apoya sobre el borde de la maceta
const flangeBottom = Math.min(...plug.points.filter((p) => Math.hypot(p[0], p[1]) > 28).map((p) => p[2]));
const plugShift = potTop - flangeBottom;
const plugTop = Math.max(...plug.points.map((p) => p[2])) + plugShift;
emit("tierra", "#6F5034", plug, (p) => [p[0], p[1], p[2] + plugShift]);

let leafIndex = 0;
for (const s of STEMS) {
  const info = stemInfo[s.type];
  const [main, branch] = stemParts[s.type];
  const phi = rad(s.azimuth);
  const alpha = rad(s.lean);
  const outward = [Math.cos(phi), Math.sin(phi), 0];
  // Dirección del tallo en el mundo (hacia arriba, inclinado hacia afuera)
  const d = [Math.sin(alpha) * outward[0], Math.sin(alpha) * outward[1], Math.cos(alpha)];
  const e = [Math.cos(alpha) * outward[0], Math.cos(alpha) * outward[1], -Math.sin(alpha)];
  // Base local: dirección del tallo, perpendicular en el plano (hacia el lado que se curva) y espesor
  const zl = [0, 0, 1];
  const inPlane = mul(cross(zl, info.dir), s.side);
  const E = [info.dir, inPlane, cross(info.dir, inPlane)];
  const F = [d, e, cross(d, e)];
  const rot = basisMap(E, F);
  const anchor = [s.radius * outward[0], s.radius * outward[1], plugTop - 10];
  const place = (p) => add(anchor, rot(sub(p, info.bottom)));

  emit("tallos", "#2E5E3E", main, place);
  emit("tallos", "#2E5E3E", branch, place);

  for (const head of info.heads) {
    const realTip = norm(rot(head.tip));
    let tipW = realTip;
    // Limita qué tan "hacia arriba" mira la hoja (su normal es la punta del tallo)
    const maxElev = rad(90 - MIN_LEAF_TILT);
    if (Math.asin(Math.max(-1, Math.min(1, tipW[2]))) > maxElev) {
      const h = Math.hypot(tipW[0], tipW[1]) > 0.05 ? norm([tipW[0], tipW[1], 0]) : outward;
      tipW = [h[0] * Math.cos(maxElev), h[1] * Math.cos(maxElev), Math.sin(maxElev)];
    }
    // Si la hoja giró respecto de la cabeza, se separa un poco para que la cabeza no la atraviese
    const turned = Math.acos(Math.max(-1, Math.min(1, dot(realTip, tipW))));
    const faceW = add(place(head.face), mul(tipW, 0.4 + 7 * Math.sin(turned)));
    // La hoja cuelga: su eje (muesca → punta) apunta lo más hacia abajo posible
    let down = sub([0, 0, -1], mul(tipW, dot([0, 0, -1], tipW)));
    if (Math.hypot(...down) < 0.2) down = sub(outward, mul(tipW, dot(outward, tipW)));
    down = norm(down);
    const front = [0, 0, -1]; // cara con venas
    const El = [LEAF_AXIS, cross(front, LEAF_AXIS), front];
    const Fl = [down, cross(tipW, down), tipW];
    const rl = basisMap(El, Fl);
    const placeLeaf = (p) => add(faceW, rl(sub(p, LEAF_ANCHOR)));
    const dark = DARK_LEAVES.has(leafIndex++);
    emit(dark ? "hojas_oscuras" : "hojas_claras", dark ? "#68724D" : "#A3AF8F", leaf, placeLeaf);
    emit("venas", "#FFFFFF", veins, placeLeaf);
  }
}

/* ------------------------------ Salida ------------------------------ */

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene("monstera");
for (const [id, g] of groups) {
  // Z-arriba en mm → glTF Y-arriba en metros; el frente (−Y) queda hacia +Z
  const pos = new Float32Array(g.positions.length);
  for (let i = 0; i < g.positions.length; i += 3) {
    pos[i] = g.positions[i] / 1000;
    pos[i + 1] = g.positions[i + 2] / 1000;
    pos[i + 2] = -g.positions[i + 1] / 1000;
  }
  const rgb = [1, 3, 5].map((o) => Math.pow(parseInt(g.color.slice(o, o + 2), 16) / 255, 2.2));
  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(pos).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(g.indices)).setBuffer(buffer))
    .setMaterial(doc.createMaterial(id).setBaseColorFactor([...rgb, 1]));
  scene.addChild(doc.createNode(id).setMesh(doc.createMesh(id).addPrimitive(prim)));
}
mkdirSync(dirname(OUT), { recursive: true });
await new NodeIO().write(OUT, doc);

const all = [...groups.values()].flatMap((g) => g.positions);
const size = [0, 1, 2].map((k) => {
  const v = all.filter((_, i) => i % 3 === k);
  return Math.round(Math.max(...v) - Math.min(...v));
});
console.log(`✓ ${OUT}: ${[...groups.keys()].join(", ")} · ${leafIndex} hojas · ${size[0]}×${size[1]}×${size[2]} mm`);
