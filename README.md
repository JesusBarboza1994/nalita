# nalita3d — tienda online

E-commerce en Next.js 16 (App Router + Tailwind v4) para mostrar productos impresos en 3D.
Checkout con **pago contra entrega** que termina en **WhatsApp** para cerrar la venta.

```bash
pnpm install
cp .env.example .env.local   # pon tu número de WhatsApp
pnpm dev                  # http://localhost:3000
```

## Dónde editar cada cosa

| Qué | Archivo |
| --- | --- |
| Colores (variables CSS) | `src/app/globals.css` → bloque `:root` |
| Nombre, WhatsApp, moneda, textos | `src/config/site.ts` |
| Categorías (mock) | `src/lib/data/categories.ts` |
| Productos y variantes (mock) | `src/lib/data/products.ts` |
| Acceso a datos (cambiar a BD acá) | `src/lib/catalog.ts` |
| Mensaje de WhatsApp del pedido | `src/lib/whatsapp.ts` |
| Buscador | `src/lib/search.ts` |

## Modelo de producto

- `Product`: nombre, descripciones, `categorySlugs` (puede estar en varias), `price`, `compareAtPrice` (oferta),
  `images`, `options` (ej. Color, Tamaño), `variants`, `keywords`, `specs`, `featured`, `isNew`, `customizable`, `leadTimeDays`.
- `ProductVariant`: `sku`, `name`, `options`, y opcionalmente `price`, `compareAtPrice`, `images`, `available`, `keywords`.
  **Si la variante no tiene precio o imágenes, usa los del producto padre** (`resolveVariant` en `src/lib/product-utils.ts`).

## Packs (bundles)

Cualquier producto puede ser un pack agregando `bundle` (ver `ProductBundle` en `src/lib/types.ts`).
Los productos normales no cambian: si no tienen `bundle`, funcionan igual que siempre.

- `items`: productos del catálogo que se pueden elegir (referencia por slug, opcionalmente variante).
  Una unidad grande puede ocupar más de un lugar con `slots` (ej. el nacimiento ocupa 2).
- `includedItemPrice`: precio por lugar ya incluido en el pack; las unidades más caras suman la
  diferencia como recargo (precio − incluido × lugares que ocupa).
- `sizes`: formatos del pack. Cada uno define `slots` (cuántas unidades hay que elegir, se debe completar),
  `price` (precio del pack completo) y opcionalmente `base` (producto incluido, ej. la bandeja).
  Un pack sin base (ej. "3 llaveros") simplemente no define `base`.
- `allowRepeats`: si se puede repetir una unidad.
- `preset`: si existe, el pack viene prearmado (tamaño y contenido fijos); si no, el cliente lo arma.
- `customizeSlug`: desde un prearmado, enlaza al armador.

El ahorro se calcula solo: (precio de la base + precio de cada unidad) − precio del pack.
En el carrito y en el mensaje de WhatsApp el pack aparece con su contenido detallado.
Los productos sueltos que forman parte de un pack muestran "También disponible en packs".

Ejemplo real: `src/lib/data/products-christmas.ts`.
Las portadas de los packs están en Cloudinary (`nalita3d/navidad/...`).

## Modelos 3D y colores

Los productos (y variantes) pueden tener `model3d`: el cliente ve la pieza en 3D, cambia colores por parte
y, en los packs, ve las piezas sobre la bandeja y las puede arrastrar.

1. Copia el `.3mf` (Bambu Studio) o `.glb` a `models-src/` (**no** a `public/`: lo de public se puede descargar).
2. Agrégalo a `models-src/models.json`:
   - `.3mf`: cada filamento/extrusor es una parte coloreable (`color_1`, `color_2`…).
   - `.glb`: agrupa nodos con `groups` (ej. `"cuerpo": ["body", "head"]`).
   - `rotateY` para que el frente mire hacia adelante; `fitMm` para generar otro tamaño (ej. bandejas).
3. `node scripts/build-3d-models.mjs` → genera `public/models/*.glb` livianos (≈0,5 MB) e imprime el bloque `model3d`.
4. Pega `model3d` en la data del producto y pon nombres (`label`), color por defecto y si es `editable`.

### Etiqueta con texto (bandeja personalizada)

