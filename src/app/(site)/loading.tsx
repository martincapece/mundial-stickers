import { Skeleton } from "@/components/ui";

/** Se muestra al instante al navegar, mientras llega la página (el menú queda fijo). */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Cargando">
      <Skeleton className="mb-2 h-3 w-28" />
      <Skeleton className="mb-6 h-10 w-64 sm:w-96" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="figurita space-y-3 rounded-2xl p-3">
            <Skeleton className="h-3 w-20" />
            <div className="flex items-center gap-3">
              <Skeleton className="h-13 w-13 shrink-0" />
              <Skeleton className="h-4 flex-1" />
            </div>
            <div className="flex items-center gap-3">
              <Skeleton className="h-13 w-13 shrink-0" />
              <Skeleton className="h-4 flex-1" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
