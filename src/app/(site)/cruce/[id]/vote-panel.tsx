"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { removeVoteAction, voteAction } from "@/app/actions/vote";
import { AvatarStack, StickerImg, VoterList } from "@/components/ui";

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
  counts,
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
  /** Conteo en vivo (sólo con "resultados en tiempo real"). */
  counts?: { a: number; b: number } | null;
  /** Quiénes votaron (sólo con "votos públicos" y conteo visible). */
  voters?: { a: Chip[]; b: Chip[] } | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [vote, setVote] = useOptimistic(myVote);
  const [error, setError] = useState<string | null>(null);
  const [bump, setBump] = useState<number | null>(null);
  const [showNames, setShowNames] = useState(false);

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

  const card = (s: Side, count: number | null, sideVoters: Chip[] | null) => {
    const mine = vote === s.id;
    return (
      <button
        type="button"
        onClick={() => choose(s.id)}
        disabled={!canVote}
        aria-pressed={mine}
        className={`flex w-full flex-col rounded-[20px] border-2 bg-surface p-2 text-left transition ${
          mine ? "border-accent" : "border-transparent"
        } ${canVote ? "cursor-pointer active:scale-[0.98]" : "cursor-default"} ${bump === s.id ? "animate-vote" : ""}`}
        onAnimationEnd={() => setBump(null)}
      >
        <StickerImg src={s.full ?? s.thumb} name={s.name} className="checker aspect-square w-full" rounded="rounded-xl" />
        <div className="flex items-baseline justify-between gap-2 px-1 pt-2">
          <span className="line-clamp-2 text-base font-bold leading-snug sm:text-lg">{s.name}</span>
          {count !== null && <span className={`text-lg font-bold tabular-nums ${mine ? "text-ink" : "text-muted"}`}>{count}</span>}
        </div>
        {sideVoters && sideVoters.length > 0 && (
          <div className="px-1 pt-1.5">
            <AvatarStack voters={sideVoters} max={4} />
          </div>
        )}
        {canVote && (
          <div className={`px-1 pt-1 pb-1 text-sm ${mine ? "font-medium text-accent" : "text-muted"}`}>
            {mine ? (
              <span className="inline-flex items-center gap-1">
                <Check className="h-4 w-4" /> Tu voto
              </span>
            ) : vote !== null ? (
              "Tocá para cambiar"
            ) : (
              "Tocá para votar"
            )}
          </div>
        )}
      </button>
    );
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:gap-5">
        {card(a, counts?.a ?? null, voters?.a ?? null)}
        {card(b, counts?.b ?? null, voters?.b ?? null)}
      </div>

      {voters && (voters.a.length > 0 || voters.b.length > 0) && (
        <div className="mt-3 text-center">
          <button type="button" className="text-sm text-muted underline-offset-4 hover:underline" onClick={() => setShowNames((v) => !v)}>
            {showNames ? "Ocultar nombres" : "Ver quién votó a cada uno"}
          </button>
          {showNames && (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-5">
              <VoterList voters={voters.a} align="start" />
              <VoterList voters={voters.b} align="start" />
            </div>
          )}
        </div>
      )}

      <div className="mt-5 flex flex-col items-center gap-3 text-center">
        {error && <p className="w-full rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        {canVote && vote !== null && (
          <>
            {nextHref && (
              <Link href={nextHref} className="btn-primary w-full py-3.5 text-base">
                Siguiente cruce
              </Link>
            )}
            <button type="button" className="text-sm text-muted underline-offset-4 hover:underline" onClick={remove} disabled={pending}>
              Quitar mi voto
            </button>
          </>
        )}
        {loginHref && (
          <Link href={loginHref} className="btn-primary w-full py-3.5 text-base">
            Entrá para votar
          </Link>
        )}
        {notVoterReason && <p className="text-sm text-muted">{notVoterReason}</p>}
      </div>
    </div>
  );
}
