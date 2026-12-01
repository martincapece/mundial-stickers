import "server-only";
import { createHash } from "node:crypto";
import type { TournamentView } from "./queries";

/**
 * Huella de lo que ve el público de una edición. Si no cambia, las pantallas abiertas
 * no se recargan. Se calcula sobre la vista pública (sin sesión), así nunca depende
 * de datos ocultos: conteos u orden de votos que todavía no se pueden ver.
 */
export function liveVersion(view: TournamentView): string {
  const t = view.tournament;
  const parts: (string | number | boolean)[] = [t.status, t.liveBracket, t.liveResults, t.showVoters, t.thirdPlace];
  for (const r of view.rounds) {
    parts.push(`r${r.id}:${r.status}`);
    for (const m of r.matches) {
      parts.push(
        [
          m.id,
          m.status,
          m.a?.id ?? 0,
          m.b?.id ?? 0,
          m.winnerId ?? 0,
          m.votesA ?? "-",
          m.votesB ?? "-",
          m.votedCount,
          m.votersA?.map((v) => v.id).join(",") ?? "-",
          m.votersB?.map((v) => v.id).join(",") ?? "-",
        ].join(":"),
      );
    }
  }
  return createHash("sha1").update(parts.join("|")).digest("hex").slice(0, 16);
}

/** El modo en vivo sólo tiene sentido mientras la edición se juega. */
export function isLive(view: TournamentView) {
  const t = view.tournament;
  return t.liveBracket && (t.status === "ready" || t.status === "in_progress");
}
