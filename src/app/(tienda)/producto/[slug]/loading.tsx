/**
 * Límite de Suspense de la ficha. Sin él, cuando el admin invalida el catálogo
 * (updateTag) la página se regenera bloqueando en `params` y falla con 500.
 */
export default function Loading() {
  return (
    <div className="container-page py-8" aria-busy="true">
      <div className="h-4 w-48 animate-pulse rounded bg-muted" />
      <div className="mt-6 grid gap-8 md:grid-cols-2 lg:gap-14">
        <div className="aspect-square animate-pulse rounded-brand bg-muted" />
        <div className="flex flex-col gap-4">
          <div className="h-8 w-3/4 animate-pulse rounded bg-muted" />
          <div className="h-6 w-1/3 animate-pulse rounded bg-muted" />
          <div className="h-24 animate-pulse rounded bg-muted" />
          <div className="h-11 animate-pulse rounded-brand bg-muted" />
        </div>
      </div>
    </div>
  );
}
