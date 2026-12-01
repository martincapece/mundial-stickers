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
          {history.map(({ tournament: t, champion, runnerUp, entryCount }) => (
            <Link key={t.id} href={`/mundial/${t.slug}`} className="figurita flex items-center gap-4 rounded-2xl p-4 transition hover:brightness-110">
              <div className="display w-16 shrink-0 text-center text-3xl text-muted sm:w-20 sm:text-4xl">{t.year}</div>
              <div className="min-w-0 flex-1">
                <div className="display truncate text-2xl">{t.name}</div>
                <div className="mt-1 text-xs font-semibold text-faint">
                  {STATUS[t.status]}
                  {t.kind === "played" && entryCount > 0 && ` · ${entryCount} stickers`}
                  {t.kind === "historical_photo" && " · Foto del bracket"}
                </div>
                {champion && (
                  <div className="mt-2 text-sm text-muted">
                    🥇 <span className="font-bold text-ink">{champion.name}</span>
                    {runnerUp && <span className="hidden sm:inline"> · 🥈 {runnerUp.name}</span>}
                  </div>
                )}
              </div>
              {champion && (
                <span className="rotate-3 rounded-2xl bg-surface-2 p-1">
                  <StickerImg src={champion.thumb} name={champion.name} size={68} cut />
                </span>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
