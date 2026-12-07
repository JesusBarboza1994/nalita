/**
 * Configuración general de la tienda.
 * Edita estos valores para adaptar la tienda sin tocar los componentes.
 */
export const siteConfig = {
  name: "nalita3d",
  tagline: "Piezas impresas en 3D, a pedido y en tus colores",
  description:
    "Hacemos piezas impresas en 3D a pedido y en tus colores: figuras, lámparas, macetas y adornos. Coordinamos la entrega por WhatsApp.",

  /** URL pública del sitio (para metadatos / Open Graph) */
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",

  /**
   * Número de WhatsApp en formato internacional, sin "+", espacios ni guiones.
   * Se puede sobreescribir con la variable de entorno NEXT_PUBLIC_WHATSAPP_NUMBER.
   */
  whatsappNumber: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "51900000000",

  /** Producto cuya foto acompaña la presentación del inicio (si no existe, se usa el primer destacado) */
  homePhotoSlug: "monstera-posavasos",

  /** Formato de precios */
  locale: "es-PE",
  currency: "PEN",
  /** Zona horaria de la tienda (para temporadas destacadas) */
  timeZone: "America/Lima",

  /** Texto que se muestra sobre el envío en carrito y checkout */
  shippingNote: "El costo de envío se coordina por WhatsApp según tu zona.",

  /** Prefijo para los códigos de pedido */
  orderPrefix: "N3D",

  /** Días hábiles (0 = domingo … 6 = sábado), para calcular la fecha de despacho */
  workDays: [1, 2, 3, 4, 5, 6],
  /** Días hábiles de producción si el producto no define leadTimeDays */
  defaultLeadTimeDays: 3,
  /** Días hábiles para despachar un pedido que sale todo del almacén */
  stockDispatchDays: 1,

  social: {
    instagram: "https://instagram.com/nalita3d",
  },
} as const;
