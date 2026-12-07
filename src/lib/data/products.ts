import type { Model3D, Product, ProductImage, TextLabelOption } from "@/lib/types";
import { christmasProducts } from "./products-christmas";

/* ---- Gato Flexi (modelos en models-src/gato_flexi*.glb → scripts/build-3d-models.mjs) ---- */

const catPhoto = (file: string, alt: string): ProductImage => ({ src: `/products/gato-flexi/${file}.webp`, alt });
const catPink = { id: "rosado", label: "Nariz y almohadillas", defaultColor: "rosado-pastel", editable: true };

const catStripedModel: Model3D = {
  src: "/models/gato-rayado.glb",
  parts: [
    { id: "cuerpo", label: "Cuerpo", defaultColor: "negro", editable: true },
    { id: "rayas", label: "Rayas y patitas", defaultColor: "blanco", editable: true },
    catPink,
  ],
};
const catSocksModel: Model3D = {
  src: "/models/gato-medias.glb",
  parts: [
    { id: "cuerpo", label: "Cuerpo", defaultColor: "negro", editable: true },
    { id: "medias", label: "Patitas y punta de la cola", defaultColor: "blanco", editable: true },
    catPink,
  ],
};
const catPlainModel: Model3D = {
  src: "/models/gato-liso.glb",
  parts: [
    { id: "cuerpo", label: "Cuerpo", defaultColor: "negro", editable: true },
    catPink,
    { id: "detalles", label: "Detalles internos", defaultColor: "blanco" },
  ],
};

/* ---- Monstera posavasos (models-src/posavasos_arbol_imanes_v8.3mf → scripts/build-monstera.mjs) ---- */

const monsteraModel: Model3D = {
  src: "/models/monstera.glb",
  parts: [
    { id: "hojas_oscuras", label: "Hojas (tono 1)", defaultColor: "verde-oscuro", editable: true },
    { id: "hojas_claras", label: "Hojas (tono 2)", defaultColor: "verde-oscuro", editable: true },
    { id: "venas", label: "Venas", defaultColor: "blanco", editable: true },
    { id: "tallos", label: "Tallos", defaultColor: "verde-oscuro", editable: true },
    { id: "maceta", label: "Maceta", defaultColor: "marron-madera", editable: true },
    { id: "tierra", label: "Tierra", defaultColor: "marron-oscuro", editable: true },
  ],
};

/* ---- Capibara espiral (models-src/capibara.3mf) ---- */

const capybaraModel: Model3D = {
  src: "/models/capibara.glb",
  parts: [{ id: "color_2", label: "Color", defaultColor: "marron-madera", editable: true }],
};

const smallLampModel: Model3D = {
  src: "/models/lampara-pequena.glb",
  parts: [
    { id: "color_1", label: "Cuerpo", defaultColor: "rosado-pastel", editable: true },
    { id: "color_2", label: "Pantalla", defaultColor: "amarillo-suave", editable: true },
  ],
};

/* ---- Esferas de mascota (models-src/Esfera mascota huella Bruce.3mf → scripts/build-esferas.mjs) ---- */
const ornamentParts = [
  { id: "color_1", label: "Borde, copos y nombre", defaultColor: "blanco", editable: true },
  { id: "color_2", label: "Fondo", defaultColor: "rojo", editable: true },
];
const catOrnamentModel: Model3D = {
  src: "/models/esfera-gato.glb",
  parts: ornamentParts,
  nameMount: { center: [1.4, 25, 0.9], widthMm: 40, heightMm: 13, textPart: "color_1" },
};
const pawOrnamentModel: Model3D = {
  src: "/models/esfera-huella.glb",
  parts: ornamentParts,
  nameMount: { center: [-0.1, 14.4, 0.9], widthMm: 34, heightMm: 9, textPart: "color_1" },
};
/** El nombre de la mascota (obligatorio): si es largo, la letra se achica para entrar */
const petNameOption: TextLabelOption = {
  kind: "name",
  name: "Nombre de tu mascota",
  description: "Va en relieve en el centro. Si es largo, la letra se achica para que entre.",
  maxLength: 12,
  price: 0,
  placeholder: "Ej. Nala",
  plateColor: "blanco",
  textColor: "blanco",
};

/* ---- Lámpara ola (models-src/lampara - pantalla base.3mf → scripts/build-lampara-ola.mjs) ---- */
const waveLampModel: Model3D = {
  src: "/models/lampara-ola.glb",
  parts: [
    { id: "base", label: "Base", defaultColor: "marron-madera", editable: true },
    { id: "pantalla", label: "Pantalla", defaultColor: "amarillo-suave", editable: true },
  ],
};

