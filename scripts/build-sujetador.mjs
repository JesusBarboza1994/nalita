// Sujetador (enrollador) de cables, pack x4 con base (models-src/sujetador de cables.3mf).
//
// El .3mf trae una base con 4 ranuras y UN enrollador en dos mitades (inferior y tapa).
// Este script arma el enrollador (tapa invertida sobre el escalón de la mitad inferior),
// lo copia 4 veces y lo para en cada ranura de la base. Cada enrollador es una parte
// coloreable (sujetador_1…4) y la base otra.
//
// Uso: node scripts/build-sujetador.mjs → models-src/generated/sujetador_armado.glb
// Después: pnpm models:build sujetador
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { applyMatrix, read3mf } from "./lib/3mf.mjs";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const SRC = join(root, "models-src/sujetador de cables.3mf");
const OUT = join(root, "models-src/generated/sujetador_armado.glb");

/** Escalón de la mitad inferior donde apoya el borde de la tapa (mm) */
const LID_SEAT_Z = 21.5;
/** Centro (y) de cada ranura de la base y altura del fondo de las ranuras (mm, coords del .3mf) */
const SLOTS_Y = [43, 79, 115, 151];
const SLOT_FLOOR_Z = 3.1;

const { pieces } = read3mf(SRC);
const points = (key) => {
  const p = pieces.find((x) => x.key === key);
  const pos = [];
  for (let i = 0; i < p.mesh.positions.length; i += 3) pos.push(applyMatrix(p.transform, p.mesh.positions[i], p.mesh.positions[i + 1], p.mesh.positions[i + 2]));
  return { pos, indices: p.mesh.indices };
};
const max = (arr) => arr.reduce((m, v) => (v > m ? v : m), -Infinity);
const min = (arr) => arr.reduce((m, v) => (v < m ? v : m), Infinity);
const bboxCenter = (pos) => {
  const xs = pos.map((q) => q[0]), ys = pos.map((q) => q[1]);
  return [(min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2];
};

// Enrollador armado en su propio eje (u, v en el plano del disco; w = espesor, desde 0)
const lower = points("2:1");
const lid = points("4:3");
const lidHeight = max(lid.pos.map((q) => q[2]));
const top = LID_SEAT_Z + lidHeight;
const [lx, ly] = bboxCenter(lower.pos);
const [tx, ty] = bboxCenter(lid.pos);
const winder = {
  pos: [
    ...lower.pos.map(([x, y, z]) => [x - lx, y - ly, z]),
    // Tapa invertida (giro de 180° sobre X): queda con la cara plana afuera
    ...lid.pos.map(([x, y, z]) => [x - tx, -(y - ty), top - z]),
  ],
  indices: [...lower.indices, ...Array.from(lid.indices, (i) => i + lower.pos.length)],
};
const radius = max(winder.pos.map(([u, v]) => Math.hypot(u, v)));

const base = points("6:5");
const [bx] = bboxCenter(base.pos);

const groups = [{ id: "base", pos: base.pos, indices: base.indices, color: [1, 1, 1, 1] }];
SLOTS_Y.forEach((slotY, k) => {
  // Parado en la ranura: el eje del disco (w) va a lo largo de la base (y). Rotación (u,v,w) → (u, −w, v)
  const pos = winder.pos.map(([u, v, w]) => [bx + u, slotY - (w - top / 2), SLOT_FLOOR_Z + radius + v]);
  groups.push({ id: `sujetador_${k + 1}`, pos, indices: winder.indices, color: [[1, 1, 1, 1], [0.02, 0.02, 0.02, 1], [0.6, 0.03, 0.02, 1], [1, 0.25, 0.01, 1]][k] });
});

// Z arriba en mm → glTF Y arriba en metros (frente = −Y del .3mf hacia +Z)
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene("sujetador");
for (const g of groups) {
  const out = new Float32Array(g.pos.length * 3);
  g.pos.forEach(([x, y, z], i) => out.set([x / 1000, z / 1000, -y / 1000], i * 3));
  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(out).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(Uint32Array.from(g.indices)).setBuffer(buffer))
    .setMaterial(doc.createMaterial(g.id).setBaseColorFactor(g.color));
  scene.addChild(doc.createNode(g.id).setMesh(doc.createMesh(g.id).addPrimitive(prim)));
}
mkdirSync(dirname(OUT), { recursive: true });
await new NodeIO().write(OUT, doc);
console.log(`✓ ${OUT.replace(root + "/", "")}: base + 4 enrolladores (Ø${(radius * 2).toFixed(0)} × ${top.toFixed(1)} mm)`);
