"use client";

import { Gavel, Lock, Megaphone, Pencil, Play, Send, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  changeResultAction,
  closeRoundAction,
  decideMatchAction,
  launchRoundAction,
  previewResultChangeAction,
  publishRoundAction,
  sentenceMatchAction,
  recordHistoricalResultAction,
  setThirdPlaceAction,
} from "@/app/actions/admin";
import { ByeList } from "@/components/match-card";
import { CopyButton } from "@/components/share-buttons";
import { Avatar, StatusPill, StickerImg, VoterNames } from "@/components/ui";
import { matchNumber } from "@/domain/bracket";
import { groupLetter } from "@/domain/groups";
import { ROUND_STATUS_LABEL } from "@/domain/lifecycle";
import type { EntryView, MatchView, RoundView } from "@/server/queries";

type Voter = { id: number; name: string; color: string; emoji: string | null };

function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Error");
      else after?.();
      router.refresh();
    });
  return { pending, error, run };
}

function launchMessage(tName: string, round: RoundView, origin: string) {
  const n = round.matches.filter((m) => !m.isBye).length;
  return `🔥 *${tName}*\nArrancó *${round.name}*: ${n} ${n === 1 ? "cruce" : "cruces"} para votar.\n👉 ${origin}/votar`;
}

function resultsMessage(tName: string, slug: string, round: RoundView, origin: string) {
  const lines = round.matches
    .filter((m) => !m.isBye && (m.winnerId !== null || m.groupIndex !== null))
    .map((m) => {
      if (m.winnerId === null) return `🤝 ${m.a?.name} ${m.votesA ?? 0}-${m.votesB ?? 0} ${m.b?.name}`;
      const w = m.winnerId === m.a?.id ? m.a : m.b;
      const l = m.winnerId === m.a?.id ? m.b : m.a;
      const wv = m.winnerId === m.a?.id ? m.votesA : m.votesB;
      const lv = m.winnerId === m.a?.id ? m.votesB : m.votesA;
      const score = wv !== null && lv !== null ? ` ${wv}-${lv}` : "";
      return `✅ ${w?.name}${score} vs ${l?.name}`;
    });
  return `🏁 *${tName}* · Resultados de *${round.name}*\n\n${lines.join("\n")}\n\n👉 ${origin}/mundial/${slug}`;
}

function EntryLine({
  e,
  votes,
  win,
  lose,
  voters,
}: {
  e: EntryView | null;
  votes: number | null;
  win?: boolean;
  lose?: boolean;
  voters?: MatchView["votersA"];
}) {
  return (
    <div className={`flex items-center gap-2 ${lose ? "opacity-45" : ""}`}>
      <StickerImg src={e?.thumb} name={e?.name ?? "—"} size={34} className="checker" rounded="rounded-lg" />
      <div className="min-w-0 flex-1">
        <div className={`truncate text-sm font-semibold ${win ? "text-accent" : ""}`}>{e?.name ?? "A definir"}</div>
        {voters && <VoterNames voters={voters} />}
      </div>
      {votes !== null && <span className={`display text-xl tabular-nums ${win ? "text-accent" : "text-muted"}`}>{votes}</span>}
    </div>
  );
}

