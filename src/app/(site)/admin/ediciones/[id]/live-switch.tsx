"use client";

import { Radio } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setLiveBracketAction } from "@/app/actions/admin";

/** Interruptor del bracket en vivo: apagado por defecto, se prende para la juntada. */
export function LiveSwitch({ tournamentId, on }: { tournamentId: number; on: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <section className={`card flex flex-wrap items-center justify-between gap-3 p-4 ${on ? "border-accent/60" : ""}`}>
      <div className="min-w-0">
        <div className="flex items-center gap-2 font-bold">
          <Radio className={`h-4 w-4 ${on ? "text-accent" : "text-muted"}`} /> Bracket en vivo
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${on ? "bg-accent/12 text-accent" : "bg-surface-2 text-muted"}`}>
            {on ? "Prendido" : "Apagado"}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted">
          Las pantallas abiertas del bracket y del inicio se actualizan solas cada 2,5 segundos, sin recargar. Prendelo cuando estén todos mirando y
          apagalo al terminar.
        </p>
        {error && <p className="mt-1 text-sm text-danger">{error}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await setLiveBracketAction(tournamentId, !on);
            if (!r.ok) setError(r.error);
            router.refresh();
          })
        }
        className={on ? "btn-ghost" : "btn-pitch"}
      >
        {pending ? "…" : on ? "Apagar" : "Prender"}
      </button>
    </section>
  );
}
