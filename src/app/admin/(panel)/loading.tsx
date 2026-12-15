/**
 * Límite de Suspense de las páginas del admin. Todas leen la sesión y la base en cada
 * request (requireAdmin); con este límite la navegación entre secciones es instantánea
 * (se ve este esqueleto mientras llegan los datos) en vez de quedarse congelada.
 */
export default function Loading() {
  return (
    <div aria-busy="true">
      <div className="mb-6 h-8 w-56 animate-pulse rounded bg-surface" />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <div className="h-48 animate-pulse rounded-brand bg-surface" />
          <div className="h-32 animate-pulse rounded-brand bg-surface" />
        </div>
        <div className="h-64 animate-pulse rounded-brand bg-surface" />
      </div>
    </div>
  );
}
