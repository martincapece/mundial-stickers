import { Check } from "lucide-react";
import Link from "next/link";
import { matchNumber } from "@/domain/bracket";
import { groupLetter } from "@/domain/groups";
import type { EntryView, MatchView } from "@/server/queries";
import { StatusPill, StickerImg, VoterNames } from "./ui";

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
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-surface-2">
        <StickerImg src={entry?.thumb} name={entry?.name ?? "A definir"} size={52} cut />
      </span>
      <div className="min-w-0 flex-1">
        <div className={`truncate text-[15px] leading-tight ${state === "win" ? "font-bold" : "font-medium"} ${entry ? "" : "text-faint"}`}>
          {entry?.name ?? "A definir"}
        </div>
        {voters && voters.length > 0 && (
          <div className="mt-1">
            <VoterNames voters={voters} />
          </div>
        )}
        {mine && (
          <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-accent">
            <Check className="h-3 w-3" /> Tu voto
          </div>
        )}
      </div>
      {count !== null && <div className={`score text-2xl ${state === "win" ? "text-ink" : "text-faint"}`}>{count}</div>}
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
      className={`overflow-hidden rounded-[22px] border bg-surface transition ${needsVote ? "border-accent ring-2 ring-accent/15" : "border-line"} ${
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
          <div className="flex items-center gap-2 px-3" aria-hidden>
            <span className="h-px flex-1 bg-line" />
            <span className="score text-[10px] text-faint">vs</span>
            <span className="h-px flex-1 bg-line" />
          </div>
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

/** Los que pasan directo (BYE), juntos y chiquitos: no son cruces, no hace falta una tarjeta para cada uno. */
export function ByeList({ matches, nextName }: { matches: MatchView[]; nextName?: string }) {
  const entries = matches.filter((m) => m.isBye).map((m) => m.a ?? m.b).filter((e): e is EntryView => e !== null);
  if (entries.length === 0) return null;
  return (
    <div className="rounded-[22px] border border-line bg-surface p-3">
      <div className="mb-2 px-1 text-xs text-muted">
        {entries.length === 1 ? "Pasa directo" : `Pasan directo (${entries.length})`}
        {nextName ? ` a ${nextName}` : ""}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {entries.map((e) => (
          <span key={e.id} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 py-0.5 pr-3 pl-0.5 text-xs font-medium">
            <StickerImg src={e.thumb} name={e.name} size={26} cut />
            {e.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Los cruces de una ronda: primero los de verdad y después, si hay, los que pasan directo. */
export function RoundMatches({ matches, roundName, nextName }: { matches: MatchView[]; roundName: string; nextName?: string }) {
  const real = matches.filter((m) => !m.isBye);
  return (
    <div className="space-y-3">
      {real.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {real.map((m) => (
            <MatchCard
              key={m.id}
              m={m}
              label={m.groupIndex !== null ? `Grupo ${groupLetter(m.groupIndex)}` : matches.length > 1 ? `Cruce ${matchNumber(m, matches)}` : roundName}
            />
          ))}
        </div>
      )}
      <ByeList matches={matches} nextName={nextName} />
    </div>
  );
}
