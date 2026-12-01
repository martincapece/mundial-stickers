/**
 * "Marcador": el cruce se lee como un partido. Nombres a los costados, resultado grande
 * en el medio ("? : ?" mientras está oculto) y una barra que muestra quién va ganando.
 */
export function Scoreboard({
  where,
  aName,
  bName,
  votesA,
  votesB,
  live,
  winner,
}: {
  where: string;
  aName: string;
  bName: string;
  votesA: number | null;
  votesB: number | null;
  /** Se está votando y el conteo es visible. */
  live: boolean;
  /** "a" o "b" si ya hay ganador visible. */
  winner: "a" | "b" | null;
}) {
  const hidden = votesA === null || votesB === null;
  const total = (votesA ?? 0) + (votesB ?? 0);
  const share = hidden || total === 0 ? 50 : Math.round(((votesA ?? 0) / total) * 100);
  return (
    <div className="rounded-3xl border border-line bg-surface px-4 py-4">
      <div className="flex items-center justify-center gap-2 text-sm text-muted">
        {where}
        {live && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/12 px-2 py-0.5 text-xs font-medium text-accent">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" /> En vivo
          </span>
        )}
      </div>
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <span className={`line-clamp-2 text-[15px] font-bold leading-tight ${winner === "b" ? "text-muted" : ""}`}>{aName}</span>
        <span className={`text-5xl font-extrabold tracking-tight tabular-nums ${hidden ? "text-faint" : ""}`}>
          {hidden ? "?" : votesA}
          <span className="px-1.5 text-faint">:</span>
          {hidden ? "?" : votesB}
        </span>
        <span className={`line-clamp-2 text-right text-[15px] font-bold leading-tight ${winner === "a" ? "text-muted" : ""}`}>{bName}</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        {!hidden && total > 0 && <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${share}%` }} />}
      </div>
    </div>
  );
}
