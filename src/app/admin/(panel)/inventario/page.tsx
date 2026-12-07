import Link from "next/link";
import {
  getCategoryDocs,
  getFilamentDocs,
  getInventory,
  getPartLabels,
} from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth/session";
import { removeColorStock, setVariantActive } from "../../actions";
import {
  Card,
  ColorList,
  PageTitle,
  type FilamentLookup,
} from "../../_components/ui";
import { FilterBar, FilterEmpty, FilterItem, ListFilter } from "../../_components/list-filter";
import { AllocateButton } from "./allocate-button";
import { ColorStockForm } from "./color-stock-form";
import { StockForm } from "./stock-form";

export const metadata = { title: "Inventario" };

export default async function InventoryPage() {
  await requireAdmin();
  const [rows, filamentDocs, partLabels, categoryDocs] = await Promise.all([
    getInventory(),
    getFilamentDocs(),
    getPartLabels(),
    getCategoryDocs(),
  ]);
  // Sólo las categorías que tienen piezas en el inventario
  const categories = categoryDocs
    .filter((c) => rows.some((r) => r.categorySlugs.includes(c.slug)))
    .map((c) => ({ slug: c.slug, name: c.name }));
  // El buscador mira producto, variante y SKU
  const items = rows.map((r) => ({
    name: `${r.productName} ${r.variantName} ${r.sku}`,
    categorySlugs: r.categorySlugs,
  }));
  const filaments: FilamentLookup = Object.fromEntries(
    filamentDocs.map((f) => [f._id, { name: f.name, hex: f.hex }]),
  );
  const totals = rows.reduce(
    (t, r) => ({
      onHand:
        t.onHand + r.onHand + r.colorStock.reduce((n, c) => n + c.onHand, 0),
      reserved:
        t.reserved +
        r.reserved +
        r.colorStock.reduce((n, c) => n + c.reserved, 0),
      toProduce: t.toProduce + r.toProduce,
    }),
    { onHand: 0, reserved: 0, toProduce: 0 },
  );
  const isLow = (s: { lowStockAt?: number; available: number }) =>
    s.lowStockAt !== undefined && s.available <= s.lowStockAt;
  const colorNames = (colors: Record<string, string>) =>
    Object.values(colors)
      .map((id) => filaments[id]?.name ?? id)
      .join(" / ");
  const low = rows.flatMap((r) => {
    const name = `${r.productName}${r.variantName ? ` (${r.variantName})` : ""}`;
    return [
      ...(isLow(r) ? [`${name}: ${r.available}`] : []),
      ...r.colorStock
        .filter(isLow)
        .map((c) => `${name} ${colorNames(c.colors)}: ${c.available}`),
    ];
  });

  return (
    <ListFilter>
      <PageTitle
        title="Inventario"
        subtitle="Stock físico por variante: en sus colores originales y, debajo, en otras combinaciones de colores. Disponible = en almacén − reservado por pedidos. A producir = piezas de pedidos que aún no se imprimieron."
      >
        <AllocateButton />
      </PageTitle>

      <div className="mb-4 grid grid-cols-3 gap-3">
        {[
          { label: "En almacén", value: totals.onHand },
          { label: "Reservado", value: totals.reserved },
          { label: "A producir", value: totals.toProduce, accent: true },
        ].map((s) => (
          <Card key={s.label} className="p-3 sm:p-4">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p
              className={`text-2xl font-bold ${s.accent ? "text-primary" : ""}`}
            >
              {s.value}
            </p>
          </Card>
        ))}
      </div>

      {low.length > 0 && (
        <Card className="mb-4 border-accent bg-accent/10 p-3 text-sm">
          ⚠️ Stock bajo: {low.join(" · ")}
        </Card>
      )}

      <FilterBar
        categories={categories}
        total={rows.length}
        items={items}
        placeholder="Buscar por producto, variante o SKU…"
      />

      <Card className="max-h-[calc(100dvh-7rem)] overflow-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="sticky top-0 z-10 bg-surface text-left text-xs uppercase text-muted-foreground shadow-[inset_0_-1px_0_var(--border)]">
            <tr>
              <th className="px-4 py-3">Producto</th>
              <th className="px-3 py-3 text-right">Almacén</th>
              <th className="px-3 py-3 text-right">Reservado</th>
              <th className="px-3 py-3 text-right">Disponible</th>
              <th className="px-3 py-3 text-right">A producir</th>
              <th className="px-4 py-3">Movimiento</th>
              <th className="px-3 py-3">Venta</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r, i) => {
              const dim =
                !r.variantActive || !r.productActive ? "opacity-60" : "";
              const labels = partLabels[`${r.productSlug}|${r.variantId}`];
              return (
                <FilterItem
                  key={`${r.productSlug}|${r.variantId}`}
                  name={items[i].name}
                  categorySlugs={r.categorySlugs}
                >
                  <tr className={`align-top ${dim}`}>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/productos/${r.productSlug}`}
                        className="font-semibold hover:text-primary"
                      >
                        {r.productName}
                      </Link>
                      {r.variantName && (
                        <span className="text-muted-foreground">
                          {" "}
                          · {r.variantName}
                        </span>
                      )}
                      <p className="font-mono text-xs text-muted-foreground">
                        {r.sku}
                      </p>
                      {!r.published && (
                        <p className="text-xs text-muted-foreground">
                          Borrador
                        </p>
                      )}
                      {r.defaultColors && (
                        <div className="mt-1">
                          <p className="mb-0.5 text-xs font-medium text-muted-foreground">
                            Colores originales
                          </p>
                          <ColorList
                            colors={r.defaultColors}
                            filaments={filaments}
                            parts={labels}
                          />
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold">
                      {r.onHand}
                    </td>
                    <td className="px-3 py-3 text-right text-muted-foreground">
                      {r.reserved}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-bold ${isLow(r) ? "text-danger" : ""}`}
                    >
                      {r.available}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-bold ${r.toProduce ? "text-primary" : "text-muted-foreground"}`}
                    >
                      {r.toProduce}
                    </td>
                    <td className="px-4 py-3">
                      <StockForm
                        slug={r.productSlug}
                        variantId={r.variantId}
                        onHand={r.onHand}
                        lowStockAt={r.lowStockAt}
                      />
                      {r.parts && (
                        <div className="mt-2">
                          <ColorStockForm
                            slug={r.productSlug}
                            variantId={r.variantId}
                            parts={r.parts}
                            filaments={filaments}
                          />
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {!r.productActive ? (
                        <span className="text-xs text-danger">
                          Producto bloqueado
                        </span>
                      ) : (
                        <form action={setVariantActive}>
                          <input
                            type="hidden"
                            name="slug"
                            value={r.productSlug}
                          />
                          <input
                            type="hidden"
                            name="variantId"
                            value={r.variantId}
                          />
                          <input
                            type="hidden"
                            name="active"
                            value={r.variantActive ? "0" : "1"}
                          />
                          <button
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${r.variantActive ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}
                          >
                            {r.variantActive ? "Activa" : "Bloqueada"}
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                  {r.colorStock.map((c) => (
                    <tr
                      key={c.key}
                      className={`align-top bg-background/60 ${dim}`}
                    >
                      <td className="py-2.5 pl-8 pr-4">
                        <p className="mb-1 text-xs font-medium text-muted-foreground">
                          ↳ Otros colores
                        </p>
                        <ColorList
                          colors={c.colors}
                          filaments={filaments}
                          parts={labels}
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">
                        {c.onHand}
                      </td>
                      <td className="px-3 py-2.5 text-right text-muted-foreground">
                        {c.reserved}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-bold ${isLow(c) ? "text-danger" : ""}`}
                      >
                        {c.available}
                      </td>
                      <td className="px-3 py-2.5 text-right text-muted-foreground">
                        —
                      </td>
                      <td className="px-4 py-2.5">
                        <StockForm
                          slug={r.productSlug}
                          variantId={r.variantId}
                          colorKey={c.key}
                          onHand={c.onHand}
                          lowStockAt={c.lowStockAt}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        {c.onHand === 0 && c.reserved === 0 && (
                          <form action={removeColorStock}>
                            <input
                              type="hidden"
                              name="slug"
                              value={r.productSlug}
                            />
                            <input
                              type="hidden"
                              name="variantId"
                              value={r.variantId}
                            />
                            <input
                              type="hidden"
                              name="colorKey"
                              value={c.key}
                            />
                            <button className="text-xs text-muted-foreground hover:text-danger">
                              Quitar
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </FilterItem>
              );
            })}
          </tbody>
        </table>
        <FilterEmpty items={items}>
          <p className="p-8 text-center text-sm text-muted-foreground">
            Nada en el inventario coincide con el filtro.
          </p>
        </FilterEmpty>
      </Card>
    </ListFilter>
  );
}
