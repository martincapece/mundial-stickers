"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useState, useTransition } from "react";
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
  bracketHref,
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
  /** A dónde ir cuando ya no quedan cruces por votar. */
  bracketHref: string;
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

  // Cada cruce arranca arriba de todo, igual que el anterior: votar → siguiente → votar, sin scrollear.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [matchId]);

  // Que la página no se mueva sola al votar (el navegador la corre cuando aparece "Lo votaron…").
  useEffect(() => {
    const root = document.documentElement;
    const prev = root.style.overflowAnchor;
    root.style.overflowAnchor = "none";
    return () => {
      root.style.overflowAnchor = prev;
    };
  }, []);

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

  // Los stickers van troquelados sobre la cancha, apenas inclinados; el conteo va en el marcador de arriba.
  const card = (s: Side, sideVoters: Chip[] | null, tilt: string) => {
    const mine = vote === s.id;
    return (
      <button
        type="button"
        onClick={() => choose(s.id)}
        disabled={!canVote}
        aria-pressed={mine}
        aria-label={mine ? `${s.name}, tu voto` : `Votar a ${s.name}`}
        className={`group relative flex w-full flex-col items-center text-center transition ${canVote ? "cursor-pointer active:scale-[0.97]" : "cursor-default"} ${
          bump === s.id ? "animate-vote" : ""
        }`}
        onAnimationEnd={() => setBump(null)}
      >
        <span
          className={`relative block w-full max-w-[12rem] rounded-[26px] p-2 transition ${tilt} ${
            mine ? "bg-accent/15 ring-[3px] ring-accent" : "ring-0"
          }`}
        >
          <StickerImg src={s.full ?? s.thumb} name={s.name} className="aspect-square w-full" cut />
          {mine && (
            <span className="score absolute -right-1 -top-2 rotate-6 rounded-full bg-sun px-2.5 py-1 text-[11px] text-on-sun shadow-sm">Tu voto</span>
          )}
        </span>
        <span className="display mt-3 line-clamp-2 text-[15px] leading-tight sm:text-lg">{s.name}</span>
        {canVote && (
          <span className={`mt-1 text-sm ${mine ? "font-medium text-accent" : "text-muted"}`}>
            {mine ? (
              <span className="inline-flex items-center gap-1">
                <Check className="h-4 w-4" /> Votado
              </span>
            ) : vote !== null ? (
              "Tocá para cambiar"
            ) : (
              "Tocá para votar"
            )}
          </span>
        )}
        {sideVoters && (
          <span className="mt-1 block">
            <VoterList voters={sideVoters} />
          </span>
        )}
      </button>
    );
  };

  return (
    <div>
      <div className="cancha grid grid-cols-2 items-start gap-3 rounded-[28px] px-3 py-5 sm:gap-6 sm:px-6">
        {card(a, voters?.a ?? null, "-rotate-3")}
        {card(b, voters?.b ?? null, "rotate-2")}
      </div>

      <div className="mt-5 flex flex-col items-center gap-3 text-center">
        {error && <p className="w-full rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        {canVote && vote !== null && (
          <>
            {!nextHref && <p className="text-sm font-medium text-ink">¡Listo! Ya votaste todos los cruces abiertos.</p>}
            <button type="button" className="text-sm text-muted underline-offset-4 hover:underline" onClick={remove} disabled={pending}>
              Quitar mi voto
            </button>
            {/* En el celu, el botón para seguir queda fijo abajo (arriba de la barra): siempre a mano, sin scrollear. */}
            <div className="fixed inset-x-3 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+68px)] z-20 md:static md:order-first md:w-full">
              {nextHref ? (
                <Link href={nextHref} className="btn-primary w-full py-3.5 text-base shadow-lg md:shadow-none">
                  Siguiente cruce
                </Link>
              ) : (
                <Link href={bracketHref} className="btn w-full bg-sun py-3.5 text-base font-bold text-on-sun shadow-lg hover:opacity-90 md:shadow-none">
                  Ver el bracket
                </Link>
              )}
            </div>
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
