import { Check } from "lucide-react";
import Link from "next/link";
import type { EntryView, MatchView } from "@/server/queries";
import { AvatarStack, StatusPill, StickerImg } from "./ui";

type Chip = { id: number; name: string; color: string; emoji: string | null };

function Side({
  entry,
  count,
  state,
  mine,
  voters,
}: {
  entry: EntryView | null;
  count: number | null;
  state: "win" | "lose" | "none";
  mine: boolean;
  voters?: Chip[] | null;
}) {
  return (
    <div className={`flex items-center gap-3 px-3 py-2 ${state === "lose" ? "opacity-45" : ""}`}>
      <StickerImg src={entry?.thumb} name={entry?.name ?? "A definir"} size={52} className="checker" />
      <div className="min-w-0 flex-1">
        <div className={`truncate text-[15px] font-bold leading-tight ${state === "win" ? "text-gold" : entry ? "" : "text-faint"}`}>
          {entry?.name ?? "A definir"}
        </div>
        {voters && voters.length > 0 && (
          <div className="mt-1">
            <AvatarStack voters={voters} />
          </div>
        )}
        {mine && (
          <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold uppercase text-sky">
            <Check className="h-3 w-3" /> Tu voto
          </div>
        )}
      </div>
      {count !== null && <div className={`display text-2xl tabular-nums ${state === "win" ? "text-gold" : "text-muted"}`}>{count}</div>}
      {state === "win" && <span className="text-lg">🏆</span>}
    </div>
  );
}

export function MatchCard({ m, label, adminView = false, href }: { m: MatchView; label?: string; adminView?: boolean; href?: string }) {
  const decided = m.winnerId !== null;
  const stateOf = (e: EntryView | null) => (!decided || !e ? "none" : e.id === m.winnerId ? "win" : "lose");
  const clickable = !m.isBye && (m.a || m.b);
  const body = (
    <div
      className={`figurita overflow-hidden rounded-2xl transition ${
        m.status === "open" ? "ring-1 ring-pitch/50" : ""
      } ${clickable ? "hover:brightness-110 active:scale-[0.99]" : ""}`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line/60 px-3 py-1.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-faint">{label ?? `Cruce ${m.position + 1}`}</span>
        <div className="flex items-center gap-2">
          {m.status === "open" && <span className="text-[11px] font-semibold text-muted">{m.votedCount} votaron</span>}
          {m.status === "open" && !adminView && m.myVote === null ? (
            <span className="rounded-full bg-pitch px-2 py-0.5 text-[11px] font-black uppercase text-black">¡Votá!</span>
          ) : (
            <StatusPill status={m.status} isBye={m.isBye} adminView={adminView} />
          )}
        </div>
      </div>
      {m.isBye ? (
        <Side entry={m.a ?? m.b} count={null} state="win" mine={false} />
      ) : (
        <>
          <Side entry={m.a} count={m.votesA} state={stateOf(m.a)} mine={m.myVote !== null && m.myVote === m.a?.id} voters={m.votersA} />
          <div className="mx-3 flex items-center gap-2 text-[10px] font-black tracking-widest text-faint">
            <span className="h-px flex-1 bg-line/70" />
            VS
            <span className="h-px flex-1 bg-line/70" />
          </div>
          <Side entry={m.b} count={m.votesB} state={stateOf(m.b)} mine={m.myVote !== null && m.myVote === m.b?.id} voters={m.votersB} />
        </>
      )}
    </div>
  );
  if (!clickable) return body;
  return (
    <Link href={href ?? `/cruce/${m.id}`} className="block">
      {body}
    </Link>
  );
}