function MatchAdminRow({
  m,
  num,
  voters,
  voted,
  onChangeResult,
}: {
  m: MatchView;
  num: number;
  voters: Voter[];
  voted: number[] | undefined;
  onChangeResult: (m: MatchView) => void;
}) {
  const { pending, error, run } = useRun();
  const winA = m.winnerId !== null && m.winnerId === m.a?.id;
  const winB = m.winnerId !== null && m.winnerId === m.b?.id;
  const leader = m.votesA !== null && m.votesB !== null && m.votesA !== m.votesB ? (m.votesA > m.votesB ? m.a?.id : m.b?.id) : null;
  const missing = m.status === "open" ? voters.filter((v) => !voted?.includes(v.id)) : [];
  const [sentencing, setSentencing] = useState(false);

  return (
    <div className={`rounded-xl bg-surface-2 p-3 ${m.status === "pending_decision" ? "ring-1 ring-danger/50" : ""}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-faint">{m.groupIndex !== null ? `Grupo ${groupLetter(m.groupIndex)}` : `Cruce ${num}`}</span>
        <div className="flex items-center gap-2">
          {m.closedBy === "auto" && <span className="text-[10px] font-bold text-accent">Votaron todos</span>}
          <StatusPill status={m.status} isBye={m.isBye} adminView />
        </div>
      </div>
      {m.isBye ? (
        <EntryLine e={m.a ?? m.b} votes={null} win />
      ) : (
        <div className="space-y-1.5">
          <EntryLine e={m.a} votes={m.votesA} win={winA} lose={winB} voters={m.votersA} />
          <EntryLine e={m.b} votes={m.votesB} win={winB} lose={winA} voters={m.votersB} />
        </div>
      )}

      {m.status === "open" && (
        <div className="mt-2 text-xs text-muted">
          <span className="font-bold text-ink">
            {m.votedCount}/{voters.length}
          </span>{" "}
          votaron
          {missing.length > 0 && missing.length <= 8 && (
            <span className="mt-1 flex flex-wrap items-center gap-1">
              Faltan:
              {missing.map((v) => (
                <span key={v.id} className="inline-flex items-center gap-1 rounded-full bg-surface-3 py-0.5 pl-0.5 pr-2">
                  <Avatar name={v.name} color={v.color} emoji={v.emoji} size={16} /> {v.name}
                </span>
              ))}
            </span>
          )}
          {missing.length > 8 && <span> · faltan {missing.length}</span>}
          {!sentencing ? (
            <button type="button" className="btn-ghost mt-2 min-h-9 w-full py-1.5" disabled={pending} onClick={() => setSentencing(true)}>
              <Gavel className="h-4 w-4" /> Sentenciar este cruce
            </button>
          ) : (
            m.a &&
            m.b && (
              <div className="mt-2 rounded-lg border border-line p-2">
                <div className="mb-1.5 text-ink">¿Quién gana? Queda cerrado con los votos que tiene ahora.</div>
                <div className="grid grid-cols-2 gap-2">
                  {[m.a, m.b].map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      disabled={pending}
                      className="btn min-h-10 truncate border border-line bg-surface-3 px-2 py-2 text-xs"
                      onClick={() => {
                        if (confirm(`¿Sentenciar el cruce? Gana ${e.name}, con los votos que tiene ahora.`)) {
                          run(() => sentenceMatchAction(m.id, e.id), () => setSentencing(false));
                        }
                      }}
                    >
                      Gana <span className="truncate">{e.name}</span>
                    </button>
                  ))}
                </div>
                {m.groupIndex !== null && (
                  <button
                    type="button"
                    disabled={pending}
                    className="btn mt-2 min-h-10 w-full border border-line bg-surface-3 px-2 py-2 text-xs"
                    onClick={() => {
                      if (confirm("¿Sentenciar el cruce como empate? Un punto para cada uno.")) {
                        run(() => sentenceMatchAction(m.id, null), () => setSentencing(false));
                      }
                    }}
                  >
                    Empate (1 punto c/u)
                  </button>
                )}
                <button type="button" className="mt-1.5 w-full text-xs text-muted hover:text-ink" onClick={() => setSentencing(false)}>
                  Cancelar
                </button>
              </div>
            )
          )}
        </div>
      )}

      {(m.status === "pending_decision" || m.status === "decided") && m.a && m.b && (
        <div className="mt-3">
          <div className="mb-1.5 text-xs text-muted">
            {m.status === "pending_decision"
              ? m.votesA === m.votesB
                ? (m.votesA ?? 0) === 0
                  ? "Nadie votó. Elegí al ganador:"
                  : "Empate. Elegí al ganador:"
                : m.votedCount < voters.length
                  ? "Faltaron votos. Elegí al ganador (te marco al que iba ganando):"
                  : "Elegí al ganador (te marco al que iba ganando):"
              : m.groupIndex !== null && m.winnerId === null
                ? "Empate (1 punto c/u). Podés cambiarlo hasta publicar:"
                : "Decidido. Podés cambiarlo hasta publicar:"}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[m.a, m.b].map((e) => {
              const isWinner = m.winnerId === e.id;
              const suggested = m.status === "pending_decision" && leader === e.id;
              return (
                <button
                  key={e.id}
                  type="button"
                  disabled={pending || isWinner}
                  onClick={() => run(() => decideMatchAction(m.id, e.id))}
                  className={`btn min-h-10 truncate px-2 py-2 text-xs ${
                    isWinner ? "bg-accent text-on-accent" : suggested ? "border border-accent bg-accent/10 text-accent" : "border border-line bg-surface-3"
                  }`}
                >
                  {isWinner ? "🏆 " : "Gana "}
                  <span className="truncate">{e.name}</span>
                </button>
              );
            })}
          </div>
          {m.groupIndex !== null && (
            <button
              type="button"
              disabled={pending || (m.status === "decided" && m.winnerId === null)}
              onClick={() => run(() => decideMatchAction(m.id, null))}
              className={`btn mt-2 min-h-10 w-full px-2 py-2 text-xs ${
                m.status === "decided" && m.winnerId === null ? "bg-accent text-on-accent" : "border border-line bg-surface-3"
              }`}
            >
              {m.status === "decided" && m.winnerId === null ? "🤝 Empate" : "Empate (1 punto c/u)"}
            </button>
          )}
        </div>
      )}

      {m.status === "published" && !m.isBye && (
        <button type="button" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-faint hover:text-ink" onClick={() => onChangeResult(m)}>
          <Pencil className="h-3 w-3" /> Cambiar resultado
        </button>
      )}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}

export function RoundCard({
  round,
  previousPublished,
  voters,
  voted,
  origin,
  tName,
  slug,
}: {
  round: RoundView;
  previousPublished: boolean;
  voters: Voter[];
  voted: Record<number, number[]>;
  origin: string;
  tName: string;
  slug: string;
}) {
  const { pending, error, run } = useRun();
  const [justLaunched, setJustLaunched] = useState(false);
  const [changing, setChanging] = useState<MatchView | null>(null);
  const [expanded, setExpanded] = useState(round.status !== "published" && round.status !== "waiting");
  const pendingDecisions = round.matches.filter((m) => m.status === "pending_decision").length;
  const real = round.matches.filter((m) => !m.isBye);

  return (
    <section className={`card overflow-hidden ${round.status === "open" ? "ring-1 ring-accent/40" : ""}`}>
      <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={() => setExpanded((v) => !v)}>
        <div>
          <div className="display text-2xl">{round.name}</div>
          <div className="text-xs text-muted">
            {real.length} {real.length === 1 ? "cruce" : "cruces"} · {ROUND_STATUS_LABEL[round.status]}
            {pendingDecisions > 0 && <span className="ml-1 font-bold text-danger">· {pendingDecisions} esperando tu decisión</span>}
          </div>
        </div>
        <span className="text-faint">{expanded ? "▲" : "▼"}</span>
      </button>

      {expanded && (
        <div className="border-t border-line px-4 py-4">
          <div className="mb-4 flex flex-wrap gap-2">
            {round.status === "ready" && (
              <button
                type="button"
                className="btn-pitch"
                disabled={pending || !previousPublished}
                onClick={() => {
                  if (confirm(`¿Lanzar ${round.name}? Se abren todos sus cruces para votar.`)) run(() => launchRoundAction(round.id), () => setJustLaunched(true));
                }}
              >
                <Play className="h-4 w-4" /> Lanzar ronda
              </button>
            )}
            {round.status === "open" && (
              <>
                <button
                  type="button"
                  className="btn-danger"
                  disabled={pending}
                  onClick={() => {
                    if (confirm(`¿Cerrar la votación de ${round.name}? Nadie más va a poder votar.`)) run(() => closeRoundAction(round.id));
                  }}
                >
                  <Lock className="h-4 w-4" /> Cerrar votación
                </button>
                <CopyButton text={launchMessage(tName, round, origin)} label="Mensaje para el grupo" />
              </>
            )}
            {round.status === "closed" && (
              <button
                type="button"
                className="btn-primary"
                disabled={pending || pendingDecisions > 0}
                onClick={() => {
                  if (confirm(`¿Publicar los resultados de ${round.name}? Todos van a ver quién pasó.`)) run(() => publishRoundAction(round.id));
                }}
              >
                <Send className="h-4 w-4" /> Publicar resultados
              </button>
            )}
            {round.status === "published" && (
              <CopyButton text={resultsMessage(tName, slug, round, origin)} label="Copiar resultados para el grupo" />
            )}
          </div>
          {round.status === "ready" && !previousPublished && (
            <p className="mb-3 text-sm text-muted">Se puede lanzar cuando la ronda anterior esté publicada.</p>
          )}
          {round.status === "waiting" && <p className="mb-3 text-sm text-muted">Esperando a los ganadores de la ronda anterior.</p>}
          {justLaunched && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-accent/10 p-3 text-sm text-success">
              <Megaphone className="h-4 w-4" /> ¡Ronda lanzada! Avisale al grupo:
              <CopyButton text={launchMessage(tName, round, origin)} label="Copiar mensaje" className="btn-pitch min-h-9 py-1.5" />
            </div>
          )}
          {error && <p className="mb-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {round.matches
              .filter((m) => !m.isBye)
              .map((m) => (
                <MatchAdminRow key={m.id} m={m} num={matchNumber(m, round.matches)} voters={voters} voted={voted[m.id]} onChangeResult={setChanging} />
              ))}
          </div>
          {round.matches.some((m) => m.isBye) && (
            <div className="mt-2">
              <ByeList matches={round.matches} />
            </div>
          )}
        </div>
      )}
      {changing && <ChangeResultDialog m={changing} onClose={() => setChanging(null)} />}
    </section>
  );
}

function ChangeResultDialog({ m, onClose }: { m: MatchView; onClose: () => void }) {
  const newWinner = m.winnerId === m.a?.id ? m.b : m.a;
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<{ requiresConfirmation: boolean; affected: { id: number; roundName: string; position: number }[] } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const { pending, error, run } = useRun();
  const newWinnerId = newWinner?.id;
  useEffect(() => {
    if (!newWinnerId) return;
    let alive = true;
    previewResultChangeAction(m.id, newWinnerId).then((r) => {
      if (alive && r.ok && r.data) setPreview(r.data);
    });
    return () => {
      alive = false;
    };
  }, [m.id, newWinnerId]);

  if (!newWinner) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div className="card w-full max-w-md rounded-b-none p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="display text-2xl">Cambiar resultado</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-muted hover:text-ink" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-sm text-muted">
          El nuevo ganador va a ser <span className="font-bold text-accent">{newWinner.name}</span>. Es una corrección excepcional: queda registrada en la
          auditoría.
        </p>
        {preview?.requiresConfirmation && (
          <div className="mt-3 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
            Este cambio reinicia cruces que ya arrancaron (se borran sus votos):
            <ul className="mt-1 list-inside list-disc">
              {preview.affected.map((a) => (
                <li key={a.id}>
                  {a.roundName} · cruce {a.position + 1}
                </li>
              ))}
            </ul>
            <label className="mt-2 flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="accent-danger" />
              Entiendo, reiniciarlos
            </label>
          </div>
        )}
        <label className="label mt-4" htmlFor="reason">
          Motivo
        </label>
        <textarea id="reason" className="input min-h-20" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej: se contó mal un voto" />
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
        <button
          type="button"
          className="btn-danger mt-4 w-full"
          disabled={pending || !reason.trim() || !preview || (preview.requiresConfirmation && !confirmed)}
          onClick={() => run(() => changeResultAction(m.id, newWinner.id, reason, confirmed), onClose)}
        >
          Confirmar cambio
        </button>
      </div>
    </div>
  );
}

export function ThirdPlacePrompt({ tournamentId, semisPublished }: { tournamentId: number; semisPublished: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <section className="card border-accent/40 p-4">
      <div className="display text-xl">¿Se juega el 3.er puesto?</div>
      <p className="mt-1 text-sm text-muted">
        {semisPublished
          ? "Los perdedores de las semis pueden jugar por el tercer puesto. Si no, se pasa directo a la final."
          : "Lo podés decidir ahora o cuando se publiquen las semis."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" disabled={pending} onClick={() => run(() => setThirdPlaceAction(tournamentId, true))}>
          Sí, se juega
        </button>
        <button type="button" className="btn-ghost" disabled={pending} onClick={() => run(() => setThirdPlaceAction(tournamentId, false))}>
          No, directo a la final
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </section>
  );
}

export function SkipThirdPlace({ tournamentId }: { tournamentId: number }) {
  const { pending, error, run } = useRun();
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        className="text-xs font-semibold text-faint hover:text-ink"
        disabled={pending}
        onClick={() => {
          if (confirm("¿Sacar el partido por el 3.er puesto?")) run(() => setThirdPlaceAction(tournamentId, false));
        }}
      >
        Sacar el 3.er puesto
      </button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}

export function PreviewLink({ slug }: { slug: string }) {
  return (
    <Link href={`/mundial/${slug}`} className="btn-ghost">
      Ver como lo ven todos
    </Link>
  );
}

/** Edición anterior cargada a mano: se marca el ganador de cada cruce (y, si querés, el conteo). */
export function HistoricalRoundCard({ round }: { round: RoundView }) {
  const real = round.matches.filter((m) => !m.isBye);
  const done = real.filter((m) => m.status === "published").length;
  const [changing, setChanging] = useState<MatchView | null>(null);
  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div>
          <div className="display text-2xl">{round.name}</div>
          <div className="text-xs text-muted">
            {done} de {real.length} cruces cargados
          </div>
        </div>
      </div>
      <div className="grid gap-2 border-t border-line px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
        {round.matches
          .filter((m) => !m.isBye)
          .map((m) => (
            <HistoricalMatchRow key={m.id} m={m} num={matchNumber(m, round.matches)} onChangeResult={setChanging} />
          ))}
      </div>
      {round.matches.some((m) => m.isBye) && (
        <div className="px-4 pb-4">
          <ByeList matches={round.matches} />
        </div>
      )}
      {changing && <ChangeResultDialog m={changing} onClose={() => setChanging(null)} />}
    </section>
  );
}

function HistoricalMatchRow({ m, num: matchNum, onChangeResult }: { m: MatchView; num: number; onChangeResult: (m: MatchView) => void }) {
  const { pending, error, run } = useRun();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const winA = m.winnerId !== null && m.winnerId === m.a?.id;
  const winB = m.winnerId !== null && m.winnerId === m.b?.id;
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-bold text-faint">Cruce {matchNum}</span>
        <StatusPill status={m.status} isBye={m.isBye} />
      </div>
      {m.isBye ? (
        <EntryLine e={m.a ?? m.b} votes={null} win />
      ) : m.status === "ready" && m.a && m.b ? (
        <div className="space-y-2">
          {[
            { e: m.a, v: a, set: setA },
            { e: m.b, v: b, set: setB },
          ].map(({ e, v, set }) => (
            <div key={e.id} className="flex items-center gap-2">
              <StickerImg src={e.thumb} name={e.name} size={34} className="checker" rounded="rounded-lg" />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{e.name}</span>
              <input
                className="input w-16 px-2 py-1.5 text-center"
                inputMode="numeric"
                placeholder="votos"
                value={v}
                onChange={(ev) => set(ev.target.value.replace(/\D/g, ""))}
                aria-label={`Votos de ${e.name}`}
              />
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            {[m.a, m.b].map((e) => (
              <button
                key={e.id}
                type="button"
                className="btn min-h-10 truncate border border-line bg-surface-3 px-2 py-2 text-xs"
                disabled={pending}
                onClick={() => run(() => recordHistoricalResultAction(m.id, e.id, num(a), num(b)))}
              >
                Ganó <span className="truncate">{e.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <EntryLine e={m.a} votes={m.votesA} win={winA} lose={winB} />
          <EntryLine e={m.b} votes={m.votesB} win={winB} lose={winA} />
          {m.status === "published" && (
            <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-faint hover:text-ink" onClick={() => onChangeResult(m)}>
              <Pencil className="h-3 w-3" /> Cambiar resultado
            </button>
          )}
          {m.status === "waiting" && <p className="text-xs text-faint">Cargá primero los cruces de la ronda anterior.</p>}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
