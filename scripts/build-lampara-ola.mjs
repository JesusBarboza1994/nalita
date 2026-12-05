// Lámpara ola: arma la pantalla ondulada sobre la base (models-src/lampara - pantalla base.3mf).
//
// El .3mf trae las dos piezas en placas distintas (y offsets de otro archivo), así que se
// arman acá: la base en el piso y el aro inferior de la pantalla dentro del encastre
// superior de la base (ranura de Ø82 mm entre z 19 y 25 mm).
//
// Uso: node scripts/build-lampara-ola.mjs → models-src/generated/lampara_ola_armada.glb
// Después: pnpm models:build lampara-ola
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { applyMatrix, read3mf } from "./lib/3mf.mjs";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const SRC = join(root, "models-src/lampara - pantalla base.3mf");
const OUT = join(root, "models-src/generated/lampara_ola_armada.glb");
/** Altura (mm) del fondo del encastre de la base, donde apoya el aro de la pantalla */
const SOCKET_Z = 19;

const { pieces } = read3mf(SRC);
const byName = (n) => pieces.find((p) => p.name.startsWith(n));

/** Posiciones transformadas, centradas en el eje del aro inferior (puntos con z < 2 mm sobre su base) */
function centered(piece) {
  const P = piece.mesh.positions;
  const pos = new Float64Array(P.length);
  let zmin = Infinity;
  for (let i = 0; i < P.length; i += 3) {
    pos.set(applyMatrix(piece.transform, P[i], P[i + 1], P[i + 2]), i);
    zmin = Math.min(zmin, pos[i + 2]);
  }
  let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i + 2] - zmin > 2) continue;
    mnx = Math.min(mnx, pos[i]); mxx = Math.max(mxx, pos[i]);
    mny = Math.min(mny, pos[i + 1]); mxy = Math.max(mxy, pos[i + 1]);
  }
  const cx = (mnx + mxx) / 2, cy = (mny + mxy) / 2;
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] -= cx;
    pos[i + 1] -= cy;
    pos[i + 2] -= zmin;
  }
  return pos;
}

const parts = [
  { id: "base", piece: byName("Base"), z: 0, color: [1, 1, 1, 1] },
  { id: "pantalla", piece: byName("Schirm"), z: SOCKET_Z, color: [0.9, 0.85, 0.7, 1] },
];

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene("lampara-ola");
for (const p of parts) {
  const pos = centered(p.piece);
  // Z arriba en mm → glTF Y arriba en metros
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    out[i] = pos[i] / 1000;
    out[i + 1] = (pos[i + 2] + p.z) / 1000;
    out[i + 2] = -pos[i + 1] / 1000;
  }
  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(out).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(p.piece.mesh.indices)).setBuffer(buffer))
    .setMaterial(doc.createMaterial(p.id).setBaseColorFactor(p.color));
  scene.addChild(doc.createNode(p.id).setMesh(doc.createMesh(p.id).addPrimitive(prim)));
}
mkdirSync(dirname(OUT), { recursive: true });
await new NodeIO().write(OUT, doc);
console.log(`✓ ${OUT.replace(root + "/", "")}: base + pantalla (encastre a ${SOCKET_Z} mm)`);