Un modelo con `labelMount` (corte frontal en mm y tamaño de etiqueta) admite la opción `labelOption`
del producto o del pack: el cliente elige "Clásica / Con etiqueta", escribe hasta `maxLength` caracteres
y elige colores de etiqueta y texto. En 3D se ve la bandeja con el frente recortado (cara plana con
dos agujeros) y la etiqueta insertada con dos cilindros. El recargo es `labelOption.price`.

Los colores disponibles están en `src/config/filaments.ts`. Un filamento con `opacity` (o marcado "Translúcido"
en el admin) se ve semitransparente en el visor 3D, ej. la pantalla de la lámpara. Los colores elegidos viajan en el carrito y en el WhatsApp.
Las piezas sin modelo 3D se muestran en la escena como foto.

## Categorías de temporada

Una categoría con `season: { fromMonth, toMonth, label }` se ve todo el año, pero en esas fechas
se resalta en el navbar (va primera, con color `--highlight`), tiene banner en el home y en su página.
Se calcula con la zona horaria de `siteConfig.timeZone` y se revalida cada hora.

### Nombre personalizado sobre la pieza (esferas de mascota)

Un modelo con `nameMount` (centro, ancho y alto en mm, y la parte cuyo color usa el texto) más una
`labelOption` con `kind: "name"`: el nombre es obligatorio, se dibuja en relieve sobre la pieza y, si es
largo, la letra se achica para entrar en el ancho. Las letras originales del .3mf se quitan con
`pnpm models:esferas` (ver `scripts/build-esferas.mjs`). Estas piezas siempre van a producción.

## Productos sin publicar

`published: false` oculta un producto de la tienda (útil para borradores sin precio).

## Búsqueda

Busca sin importar mayúsculas ni acentos en nombre, `keywords` del producto, nombre/`keywords`/SKU de variantes,
categorías y descripción, ordenando por relevancia. Todas las palabras ingresadas deben coincidir.

## Imágenes

Las fotos y los modelos 3D se suben a Cloudinary con `pnpm upload:cloudinary`, ordenados como
`nalita3d/<categoria>/<producto>/<archivo>`. El script genera `data/cloudinary-manifest.json`.

La web no usa `public/`: lee las URLs de Cloudinary desde MongoDB. Los scripts generan fotos y modelos en
`public/products` y `public/models` (ignorados por git) sólo para subirlos; después se pueden borrar. Lo que ya
está en el manifest y no existe en local se conserva tal cual (no se vuelve a subir ni se borra con `--prune`).

## Modelos 3D y fotos

1. Deja el `.3mf` (o `.glb`) en `models-src/` y regístralo en `models-src/models.json`.
2. `pnpm models:build [nombre]` genera el `.glb` liviano en `public/models/` (una parte coloreable por extrusor).
   - `.3mf` con piezas separadas en la cama (ej. cuerpo y pantalla de una lámpara): `"assembled": true` las arma
     en su posición original.
   - Kits que se imprimen por piezas se arman con un script propio, ej. `pnpm models:monstera`
     (arma la Monstera en `models-src/generated/`, que luego comprime `pnpm models:build monstera`).
     Igual: `pnpm models:lampara-ola` (pantalla sobre la base), `pnpm models:esferas` (adornos sin las letras)
     y `pnpm models:sujetador` (4 enrolladores en su base).
   - `groupTriangles` en models.json reparte el detalle por parte (ej. base muy pesada y pantalla liviana).
3. `pnpm photos [nombre]` genera fotos de producto (renders) en `public/products/<slug>/`.
4. Agrega el producto en `src/lib/data/`, y corre `pnpm upload:cloudinary` y `pnpm db:seed`.

## Base de datos (MongoDB)

- Schema: `src/lib/db/schema.ts` · conexión: `src/lib/db/mongo.ts` (`MONGO_URI`, opcional `MONGO_DB`)
- `pnpm db:seed` carga categorías, filamentos y productos con las URLs de Cloudinary (`--update` para actualizar contenido sin tocar stock ni bloqueos)
- `pnpm db:create-admin <email> "<nombre>"` crea el usuario del panel admin

## Pedidos, stock y admin

