/**
 * Stock por combinación de colores.
 *
 * Cada variante tiene su stock en los colores originales (`variant.stock`) y,
 * opcionalmente, stock de piezas ya impresas en otros colores
 * (`variant.colorStock[]`, una entrada por combinación).
 */

/** Clave estable de una combinación { partId: filamentId }, ej. "color_1:rojo,color_2:blanco" */
export function colorKey(colors: Record<string, string>) {
  return Object.keys(colors)
    .sort()
    .map((part) => `${part}:${colors[part]}`)
    .join(",");
}

/** Ruta del stock en el documento del producto y sus arrayFilters, para updates de MongoDB */
export function stockTarget(variantId: string, key?: string) {
  return key
    ? { path: "variants.$[v].colorStock.$[c].stock", arrayFilters: [{ "v.id": variantId }, { "c.key": key }] }
    : { path: "variants.$[v].stock", arrayFilters: [{ "v.id": variantId }] };
}
