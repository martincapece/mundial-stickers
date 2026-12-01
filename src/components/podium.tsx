import type { PodiumSticker } from "@/server/queries";
import { StickerImg } from "./ui";

export function Podium({ champion, runnerUp, third }: { champion: PodiumSticker; runnerUp: PodiumSticker; third: PodiumSticker }) {
  const spot = (s: PodiumSticker, place: 1 | 2 | 3) => {
    if (!s) return null;
    const size = place === 1 ? 132 : 92;
    const medal = place === 1 ? "🥇" : place === 2 ? "🥈" : "🥉";
    const label = place === 1 ? "Campeón" : place === 2 ? "Subcampeón" : "Tercer puesto";
    return (
      <div className={`flex flex-col items-center text-center ${place === 1 ? "order-2" : place === 2 ? "order-1 mt-8" : "order-3 mt-12"}`}>
        <div className={`rounded-[26px] bg-surface-2 p-2 ${place === 1 ? "ring-[3px] ring-trophy" : ""} ${place === 2 ? "-rotate-3" : place === 3 ? "rotate-3" : ""}`}>
          <StickerImg src={s.full ?? s.thumb} name={s.name} size={size} cut />
        </div>
        <div className="mt-2 text-2xl">{medal}</div>
        <div className={`display max-w-[9rem] text-[15px] leading-tight sm:text-lg ${place === 1 ? "text-trophy" : ""}`}>{s.name}</div>
        <div className="mt-0.5 text-xs font-medium text-faint">{label}</div>
      </div>
    );
  };
  return (
    <div className="flex items-start justify-center gap-4 sm:gap-8">
      {spot(runnerUp, 2)}
      {spot(champion, 1)}
      {spot(third, 3)}
    </div>
  );
}

export function Confetti() {
  const colors = ["#f5b301", "#ffd65a", "#22c55e", "#38bdf8", "#f3f4f7", "#ef4444"];
  return (
    <div className="confetti pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            background: colors[i % colors.length],
            animationDelay: `${(i % 9) * 0.35}s`,
            animationDuration: `${2.6 + (i % 5) * 0.4}s`,
          }}
        />
      ))}
    </div>
  );
}
