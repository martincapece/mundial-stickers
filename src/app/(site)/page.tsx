import { ArrowRight, Swords, Trophy } from "lucide-react";
import Link from "next/link";
import { MatchCard } from "@/components/match-card";
import { Confetti, Podium } from "@/components/podium";
import { ShareImageButton } from "@/components/share-buttons";
import { EmptyState, Notice, StickerImg } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { LiveRefresher } from "@/components/live-refresher";
import { cachedFeaturedTournament, cachedHistory, cachedPodium, cachedTournamentView } from "@/server/cached";
import { isLive, liveVersion } from "@/server/live";

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const [viewer, featured] = await Promise.all([getViewer(), cachedFeaturedTournament()]);

  if (!featured) {
    return (
      <EmptyState emoji="🏆" title="Todavía no hay ninguna edición">
        {viewer?.isAdmin ? (
          <Link href="/admin/ediciones" className="btn-primary mt-4">
            Crear la primera edición
          </Link>
        ) : (
          "Pronto arranca el Mundial."
        )}
      </EmptyState>
    );
  }

  const t = featured;
  const played = t.kind !== "historical_photo";
  const finished = t.status === "finished";
  // Todo en paralelo: vista, podio e historia.
  const [view, publicView, podium, fullHistory] = await Promise.all([
    played ? cachedTournamentView(t, viewer) : Promise.resolve(null),
    played ? cachedTournamentView(t, null) : Promise.resolve(null),
    finished ? cachedPodium(t.id) : Promise.resolve(null),
    cachedHistory(),
  ]);
  const allMatches = view?.rounds.flatMap((r) => r.matches) ?? [];
  const open = allMatches.filter((m) => m.status === "open");
  const pending = open.filter((m) => m.myVote === null);
  const currentRound = view?.rounds.find((r) => r.status === "open") ?? view?.rounds.find((r) => r.status === "closed");
  const lastPublished = view
    ? [...view.mainRounds, ...(view.thirdPlace ? [view.thirdPlace] : [])]
        .filter((r) => r.matches.some((m) => m.status === "published" && !m.isBye))
        .sort((a, b) => b.number - a.number)[0]
    : undefined;
  const history = fullHistory.filter((h) => h.tournament.id !== t.id && h.champion).slice(0, 3);
  // Algunos de los que juegan, para la fila de figuritas del inicio (siempre los mismos, por nombre).
  const faces = [...(view?.entries ?? [])].filter((e) => e.thumb).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 6);

  return (
    <div className="space-y-8">
      {sp.bienvenida && <Notice tone="ok">¡Listo! Ya estás adentro. Tu sesión queda abierta en este celular.</Notice>}

      {/* Hero */}
      <section className="card relative overflow-hidden px-5 py-6 sm:px-8 sm:py-8">
        {finished && <Confetti />}
        <div className="relative">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-muted">Edición {t.year}</span>
            {publicView && <LiveRefresher slug={t.slug} live={isLive(publicView)} version={liveVersion(publicView)} />}
          </div>
          <h1 className={`display mt-1 text-[1.9rem] sm:text-5xl ${finished ? "text-trophy" : ""}`}>{t.name}</h1>
          {!finished && faces.length > 0 && (
            <div className="mt-4 flex -space-x-3" aria-hidden>
              {faces.map((e, i) => (
                <span key={e.id} className={`rounded-2xl bg-surface-2 p-0.5 ring-2 ring-surface ${i % 2 ? "rotate-6" : "-rotate-6"}`}>
                  <StickerImg src={e.thumb} name={e.name} size={48} cut />
                </span>
              ))}
            </div>
          )}

          {finished && podium ? (
            <div className="mt-8">
              <Podium {...podium} />
            </div>
          ) : (
            <div className="mt-5 flex flex-col items-start gap-3">
              {currentRound && (
                <div
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${
                    currentRound.status === "open" ? "bg-sun text-on-sun" : "bg-surface-2"
                  }`}
                >
                  {currentRound.status === "open" ? (
                    <span className="live-dot h-2 w-2 rounded-full bg-current" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-accent" />
                  )}
                  {currentRound.name}: {currentRound.status === "open" ? "votación abierta" : "esperando resultados"}
                </div>
              )}
              {t.status === "ready" && <p className="text-muted">El bracket está listo. ¡Falta poco para arrancar!</p>}
              {open.length > 0 &&
                (viewer ? (
                  pending.length > 0 ? (
                    <Link href="/votar" className="btn-pitch w-full py-4 text-base sm:w-auto sm:px-8">
                      Votar ({pending.length} {pending.length === 1 ? "pendiente" : "pendientes"}) <ArrowRight className="h-5 w-5" />
                    </Link>
                  ) : (
                    <div className="rounded-xl bg-success/10 px-4 py-3 text-sm font-medium text-success">
                      Ya votaste todos los cruces abiertos. Podés cambiar tus votos hasta que cierre.
                    </div>
                  )
                ) : (
                  <Link href="/entrar?next=/votar" className="btn-pitch w-full py-4 text-base sm:w-auto sm:px-8">
                    Entrá para votar <ArrowRight className="h-5 w-5" />
                  </Link>
                ))}
            </div>
          )}

          {played && t.status !== "draft" && (
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href={`/mundial/${t.slug}`} className="btn-ghost">
                <Swords className="h-4 w-4" /> Ver el bracket
              </Link>
              <ShareImageButton url={`/mundial/${t.slug}/imagen`} filename={`mundial-pdm-${t.slug}.png`} text={`${t.name} 🏆`} />
            </div>
          )}
        </div>
      </section>

      {/* Cruces abiertos */}
      {open.length > 0 && (
        <section>
          <h2 className="display mb-3 text-xl">En juego ahora</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {open.slice(0, 6).map((m) => (
              <MatchCard key={m.id} m={m} />
            ))}
          </div>
          {open.length > 6 && (
            <Link href="/votar" className="mt-3 inline-block text-sm font-bold text-accent">
              Ver los {open.length} cruces →
            </Link>
          )}
        </section>
      )}

      {/* Últimos resultados */}
      {lastPublished && !finished && (
        <section>
          <h2 className="display mb-3 text-xl">Resultados de {lastPublished.name}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {lastPublished.matches
              .filter((m) => m.status === "published" && !m.isBye)
              .map((m) => (
                <MatchCard key={m.id} m={m} />
              ))}
          </div>
        </section>
      )}

      {/* Campeones anteriores */}
      {history.length > 0 && (
        <section>
          <div className="mb-3 flex items-end justify-between">
            <h2 className="display text-xl">Campeones anteriores</h2>
            <Link href="/hall-of-fame" className="text-sm font-bold text-accent">
              Hall of Fame →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {history.map((h) => (
              <Link key={h.tournament.id} href={`/mundial/${h.tournament.slug}`} className="figurita flex items-center gap-3 rounded-2xl p-3">
                <Trophy className="h-6 w-6 shrink-0 text-accent" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-muted">{h.tournament.year}</div>
                  <div className="truncate font-bold">{h.champion?.name}</div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
