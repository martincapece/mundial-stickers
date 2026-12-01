import "server-only";
import { and, eq, notExists } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db/client";
import { matches, tournamentVoters, votes } from "@/db/schema";
import type { Viewer } from "@/lib/auth";

/** Cantidad de cruces abiertos que la persona todavía no votó (para el contador de la navegación). */
export const pendingVotesCount = cache(async (viewer: Viewer | null, tournamentId: number | null) => {
  if (!viewer || !tournamentId) return 0;
  const rows = await db
    .select({ id: matches.id })
    .from(matches)
    .innerJoin(
      tournamentVoters,
      and(eq(tournamentVoters.tournamentId, matches.tournamentId), eq(tournamentVoters.personId, viewer.id)),
    )
    .where(
      and(
        eq(matches.tournamentId, tournamentId),
        eq(matches.status, "open"),
        notExists(
          db
            .select({ x: votes.matchId })
            .from(votes)
            .where(and(eq(votes.matchId, matches.id), eq(votes.personId, viewer.id))),
        ),
      ),
    );
  return rows.length;
});
