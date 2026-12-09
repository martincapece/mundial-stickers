import { Check, ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice, StickerImg, VoterList } from "@/components/ui";
import { matchNumber } from "@/domain/bracket";
import { groupLetter } from "@/domain/groups";
import { getViewer } from "@/lib/auth";
import { cachedMatchTournamentId, cachedTournamentById, cachedTournamentView } from "@/server/cached";
import type { EntryView, MatchView } from "@/server/queries";
import { Scoreboard } from "@/components/scoreboard";
import { VotePanel } from "./vote-panel";

async function load(id: number) {
  if (!Number.isInteger(id)) return null;
  const tournamentId = await cachedMatchTournamentId(id);
  return tournamentId === null ? null : cachedTournamentById(tournamentId);
}

export async function generateMetadata({ params }: PageProps<"/cruce/[id]">): Promise<Metadata> {
  return { title: `Cruce ${(await params).id}` };
}

function ResultSide({ e, winner, voters, tilt }: { e: EntryView | null; winner: number | null; voters: MatchView["votersA"]; tilt: string }) {
  const won = winner !== null && e?.id === winner;
  const lost = winner !== null && !won;
  return (
    <div className={`flex flex-col items-center text-center ${lost ? "opacity-55 grayscale-[35%]" : ""}`}>
      <span className={`relative block w-full max-w-[12rem] rounded-[26px] p-2 ${tilt} ${won ? "bg-accent/15 ring-[3px] ring-accent" : ""}`}>
        <StickerImg src={e?.full ?? e?.thumb} name={e?.name ?? "A definir"} className="aspect-square w-full" cut />
        {won && <span className="score absolute -right-1 -top-2 rotate-6 rounded-full bg-sun px-2.5 py-1 text-[11px] text-on-sun shadow-sm">Pasa</span>}
      </span>
      <span className="display mt-3 line-clamp-2 text-[15px] leading-tight sm:text-lg">{e?.name ?? "A definir"}</span>
      {voters && (
        <span className="mt-1 block">
          <VoterList voters={voters} />
        </span>
      )}
    </div>
  );
}

function headline(m: MatchView) {
  if (m.isBye) return `Pasa directo ${(m.a ?? m.b)?.name ?? ""}`;
  if (m.status === "open") return "¿Quién pasa?";
  if (m.winnerId !== null && m.status === "published") return `Pasa ${m.winnerId === m.a?.id ? m.a?.name : m.b?.name}`;
  if (m.status === "pending_decision" || m.status === "decided") return "Votación cerrada";
  return "Todavía no arrancó";
}

export default async function MatchPage({ params }: PageProps<"/cruce/[id]">) {
  const id = Number((await params).id);
  const [t, viewer] = await Promise.all([load(id), getViewer()]);
  if (!t || (t.status === "draft" && !viewer?.isAdmin)) notFound();
  const view = await cachedTournamentView(t, viewer);
  const round = view.rounds.find((r) => r.matches.some((m) => m.id === id))!;
  const m = round.matches.find((x) => x.id === id) as MatchView;

  // Siguiente cruce abierto sin votar (para encadenar votos).
  const pendingOthers = view.rounds
    .flatMap((r) => r.matches)
    .filter((x) => x.id !== m.id && x.status === "open" && x.myVote === null);
  const nextHref = pendingOthers[0] ? `/cruce/${pendingOthers[0].id}` : null;

  const canVote = m.status === "open" && !!viewer && view.isVoter && !!m.a && !!m.b;
  const where =
    m.groupIndex !== null
      ? `${round.name}, Grupo ${groupLetter(m.groupIndex)}`
      : round.matches.length > 1
        ? `${round.name}, cruce ${matchNumber(m, round.matches)}`
        : round.name;
  const liveCounts = m.status === "open" && m.votesA !== null && m.votesB !== null ? { a: m.votesA, b: m.votesB } : null;
  const voters = m.votersA && m.votersB ? { a: m.votersA, b: m.votersB } : null;

  return (
    <div className="mx-auto max-w-xl">
      <Link href={`/mundial/${t.slug}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ChevronLeft className="h-4 w-4" /> {t.name}
      </Link>
      <h1 className="display mb-3 text-[1.6rem] sm:text-3xl">{headline(m)}</h1>
      {!m.isBye && m.a && m.b && (
        <div className="mb-4">
          <Scoreboard
            where={where}
            aName={m.a.name}
            bName={m.b.name}
            votesA={m.votesA}
            votesB={m.votesB}
            live={m.status === "open" && liveCounts !== null}
            winner={m.winnerId === null ? null : m.winnerId === m.a.id ? "a" : "b"}
          />
        </div>
      )}

      {m.status === "open" && m.a && m.b ? (
        <>
          <VotePanel
            matchId={m.id}
            a={m.a}
            b={m.b}
            myVote={m.myVote}
            canVote={canVote}
            loginHref={viewer ? null : `/entrar?next=/cruce/${m.id}`}
            notVoterReason={viewer && !view.isVoter ? "No estás en el padrón de esta edición, así que no podés votar." : null}
            nextHref={nextHref}
            bracketHref={`/mundial/${t.slug}`}
            voters={voters}
          />
          {/* pb: lugar para el botón fijo de "Siguiente cruce" en el celu. */}
          <p className="mt-4 text-center text-sm text-muted max-md:pb-16">
            Votaron {m.votedCount} de {view.voterCount}.{" "}
            {liveCounts ? "El conteo se ve mientras se vota." : "El resultado se ve al publicar la ronda."}
          </p>
        </>
      ) : (
        <>
          <div className="cancha grid grid-cols-2 items-start gap-3 rounded-[28px] px-3 py-5 sm:gap-6 sm:px-6">
            <ResultSide e={m.a} winner={m.winnerId} voters={voters?.a ?? null} tilt="-rotate-3" />
            <ResultSide e={m.b} winner={m.winnerId} voters={voters?.b ?? null} tilt="rotate-2" />
          </div>
          <div className="mt-6 space-y-3 text-center text-sm text-muted">
            {m.isBye && <p>Este sticker pasó directo a la siguiente ronda.</p>}
            {(m.status === "waiting" || m.status === "ready") && !m.isBye && <p>La votación de este cruce todavía no arrancó.</p>}
            {(m.status === "pending_decision" || m.status === "decided") && <p>El resultado se ve cuando se publique la ronda.</p>}
            {m.status === "published" && m.resolution === "admin" && <Notice tone="warn">El ganador lo definió el admin.</Notice>}
            {m.myVote !== null && (
              <p className="inline-flex items-center gap-1">
                <Check className="h-4 w-4 text-accent" /> Votaste a {m.myVote === m.a?.id ? m.a?.name : m.b?.name}
              </p>
            )}
            {viewer?.isAdmin && (
              <div>
                <Link href={`/admin/ediciones/${t.id}`} className="btn-ghost">
                  Ver en el panel
                </Link>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