/* ---- Sujetador de cables x4 (models-src/sujetador de cables.3mf → scripts/build-sujetador.mjs) ---- */
const cableHolderModel: Model3D = {
  src: "/models/sujetador-cables.glb",
  parts: [
    { id: "base", label: "Base", defaultColor: "blanco", editable: true },
    { id: "sujetador_1", label: "Sujetador 1", defaultColor: "blanco", editable: true },
    { id: "sujetador_2", label: "Sujetador 2", defaultColor: "negro", editable: true },
    { id: "sujetador_3", label: "Sujetador 3", defaultColor: "rojo", editable: true },
    { id: "sujetador_4", label: "Sujetador 4", defaultColor: "naranja", editable: true },
  ],
};

/**
 * Data mock — reemplazar por consulta a base de datos más adelante.
 *
 * Reglas de herencia:
 *  - Si una variante no define `price`, usa `product.price`.
 *  - Si una variante no define `images` (o está vacío), usa `product.images`.
 */
const generalProducts: Product[] = [
  {
    id: "p-gato-flexi",
    slug: "gato-flexi",
    name: "Gato Flexi",
    shortDescription: "Gatito articulado de 22 cm que se dobla y se mueve. Elige sus colores.",
    description:
      "Gato flexible impreso en una sola pieza (print-in-place): el cuerpo, las patitas y la cola se mueven sin armar nada. Es un fidget relajante y un adorno tierno para el escritorio. Elige el modelo y personaliza los colores en la vista 3D.",
    categorySlugs: ["figuras"],
    price: 42,
    images: [catPhoto("rayado-iso", "Gato flexi rayado"), catPhoto("medias-iso", "Gato flexi negro con patitas blancas"), catPhoto("liso-iso", "Gato flexi negro liso")],
    options: [{ name: "Modelo", values: ["Rayado", "Con patitas blancas", "Liso"] }],
    variants: [
      { id: "v-gf-rayado", sku: "GF-RAY", name: "Rayado", options: { Modelo: "Rayado" }, price: 45, images: [catPhoto("rayado-iso", "Gato flexi rayado"), catPhoto("rayado-top", "Gato flexi rayado visto desde arriba")], model3d: catStripedModel, keywords: ["rayas", "rayado", "atigrado", "negro"] },
      { id: "v-gf-medias", sku: "GF-MED", name: "Con patitas blancas", options: { Modelo: "Con patitas blancas" }, images: [catPhoto("medias-iso", "Gato flexi negro con patitas blancas"), catPhoto("medias-top", "Gato flexi negro con patitas blancas visto desde arriba")], model3d: catSocksModel, keywords: ["negro", "medias", "patitas blancas"] },
      { id: "v-gf-liso", sku: "GF-LIS", name: "Liso", options: { Modelo: "Liso" }, images: [catPhoto("liso-iso", "Gato flexi negro liso"), catPhoto("liso-top", "Gato flexi negro liso visto desde arriba")], model3d: catPlainModel, keywords: ["liso", "negro", "un color"] },
    ],
    keywords: ["gato", "gatito", "michi", "flexi", "flexible", "articulado", "fidget", "mascota", "juguete", "regalo"],
    specs: [
      { label: "Medidas", value: "22 × 8 × 3 cm" },
      { label: "Material", value: "PLA" },
      { label: "Impresión", value: "Una sola pieza, sin armado" },
    ],
    featured: true,
    isNew: true,
    leadTimeDays: 3,
    createdAt: "2026-11-25",
  },
  {
    id: "p-monstera-posavasos",
    slug: "monstera-posavasos",
    name: "Macetera Posavasos",
    shortDescription: "Planta decorativa cuyas hojas son posavasos: se sacan y se vuelven a colgar con imanes.",
    description:
      "Una macetera con su planta que además es tu set de 6 posavasos. Cada hoja se sujeta al tallo con un imán: la sacas para apoyar tu vaso y la vuelves a colgar cuando terminas. Las venas van incrustadas en otro color. Elige el color de las hojas, la maceta y los tallos.",
    categorySlugs: ["decoracion"],
    price: 70,
    images: [
      { src: "/products/monstera-posavasos/monstera-frente.webp", alt: "Macetera posavasos con 6 hojas en maceta marrón madera" },
      { src: "/products/monstera-posavasos/monstera-lado.webp", alt: "Macetera posavasos vista de costado" },
    ],
    model3d: monsteraModel,
    options: [],
    variants: [],
    keywords: ["macetera", "monstera", "planta", "posavasos", "portavasos", "hojas", "maceta", "iman", "imanes", "cocina", "mesa", "regalo"],
    specs: [
      { label: "Material", value: "PLA" },
      { label: "Medidas", value: "Aprox. 20 × 19 × 27 cm (alto)" },
      { label: "Incluye", value: "Maceta, 3 tallos y 6 hojas-posavasos con imán" },
    ],
    isNew: true,
    leadTimeDays: 5,
    published: true,
    createdAt: "2026-12-04",
  },
  {
    id: "p-capibara-espiral",
    slug: "capibara-espiral",
    name: "Capibara Espiral",
    shortDescription: "Capibara articulado en espiral: levántalo y se estira, apóyalo y vuelve a su forma.",
    description:
      "Un capibara impreso en una sola pieza, sin pegamento: está hecho de 12 gajos que se deslizan en espiral. Levántalo de la cabeza y se estira como un resorte; apóyalo y vuelve a ser un capibara redondito. Ideal como juguete antiestrés o adorno de escritorio.",
    categorySlugs: ["figuras"],
    price: 30,
    images: [
      { src: "/products/capibara-espiral/capibara-cerrado.webp", alt: "Capibara espiral cerrado" },
      { src: "/products/capibara-espiral/capibara-abierto.webp", alt: "Capibara espiral totalmente abierto" },
      { src: "/products/capibara-espiral/capibara-frente.webp", alt: "Capibara espiral de frente" },
    ],
    model3d: capybaraModel,
    options: [],
    variants: [],
    keywords: ["capibara", "capybara", "espiral", "articulado", "flexi", "antiestres", "juguete", "figura", "escritorio", "regalo"],
    specs: [
      { label: "Material", value: "PLA" },
      { label: "Medidas", value: "Aprox. 5,7 × 6,5 × 5,2 cm (cerrado)" },
    ],
    isNew: true,
    leadTimeDays: 3,
    published: true,
    createdAt: "2026-12-04",
  },
  {
    id: "p-lampara-pequena",
    slug: "lampara-pequena",
    name: "Lámpara Pequeña",
    shortDescription: "Lámpara de mesa con pantalla translúcida que difunde una luz cálida y suave.",
    description:
      "Una lámpara pequeña de líneas suaves: cuerpo torneado y pantalla translúcida que deja pasar una luz cálida y pareja. Perfecta para el velador, el escritorio o el cuarto de los niños. Elige el color del cuerpo y de la pantalla.",
    categorySlugs: ["lamparas"],
    price: 40,
    images: [
      { src: "/products/lampara-pequena/lampara-pequena.webp", alt: "Lámpara pequeña rosa pastel con pantalla translúcida" },
      { src: "/products/lampara-pequena/lampara-pequena-encendida.webp", alt: "Lámpara pequeña encendida" },
    ],
    model3d: smallLampModel,
    options: [],
    variants: [],
    keywords: ["lampara", "lámpara", "velador", "luz", "mesa", "noche", "translucida", "rosa", "decoracion", "regalo"],
    specs: [
      { label: "Material", value: "PLA" },
      { label: "Medidas", value: "Aprox. 11 × 11 × 13 cm" },
    ],
    isNew: true,
    leadTimeDays: 3,
    published: true,
    createdAt: "2026-12-04",
  },
  {
    id: "p-esfera-mascota-gato",
    slug: "esfera-mascota-gato",
    name: "Esfera Mascota Gato",
    shortDescription: "Adorno navideño con forma de cabeza de gato y el nombre de tu michi.",
    description:
      "Una esfera navideña plana con forma de cabeza de gato, bigotes y copos de nieve, con el nombre de tu mascota en relieve. Trae su argolla para colgarla en el árbol. Escribe el nombre y elige los colores.",
    categorySlugs: ["navidad"],
    price: 11,
    images: [
      { src: "/products/esfera-mascota-gato/esfera-mascota-gato.webp", alt: "Esfera navideña cabeza de gato con nombre" },
      { src: "/products/esfera-mascota-gato/esfera-mascota-gato-lado.webp", alt: "Esfera navideña cabeza de gato con nombre, vista de costado" },
    ],
    model3d: catOrnamentModel,
    labelOption: petNameOption,
    options: [],
    variants: [],
    keywords: ["esfera", "adorno", "navidad", "gato", "michi", "mascota", "nombre", "personalizado", "arbol", "regalo"],
    specs: [
      { label: "Material", value: "PLA" },
      { label: "Medidas", value: "Aprox. 8,9 × 5,9 cm, 4 mm de espesor" },
    ],
    customizable: true,
    isNew: true,
    leadTimeDays: 3,
    published: true,
    createdAt: "2026-12-05",
  },
  {
    id: "p-esfera-mascota-perro",
    slug: "esfera-mascota-perro",
    name: "Esfera Mascota Perro",
    shortDescription: "Adorno navideño con forma de huella y el nombre de tu perrito.",
    description:
      "Una esfera navideña plana con forma de huella, con copos de nieve y el nombre de tu mascota en relieve. Trae su argolla para colgarla en el árbol. Escribe el nombre y elige los colores.",
    categorySlugs: ["navidad"],
    price: 11,
    images: [
      { src: "/products/esfera-mascota-perro/esfera-mascota-perro.webp", alt: "Esfera navideña huella con nombre" },
      { src: "/products/esfera-mascota-perro/esfera-mascota-perro-lado.webp", alt: "Esfera navideña huella con nombre, vista de costado" },
    ],
    model3d: pawOrnamentModel,
    labelOption: petNameOption,
    options: [],
    variants: [],
    keywords: ["esfera", "adorno", "navidad", "perro", "huella", "mascota", "nombre", "personalizado", "arbol", "regalo"],
    specs: [
      { label: "Material", value: "PLA" },
      { label: "Medidas", value: "Aprox. 6,9 × 6,5 cm, 4 mm de espesor" },
    ],
    customizable: true,
    isNew: true,
    leadTimeDays: 3,
    published: true,
    createdAt: "2026-12-05",
  },
  {
    id: "p-lampara-ola",
    slug: "lampara-ola",
    name: "Lámpara Ola",
    shortDescription: "Lámpara de mesa con pantalla ondulada en espiral que reparte la luz en olas suaves.",
    description:
      "Una lámpara de mesa con pantalla translúcida de ondas en espiral: encendida, la luz se reparte en olas cálidas y suaves. La pantalla encaja en una base redonda. Elige el color de la base y de la pantalla.",
    categorySlugs: ["lamparas"],
    price: 60,
    images: [
      { src: "/products/lampara-ola/lampara-ola.webp", alt: "Lámpara ola con pantalla translúcida ondulada" },
      { src: "/products/lampara-ola/lampara-ola-encendida.webp", alt: "Lámpara ola encendida" },
    ],
    model3d: waveLampModel,
    options: [],
    variants: [],
    keywords: ["lampara", "lámpara", "ola", "ondas", "espiral", "velador", "luz", "mesa", "translucida", "decoracion", "regalo"],
    specs: [
      { label: "Material", value: "PLA" },
      { label: "Medidas", value: "Aprox. 16 × 15 × 20,5 cm" },
    ],
    isNew: true,
    leadTimeDays: 4,
    published: true,
    createdAt: "2026-12-05",
  },
  {
    id: "p-sujetador-cables",
    slug: "sujetador-cables",
    name: "Sujetador de Cables (pack x4)",
    shortDescription: "4 enrolladores de cable con su base: cargadores y audífonos ordenados y sin enredos.",
    description:
      "Pack de 4 enrolladores de cable con su base organizadora. Enrolla el cable del cargador, los audífonos o el USB dentro de cada sujetador, ciérralo con su tapa y guárdalo parado en la base. Elige el color de la base y de cada sujetador.",
    categorySlugs: ["organizadores"],
    price: 50,
    images: [
      { src: "/products/sujetador-cables/sujetador-cables.webp", alt: "Sujetador de cables pack x4 con base" },
      { src: "/products/sujetador-cables/sujetador-cables-frente.webp", alt: "Sujetadores de cables en su base, vista lateral" },
    ],
    model3d: cableHolderModel,
    options: [],
    variants: [],
    keywords: ["sujetador", "enrollador", "organizador", "cables", "cargador", "audifonos", "usb", "escritorio", "pack", "regalo"],
    specs: [
      { label: "Incluye", value: "Base y 4 sujetadores con tapa" },
      { label: "Material", value: "PLA" },
      { label: "Medidas", value: "Sujetador Ø7,7 × 3,2 cm · base 15 × 8 cm" },
    ],
    isNew: true,
    leadTimeDays: 4,
    published: true,
    createdAt: "2026-12-05",
  },
];

export const products: Product[] = [...generalProducts, ...christmasProducts];
