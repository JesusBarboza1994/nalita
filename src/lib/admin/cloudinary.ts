import "server-only";
import { createHash } from "node:crypto";

/**
 * Cloudinary desde el admin. Las fotos las sube el navegador directo a Cloudinary
 * con una firma que da el servidor (así no pasan por el límite de tamaño de las
 * server actions). Mismas variables que `pnpm upload:cloudinary`.
 */
export const ROOT_FOLDER = "nalita3d";

export function cloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME || process.env.CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

/** Firma de Cloudinary: sha1 de los parámetros ordenados + el secreto */
function sign(params: Record<string, string | number>, apiSecret: string) {
  const query = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(query + apiSecret).digest("hex");
}

/** Firma para que el navegador suba una imagen a `folder` (válida ~1 hora) */
export function signUpload(folder: string) {
  const config = cloudinaryConfig();
  if (!config) return null;
  const timestamp = Math.floor(Date.now() / 1000);
  return {
    cloudName: config.cloudName,
    apiKey: config.apiKey,
    folder,
    timestamp,
    signature: sign({ folder, timestamp }, config.apiSecret),
  };
}

/** URL pública esperada de una imagen subida a nuestra cuenta */
export function isOwnImageUrl(url: string) {
  const config = cloudinaryConfig();
  return !!config && url.startsWith(`https://res.cloudinary.com/${config.cloudName}/image/upload/`);
}

/** Borra una imagen de Cloudinary. No falla si ya no existe. */
export async function destroyImage(publicId: string) {
  const config = cloudinaryConfig();
  if (!config || !publicId.startsWith(`${ROOT_FOLDER}/`)) return;
  const timestamp = Math.floor(Date.now() / 1000);
  const body = new URLSearchParams({
    public_id: publicId,
    timestamp: String(timestamp),
    api_key: config.apiKey,
    signature: sign({ public_id: publicId, timestamp }, config.apiSecret),
  });
  const res = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/image/destroy`, { method: "POST", body });
  if (!res.ok) console.error(`Cloudinary destroy ${publicId}: ${res.status} ${await res.text()}`);
}
