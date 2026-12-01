"use client";

import { Check, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { removeVoteAction, voteAction } from "@/app/actions/vote";
import { StickerImg, VoterList } from "@/components/ui";

type Side = { id: number; name: string; full: string | null; thumb: string | null };
type Chip = { id: number; name: string; color: string; emoji: string | null };

export function VotePanel({
  matchId,
  a,
  b,
  myVote,
  canVote,
  loginHref,
  notVoterReason,
  nextHref,
  voters,
}: {
  matchId: number;
  a: Side;
  b: Side;
  myVote: number | null;
  canVote: boolean;
  loginHref: string | null;
  notVoterReason: string | null;
  nextHref: string | null;
  /** Quiénes votaron a cada sticker (sólo con votos públicos y el conteo visible). */
  voters?: { a: Chip[]; b: Chip[] } | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [vote, setVote] = useOptimistic(myVote);
  const [error, setError] = useState<string | null>(null);
  const [bump, setBump] = useState<number | null>(null);

  function choose(entryId: number) {
    if (!canVote || pending || vote === entryId) return;
    setError(null);
    start(async () => {
      setVote(entryId);
      setBump(entryId);
      const r = await voteAction(matchId, entryId);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  }

  function remove() {
    setError(null);
    start(async () => {
      setVote(null);
      const r = await removeVoteAction(matchId);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  }

  const card = (s: Side) => {
    const mine = vote === s.id;
    const other = vote !== null && !mine;
    return (
      <button
        type="button"
        onClick={() => choose(s.id)}
        disabled={!canVote}
        aria-pressed={mine}
        className={`figurita group relative flex w-full flex-col items-center rounded-3xl p-3 text-center transition sm:p-4 ${
          mine ? "figurita-gold" : ""
        } ${other ? "opacity-55" : ""} ${canVote ? "cursor-pointer active:scale-[0.98]" : "cursor-default"} ${bump === s.id ? "animate-vote" : ""}`}
        onAnimationEnd={() => setBump(null)}
      >
        <StickerImg src={s.full ?? s.thumb} name={s.name} className="checker aspect-square w-full" rounded="rounded-2xl" />
        <div className={`display mt-3 line-clamp-2 min-h-[2em] text-xl sm:text-3xl ${mine ? "text-gold" : ""}`}>{s.name}</div>
        {canVote && (
          <div
            className={`mt-3 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-black uppercase tracking-wide transition ${
              mine ? "bg-gold text-black" : "bg-surface-3 text-ink group-hover:bg-surface-3/70"
            }`}
          >
            {mine ? (
              <>
                <Check className="h-4 w-4" /> Tu voto
              </>
            ) : vote !== null ? (
              "Cambiar a este"
            ) : (
              "Votar"
            )}
          </div>
        )}
      </button>
    );
  };

  return (
    <div>
      <div className="relative grid grid-cols-2 gap-3 sm:gap-6">
        {card(a)}
        {card(b)}
        <div className="pointer-events-none absolute left-1/2 top-[38%] flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-gold bg-bg sm:h-16 sm:w-16">
          <span className="display text-lg text-gold sm:text-2xl">VS</span>
        </div>
      </div>

      {voters && (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-6">
          <VoterList voters={voters.a} />
          <VoterList voters={voters.b} />
        </div>
      )}

      <div className="mt-5 flex flex-col items-center gap-3 text-center">
        {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
        {canVote && vote !== null && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {nextHref && (
              <Link href={nextHref} className="btn-pitch">
                Siguiente cruce →
              </Link>
            )}
            <button type="button" className="btn-ghost" onClick={remove} disabled={pending}>
              <Undo2 className="h-4 w-4" /> Quitar mi voto
            </button>
          </div>
        )}
        {canVote && vote === null && <p className="text-sm text-muted">Tocá el sticker que querés que pase. Lo podés cambiar mientras esté abierto.</p>}
        {loginHref && (
          <Link href={loginHref} className="btn-primary">
            Entrá para votar
          </Link>
        )}
        {notVoterReason && <p className="text-sm text-muted">{notVoterReason}</p>}
      </div>
    </div>
  );
}
