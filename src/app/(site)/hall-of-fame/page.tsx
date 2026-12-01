import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader, StickerImg } from "@/components/ui";
import { cachedHistory, cachedStickerStats } from "@/server/cached";

export const metadata: Metadata = { title: "Hall of Fame" };

export default async function HallOfFamePage() {
  const [history, stats] = await Promise.all([cachedHistory(), cachedStickerStats()]);
  const champions = history.filter((h) => h.tournament.status === "finished" && h.champion);
  const ranking = stats
    .filter((s) => s.played > 0)
    .sort((a, b) => b.titles - a.titles || b.wins - a.wins || b.wins / b.played - a.wins / a.played)
    .slice(0, 15);

  return (
    <div>
      <PageHeader kicker="Los más grandes" title="Hall of Fame" />
      {champions.length === 0 ? (
        <EmptyState emoji="👑" title="Todavía no hay campeones" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {champions.map(({ tournament: t, champion, runnerUp, third }) => (
            <Link key={t.id} href={`/mundial/${t.slug}`} className="figurita figurita-gold flex flex-col items-center rounded-3xl p-5 text-center">
              <div className="text-xs font-bold uppercase tracking-[0.3em] text-muted">{t.name}</div>
              <div className="display text-5xl text-gold">{t.year}</div>
              <StickerImg src={champion!.full ?? champion!.thumb} name={champion!.name} size={150} className="checker mt-3" rounded="rounded-2xl" />
              <div className="mt-3 text-2xl">🏆</div>
              <div className="display text-3xl">{champion!.name}</div>
              <div className="mt-2 text-xs font-semibold uppercase tracking-wider text-faint">Campeón</div>
              {(runnerUp || third) && (
                <div className="mt-3 space-y-0.5 text-sm text-muted">
                  {runnerUp && <div>🥈 {runnerUp.name}</div>}
                  {third && <div>🥉 {third.name}</div>}
                </div>
              )}
            </Link>
          ))}
        </div>
      )}

      {ranking.length > 0 && (
        <section className="mt-10">
          <h2 className="display mb-3 text-2xl">Ranking histórico</h2>
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-[11px] uppercase tracking-wider text-faint">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Sticker</th>
                  <th className="px-2 py-2 text-center">🏆</th>
                  <th className="px-2 py-2 text-center">Finales</th>
                  <th className="px-2 py-2 text-center">G-P</th>
                  <th className="hidden px-2 py-2 text-center sm:table-cell">%</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((s, i) => (
                  <tr key={s.id} className="border-b border-line/50 last:border-0">
                    <td className="px-3 py-2 font-bold text-faint">{i + 1}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <StickerImg src={s.thumb} name={s.name} size={32} className="checker" rounded="rounded-lg" />
                        <span className="truncate font-semibold">{s.name}</span>
                      </div>
                    </td>
                    <td className="px-2 py-2 text-center font-bold text-gold">{s.titles || ""}</td>
                    <td className="px-2 py-2 text-center">{s.finals || ""}</td>
                    <td className="px-2 py-2 text-center tabular-nums">
                      {s.wins}-{s.played - s.wins}
                    </td>
                    <td className="hidden px-2 py-2 text-center tabular-nums sm:table-cell">{Math.round((s.wins / s.played) * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-faint">Victorias y derrotas de las ediciones jugadas en la app (sin contar los BYE).</p>
        </section>
      )}
    </div>
  );
}
