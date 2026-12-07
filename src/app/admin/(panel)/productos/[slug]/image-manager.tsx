"use client";

import Image from "next/image";
import { useRef, useState, useTransition } from "react";
import { addProductImages, editProductImage, signProductImageUpload, type ActionState, type ImageTarget } from "../../../actions";
import { FormMessage } from "../../../_components/ui";

export interface ImageGroup {
  /** "product" o el id de la variante */
  id: ImageTarget;
  label: string;
  images: { url: string; alt: string }[];
}

/** Límite de Cloudinary (plan gratuito) para una imagen */
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Fotos del producto y de cada variante: subir varias, ordenar, elegir la
 * principal y borrar. La primera foto es la que se ve en el catálogo.
 */
export function ImageManager({ slug, groups }: { slug: string; groups: ImageGroup[] }) {
  const [targetId, setTargetId] = useState<ImageTarget>(groups[0].id);
  const [message, setMessage] = useState<ActionState>();
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const group = groups.find((g) => g.id === targetId) ?? groups[0];
  const busy = pending || progress !== null;
  const isVariant = group.id !== "product";

  const upload = async (files: File[]) => {
    setMessage(undefined);
    const tooBig = files.filter((f) => f.size > MAX_BYTES);
    const ok = files.filter((f) => f.size <= MAX_BYTES && f.type.startsWith("image/"));
    if (!ok.length) {
      setMessage({ error: tooBig.length ? "Las fotos deben pesar menos de 10 MB" : "Elige archivos de imagen" });
      return;
    }
    const signed = await signProductImageUpload(slug);
    if ("error" in signed) {
      setMessage({ error: signed.error });
      return;
    }
    const { cloudName, apiKey, folder, timestamp, signature } = signed.ok;
    const uploaded: { url: string; publicId: string; width?: number; height?: number }[] = [];
    let failed = 0;
    for (const [i, file] of ok.entries()) {
      setProgress(`Subiendo ${i + 1} de ${ok.length}…`);
      const body = new FormData();
      body.append("file", file);
      body.append("api_key", apiKey);
      body.append("timestamp", String(timestamp));
      body.append("signature", signature);
      body.append("folder", folder);
      try {
        const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: "POST", body });
        if (!res.ok) throw new Error(await res.text());
        const data = await res.json();
        uploaded.push({ url: data.secure_url, publicId: data.public_id, width: data.width, height: data.height });
      } catch (e) {
        console.error(e);
        failed++;
      }
    }
    setProgress(null);
    if (!uploaded.length) {
      setMessage({ error: "No se pudo subir ninguna foto" });
      return;
    }
    startTransition(async () => {
      const result = await addProductImages(slug, group.id, uploaded);
      const notes = [failed && `${failed} falló`, tooBig.length && `${tooBig.length} pesaba(n) más de 10 MB`].filter(Boolean);
      setMessage(result?.ok && notes.length ? { ok: `${result.ok} (${notes.join(", ")})` } : result);
    });
  };

  const edit = (url: string, op: "remove" | "main" | "left" | "right") => {
    if (op === "remove" && !confirm("¿Eliminar esta foto?")) return;
    setMessage(undefined);
    startTransition(async () => setMessage(await editProductImage(slug, group.id, url, op)));
  };

  return (
    <div className="mt-3 flex flex-col gap-3">
      {groups.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Fotos de">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={g.id === group.id}
              onClick={() => {
                setTargetId(g.id);
                setMessage(undefined);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                g.id === group.id ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"
              }`}
            >
              {g.label} <span className="opacity-60">({g.images.length})</span>
            </button>
          ))}
        </div>
      )}

      {group.images.length === 0 ? (
        <p className="rounded-brand border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
          {isVariant ? "Sin fotos propias: se muestran las del producto." : "Este producto aún no tiene fotos."}
        </p>
      ) : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {group.images.map((img, i) => (
            <li key={img.url} className={`overflow-hidden rounded-xl border-2 bg-surface ${i === 0 ? "border-primary" : "border-border"}`}>
              <div className="relative aspect-square bg-muted">
                <Image src={img.url} alt={img.alt} fill sizes="160px" className="object-cover" />
                {i === 0 && (
                  <span className="absolute left-1 top-1 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">
                    Principal
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1 p-1 text-xs">
                <span className="flex">
                  <button type="button" disabled={busy || i === 0} onClick={() => edit(img.url, "left")} className="h-7 w-7 rounded hover:bg-muted disabled:opacity-30" aria-label="Mover antes">←</button>
                  <button type="button" disabled={busy || i === group.images.length - 1} onClick={() => edit(img.url, "right")} className="h-7 w-7 rounded hover:bg-muted disabled:opacity-30" aria-label="Mover después">→</button>
                </span>
                {i > 0 && (
                  <button type="button" disabled={busy} onClick={() => edit(img.url, "main")} className="h-7 rounded px-1 font-medium text-primary hover:bg-primary/10 disabled:opacity-30" title="Usar como principal">★</button>
                )}
                <button type="button" disabled={busy} onClick={() => edit(img.url, "remove")} className="h-7 w-7 rounded text-danger hover:bg-danger/10 disabled:opacity-30" aria-label="Eliminar foto">✕</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <FormMessage state={message} />
        {progress && <span className="text-xs text-muted-foreground">{progress}</span>}
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) void upload(files);
          }}
        />
        <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className="btn-primary px-4 py-2 text-sm disabled:opacity-60">
          {busy ? "Guardando…" : `Subir fotos${isVariant ? " de la variante" : ""}`}
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        Puedes elegir varias a la vez. La foto <b>principal</b> es la que se ve en el catálogo.
        {groups.length > 1 && " Las variantes sin fotos propias usan las del producto."}
      </p>
    </div>
  );
}
