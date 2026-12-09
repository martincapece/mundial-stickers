"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createTournamentAction, updateTournamentAction } from "@/app/actions/admin";

type Values = { id?: number; name: string; year: number; editionNumber: number | null; description: string | null; liveResults: boolean; showVoters: boolean; voterLabel?: "name" | "username" };

export function TournamentForm({ values, submitLabel = "Guardar" }: { values?: Values; submitLabel?: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const v = values ?? { name: "", year: new Date().getFullYear(), editionNumber: null, description: null, liveResults: false, showVoters: false };
  return (
    <form
      action={(fd) =>
        start(async () => {
          const r = values?.id ? await updateTournamentAction(values.id, fd) : await createTournamentAction(fd);
          setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error });
          router.refresh();
        })
      }
      className="space-y-3"
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_7rem_7rem]">
        <div>
          <label className="label" htmlFor="t-name">
            Nombre
          </label>
          <input id="t-name" name="name" className="input" defaultValue={v.name} placeholder="Mundial Stickers PDM III" required />
        </div>
        <div>
          <label className="label" htmlFor="t-year">
            Año
          </label>
          <input id="t-year" name="year" type="number" className="input" defaultValue={v.year} required />
        </div>
        <div>
          <label className="label" htmlFor="t-ed">
            Edición N.º
          </label>
          <input id="t-ed" name="editionNumber" type="number" className="input" defaultValue={v.editionNumber ?? ""} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="t-desc">
          Descripción (opcional)
        </label>
        <textarea id="t-desc" name="description" className="input min-h-16" defaultValue={v.description ?? ""} />
      </div>
      {!values?.id && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-surface-2 p-3">
          <input type="checkbox" name="historical" className="mt-1 h-4 w-4 accent-[#f5b301]" />
          <span>
            <span className="block text-sm font-bold">Es una edición anterior (cargar cruce por cruce)</span>
            <span className="block text-xs text-muted">
              Para 2024 o 2025 con todo el detalle: armás el bracket como fue y marcás quién ganó cada cruce, sin votación. Si sólo tenés la foto, usá
              &quot;Cargar una edición anterior&quot;.
            </span>
          </span>
        </label>
      )}
      <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-surface-2 p-3">
        <input type="checkbox" name="liveResults" defaultChecked={v.liveResults} className="mt-1 h-4 w-4 accent-[#f5b301]" />
        <span>
          <span className="block text-sm font-bold">Resultados en tiempo real</span>
          <span className="block text-xs text-muted">
            El conteo de cada cruce se ve mientras se vota. Si está apagado (lo normal), el resultado se conoce recién al publicar la ronda.
          </span>
        </span>
      </label>
      <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-surface-2 p-3">
        <input type="checkbox" name="showVoters" defaultChecked={v.showVoters} className="mt-1 h-4 w-4 accent-[#f5b301]" />
        <span>
          <span className="block text-sm font-bold">Votos públicos</span>
          <span className="block text-xs text-muted">
            Se ve quién votó a cada sticker. Aparece cuando se ve el conteo: al publicar la ronda o, con resultados en tiempo real, mientras se vota.
          </span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 p-3 text-sm">
        <span className="font-bold">En los votos, mostrar a cada uno por</span>
        {(
          [
            ["name", "Su nombre"],
            ["username", "Su usuario (@)"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 font-medium">
            <input type="radio" name="voterLabel" value={value} defaultChecked={(v.voterLabel ?? "name") === value} className="accent-[#f5b301]" />
            {label}
          </label>
        ))}
        <span className="w-full text-xs text-muted">Si se pusieron nombres de broma, con el usuario se sabe quién es quién.</span>
      </div>
      {msg && <p className={`text-sm ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
      <button className="btn-primary" disabled={pending}>
        {pending ? "Guardando…" : submitLabel}
      </button>
    </form>
  );
}
