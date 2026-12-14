/**
 * Documentos de MongoDB.
 *
 * Colecciones: categories, products, filaments, orders, stock_movements, users.
 * Las referencias entre documentos son por slug / id legible (no ObjectId),
 * igual que en la data del código, para que la app casi no cambie.
 *
 * Reglas de venta:
 *  - Siempre se puede vender. Sólo se bloquea a mano desde el admin:
 *    producto (`active`), variante (`variants[].active`), filamento global
 *    (`filaments.active`) o filamento en un producto (`blockedFilaments`).
 *  - Un ítem con colores o etiqueta personalizada va siempre a producción.
 *  - Un ítem con colores por defecto sale del stock disponible
 *    (onHand - reserved) y lo que falte va a producción.
 *  - Los packs no tienen stock propio: se evalúa cada componente.
 */
import type { ObjectId } from "mongodb";
import type {
  CategorySeason,
  LabelMount,
  NameMount,
  Model3DPart,
  ProductOption,
  ProductSpec,
  TextLabelOption,
} from "@/lib/types";

/** Archivo en Cloudinary */
export interface AssetDoc {
  url: string;
  publicId: string;
}

export interface ImageDoc extends AssetDoc {
  alt: string;
  fit?: "cover" | "contain";
  width?: number;
  height?: number;
}

export interface Model3DDoc extends AssetDoc {
  parts: Model3DPart[];
  labelMount?: LabelMount;
  nameMount?: NameMount;
  scale?: [number, number, number];
  approximate?: boolean;
}

/* ------------------------------- categories ------------------------------- */

export interface CategoryDoc {
  _id?: ObjectId;
  slug: string;
  name: string;
  description: string;
  icon?: string;
  order: number;
  season?: CategorySeason;
  createdAt: Date;
  updatedAt: Date;
}

/* -------------------------------- filaments ------------------------------- */

