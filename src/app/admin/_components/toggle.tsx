import { setProductFlag } from "../actions";

/** Botón que alterna `active` o `published` de un producto */
export function Toggle({ slug, field, value, on, off }: { slug: string; field: "active" | "published"; value: boolean; on: string; off: string }) {
  return (
    <form action={setProductFlag}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="field" value={field} />
      <input type="hidden" name="value" value={value ? "0" : "1"} />
      <button
        title={value ? `Cambiar a ${off.toLowerCase()}` : `Cambiar a ${on.toLowerCase()}`}
        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${value ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}
      >
        {value ? on : off}
      </button>
    </form>
  );
}
