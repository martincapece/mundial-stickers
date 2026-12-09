"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createTournamentAction, updateTournamentAction } from "@/app/actions/admin";
import { describePlan, groupPlan } from "@/domain/groups";

type Values = {
  id?: number;
  name: string;
  year: number;
  editionNumber: number | null;
  description: string | null;
  liveResults: boolean;
  showVoters: boolean;
  voterLabel?: "name" | "username";
  format?: "knockout" | "groups";
  groupCount?: number | null;
  groupSize?: number | null;
  groupAdvance?: number | null;
  /** El formato ya no se puede cambiar (edición confirmada o anterior). */
  formatLocked?: boolean;
};

const PRESETS = [
  { label: "Como Qatar 2022", groupCount: 8, groupSize: 4, advance: 2 },
  { label: "Como el Mundial 2026", groupCount: 12, groupSize: 4, advance: 2 },
  { label: "Grupos de 3", groupCount: 16, groupSize: 3, advance: 2 },
];

/** Eliminatoria directa o fase de grupos, con un resumen de cómo queda la llave. */
function FormatPicker({ v }: { v: Values }) {
  const [format, setFormat] = useState<"knockout" | "groups">(v.format ?? "knockout");
  const [c, setC] = useState({ groupCount: v.groupCount ?? 8, groupSize: v.groupSize ?? 4, advance: v.groupAdvance ?? 2 });
  const plan = groupPlan(c);
  if (v.formatLocked) {
    if (v.format !== "groups") return null;
    const locked = groupPlan({ groupCount: v.groupCount ?? 0, groupSize: v.groupSize ?? 0, advance: v.groupAdvance ?? 0 });
    return (
      <div className="rounded-xl bg-surface-2 p-3 text-sm">
        <span className="font-bold">Mundial con fase de grupos.</span>{" "}
        <span className="text-muted">
          {locked.ok ? describePlan({ groupCount: v.groupCount!, groupSize: v.groupSize!, advance: v.groupAdvance! }, locked.plan) : ""}
        </span>
      </div>
    );
  }
  const num = (key: keyof typeof c, label: string, min: number, max: number) => (
    <label className="block">
      <span className="label">{label}</span>
      <input
        type="number"
        name={key === "advance" ? "groupAdvance" : key}
        min={min}
        max={max}
        className="input"
        value={Number.isNaN(c[key]) ? "" : c[key]}
        onChange={(e) => setC((prev) => ({ ...prev, [key]: e.target.valueAsNumber }))}
        required
      />
    </label>
  );
  return (
    <div className="space-y-3 rounded-xl bg-surface-2 p-3">
      <input type="hidden" name="format" value={format} />
      <div className="text-sm font-bold">Formato</div>
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            ["knockout", "Eliminatoria directa", "Cruces desde la primera ronda hasta la final."],
            ["groups", "Mundial con fase de grupos", "Todos contra todos en cada grupo; los mejores pasan a la eliminatoria."],
          ] as const
        ).map(([key, title, hint]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFormat(key)}
            aria-pressed={format === key}
            className={`rounded-xl p-3 text-left ring-1 transition ${format === key ? "bg-surface ring-2 ring-accent" : "bg-surface/60 ring-line hover:ring-faint"}`}
          >
            <span className="block text-sm font-bold">{title}</span>
            <span className="block text-xs text-muted">{hint}</span>
          </button>
        ))}
      </div>
      {format === "groups" && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="rounded-full bg-surface px-3 py-1.5 text-xs font-medium text-muted hover:text-ink"
                onClick={() => setC({ groupCount: p.groupCount, groupSize: p.groupSize, advance: p.advance })}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {num("groupCount", "Grupos", 2, 16)}
            {num("groupSize", "Stickers por grupo", 3, 6)}
            {num("advance", "Pasan de cada uno", 1, 5)}
          </div>
          <p className={`text-sm ${plan.ok ? "text-ink" : "text-danger"}`}>
            {plan.ok ? (
              <>
                <span className="font-bold">{plan.plan.entrants} stickers</span> · {describePlan(c, plan.plan)} · {plan.plan.matchdays} fechas
              </>
            ) : (
              plan.reason
            )}
          </p>
        </>
      )}
    </div>
  );
}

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
      <FormatPicker v={v} />
      {msg && <p className={`text-sm ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
      <button className="btn-primary" disabled={pending}>
        {pending ? "Guardando…" : submitLabel}
      </button>
    </form>
  );
}
