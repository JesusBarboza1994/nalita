// Renderizador por software (sin WebGL) para generar fotos de producto desde mallas 3D.
// Sombreado con luz principal + relleno, antialias por supersampling y sombra suave en el piso.
import { createRequire } from "node:module";

const sharp = createRequire(import.meta.url)("sharp");

/**
 * @param {string} file  salida (.png / .webp / .jpg)
 * @param {{ positions: Float32Array, indices: Uint32Array|number[], color: [number,number,number], opacity?: number, glow?: number }[]} meshes
 *        posiciones en mm, Z hacia arriba; color sRGB 0-255; opacity < 1 = translúcido;
 *        glow 0-1 = la pieza emite luz (ej. pantalla de lámpara encendida)
 * @param {{ azimuth?: number, elevation?: number, size?: number, margin?: number, background?: [number,number,number], ss?: number }} opts
 *        azimuth 0 = mirando desde −Y (el frente), en grados; elevation en grados
 */
export async function renderPhoto(file, meshes, { azimuth = 0, elevation = 15, size = 1000, margin = 0.12, background = [246, 241, 236], ss = 3 } = {}) {
  const a = (azimuth * Math.PI) / 180;
  const e = (elevation * Math.PI) / 180;
  // Base de cámara (ortográfica)
  const fwd = [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), -Math.sin(e)]; // hacia el objeto
  const right = [Math.cos(a), -Math.sin(a), 0];
  const up = cross(right, fwd);
  const project = (p) => [dot(p, right), dot(p, up), -dot(p, fwd)];

  // Encuadre
  let mn = [Infinity, Infinity], mx = [-Infinity, -Infinity], minZ = Infinity;
  const ground = [];
  for (const m of meshes)
    for (let i = 0; i < m.positions.length; i += 3) {
      const p = [m.positions[i], m.positions[i + 1], m.positions[i + 2]];
      const s = project(p);
      mn = [Math.min(mn[0], s[0]), Math.min(mn[1], s[1])];
      mx = [Math.max(mx[0], s[0]), Math.max(mx[1], s[1])];
      minZ = Math.min(minZ, p[2]);
      if (i % 30 === 0) ground.push(p);
    }
  const W = size * ss;
  const H = size * ss;
  const scale = ((1 - 2 * margin) * W) / Math.max(mx[0] - mn[0], mx[1] - mn[1]);
  const cx = (mn[0] + mx[0]) / 2;
  const cy = (mn[1] + mx[1]) / 2;
  const toScreen = (s) => [W / 2 + (s[0] - cx) * scale, H / 2 - (s[1] - cy) * scale, s[2]];

  const img = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) img.set(background, i * 3);

  // Sombra en el piso: silueta vista desde arriba, desenfocada, proyectada en z = minZ
  const shadow = new Float32Array(W * H);
  {
    const R = Math.max(1, Math.round(W / 220));
    for (const p of ground) {
      const [x, y] = toScreen(project([p[0], p[1], minZ]));
      const xi = Math.round(x), yi = Math.round(y);
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const xx = xi + dx, yy = yi + dy;
          if (xx >= 0 && yy >= 0 && xx < W && yy < H) shadow[yy * W + xx] = 1;
        }
    }
  }
  const blurred = boxBlur(boxBlur(shadow, W, H, Math.round(W / 60)), W, H, Math.round(W / 60));
  for (let i = 0; i < W * H; i++) {
    const k = 1 - 0.28 * Math.min(1, blurred[i] * 1.3);
    img[i * 3] *= k;
    img[i * 3 + 1] *= k;
    img[i * 3 + 2] *= k;
  }

  // Luces (en espacio de mundo)
  const key = norm([-0.5, -0.8, 0.9]);
  const fill = norm([0.8, -0.3, 0.3]);
  const zb = new Float32Array(W * H).fill(-Infinity);
  const lin = (c) => Math.pow(c / 255, 2.2);
  // Primero las piezas opacas; las translúcidas se mezclan encima, de atrás hacia adelante
  const deferred = [];
  for (const m of meshes) {
    const P = m.positions, I = m.indices;
    const base = m.color.map(lin);
    const alpha = m.opacity ?? 1;
    const glow = m.glow ?? 0;
    for (let t = 0; t < I.length; t += 3) {
      const A = [P[I[t] * 3], P[I[t] * 3 + 1], P[I[t] * 3 + 2]];
      const B = [P[I[t + 1] * 3], P[I[t + 1] * 3 + 1], P[I[t + 1] * 3 + 2]];
      const C = [P[I[t + 2] * 3], P[I[t + 2] * 3 + 1], P[I[t + 2] * 3 + 2]];
      let n = cross(sub(B, A), sub(C, A));
      const nl = Math.hypot(...n);
      if (nl < 1e-12) continue;
      n = n.map((x) => x / nl);
      if (dot(n, fwd) > 0) n = n.map((x) => -x); // cara hacia la cámara (doble cara)
      const light = 0.22 + 0.68 * Math.max(0, dot(n, key)) + 0.22 * Math.max(0, dot(n, fill)) + 0.08 * Math.max(0, n[2]);
      const col = base.map((c) => Math.pow(Math.min(1, c * (light * (1 - glow) + 1.15 * glow)), 1 / 2.2) * 255);
      const tri = [A, B, C].map((p) => toScreen(project(p)));
      if (alpha < 1) deferred.push({ tri, col, alpha, depth: (tri[0][2] + tri[1][2] + tri[2][2]) / 3 });
      else raster(tri, col, 1);
    }
  }
  deferred.sort((a, b) => a.depth - b.depth);
  for (const t of deferred) raster(t.tri, t.col, t.alpha);

  function raster([a2, b2, c2], col, alpha) {
    const d = (b2[0] - a2[0]) * (c2[1] - a2[1]) - (c2[0] - a2[0]) * (b2[1] - a2[1]);
    if (Math.abs(d) < 1e-12) return;
    const x0 = Math.max(0, Math.floor(Math.min(a2[0], b2[0], c2[0])));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(a2[0], b2[0], c2[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a2[1], b2[1], c2[1])));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(a2[1], b2[1], c2[1])));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const w0 = ((b2[0] - x) * (c2[1] - y) - (c2[0] - x) * (b2[1] - y)) / d;
        const w1 = ((c2[0] - x) * (a2[1] - y) - (a2[0] - x) * (c2[1] - y)) / d;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * a2[2] + w1 * b2[2] + w2 * c2[2];
        if (z > zb[y * W + x]) {
          const o = (y * W + x) * 3;
          if (alpha >= 1) {
            zb[y * W + x] = z;
            img.set(col, o);
          } else for (let k = 0; k < 3; k++) img[o + k] = img[o + k] * (1 - alpha) + col[k] * alpha;
        }
      }
  }

  const out = Buffer.alloc(W * H * 3);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(img[i])));
  const png = await sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
  const pipeline = sharp(png).resize(size, size, { kernel: "lanczos3" });
  if (file.endsWith(".webp")) await pipeline.webp({ quality: 86 }).toFile(file);
  else if (file.endsWith(".jpg")) await pipeline.jpeg({ quality: 88 }).toFile(file);
  else await pipeline.png().toFile(file);
}

function boxBlur(src, W, H, r) {
  if (r < 1) return src;
  const tmp = new Float32Array(W * H);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[y * W + Math.min(W - 1, Math.max(0, x))];
    for (let x = 0; x < W; x++) {
      tmp[y * W + x] = acc / (2 * r + 1);
      acc += src[y * W + Math.min(W - 1, x + r + 1)] - src[y * W + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(H - 1, Math.max(0, y)) * W + x];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = acc / (2 * r + 1);
      acc += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x];
    }
  }
  return out;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(...a);
  return a.map((x) => x / l);
};
