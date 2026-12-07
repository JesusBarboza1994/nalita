/**
 * Límite de Suspense de la categoría. Sin él, cuando el admin invalida el catálogo
 * (updateTag) la página se regenera bloqueando en `params` y falla con 500.
 */
export default function Loading() {
  return (
    <div className="container-page py-6 sm:py-10" aria-busy="true">
      <div className="h-4 w-48 animate-pulse rounded bg-muted" />
      <div className="mt-6 h-8 w-1/3 animate-pulse rounded bg-muted" />
      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="aspect-square animate-pulse rounded-brand bg-muted" />
        ))}
      </div>
    </div>
  );
}