export interface FilamentDoc {
  /** Id legible, ej. "rojo" (se usa en Model3DPart.defaultColor / palette) */
  _id: string;
  name: string;
  hex: string;
  /** false = no se fabrica con este color en ningún producto */
  active: boolean;
  /** Filamento translúcido: opacidad en el visor 3D (0-1). Sin valor = opaco */
  opacity?: number;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

/* -------------------------------- products -------------------------------- */

export interface StockDoc {
  /** Unidades físicas en almacén */
  onHand: number;
  /** Apartadas por pedidos que aún no se despachan */
  reserved: number;
  /** Umbral para alertar en el admin */
  lowStockAt?: number;
}

/** Piezas ya impresas en colores distintos a los originales */
export interface ColorStockDoc {
  /** colorKey(colors), ej. "color_1:rojo,color_2:blanco" */
  key: string;
  /** Combinación completa { partId: filamentId } */
  colors: Record<string, string>;
  stock: StockDoc;
}

export interface VariantDoc {
  /** "default" en productos sin variantes visibles */
  id: string;
  sku: string;
  name: string;
  options: Record<string, string>;
  price?: number;
  compareAtPrice?: number;
  images?: ImageDoc[];
  keywords?: string[];
  model3d?: Model3DDoc;
  /** false = bloqueada desde el admin */
  active: boolean;
  /** Stock en los colores originales */
  stock: StockDoc;
  /** Stock en otras combinaciones de colores */
  colorStock?: ColorStockDoc[];
}

export interface BundleItemRefDoc {
  productSlug: string;
  variantId?: string;
  extraPrice?: number;
  slots?: number;
  /** Lugar fijo sobre la base en la vista 3D: [x, z] de -1 a 1 */
  spot?: [number, number];
}

export interface BundleSizeDoc {
  id: string;
  name: string;
  slots: number;
  price: number;
  base?: { productSlug: string; variantId?: string };
  images?: ImageDoc[];
}

export interface BundleDoc {
  items: BundleItemRefDoc[];
  includedItemPrice?: number;
  sizes: BundleSizeDoc[];
  allowRepeats: boolean;
  itemLabel: { singular: string; plural: string };
  preset?: { sizeId: string; items: BundleItemRefDoc[] };
  initial?: { sizeId: string; items: BundleItemRefDoc[] };
  labelOption?: TextLabelOption;
  customizeSlug?: string;
}

export interface ProductDoc {
  _id?: ObjectId;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  /** La primera es la principal (carpeta en Cloudinary) */
  categorySlugs: string[];
  price: number;
  compareAtPrice?: number;
  images: ImageDoc[];
  options: ProductOption[];
  /** Siempre al menos una. Los packs tienen una "default" sin stock propio */
  variants: VariantDoc[];
  model3d?: Model3DDoc;
  keywords: string[];
  specs?: ProductSpec[];
  featured?: boolean;
  isNew?: boolean;
  customizable?: boolean;
  leadTimeDays?: number;
  bundle?: BundleDoc;
  labelOption?: TextLabelOption;
  /** Visible en la tienda (false = borrador) */
  published: boolean;
  /** false = bloqueado desde el admin (no se vende) */
  active: boolean;
  /** Filamentos que no se usan en este producto, ej. ["dorado"] */
  blockedFilaments: string[];
  /**
   * Campos que se cambiaron desde el admin y `pnpm db:seed --update` no debe pisar:
   * "published", "price", "compareAtPrice", "images", "variant:<id>:price",
   * "variant:<id>:images", "size:<id>:price"
   */
  adminFields?: string[];
  createdAt: Date;
  updatedAt: Date;
}

/* --------------------------------- orders --------------------------------- */

export const ORDER_STATUSES = [
  "pendiente",
  "confirmado",
  "en_produccion",
  "listo",
  "despachado",
  "entregado",
  "cancelado",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Estados en los que el pedido todavía ocupa stock / producción */
export const ACTIVE_ORDER_STATUSES: OrderStatus[] = ["pendiente", "confirmado", "en_produccion", "listo"];

export const PAYMENT_STATUSES = ["pendiente", "parcial", "pagado"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface OrderLineDoc {
  productSlug: string;
  variantId: string;
  sku: string;
  name: string;
  variantName?: string;
  /** Precio por unidad cobrado (puede tener descuento del admin) */
  unitPrice: number;
  /** Precio de la tienda al momento del pedido; sólo existe si el admin cambió `unitPrice` */
  listPrice?: number;
  quantity: number;
  image?: ImageDoc;
  /** Colores elegidos { partId: filamentId }; sólo si difieren de los por defecto */
  colors?: Record<string, string>;
  /** Texto legible de los colores, ej. [{ label: "Nariz", value: "Dorado" }] */
  customizations?: { label: string; value: string }[];
  /** Etiqueta (bandejas) o, con kind "name", nombre sobre la pieza */
  label?: { kind?: "name"; text: string; plateColor: string; textColor: string };
  /** Contenido del pack. Cada componente reserva/produce por separado */
  bundleItems?: {
    productSlug: string;
    variantId: string;
    sku: string;
    name: string;
    quantity: number;
    colors?: Record<string, string>;
    fromStock: number;
    toProduce: number;
    /** Stock del que salieron las unidades: colorKey de otra combinación (sin valor = colores originales) */
    stockKey?: string;
  }[];
  /**
   * Unidades que salen del almacén (0 si lleva etiqueta o es un pack). Salen del stock de
   * colores originales o, si hay `stockKey`, del de esa combinación de colores.
   */
  fromStock: number;
  /** Unidades que hay que imprimir */
  toProduce: number;
  /** Stock del que salieron las unidades: colorKey de otra combinación (sin valor = colores originales) */
  stockKey?: string;
  /**
   * Asignación forzada desde el admin: esta línea toma stock del almacén antes que
   * cualquier otra (aunque tenga fecha más lejana) y no se le quita al repartir.
   */
  forceStock?: boolean;
}

export interface OrderDoc {
  _id?: ObjectId;
  /** Ej. "NAL-7KQ2X" */
  code: string;
  status: OrderStatus;
  customer: {
    name: string;
    phone: string;
    address: string;
    city: string;
    reference?: string;
    notes?: string;
  };
  items: OrderLineDoc[];
  total: number;
  /** Pago: va por separado del estado del pedido (envío / fase) */
  payment: {
    method: "contra_entrega";
    /** true = pagado completo (se mantiene en sincronía con `status`) */
    paid: boolean;
    /** Sin valor en pedidos antiguos: se deduce de `paid` (ver paymentInfo) */
    status?: PaymentStatus;
    /** Monto recibido hasta ahora (adelantos) */
    amountPaid?: number;
  };
  /** Fecha de entrega (createdAt + leadTimeDays hábiles del ítem más lento); editable en el admin */
  dispatchBy: Date;
  statusHistory: { status: OrderStatus; at: Date; by?: string; note?: string }[];
  createdAt: Date;
  updatedAt: Date;
}

/* ----------------------------- stock_movements ---------------------------- */

export type StockMovementType =
  | "ingreso" //    + onHand   (cargaste piezas impresas al almacén)
  | "reserva" //    + reserved (entró un pedido)
  | "liberacion" // - reserved (se canceló un pedido)
  | "salida" //     - onHand y - reserved (se despachó)
  | "ajuste"; //    ± onHand   (conteo manual, pieza rota)

export interface StockMovementDoc {
  _id?: ObjectId;
  productSlug: string;
  variantId: string;
  /** Combinación de colores (sin valor = colores originales) */
  colorKey?: string;
  type: StockMovementType;
  /** Positivo o negativo */
  qty: number;
  orderCode?: string;
  note?: string;
  /** Email del usuario admin, si lo hizo una persona */
  by?: string;
  at: Date;
}

/* ---------------------------------- users --------------------------------- */

export interface UserDoc {
  _id?: ObjectId;
  email: string;
  name: string;
  /** scrypt: "scrypt$<salt hex>$<hash hex>" */
  passwordHash: string;
  role: "admin";
  active: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
