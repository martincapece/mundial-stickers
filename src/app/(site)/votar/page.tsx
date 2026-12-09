import type { Metadata } from "next";
import Link from "next/link";
import { MatchCard } from "@/components/match-card";
import { matchNumber } from "@/domain/bracket";
import { groupLetter } from "@/domain/groups";
import { EmptyState, Notice, PageHeader } from "@/components/ui";
import { requireViewer } from "@/lib/auth";
import { cachedFeaturedTournament, cachedTournamentView } from "@/server/cached";

export const metadata: Metadata = { title: "Votar" };

export default async function VotePage({ searchParams }: PageProps<"/votar">) {
  const viewer = await requireViewer("/votar");
  const tab = (await searchParams).tab === "votados" ? "votados" : "pendientes";
  const t = await cachedFeaturedTournament();
  if (!t || t.kind !== "played" || t.status === "draft") {
    return <EmptyState emoji="🗳️" title="No hay votaciones" />;
  }
  const view = await cachedTournamentView(t, viewer);
  const withRound = view.rounds.flatMap((r) => r.matches.map((m) => ({ m, round: r })));
  const pending = withRound.filter(({ m }) => m.status === "open" && m.myVote === null);
  const voted = withRound.filter(({ m }) => m.myVote !== null).reverse();
  const list = tab === "pendientes" ? pending : voted;

  return (
    <div>
      <PageHeader kicker={t.name} title="Mis cruces" />
      {!view.isVoter && (
        <div className="mb-4">
          <Notice tone="warn">No estás en el padrón de esta edición, así que no podés votar.</Notice>
        </div>
      )}
      <div className="mb-5 inline-flex rounded-xl border border-line bg-surface-2 p-1">
        {(
          [
            ["pendientes", `Pendientes (${pending.length})`],
            ["votados", `Votados (${voted.length})`],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={key === "pendientes" ? "/votar" : "/votar?tab=votados"}
            className={`rounded-lg px-4 py-2 text-sm font-bold ${tab === key ? "bg-surface-3 text-ink" : "text-muted"}`}
          >
            {label}
          </Link>
        ))}
      </div>
      {list.length === 0 ? (
        tab === "pendientes" ? (
          <EmptyState emoji="✅" title="Estás al día">
            {withRound.some(({ m }) => m.status === "open")
              ? "Votaste todos los cruces abiertos. Podés cambiar tus votos mientras sigan abiertos."
              : "No hay cruces abiertos ahora. Cuando arranque la próxima ronda, aparecen acá."}
          </EmptyState>
        ) : (
          <EmptyState emoji="🗳️" title="Todavía no votaste" />
        )
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map(({ m, round }) => (
            <MatchCard key={m.id} m={m} label={
                m.groupIndex !== null
                  ? `${round.name} · Grupo ${groupLetter(m.groupIndex)}`
                  : round.matches.length > 1
                    ? `${round.name} · ${matchNumber(m, round.matches)}`
                    : round.name
              } />
          ))}
        </div>
      )}
    </div>
  );
}
