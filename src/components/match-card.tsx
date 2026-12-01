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
    <div className={`flex items-center gap-3 px-3 py-2 ${state === "lose" ? "opacity-50" : ""}`}>
      <StickerImg src={entry?.thumb} name={entry?.name ?? "A definir"} size={52} className="checker" />
      <div className="min-w-0 flex-1">
        <div className={`truncate text-[15px] leading-tight ${state === "win" ? "font-bold" : "font-medium"} ${entry ? "" : "text-faint"}`}>
          {entry?.name ?? "A definir"}
        </div>
        {voters && voters.length > 0 && (
          <div className="mt-1">
            <AvatarStack voters={voters} />
          </div>
        )}
        {mine && (
          <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-accent">
            <Check className="h-3 w-3" /> Tu voto
          </div>
        )}
      </div>
      {count !== null && <div className={`text-xl font-bold tabular-nums ${state === "win" ? "text-ink" : "text-muted"}`}>{count}</div>}
      {state === "win" && (
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-on-accent" aria-label="Pasa de ronda">
          <Check className="h-3.5 w-3.5" />
        </span>
      )}
    </div>
  );
}

export function MatchCard({ m, label, adminView = false, href }: { m: MatchView; label?: string; adminView?: boolean; href?: string }) {
  const decided = m.winnerId !== null;
  const stateOf = (e: EntryView | null) => (!decided || !e ? "none" : e.id === m.winnerId ? "win" : "lose");
  const clickable = !m.isBye && (m.a || m.b);
  const needsVote = m.status === "open" && !adminView && m.myVote === null;
  const body = (
    <div
      className={`overflow-hidden rounded-2xl border bg-surface transition ${needsVote ? "border-accent/60" : "border-line"} ${
        clickable ? "hover:border-faint/50 active:scale-[0.99]" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1">
        <span className="text-xs text-muted">{label ?? `Cruce ${m.position + 1}`}</span>
        <div className="flex items-center gap-2">
          {m.status === "open" && <span className="text-xs text-muted">{m.votedCount} votaron</span>}
          {needsVote ? (
            <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-on-accent">Votá</span>
          ) : (
            <StatusPill status={m.status} isBye={m.isBye} adminView={adminView} />
          )}
        </div>
      </div>
      {m.isBye ? (
        <Side entry={m.a ?? m.b} count={null} state="win" mine={false} />
      ) : (
        <div className="pb-1">
          <Side entry={m.a} count={m.votesA} state={stateOf(m.a)} mine={m.myVote !== null && m.myVote === m.a?.id} voters={m.votersA} />
          <div className="mx-3 h-px bg-line" />
          <Side entry={m.b} count={m.votesB} state={stateOf(m.b)} mine={m.myVote !== null && m.myVote === m.b?.id} voters={m.votersB} />
        </div>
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
