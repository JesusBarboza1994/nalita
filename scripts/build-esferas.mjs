// Esferas de mascota con nombre personalizable (models-src/Esfera mascota huella Bruce.3mf).
//
// El archivo trae dos adornos planos (cabeza de gato "Nala" y huella "Bruce") con el nombre
// en relieve. Este script separa cada adorno, le QUITA las letras del nombre (en la tienda
// el nombre se dibuja encima con el texto que escribe el cliente) y lo deja parado, con
// la cara hacia el frente (+Z), listo para `pnpm models:build esfera`.
//
// Uso: node scripts/build-esferas.mjs
// Salida: models-src/generated/esfera-<id>.glb e imprime el `nameMount` de cada uno.
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { applyMatrix, read3mf } from "./lib/3mf.mjs";
import { centerRing } from "./lib/esferas.mjs";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const SRC = join(root, "models-src/Esfera mascota huella Bruce.3mf");

/**
 * Por adorno: objeto del .3mf y zona del nombre (mm, coordenadas de la placa).
 * `text`: caja donde están las letras originales (se quitan las piezas dentro).
 * `area`: zona donde se escribe el nombre nuevo (ancho máximo: el texto se achica si no entra).
 */
const ORNAMENTS = [
  { id: "gato", object: "6", text: { x: [63, 98], y: [133, 149] }, area: { cx: 80.6, cy: 141.2, w: 40, h: 13 } },
  { id: "huella", object: "3", text: { x: [154, 186], y: [126, 136.5] }, area: { cx: 170.2, cy: 131.8, w: 34, h: 9 } },
];
/** Cara superior de la zona roja (el nombre se apoya ahí) */
const NAME_SURFACE_Z = 3.0;

const { pieces } = read3mf(SRC);

/** Piezas sueltas (componentes conexas) de una malla ya transformada */
function components(positions, indices) {
  const n = positions.length / 3;
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (a) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  for (let i = 0; i < indices.length; i += 3) {
    const r = find(indices[i]);
    parent[find(indices[i + 1])] = r;
    parent[find(indices[i + 2])] = r;
  }
  const map = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const r = find(indices[i]);
    const list = map.get(r) ?? [];
    list.push(indices[i], indices[i + 1], indices[i + 2]);
    map.set(r, list);
  }
  return [...map.values()];
}

for (const o of ORNAMENTS) {
  const groups = [];
  let removed = 0;
  let filled = 0;
  for (const p of pieces.filter((x) => x.key.startsWith(`${o.object}:`))) {
    const plate = [];
    for (let i = 0; i < p.mesh.positions.length; i += 3) plate.push(...applyMatrix(p.transform, p.mesh.positions[i], p.mesh.positions[i + 1], p.mesh.positions[i + 2]));
    const { positions, indices } = centerRing(o.object, plate, p.mesh.indices);
    const keep = [];
    for (const comp of components(positions, indices)) {
      const xs = comp.map((v) => positions[v * 3]);
      const ys = comp.map((v) => positions[v * 3 + 1]);
      const inside =
        Math.min(...xs) >= o.text.x[0] && Math.max(...xs) <= o.text.x[1] && Math.min(...ys) >= o.text.y[0] && Math.max(...ys) <= o.text.y[1];
      if (inside && p.extruder === 1) removed++;
      else keep.push(...comp);
    }
    // La zona roja tiene el hueco de las letras (encastre de 0,8 mm): se rellena subiendo
    // el fondo del hueco hasta la cara superior, así queda lisa para el nombre nuevo
    if (p.extruder === 2) {
      for (let i = 0; i < positions.length; i += 3) {
        const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]];
        if (x >= o.text.x[0] && x <= o.text.x[1] && y >= o.text.y[0] && y <= o.text.y[1] && z > 0.5 && z < NAME_SURFACE_Z - 0.01) {
          positions[i + 2] = NAME_SURFACE_Z;
          filled++;
        }
      }
    }
    groups.push({ id: `color_${p.extruder}`, positions, indices: keep });
  }

  // Placa (Z arriba) → parado: X = x, Y = y (arriba), Z = z (hacia el frente). Centrado en X/Z, base en Y = 0
  const all = groups.flatMap((g) => g.indices.map((v) => [g.positions[v * 3], g.positions[v * 3 + 1], g.positions[v * 3 + 2]]));
  const mn = [0, 1, 2].map((k) => Math.min(...all.map((p) => p[k])));
  const mx = [0, 1, 2].map((k) => Math.max(...all.map((p) => p[k])));
  const c = [(mn[0] + mx[0]) / 2, mn[1], (mn[2] + mx[2]) / 2];

  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene(o.id);
  for (const g of groups) {
    const used = [...new Set(g.indices)];
    const remap = new Map(used.map((v, i) => [v, i]));
    const pos = new Float32Array(used.length * 3);
    used.forEach((v, i) => {
      pos[i * 3] = (g.positions[v * 3] - c[0]) / 1000;
      pos[i * 3 + 1] = (g.positions[v * 3 + 1] - c[1]) / 1000;
      pos[i * 3 + 2] = (g.positions[v * 3 + 2] - c[2]) / 1000;
    });
    const color = g.id === "color_1" ? [1, 1, 1, 1] : [0.93, 0.02, 0.02, 1];
    const prim = doc
      .createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(pos).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(Uint32Array.from(g.indices, (v) => remap.get(v))).setBuffer(buffer))
      .setMaterial(doc.createMaterial(g.id).setBaseColorFactor(color));
    scene.addChild(doc.createNode(g.id).setMesh(doc.createMesh(g.id).addPrimitive(prim)));
  }
  const out = join(root, `models-src/generated/esfera-${o.id}.glb`);
  mkdirSync(dirname(out), { recursive: true });
  await new NodeIO().write(out, doc);

  const r = (n) => Math.round(n * 10) / 10;
  const nameMount = { center: [r(o.area.cx - c[0]), r(o.area.cy - c[1]), r(NAME_SURFACE_Z - c[2])], widthMm: o.area.w, heightMm: o.area.h };
  console.log(`✓ esfera-${o.id}.glb: ${removed} letras quitadas, ${filled} vértices del hueco rellenados · ${r(mx[0] - mn[0])}×${r(mx[1] - mn[1])}×${r(mx[2] - mn[2])} mm`);
  console.log(`  nameMount: ${JSON.stringify(nameMount)}`);
}
