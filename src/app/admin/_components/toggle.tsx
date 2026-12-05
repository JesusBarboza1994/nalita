import { setProductFlag } from "../actions";

/**
 * Estado + botón que lo cambia, para `published` (Publicado / Borrador) o `active` (Activo / Bloqueado).
 * `onAction` / `offAction`: texto del botón para pasar a cada estado, ej. "Publicar" / "Pasar a borrador".
 */
export function Toggle({
  slug,
  field,
  value,
  on,
  off,
  onAction,
  offAction,
}: {
  slug: string;
  field: "active" | "published";
  value: boolean;
  on: string;
  off: string;
  onAction: string;
  offAction: string;
}) {
  return (
    <form action={setProductFlag} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="field" value={field} />
      <input type="hidden" name="value" value={value ? "0" : "1"} />
      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${value ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
        {value ? `✓ ${on}` : off}
      </span>
      <button className={value ? "btn-outline px-2.5 py-1 text-xs" : "btn-primary px-2.5 py-1 text-xs"}>{value ? offAction : onAction}</button>
    </form>
  );
}
