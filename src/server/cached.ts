import "server-only";
import { and, eq, notExists } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@/db/client";
import { matches, people, tournamentVoters, votes, type Tournament } from "@/db/schema";
import type { Viewer } from "@/lib/auth";
import {
  buildTournamentView,
  getFeaturedTournament,
  getHistory,
  getPodium,
  getStickerStats,
  getTournamentById,
  getTournamentBySlug,
  loadMyVotes,
  loadTournamentData,
  type TournamentView,
} from "./queries";

/*
 * Caché de lecturas (Data Cache de Next, compartida entre pedidos y servidores).
 *
 * - Todo lo del torneo lleva la etiqueta DATA y lo de las personas, PEOPLE.
 * - Cada Server Action que cambia algo llama a `invalidateAll()` (con `updateTag`),
 *   así el siguiente pedido ya lee datos frescos: nadie ve resultados viejos.
 * - Acá sólo se guardan datos crudos. Las reglas de visibilidad (qué ve el admin,
 *   qué ve un votante, conteos ocultos) se aplican en cada pedido, fuera de la caché.
 * - `revalidate` es una red de seguridad por si algún cambio no pasara por una acción.
 */
/*
 * La Data Cache de Vercel sobrevive entre deploys y la comparten todos los entornos
 * (producción y versiones de prueba), cada uno con su propia base. Por eso las claves y
 * etiquetas llevan el id del deploy: cada versión arranca con su caché y nunca lee
 * datos de otra base, ni datos viejos de antes de un seed.
 */
const SCOPE = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_URL || "local";
export const DATA_TAG = `datos:${SCOPE}`;
export const PEOPLE_TAG = `personas:${SCOPE}`;
const SAFETY_SECONDS = 600;

/** La caché guarda JSON: las fechas vuelven como texto. Las campos `...At` se convierten de nuevo a Date. */
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
function revive<T>(value: T): T {
  if (Array.isArray(value)) return value.map(revive) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = k.endsWith("At") && typeof v === "string" && ISO.test(v) ? new Date(v) : revive(v);
    }
    return out as T;
  }
  return value;
}

function cached<A extends unknown[], R>(fn: (...args: A) => Promise<R>, key: string, tags: string[]) {
  const c = unstable_cache(fn, [SCOPE, key], { tags, revalidate: SAFETY_SECONDS });
  return async (...args: A): Promise<R> => revive(await c(...args));
}

/* ───────────── Torneo ───────────── */

export const cachedFeaturedTournament = cached(() => getFeaturedTournament(), "featured-tournament", [DATA_TAG]);
export const cachedTournamentBySlug = cached((slug: string) => getTournamentBySlug(slug), "tournament-by-slug", [DATA_TAG]);
export const cachedTournamentById = cached((id: number) => getTournamentById(id), "tournament-by-id", [DATA_TAG]);
export const cachedHistory = cached(() => getHistory(), "history", [DATA_TAG]);
export const cachedStickerStats = cached(() => getStickerStats(), "sticker-stats", [DATA_TAG]);

export const cachedPodium = cached(
  async (tournamentId: number) => {
    const t = await getTournamentById(tournamentId);
    return t ? getPodium(t) : { champion: null, runnerUp: null, third: null };
  },
  "podium",
  [DATA_TAG],
);

const cachedTournamentData = cached(
  async (tournamentId: number) => {
    const t = await getTournamentById(tournamentId);
    return t ? loadTournamentData(t) : null;
  },
  "tournament-data",
  [DATA_TAG, PEOPLE_TAG],
);

const cachedMyVotes = cached((tournamentId: number, personId: number) => loadMyVotes(tournamentId, personId), "my-votes", [DATA_TAG]);

/** A qué edición pertenece un cruce (no cambia nunca). */
export const cachedMatchTournamentId = cached(
  async (matchId: number) => {
    const [m] = await db.select({ tournamentId: matches.tournamentId }).from(matches).where(eq(matches.id, matchId)).limit(1);
    return m?.tournamentId ?? null;
  },
  "match-tournament",
  [DATA_TAG],
);

/** La vista de la edición para quien mira: datos de la caché + reglas de visibilidad aplicadas en el momento. */
export async function cachedTournamentView(t: Tournament, viewer: Viewer | null): Promise<TournamentView> {
  const [data, myVotes] = await Promise.all([
    cachedTournamentData(t.id),
    viewer ? cachedMyVotes(t.id, viewer.id) : Promise.resolve([]),
  ]);
  if (!data) throw new Error("No existe la edición");
  return buildTournamentView(t, data, viewer, myVotes);
}

/** Cruces abiertos que la persona todavía no votó (para el contador del menú). */
export const cachedPendingCount = cached(
  async (personId: number, tournamentId: number) => {
    const rows = await db
      .select({ id: matches.id })
      .from(matches)
      .innerJoin(
        tournamentVoters,
        and(eq(tournamentVoters.tournamentId, matches.tournamentId), eq(tournamentVoters.personId, personId)),
      )
      .where(
        and(
          eq(matches.tournamentId, tournamentId),
          eq(matches.status, "open"),
          notExists(
            db
              .select({ x: votes.matchId })
              .from(votes)
              .where(and(eq(votes.matchId, matches.id), eq(votes.personId, personId))),
          ),
        ),
      );
    return rows.length;
  },
  "pending-count",
  [DATA_TAG],
);

/* ───────────── Personas ───────────── */

/** Lo justo para validar la sesión (sin contraseñas ni tokens). */
export const cachedSessionPerson = cached(
  async (id: number) => {
    const [p] = await db
      .select({
        id: people.id,
        username: people.username,
        displayName: people.displayName,
        avatarColor: people.avatarColor,
        avatarEmoji: people.avatarEmoji,
        role: people.role,
        active: people.active,
        sessionVersion: people.sessionVersion,
      })
      .from(people)
      .where(eq(people.id, id))
      .limit(1);
    return p ?? null;
  },
  "session-person",
  [PEOPLE_TAG],
);
