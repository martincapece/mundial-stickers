import { Settings } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BracketViewer } from "@/components/bracket/bracket-viewer";
import { RoundTabs, ViewSwitch } from "@/components/bracket/bracket-views";
import { BracketPoster, posterSize } from "@/components/bracket/poster";
import { MatchCard } from "@/components/match-card";
import { LiveRefresher } from "@/components/live-refresher";
import { Confetti, Podium } from "@/components/podium";
import { ShareImageButton } from "@/components/share-buttons";
import { EmptyState, Notice, PageHeader } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { cachedPodium, cachedTournamentBySlug, cachedTournamentView } from "@/server/cached";
import { isLive, liveVersion } from "@/server/live";
import type { RoundView } from "@/server/queries";

export async function generateMetadata({ params }: PageProps<"/mundial/[slug]">): Promise<Metadata> {
  const t = await cachedTournamentBySlug((await params).slug);
  return { title: t ? `${t.name} (${t.year})` : "Mundial" };
}

function initialRound(rounds: RoundView[]) {
  return (
    rounds.find((r) => r.status === "open") ??
    rounds.find((r) => r.status === "closed") ??
    rounds.find((r) => r.status === "ready") ??
    [...rounds].reverse().find((r) => r.status === "published") ??
    rounds[0]
  );
}

const STATUS_TEXT = {
  draft: "En preparación",
  ready: "Por arrancar",
  in_progress: "En juego",
  finished: "Finalizado",
  cancelled: "Cancelado",
} as const;

export default async function MundialPage({ params }: PageProps<"/mundial/[slug]">) {
  const { slug } = await params;
  const [t, viewer] = await Promise.all([cachedTournamentBySlug(slug), getViewer()]);
  if (!t || ((t.status === "draft" || (t.kind === "historical_detailed" && t.status !== "finished")) && !viewer?.isAdmin)) notFound();

  const adminLink = viewer?.isAdmin ? (
    <Link href={`/admin/ediciones/${t.id}`} className="btn-ghost">
      <Settings className="h-4 w-4" /> Administrar
    </Link>
  ) : null;

  if (t.kind === "historical_photo") {
    const podium = await cachedPodium(t.id);
    return (
      <div>
        <PageHeader kicker={`Edición ${t.year}`} title={t.name} subtitle={t.description} actions={adminLink} />
        <div className="card relative mb-8 overflow-hidden px-4 py-8">
          <Podium {...podium} />
        </div>
        {t.posterUrl ? (
          <a href={t.posterUrl} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl border border-line">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={t.posterUrl} alt={`Bracket de ${t.name}`} className="w-full" />
          </a>
        ) : (
          <EmptyState emoji="🖼️" title="Sin foto del bracket" />
        )}
      </div>
    );
  }

  const finished = t.status === "finished";
  const [view, publicView, podium] = await Promise.all([
    cachedTournamentView(t, viewer),
    // Vista pública: de acá sale la huella del modo en vivo (nunca depende de datos ocultos).
    cachedTournamentView(t, null),
    finished ? cachedPodium(t.id) : Promise.resolve(null),
  ]);
  const size = posterSize(view);
  const rounds = [...view.mainRounds];
  if (view.thirdPlace) rounds.splice(rounds.length - 1, 0, view.thirdPlace);
  const start = initialRound(view.mainRounds);
  const openCount = view.rounds.flatMap((r) => r.matches).filter((m) => m.status === "open").length;

  const list = (
    <RoundTabs
      initial={start?.id ?? 0}
      tabs={rounds.map((r) => ({
        id: r.id,
        name: r.name,
        status: r.status,
        content: r.matches.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {r.matches.map((m) => (
              <MatchCard key={m.id} m={m} label={r.matches.length > 1 ? `Cruce ${m.position + 1}` : r.name} />
            ))}
          </div>
        ) : (
          <EmptyState emoji="⏳" title="Todavía no hay cruces" />
        ),
      }))}
    />
  );

  const poster = (
    <BracketViewer width={size.width} height={size.height} title={t.name}>
      <BracketPoster
        view={view}
        img={(e) => e.thumb}
        wrap={(m, node) =>
          m.isBye || (!m.a && !m.b) ? (
            node
          ) : (
            <Link href={`/cruce/${m.id}`} style={{ display: "flex" }}>
              {node}
            </Link>
          )
        }
      />
    </BracketViewer>
  );

  return (
    <div>
      <PageHeader
        kicker={`${STATUS_TEXT[t.status]} · ${t.year}`}
        title={t.name}
        subtitle={t.description}
        actions={
          <>
            <LiveRefresher slug={t.slug} live={isLive(publicView)} version={liveVersion(publicView)} />
            <ShareImageButton url={`/mundial/${t.slug}/imagen`} filename={`mundial-pdm-${t.slug}.png`} text={`${t.name} 🏆`} />
            {adminLink}
          </>
        }
      />

      {t.status === "cancelled" && <Notice tone="error">Esta edición se canceló.</Notice>}
      {t.status === "ready" && (
        <div className="mb-4">
          <Notice tone="info">El bracket ya está armado. La votación arranca cuando el admin lance la primera ronda.</Notice>
        </div>
      )}
      {openCount > 0 && (
        <div className="mb-4">
          <Notice tone="ok">
            Hay {openCount} {openCount === 1 ? "cruce abierto" : "cruces abiertos"}.{" "}
            {viewer ? (
              <Link href="/votar" className="font-bold underline">
                Ir a votar
              </Link>
            ) : (
              <Link href={`/entrar?next=/mundial/${t.slug}`} className="font-bold underline">
                Entrá para votar
              </Link>
            )}
          </Notice>
        </div>
      )}
      {t.liveResults && t.status === "in_progress" && (
        <div className="mb-4">
          <Notice tone="warn">Resultados en tiempo real: el conteo se ve mientras se vota.</Notice>
        </div>
      )}

      {podium && (
        <div className="card relative mb-8 overflow-hidden px-4 py-8">
          <Confetti />
          <div className="relative">
            <div className="display mb-6 text-center text-2xl text-trophy">¡Tenemos campeón!</div>
            <Podium {...podium} />
          </div>
        </div>
      )}

      <ViewSwitch list={list} poster={poster} />
    </div>
  );
}
