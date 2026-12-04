import { swatchBackground } from "@/config/filaments";
import { getFilamentDocs } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { setFilamentActive } from "../../actions";
import { Card, PageTitle } from "../../_components/ui";
import { FilamentForm } from "./filament-form";

export const metadata = { title: "Filamentos" };

export default async function FilamentsPage() {
  await requireAdmin();
  const filaments = await getFilamentDocs();
  return (
    <>
      <PageTitle
        title="Filamentos"
        subtitle="Colores con los que se fabrica. Desactivar uno lo quita de todos los productos (y las piezas que lo necesitan en una parte fija solo se venden con stock)."
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="overflow-x-auto lg:col-span-2">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Color</th>
                <th className="px-3 py-3">Editar</th>
                <th className="px-3 py-3">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filaments.map((f) => (
                <tr key={f._id} className={f.active ? "" : "opacity-60"}>
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-2">
                      <span className="h-6 w-6 shrink-0 rounded-full border border-black/10" style={{ background: swatchBackground(f) }} />
                      <span>
                        <span className="font-medium">{f.name}</span>
                        <span className="block font-mono text-xs text-muted-foreground">{f._id}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <FilamentForm filament={{ id: f._id, name: f.name, hex: f.hex, translucent: !!f.opacity && f.opacity < 1 }} compact />
                  </td>
                  <td className="px-3 py-2.5">
                    <form action={setFilamentActive}>
                      <input type="hidden" name="id" value={f._id} />
                      <input type="hidden" name="active" value={f.active ? "0" : "1"} />
                      <button className={`rounded-full px-2.5 py-1 text-xs font-semibold ${f.active ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
                        {f.active ? "Activo" : "Inactivo"}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="h-fit p-4">
          <h2 className="font-bold">Nuevo filamento</h2>
          <FilamentForm />
        </Card>
      </div>
    </>
  );
}
