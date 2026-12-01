import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice, StatusPill, StickerImg, VoterList } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { getTournamentById, getTournamentView, type EntryView, type MatchView } from "@/server/queries";
import { db } from "@/db/client";
import { matches } from "@/db/schema";
import { eq } from "drizzle-orm";
import { VotePanel } from "./vote-panel";

async function load(id: number) {
  if (!Number.isInteger(id)) return null;
  const [m] = await db.select({ tournamentId: matches.tournamentId }).from(matches).where(eq(matches.id, id)).limit(1);
  if (!m) return null;
  const t = await getTournamentById(m.tournamentId);
  return t;
}

export async function generateMetadata({ params }: PageProps<"/cruce/[id]">): Promise<Metadata> {
  return { title: `Cruce ${(await params).id}` };
}

function ResultSide({ e, votes, winner, voters }: { e: EntryView | null; votes: number | null; winner: number | null; voters: MatchView["votersA"] }) {
  const won = winner !== null && e?.id === winner;
  const lost = winner !== null && !won;
  return (
    <div className={`figurita flex flex-col items-center rounded-3xl p-3 text-center sm:p-4 ${won ? "figurita-gold" : ""} ${lost ? "opacity-50" : ""}`}>
      <StickerImg src={e?.full ?? e?.thumb} name={e?.name ?? "A definir"} className="checker aspect-square w-full" rounded="rounded-2xl" />
      <div className={`display mt-3 line-clamp-2 min-h-[2em] text-xl sm:text-3xl ${won ? "text-gold" : ""}`}>{e?.name ?? "A definir"}</div>
      {votes !== null && <div className={`display mt-1 text-5xl tabular-nums ${won ? "text-gold" : "text-muted"}`}>{votes}</div>}
      {won && <div className="mt-1 text-sm font-black uppercase tracking-wider text-gold">🏆 Pasa de ronda</div>}
      {voters && (
        <div className="mt-3 w-full">
          <VoterList voters={voters} />
        </div>
      )}
    </div>
  );
}

export default async function MatchPage({ params }: PageProps<"/cruce/[id]">) {
  const id = Number((await params).id);
  const [t, viewer] = await Promise.all([load(id), getViewer()]);
  if (!t || (t.status === "draft" && !viewer?.isAdmin)) notFound();
  const view = await getTournamentView(t, viewer);
  const round = view.rounds.find((r) => r.matches.some((m) => m.id === id))!;
  const m = round.matches.find((x) => x.id === id) as MatchView;

  // Siguiente cruce abierto sin votar (para encadenar votos).
  const pendingOthers = view.rounds
    .flatMap((r) => r.matches)
    .filter((x) => x.id !== m.id && x.status === "open" && x.myVote === null);
  const nextHref = pendingOthers[0] ? `/cruce/${pendingOthers[0].id}` : "/votar";

  const canVote = m.status === "open" && !!viewer && view.isVoter && !!m.a && !!m.b;
  const label = round.matches.length > 1 ? `${round.name} · Cruce ${m.position + 1}` : round.name;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/mundial/${t.slug}`} className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
        <ChevronLeft className="h-4 w-4" /> {t.name}
      </Link>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h1 className="display text-3xl sm:text-4xl">{label}</h1>
        <StatusPill status={m.status} isBye={m.isBye} adminView={viewer?.isAdmin} />
      </div>

      {m.status === "open" && m.a && m.b ? (
        <>
          <VotePanel
            matchId={m.id}
            a={m.a}
            b={m.b}
            myVote={m.myVote}
            canVote={canVote}
            loginHref={viewer ? null : `/entrar?next=/cruce/${m.id}`}
            notVoterReason={viewer && !view.isVoter ? "No estás en el padrón de esta edición." : null}
            nextHref={pendingOthers.length ? nextHref : null}
          />
          <p className="mt-6 text-center text-sm text-muted">
            {m.votedCount} de {view.voterCount} ya votaron.{" "}
            {t.liveResults && m.votesA !== null ? (
              <span className="font-bold text-gold">
                En vivo: {m.votesA} a {m.votesB}
              </span>
            ) : (
              "El resultado se conoce cuando se publique la ronda."
            )}
          </p>
          {m.votersA && m.votersB && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-6">
              <VoterList voters={m.votersA} />
              <VoterList voters={m.votersB} />
            </div>
          )}
        </>
      ) : (
        <>
          <div className="relative grid grid-cols-2 gap-3 sm:gap-6">
            <ResultSide e={m.a} votes={m.votesA} winner={m.winnerId} voters={m.votersA} />
            <ResultSide e={m.b} votes={m.votesB} winner={m.winnerId} voters={m.votersB} />
            <div className="pointer-events-none absolute left-1/2 top-[38%] flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-line bg-bg sm:h-16 sm:w-16">
              <span className="display text-lg text-muted sm:text-2xl">VS</span>
            </div>
          </div>
          <div className="mt-6 space-y-3 text-center text-sm text-muted">
            {m.isBye && <p>Este sticker pasó directo a la siguiente ronda.</p>}
            {(m.status === "waiting" || m.status === "ready") && !m.isBye && <p>La votación de este cruce todavía no arrancó.</p>}
            {(m.status === "pending_decision" || m.status === "decided") && (
              <p>La votación cerró. El resultado se conoce cuando se publique la ronda.</p>
            )}
            {m.status === "published" && m.resolution === "admin" && <Notice tone="warn">El ganador lo definió el admin.</Notice>}
            {m.myVote !== null && (
              <p>
                Votaste a <span className="font-bold text-ink">{m.myVote === m.a?.id ? m.a?.name : m.b?.name}</span>.
              </p>
            )}
            {viewer?.isAdmin && (
              <Link href={`/admin/ediciones/${t.id}?cruce=${m.id}`} className="btn-ghost">
                Ver en el panel
              </Link>
            )}
          </div>
        </>
      )}
    </div>
  );
}
