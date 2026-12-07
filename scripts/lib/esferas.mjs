// Correcciones a los adornos de "Esfera mascota huella Bruce.3mf", compartidas por
// build-esferas.mjs (modelo 3D) y render-photos.mjs (fotos).

/**
 * En el gato (objeto 6) la argolla quedó corrida a la izquierda: su centro está en
 * x ≈ 73,6 mm y el de la cabeza en x ≈ 79,2 mm. Se quita la argolla original (lo que
 * sobresale por encima del borde de la cabeza) y se pone una nueva, de la misma medida,
 * centrada. Su base se superpone con la cabeza, así que queda unida.
 */
const RINGS = {
  6: {
    from: [73.65, 167.4],
    to: [79.2, 167.4],
    outer: 3.55,
    inner: 1.8,
    zone: 3.75,
    minY: 165.25,
    z: [0, 4.2],
    // Donde estaba la unión queda el borde de la cabeza con dientes: se tapa hasta el borde (y ≈ 165,2)
    patch: { x: [69.8, 78.1], y: [163.6, 165.2] },
  },
};

/**
 * Devuelve la malla (posiciones en mm de la placa del .3mf, índices) con la argolla centrada.
 * Si la pieza no tiene argolla (ej. la parte roja), la devuelve igual.
 */
export function centerRing(object, positions, indices) {
  const ring = RINGS[object];
  if (!ring) return { positions, indices };
  const inZone = (v) =>
    positions[v * 3 + 1] >= ring.minY && Math.hypot(positions[v * 3] - ring.from[0], positions[v * 3 + 1] - ring.from[1]) <= ring.zone;
  const kept = [];
  let removed = 0;
  for (let i = 0; i < indices.length; i += 3) {
    if (inZone(indices[i]) || inZone(indices[i + 1]) || inZone(indices[i + 2])) removed++;
    else kept.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  if (!removed) return { positions, indices };

  // Argolla nueva: anillo con espesor (caras de adelante, atrás y los dos bordes)
  const out = [...positions];
  const N = 48;
  const base = out.length / 3;
  const [cx, cy] = ring.to;
  for (const z of ring.z)
    for (const r of [ring.outer, ring.inner])
      for (let k = 0; k < N; k++) {
        const a = (k / N) * 2 * Math.PI;
        out.push(cx + r * Math.cos(a), cy + r * Math.sin(a), z);
      }
  // Índice de un vértice: capa z (0 atrás, 1 adelante), radio (0 exterior, 1 interior), ángulo
  const at = (zi, ri, k) => base + zi * 2 * N + ri * N + (k % N);
  const quad = (a, b, c, d) => kept.push(a, b, c, a, c, d);
  for (let k = 0; k < N; k++) {
    quad(at(1, 0, k), at(1, 0, k + 1), at(1, 1, k + 1), at(1, 1, k)); // frente
    quad(at(0, 0, k), at(0, 1, k), at(0, 1, k + 1), at(0, 0, k + 1)); // atrás
    quad(at(0, 0, k), at(0, 0, k + 1), at(1, 0, k + 1), at(1, 0, k)); // borde exterior
    quad(at(0, 1, k), at(1, 1, k), at(1, 1, k + 1), at(0, 1, k + 1)); // borde interior
  }
  // Relleno del borde donde estaba la argolla: una caja del espesor de la placa
  if (ring.patch) {
    const b = out.length / 3;
    const [x0, x1] = ring.patch.x;
    const [y0, y1] = ring.patch.y;
    for (const z of ring.z) out.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z);
    const faces = [
      [4, 5, 6, 7], // frente
      [0, 3, 2, 1], // atrás
      [3, 7, 6, 2], // arriba
      [0, 1, 5, 4], // abajo
      [0, 4, 7, 3], // izquierda
      [1, 2, 6, 5], // derecha
    ];
    for (const [a, c, d, e] of faces) kept.push(b + a, b + c, b + d, b + a, b + d, b + e);
  }
  return { positions: out, indices: kept };
}
