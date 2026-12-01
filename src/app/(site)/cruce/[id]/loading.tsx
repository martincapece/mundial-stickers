import { Skeleton } from "@/components/ui";

/** Esqueleto de la pantalla VS. */
export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl" aria-busy="true" aria-label="Cargando">
      <Skeleton className="mb-4 h-4 w-40" />
      <Skeleton className="mb-5 h-9 w-72" />
      <div className="grid grid-cols-2 gap-3 sm:gap-6">
        {[0, 1].map((i) => (
          <div key={i} className="figurita rounded-3xl p-3 sm:p-4">
            <Skeleton className="aspect-square w-full rounded-2xl" />
            <Skeleton className="mx-auto mt-3 h-6 w-3/4" />
            <Skeleton className="mt-3 h-11 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
