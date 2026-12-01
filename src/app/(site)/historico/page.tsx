import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader, StickerImg } from "@/components/ui";
import { cachedHistory } from "@/server/cached";

export const metadata: Metadata = { title: "Historia" };

const STATUS = { ready: "Por arrancar", in_progress: "En juego", finished: "Finalizado", cancelled: "Cancelado", draft: "" } as const;

export default async function HistoryPage() {
  const history = await cachedHistory();
  return (
    <div>
      <PageHeader kicker="Todas las ediciones" title="Historia del Mundial" />
      {history.length === 0 ? (
        <EmptyState emoji="📜" title="Todavía no hay ediciones" />
      ) : (
        <div className="space-y-4">
          {history.map(({ tournament: t, champion, runnerUp, entryCount }) => {
            const live = t.status === "in_progress" || t.status === "ready";
            const detail =
              t.kind === "historical_photo" ? "Foto del bracket" : t.kind === "played" && entryCount > 0 ? `${entryCount} stickers` : null;
            return (
              <Link key={t.id} href={`/mundial/${t.slug}`} className="figurita flex items-center gap-3 rounded-[22px] p-3.5 transition hover:brightness-105 sm:gap-4 sm:p-4">
                {/* En compu, el año grande a la izquierda. */}
                <div className="score hidden shrink-0 px-1 text-3xl text-faint sm:block">{t.year}</div>
                <div className="min-w-0 flex-1">
                  {/* En el celular, el año va arriba del nombre, chico, para que el nombre entre entero. */}
                  <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="score rounded-full bg-surface-2 px-2 py-1 text-[11px] text-muted sm:hidden">{t.year}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${live ? "bg-sun text-on-sun" : "bg-surface-2 text-muted"}`}
                    >
                      {STATUS[t.status]}
                    </span>
                    {detail && <span className="text-xs text-faint">{detail}</span>}
                  </div>
                  <div className="display line-clamp-2 text-base leading-snug sm:text-2xl">{t.name}</div>
                  {champion && (
                    <div className="mt-1.5 text-sm text-muted">
                      🥇 <span className="font-semibold text-ink">{champion.name}</span>
                      {runnerUp && <span className="hidden sm:inline"> · 🥈 {runnerUp.name}</span>}
                    </div>
                  )}
                </div>
                {champion && (
                  <span className="shrink-0 rotate-3 rounded-2xl bg-surface-2 p-1">
                    <StickerImg src={champion.thumb} name={champion.name} cut className="h-12 w-12 sm:h-[68px] sm:w-[68px]" />
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
