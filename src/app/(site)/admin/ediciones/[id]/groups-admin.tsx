"use client";

import { ArrowDown, ArrowUp, Network } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { buildKnockoutAction, setGroupTiebreakAction } from "@/app/actions/admin";
import { GroupTables } from "@/components/group-tables";
import { StickerImg } from "@/components/ui";
import type { EntryView, GroupsView } from "@/server/queries";

/**
 * Fase de grupos en el panel: las tablas, los empates que tenés que ordenar y el botón para
 * armar la eliminatoria cuando terminan las fechas.
 */
export function GroupsAdmin({
  tournamentId,
  groups,
  entries,
  built,
  knockoutStarted,
}: {
  tournamentId: number;
  groups: GroupsView;
  entries: EntryView[];
  /** La eliminatoria ya tiene a sus stickers. */
  built: boolean;
  /** La primera ronda de la eliminatoria ya se lanzó (ya no se puede rearmar). */
  knockoutStarted: boolean;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error ?? "Error" });
      router.refresh();
    });

  return (
    <section className="card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="display text-2xl">Fase de grupos</h2>
        {groups.plan && <span className="text-xs text-muted">{groups.finished ? "Terminada" : "Las tablas cuentan sólo los cruces publicados"}</span>}
      </div>
      <GroupTables groups={groups} entries={entries} />

      {groups.finished && groups.ties.length > 0 && !built && (
        <div className="mt-4 space-y-3">
          {groups.ties.map((tie) => (
            <TieOrder key={tie.join("-")} ids={tie} entries={entries} pending={pending} onSave={(ids) => run(() => setGroupTiebreakAction(tournamentId, ids))} />
          ))}
        </div>
      )}

      {groups.finished && !knockoutStarted && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-accent/10 p-3">
          <div className="min-w-0 flex-1 text-sm">
            {built ? (
              <>La eliminatoria ya está armada. Si corregiste algo, la podés volver a armar mientras no arranque.</>
            ) : groups.ties.length ? (
              <>Primero ordená los empates de arriba.</>
            ) : (
              <>
                Terminó la fase de grupos: pasan {groups.qualified.length}. Armá la eliminatoria y después lanzá su primera ronda.
              </>
            )}
          </div>
          <button
            type="button"
            className={built ? "btn-ghost" : "btn-primary"}
            disabled={pending || groups.ties.length > 0}
            onClick={() => run(() => buildKnockoutAction(tournamentId))}
          >
            <Network className="h-4 w-4" /> {built ? "Volver a armar" : "Armar la eliminatoria"}
          </button>
        </div>
      )}
      {msg && <p className={`mt-2 text-sm ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </section>
  );
}

/** Empatados en todo (ni el cruce entre ellos desempata): el admin elige el orden. */
function TieOrder({ ids, entries, pending, onSave }: { ids: number[]; entries: EntryView[]; pending: boolean; onSave: (ids: number[]) => void }) {
  const [order, setOrder] = useState(ids);
  const byId = new Map(entries.map((e) => [e.id, e]));
  const move = (i: number, d: -1 | 1) =>
    setOrder((prev) => {
      const next = [...prev];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });
  return (
    <div className="rounded-xl border border-warning/40 bg-warning/5 p-3">
      <div className="mb-2 text-sm font-bold">Empate en todo: elegí el orden</div>
      <ol className="space-y-1.5">
        {order.map((id, i) => {
          const e = byId.get(id);
          return (
            <li key={id} className="flex items-center gap-2 rounded-lg bg-surface p-1.5 text-sm">
              <span className="score w-5 text-center text-xs text-faint">{i + 1}</span>
              <StickerImg src={e?.thumb} name={e?.name ?? ""} size={26} cut />
              <span className="min-w-0 flex-1 truncate font-medium">{e?.name}</span>
              <button type="button" className="rounded-md p-1.5 text-muted hover:text-ink disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir">
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                className="rounded-md p-1.5 text-muted hover:text-ink disabled:opacity-30"
                disabled={i === order.length - 1}
                onClick={() => move(i, 1)}
                aria-label="Bajar"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ol>
      <button type="button" className="btn-primary mt-2 min-h-9 py-1.5" disabled={pending} onClick={() => onSave(order)}>
        Guardar este orden
      </button>
    </div>
  );
}
