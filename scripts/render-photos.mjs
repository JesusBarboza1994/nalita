// Genera fotos de producto (renders) desde los modelos 3D, en public/products/<slug>/.
//
// Uso:  node scripts/render-photos.mjs            todas
//       node scripts/render-photos.mjs capibara   sólo las que contienen "capibara"
//
// Requiere haber generado los modelos armados (ej. node scripts/build-monstera.mjs).
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { applyMatrix, read3mf } from "./lib/3mf.mjs";
import { centerRing } from "./lib/esferas.mjs";
import { renderPhoto } from "./lib/render.mjs";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const only = process.argv[2];
const out = (slug, name) => join(root, "public/products", slug, name);

/** Colores de filamento (los mismos de la tienda) */
const HEX = {
  "beige-claro": "#F1D9C4",
  "marron-madera": "#B5865B",
  rojo: "#C12E1F",
  negro: "#2B2B2B", // un poco más claro que el filamento para que se vea el relieve
  naranja: "#FF6A13",
  "rosado-pastel": "#F4B8CB",
  "amarillo-suave": "#F5DBAB",
  "marron-oscuro": "#6F5034",
  "verde-oscuro": "#2E5E3E",
  blanco: "#F5F2EA",
};
const rgb = (hex) => [1, 3, 5].map((o) => parseInt(hex.slice(o, o + 2), 16));

/* ------------------------------- Cargadores ------------------------------- */

/** .glb (Y arriba, metros) → mallas en mm Z arriba, con color por nodo */
async function loadGlb(file, colors) {
  const doc = await new NodeIO().read(file);
  const meshes = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    for (const prim of mesh.listPrimitives()) {
      const acc = prim.getAttribute("POSITION");
      const pos = new Float32Array(acc.getCount() * 3);
      const v = [];
      for (let i = 0; i < acc.getCount(); i++) {
        acc.getElement(i, v);
        pos[i * 3] = v[0] * 1000;
        pos[i * 3 + 1] = -v[2] * 1000;
        pos[i * 3 + 2] = v[1] * 1000;
      }
      meshes.push({ positions: pos, indices: prim.getIndices().getArray(), color: rgb(HEX[colors[node.getName()]] ?? "#cccccc") });
    }
  }
  return meshes;
}

/** .3mf armado, una malla por extrusor (mm, Z arriba) */
function load3mfParts(file) {
  const byExtruder = new Map();
  for (const p of read3mf(file, { assembled: true }).pieces) {
    const g = byExtruder.get(p.extruder) ?? { positions: [], indices: [] };
    const offset = g.positions.length / 3;
    for (let i = 0; i < p.mesh.positions.length; i += 3) g.positions.push(...applyMatrix(p.transform, p.mesh.positions[i], p.mesh.positions[i + 1], p.mesh.positions[i + 2]));
    for (const i of p.mesh.indices) g.indices.push(i + offset);
    byExtruder.set(p.extruder, g);
  }
  return new Map([...byExtruder].map(([k, g]) => [k, { positions: new Float32Array(g.positions), indices: new Uint32Array(g.indices) }]));
}

