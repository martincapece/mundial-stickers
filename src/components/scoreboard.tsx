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
    <div className="rounded-[28px] border border-line bg-surface px-4 py-4">
      <div className="flex items-center justify-center gap-2 text-sm text-muted">
        {where}
        {live && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sun px-2 py-0.5 text-xs font-medium text-on-sun">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" /> En vivo
          </span>
        )}
      </div>
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <span className={`display line-clamp-2 text-[13px] leading-tight sm:text-[15px] ${winner === "b" ? "text-muted" : ""}`}>{aName}</span>
        <span className={`score text-5xl ${hidden ? "text-faint" : ""}`}>
          {hidden ? "?" : votesA}
          <span className="px-1.5 text-faint">:</span>
          {hidden ? "?" : votesB}
        </span>
        <span className={`display line-clamp-2 text-right text-[13px] leading-tight sm:text-[15px] ${winner === "a" ? "text-muted" : ""}`}>{bName}</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        {!hidden && total > 0 && <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${share}%` }} />}
      </div>
    </div>
  );
}