- El checkout llama a una server action (`src/app/(tienda)/checkout/actions.ts`): recalcula precios en el
  servidor, valida colores y bloqueos, decide qué sale del almacén y qué se produce, reserva stock y guarda el
  pedido en una transacción. Después abre WhatsApp con el código del pedido.
- Siempre se puede vender. Sólo se bloquea desde el admin: producto, variante, filamento global o color de un producto.
- Stock por variante en sus colores originales y, además, por combinación de colores (`variants[].colorStock`).
  Un pedido en colores originales sale del stock original; uno con otros colores sale del stock de esa combinación
  exacta si hay. Lo que falta, y todo lo que lleva etiqueta, va a producción. Los packs se evalúan pieza por pieza.
- `/admin` (login con usuario de `users`):
  - **Pedidos**: cola ordenada por fecha límite de despacho y cambio de estado
    (pendiente → confirmado → en producción → listo → despachado → entregado). Despachar descuenta el stock
    reservado; cancelar lo libera.
    En el detalle se puede cambiar el precio de cada ítem (descuentos): se recalcula el total, se guarda el
    precio original y queda anotado en el historial.
  - **Producción**: piezas por imprimir agrupadas por pieza y colores.
  - **Inventario**: almacén, reservado, disponible y a producir por variante; ingresos y conteos.
    "+ Stock en otro color" registra piezas ya impresas en otra combinación (quedan como filas debajo de la variante).
    Al ingresar stock, se asigna solo a los pedidos que esperan esa pieza (pendiente, confirmado o en producción,
    el que vence primero): pasa de "a producir" a "del almacén" y queda reservado. Las piezas con etiqueta no se asignan.
    "Asignar stock libre a pedidos" hace lo mismo con todo el stock (ej. tras cambiar un color por defecto).
  - **Productos**: publicar/bloquear productos y variantes, bloquear colores por producto.
  - **Filamentos**: alta, edición y activación de colores.
- Variables necesarias en el deploy: `MONGO_URI`, `MONGO_DB`, `SESSION_SECRET`, `CLOUDINARY_CLOUD_NAME` (o `CLOUD_NAME`)
  además de las `NEXT_PUBLIC_*`. El build lee MongoDB, así que `MONGO_URI` tiene que estar disponible al compilar.

## Rutas

- `/` inicio · `/productos?q=&categoria=&orden=` catálogo con búsqueda y filtros
- `/categoria/[slug]` · `/producto/[slug]` · `/carrito` · `/checkout` · `/admin`

## Archivos de impresión: bandeja con etiqueta

`node scripts/build-label-print.mjs --text "Familia Pérez 2026" [--width 118]` (por ahora bandejas grande y mediana; la chica con `--size chica`)
genera en `print/` (carpeta ignorada por git):

- `bandeja-<tamaño>-etiqueta.3mf`: la bandeja con una zona plana **fija de 50 mm** en el centro del
  frente (sin acanalado, al ras de la punta más saliente de las acanaladuras) y dos agujeros Ø4.3 × 4 mm separados 30 mm, a media altura. No depende del
  texto: se imprime una vez por tamaño.
- `etiqueta-<tamaño>.3mf`: placa (por defecto la mitad del largo de la bandeja × 15.5 × 4 mm) con dos
  agujeros ciegos Ø4.1 × 2.4 mm atrás, texto en relieve de 0.6 mm (parte "texto", filamento 2; se guarda como texto editable de Bambu Studio) y dos
  cilindros Ø4 × 6 mm. Se imprime acostada, con los agujeros contra la cama.

Las medidas y tolerancias están como constantes al inicio del script. El texto se genera con Liberation Sans Bold
(`models-src/fonts`, licencia OFL, mismas medidas que Arial) y queda como Arial negrita al editarlo.
# nalita

## Despliegue en Railway

`railway.json` ya define build (`pnpm build`), arranque (`pnpm start`, usa el `PORT` de Railway) y healthcheck.
Variables a configurar en el servicio (se leen **al compilar**: si las cambias, redespliega):

| Variable | Ejemplo |
| --- | --- |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | `51977354389` |
| `NEXT_PUBLIC_SITE_URL` | `https://tu-dominio.up.railway.app` (sin `/` final) |

`models-src/` y `print/` no se usan en producción: el build solo necesita `public/models/*.glb` ya generados.
