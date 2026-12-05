/**
 * Convierte documentos de Mongo en los tipos que usa la tienda (src/lib/types.ts),
 * aplicando los bloqueos del admin:
 *
 *  - Producto o variante con `active: false` → no disponible.
 *  - Colores: se ofrecen los filamentos activos que el producto no bloqueó. Cada
 *    parte queda con su `palette` explícita.
 *  - Si el color por defecto de una parte quedó bloqueado:
 *      · parte editable → pasa a usar el primer color permitido.
 *      · parte fija (ej. "Ojos") → la pieza no se puede fabricar: sólo se vende
 *        mientras haya stock disponible.
 */
import type { Filament } from "@/config/filaments";
import type { Category, Model3D, Product, ProductImage, ProductVariant, TextLabelOption } from "@/lib/types";
import type { CategoryDoc, FilamentDoc, ImageDoc, Model3DDoc, ProductDoc, StockDoc, VariantDoc } from "./schema";

export function toFilament(doc: FilamentDoc): Filament {
  return { id: doc._id, name: doc.name, hex: doc.hex, active: doc.active, ...(doc.opacity ? { opacity: doc.opacity } : {}) };
}

export function toCategory(doc: CategoryDoc): Category {
  return {
    id: String(doc._id),
    slug: doc.slug,
    name: doc.name,
    description: doc.description,
    icon: doc.icon,
    order: doc.order,
    season: doc.season,
  };
}

const toImage = (i: ImageDoc): ProductImage => ({ src: i.url, alt: i.alt, fit: i.fit });

export const availableStock = (s: StockDoc) => Math.max(0, s.onHand - s.reserved);

/** Filamentos permitidos en un producto */
export function allowedFilaments(product: Pick<ProductDoc, "blockedFilaments">, filaments: FilamentDoc[]) {
  const blocked = new Set(product.blockedFilaments);
  return filaments.filter((f) => f.active && !blocked.has(f._id)).map((f) => f._id);
}

/** Modelo con paletas resueltas. `producible = false` si una parte fija tiene un color bloqueado */
export function toModel(doc: Model3DDoc, allowed: string[]): { model: Model3D; producible: boolean } {
  let producible = true;
  const parts = doc.parts.map((part) => {
    const palette = (part.palette ?? allowed).filter((id) => allowed.includes(id));
    const editable = !!part.editable && palette.length > 0;
    let defaultColor = part.defaultColor;
    if (!allowed.includes(defaultColor)) {
      if (editable) defaultColor = palette[0];
      else producible = false;
    }
    return { ...part, editable, palette, defaultColor };
  });
  const { labelMount, nameMount, scale, approximate } = doc;
  return { model: { src: doc.url, parts, labelMount, nameMount, scale, approximate }, producible };
}

function toLabelOption(option: TextLabelOption | undefined, allowed: string[]): TextLabelOption | undefined {
  if (!option || allowed.length === 0) return undefined;
  const pick = (id: string) => (allowed.includes(id) ? id : allowed[0]);
  return { ...option, plateColor: pick(option.plateColor), textColor: pick(option.textColor), palette: allowed };
}

export function toProduct(doc: ProductDoc, filaments: FilamentDoc[]): Product {
  const allowed = allowedFilaments(doc, filaments);
  const productModel = doc.model3d ? toModel(doc.model3d, allowed) : undefined;

  const variantAvailable = (v: VariantDoc, producible: boolean) =>
    doc.active && v.active && (producible || availableStock(v.stock) > 0);

  const variants: ProductVariant[] = doc.variants.map((v) => {
    const own = v.model3d ? toModel(v.model3d, allowed) : undefined;
    const producible = (own ?? productModel)?.producible ?? true;
    return {
      id: v.id,
      sku: v.sku,
      name: v.name,
      options: v.options,
      price: v.price,
      compareAtPrice: v.compareAtPrice,
      images: v.images?.map(toImage),
      keywords: v.keywords,
      model3d: own?.model,
      available: variantAvailable(v, producible),
    };
  });

  // Un producto con una sola variante "default" se muestra como producto sin variantes
  const single = doc.variants.length === 1 && doc.variants[0].id === "default";

  return {
    id: String(doc._id),
    slug: doc.slug,
    name: doc.name,
    shortDescription: doc.shortDescription,
    description: doc.description,
    categorySlugs: doc.categorySlugs,
    price: doc.price,
    compareAtPrice: doc.compareAtPrice,
    images: doc.images.map(toImage),
    options: doc.options,
    variants: single ? [] : variants,
    available: single ? variants[0].available : doc.active,
    keywords: doc.keywords,
    specs: doc.specs,
    featured: doc.featured,
    isNew: doc.isNew,
    customizable: doc.customizable,
    leadTimeDays: doc.leadTimeDays,
    bundle: doc.bundle && {
      ...doc.bundle,
      labelOption: toLabelOption(doc.bundle.labelOption, allowed),
      sizes: doc.bundle.sizes.map((s) => ({ ...s, images: s.images?.map(toImage) })),
    },
    model3d: productModel?.model,
    labelOption: toLabelOption(doc.labelOption, allowed),
    published: doc.published,
    createdAt: doc.createdAt.toISOString(),
  };
}
