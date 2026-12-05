// Lectura de archivos .3mf (Bambu Studio / PrusaSlicer): mallas, transformaciones,
// nombre de cada parte y extrusor (color) asignado.
import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";

/* ---------------------------------------------------------------- 3MF ---- */

const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];

/** Matriz 3MF "m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32" (convención fila) */
const parseMatrix = (s) => (s ? s.trim().split(/\s+/).map(Number) : [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
export const applyMatrix = (m, x, y, z) => [
  x * m[0] + y * m[3] + z * m[6] + m[9],
  x * m[1] + y * m[4] + z * m[7] + m[10],
  x * m[2] + y * m[5] + z * m[8] + m[11],
];
/** a luego b */
const multiply = (a, b) => {
  const r = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      const ar = row < 3 ? [a[row * 3], a[row * 3 + 1], a[row * 3 + 2]] : [a[9], a[10], a[11]];
      r.push(ar[0] * b[col] + ar[1] * b[3 + col] + ar[2] * b[6 + col] + (row === 3 ? b[9 + col] : 0));
    }
  }
  return r;
};

/** Devuelve { [objectId]: { mesh?: {positions, indices}, components?: [...] } } de un archivo .model */
function parseModelFile(xml) {
  const objects = {};
  const objectRe = /<object\b([^>]*)>([\s\S]*?)<\/object>/g;
  for (const [, head, body] of xml.matchAll(objectRe)) {
    const id = attr(head, "id");
    if (body.includes("<mesh")) {
      const verts = [];
      for (const [, x, y, z] of body.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)) verts.push(+x, +y, +z);
      const tris = [];
      for (const [, a, b, c] of body.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)) tris.push(+a, +b, +c);
      objects[id] = { mesh: { positions: new Float32Array(verts), indices: new Uint32Array(tris) } };
    } else {
      const components = [...body.matchAll(/<component\b([^>]*)\/>/g)].map(([, c]) => ({
        path: attr(c, "p:path"),
        objectId: attr(c, "objectid"),
        transform: parseMatrix(attr(c, "transform")),
      }));
      objects[id] = { components };
    }
  }
  return objects;
}

/** Info de partes (nombre, extrusor) desde Metadata/model_settings.config */
function parseModelSettings(xml) {
  const parts = {};
  const objectExtruder = {};
  for (const [, head, body] of xml.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
    const objId = attr(head, "id");
    objectExtruder[objId] = Number(body.match(/<metadata key="extruder" value="(\d+)"\/>/)?.[1] ?? 1);
    for (const [, phead, pbody] of body.matchAll(/<part\b([^>]*)>([\s\S]*?)<\/part>/g)) {
      parts[`${objId}:${attr(phead, "id")}`] = {
        name: pbody.match(/<metadata key="name" value="([^"]*)"\/>/)?.[1],
        extruder: Number(pbody.match(/<metadata key="extruder" value="(\d+)"\/>/)?.[1] ?? objectExtruder[objId]),
        subtype: attr(phead, "subtype"),
        // Posición de la parte en el modelo original (antes de separarla para imprimir)
        sourceOffset: ["x", "y", "z"].map((k) => Number(pbody.match(new RegExp(`key="source_offset_${k}" value="([^"]*)"`))?.[1] ?? NaN)),
      };
    }
  }
  return { parts, objectExtruder };
}

/**
 * @param {{ local?: boolean, assembled?: boolean }} opts
 *   local: ignora la posición del objeto en la placa de impresión
 *   assembled: arma las piezas en su posición original (source_offset de Bambu Studio),
 *              para kits que se imprimen separados (ej. cuerpo y pantalla de una lámpara)
 */
export function read3mf(file, { local = false, assembled = false } = {}) {
  const zip = unzipSync(readFileSync(file));
  const text = (p) => (zip[p.replace(/^\//, "")] ? strFromU8(zip[p.replace(/^\//, "")]) : undefined);

  const mainPath = "3D/3dmodel.model";
  const fileCache = { [mainPath]: parseModelFile(text(mainPath)) };
  const getFile = (p) => (fileCache[p] ??= parseModelFile(text(p)));

  const settingsXml = text("Metadata/model_settings.config");
  const settings = settingsXml ? parseModelSettings(settingsXml) : { parts: {}, objectExtruder: {} };
  let colors = ["#cccccc"];
  try {
    colors = JSON.parse(text("Metadata/project_settings.config")).filament_colour ?? colors;
  } catch {
    /* sin config de proyecto */
  }

  const main = text(mainPath);
  const items = [...main.matchAll(/<item\b([^>]*)\/>/g)].map(([, it]) => ({
    objectId: attr(it, "objectid"),
    // local: ignora la posición del objeto en la placa de impresión
    transform: local || assembled ? parseMatrix() : parseMatrix(attr(it, "transform")),
  }));

  // Recolecta mallas ya transformadas, con su parte/extrusor
  const pieces = [];
  for (const item of items) {
    const obj = fileCache[mainPath][item.objectId];
    const entries = obj.mesh
      ? [{ mesh: obj.mesh, transform: item.transform, key: `${item.objectId}:1` }]
      : obj.components.map((c) => ({
          mesh: getFile((c.path ?? `/${mainPath}`).replace(/^\//, ""))[c.objectId].mesh,
          transform: multiply(c.transform, item.transform),
          key: `${item.objectId}:${c.objectId}`,
        }));
    for (const e of entries) {
      const part = settings.parts[e.key];
      if (part && part.subtype && part.subtype !== "normal_part") continue; // modificadores, soportes, etc.
      if (assembled && part?.sourceOffset.every(Number.isFinite)) {
        const [x, y, z] = part.sourceOffset;
        e.transform = multiply(e.transform, [1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z]);
      }
      const extruder = part?.extruder ?? settings.objectExtruder[item.objectId] ?? 1;
      pieces.push({ ...e, name: part?.name ?? `parte_${e.key}`, extruder });
    }
  }
  return { pieces, colors };
}