/** .3mf completo en una sola malla (mm, Z arriba) */
function load3mf(file) {
  const { pieces } = read3mf(file);
  const positions = [];
  const indices = [];
  for (const p of pieces) {
    const offset = positions.length / 3;
    for (let i = 0; i < p.mesh.positions.length; i += 3) positions.push(...applyMatrix(p.transform, p.mesh.positions[i], p.mesh.positions[i + 1], p.mesh.positions[i + 2]));
    for (const i of p.mesh.indices) indices.push(i + offset);
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

/** Separa una malla en sus piezas sueltas (componentes conexas) */
function splitComponents({ positions, indices }) {
  const n = positions.length / 3;
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (a) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  for (let i = 0; i < indices.length; i += 3) {
    const r = find(indices[i + 2]);
    parent[find(indices[i])] = r;
    parent[find(indices[i + 1])] = r;
  }
  const byRoot = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const r = find(indices[i]);
    const list = byRoot.get(r) ?? [];
    list.push(indices[i], indices[i + 1], indices[i + 2]);
    byRoot.set(r, list);
  }
  return [...byRoot.values()].map((idx) => ({ positions, indices: Uint32Array.from(idx) }));
}

/* ------------------------------- Fotos ------------------------------- */

const jobs = [
  {
    name: "monstera",
    async run() {
      const colors = { maceta: "marron-madera", tierra: "marron-oscuro", tallos: "verde-oscuro", hojas_oscuras: "verde-oscuro", hojas_claras: "verde-oscuro", venas: "blanco" };
      const meshes = await loadGlb(join(root, "models-src/generated/monstera_armada.glb"), colors);
      await shot(meshes, out("monstera-posavasos", "monstera-frente.webp"), { azimuth: 0, elevation: 10 });
      await shot(meshes, out("monstera-posavasos", "monstera-lado.webp"), { azimuth: 40, elevation: 22 });
    },
  },
  {
    name: "capibara",
    async run() {
      const mesh = load3mf(join(root, "models-src/capibara.3mf"));
      const color = rgb(HEX["marron-madera"]);
      await shot([{ ...mesh, color }], out("capibara-espiral", "capibara-cerrado.webp"), { azimuth: 25, elevation: 12 });
      await shot([{ ...mesh, color }], out("capibara-espiral", "capibara-frente.webp"), { azimuth: 0, elevation: 8 });

      // Abierto: cada gajo baja por su ranura en espiral respecto del anterior.
      // Las ranuras giran ~76° en ~40 mm de alto (espiral derecha): bajar Δ mm gira −ω·Δ.
      const STEP_MM = 6;
      const OMEGA = (76 / 40) * (Math.PI / 180);
      const parts = splitComponents(mesh);
      const cx = avg(mesh.positions, 0);
      const cy = avg(mesh.positions, 1);
      // Orden alrededor del eje, empezando por el gajo de atrás (del que se levanta)
      const angleOf = (part) => {
        let sx = 0, sy = 0;
        for (const i of part.indices) {
          sx += mesh.positions[i * 3] - cx;
          sy += mesh.positions[i * 3 + 1] - cy;
        }
        return (Math.atan2(sy, sx) - Math.PI / 2 + 4 * Math.PI) % (2 * Math.PI);
      };
      parts.sort((a, b) => angleOf(a) - angleOf(b));
      const opened = parts.map((part, k) => {
        const drop = k * STEP_MM;
        const turn = -OMEGA * drop;
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        const used = [...new Set(part.indices)];
        const remap = new Map(used.map((v, i) => [v, i]));
        const pos = new Float32Array(used.length * 3);
        used.forEach((v, i) => {
          const x = mesh.positions[v * 3] - cx, y = mesh.positions[v * 3 + 1] - cy;
          pos[i * 3] = cx + x * c - y * s;
          pos[i * 3 + 1] = cy + x * s + y * c;
          pos[i * 3 + 2] = mesh.positions[v * 3 + 2] - drop;
        });
        return { positions: pos, indices: part.indices.map((v) => remap.get(v)), color };
      });
      await shot(opened, out("capibara-espiral", "capibara-abierto.webp"), { azimuth: 25, elevation: 12 });
    },
  },
  {
    name: "lampara",
    async run() {
      const parts = load3mfParts(join(root, "models-src/lampara pequeña.3mf"));
      const cuerpo = { ...parts.get(1), color: rgb(HEX["rosado-pastel"]) };
      const pantalla = { ...parts.get(2), color: rgb(HEX["amarillo-suave"]), opacity: 0.55 };
      await shot([cuerpo, pantalla], out("lampara-pequena", "lampara-pequena.webp"), { azimuth: 20, elevation: 14 });
      await shot([cuerpo, { ...pantalla, color: [255, 214, 150], opacity: 0.8, glow: 0.85 }], out("lampara-pequena", "lampara-pequena-encendida.webp"), {
        azimuth: 20,
        elevation: 14,
      });
    },
  },
  {
    // Esferas de mascota: con el nombre de ejemplo del archivo original (Nala / Bruce), paradas de frente
    name: "esfera",
    async run() {
      const { pieces } = read3mf(join(root, "models-src/Esfera mascota huella Bruce.3mf"));
      for (const [slug, object] of [["esfera-mascota-gato", "6"], ["esfera-mascota-perro", "3"]]) {
        const meshes = pieces
          .filter((p) => p.key.startsWith(`${object}:`))
          .map((p) => {
            const plate = [];
            for (let i = 0; i < p.mesh.positions.length; i += 3) plate.push(...applyMatrix(p.transform, p.mesh.positions[i], p.mesh.positions[i + 1], p.mesh.positions[i + 2]));
            const { positions, indices } = centerRing(object, plate, p.mesh.indices);
            const pos = new Float32Array(positions.length);
            for (let i = 0; i < pos.length; i += 3) pos.set([positions[i], -positions[i + 2], positions[i + 1]], i);
            return { positions: pos, indices, color: rgb(HEX[p.extruder === 1 ? "blanco" : "rojo"]) };
          });
        await shot(meshes, out(slug, `${slug}.webp`), { azimuth: 0, elevation: 4 });
        await shot(meshes, out(slug, `${slug}-lado.webp`), { azimuth: 30, elevation: 14 });
      }
    },
  },
  {
    name: "lampara-ola",
    async run() {
      const meshes = await loadGlb(join(root, "models-src/generated/lampara_ola_armada.glb"), { base: "marron-madera", pantalla: "amarillo-suave" });
      const [base, pantalla] = meshes;
      const slug = "lampara-ola";
      await shot([base, { ...pantalla, opacity: 0.55 }], out(slug, `${slug}.webp`), { azimuth: 20, elevation: 12 });
      await shot([base, { ...pantalla, color: [255, 214, 150], opacity: 0.85, glow: 0.85 }], out(slug, `${slug}-encendida.webp`), { azimuth: 20, elevation: 12 });
    },
  },
  {
    name: "sujetador",
    async run() {
      const colors = { base: "blanco", sujetador_1: "blanco", sujetador_2: "negro", sujetador_3: "rojo", sujetador_4: "naranja" };
      const meshes = await loadGlb(join(root, "models-src/generated/sujetador_armado.glb"), colors);
      const slug = "sujetador-cables";
      await shot(meshes, out(slug, `${slug}.webp`), { azimuth: 55, elevation: 22 });
      await shot(meshes, out(slug, `${slug}-frente.webp`), { azimuth: 90, elevation: 8 });
    },
  },
  {
    // Gato flexi: 3 modelos (nodos del .glb por color original), vista en ángulo y desde arriba
    name: "gato",
    async run() {
      const pink = [246, 238, 243];
      const models = [
        ["rayado", "gato_flexi.glb", { negro: "negro", blanco: "blanco", rosado: "rosado-pastel" }],
        ["medias", "gato_flexi_2.glb", { gris: "negro", blanco: "blanco", rosado: "rosado-pastel" }],
        ["liso", "gato_flexi_3.glb", { gris: "negro", blanco: "blanco", rosado: "rosado-pastel" }],
      ];
      for (const [id, file, colors] of models) {
        const meshes = await loadGlb(join(root, "models-src", file), colors);
        await shot(meshes, out("gato-flexi", `${id}-iso.webp`), { azimuth: 215, elevation: 30, background: pink });
        await shot(meshes, out("gato-flexi", `${id}-top.webp`), { azimuth: 0, elevation: 89, background: pink });
      }
    },
  },
];

const avg = (p, k) => {
  let s = 0;
  for (let i = k; i < p.length; i += 3) s += p[i];
  return s / (p.length / 3);
};

async function shot(meshes, file, opts) {
  mkdirSync(dirname(file), { recursive: true });
  await renderPhoto(file, meshes, opts);
  console.log("✓", file.replace(root + "/", ""));
}

for (const job of jobs.filter((j) => !only || j.name.includes(only))) await job.run();
