import "server-only";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db/client";
import { groupStage, type GroupConfig } from "@/domain/groups";
import {
  auditLog,
  entries,
  matches,
  people,
  rounds,
  stickerImages,
  stickers,
  tournaments,
  tournamentVoters,
  votes,
  type Tournament,
} from "@/db/schema";
import { roundStatus, type MatchStatus, type RoundStatus } from "@/domain/lifecycle";
import type { Viewer } from "@/lib/auth";

/*
 * Lecturas para la UI. Regla de oro: lo que el que mira no puede ver, no sale de acá.
 * - Ganador: sólo si el cruce está publicado (el admin lo ve desde que se decide).
 * - Conteo: sólo publicado; el admin desde que se cierra; con "tiempo real", todos y siempre.
 * - Quién votó a quién: sólo si la edición tiene "votos públicos", y sólo donde ya se ve el conteo.
 */

export type VoterChip = { id: number; name: string; color: string; emoji: string | null };

export type EntryView = {
  id: number;
  stickerId: number;
  name: string;
  thumb: string | null;
  full: string | null;
  png: string | null;
  finalPosition: number | null;
};

export type MatchView = {
  id: number;
  roundId: number;
  position: number;
  /** Fase de grupos: el grupo (0 = A); null en la eliminatoria. */
  groupIndex: number | null;
  status: MatchStatus;
  isBye: boolean;
  a: EntryView | null;
  b: EntryView | null;
  /** null = el que mira no puede ver el resultado. */
  votesA: number | null;
  votesB: number | null;
  winnerId: number | null;
  /** Quiénes votaron a cada lado (null = no visible: votos secretos o conteo todavía oculto). */
  votersA: VoterChip[] | null;
  votersB: VoterChip[] | null;
  /** Cuántos votaron (sin decir por quién). */
  votedCount: number;
  myVote: number | null;
  closedBy: "auto" | "admin" | null;
  resolution: "votes" | "admin" | "bye" | null;
};

export type RoundView = {
  id: number;
  number: number;
  name: string;
  /** group = fecha de la fase de grupos · knockout = ronda de la eliminatoria. */
  stage: "group" | "knockout";
  isThirdPlace: boolean;
  status: RoundStatus;
  matches: MatchView[];
};

export type GroupsView = ReturnType<typeof groupStage> & { config: GroupConfig };

export type TournamentView = {
  tournament: Tournament;
  rounds: RoundView[];
  /** Rondas regulares (sin el 3.er puesto), en orden: las fechas de grupos y después la eliminatoria. */
  mainRounds: RoundView[];
  /** Sólo la eliminatoria (sin el 3.er puesto): lo que dibuja el bracket. */
  knockoutRounds: RoundView[];
  /** Las fechas de la fase de grupos (vacío en una eliminatoria directa). */
  groupRounds: RoundView[];
  /** Tablas de la fase de grupos (sólo con resultados publicados); null si no tiene grupos. */
  groups: GroupsView | null;
  thirdPlace: RoundView | null;
  voterCount: number;
  isVoter: boolean;
  entries: EntryView[];
};

const entryCols = {
  id: entries.id,
  stickerId: entries.stickerId,
  name: entries.displayName,
  thumb: stickerImages.urlThumb,
  full: stickerImages.urlFull,
  png: stickerImages.urlPng,
  finalPosition: entries.finalPosition,
  slot: entries.slot,
  groupTiebreak: entries.groupTiebreak,
};

export async function getTournamentEntries(tournamentId: number) {
  return db
    .select(entryCols)
    .from(entries)
    .leftJoin(stickerImages, eq(stickerImages.id, entries.imageId))
    .where(eq(entries.tournamentId, tournamentId))
    .orderBy(asc(entries.displayName));
}

export const getTournamentBySlug = cache(async (slug: string) => {
  const [t] = await db.select().from(tournaments).where(eq(tournaments.slug, slug)).limit(1);
  return t ?? null;
});

export async function getTournamentById(id: number) {
  const [t] = await db.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
  return t ?? null;
}

/** Datos crudos de una edición que NO dependen de quién mira (se pueden cachear). */
export async function loadTournamentData(t: Tournament) {
  const [roundRows, matchRows, entryRows, voterRows] = await Promise.all([
    db.select().from(rounds).where(eq(rounds.tournamentId, t.id)).orderBy(asc(rounds.number), asc(rounds.isThirdPlace)),
    db.select().from(matches).where(eq(matches.tournamentId, t.id)).orderBy(asc(matches.position)),
    getTournamentEntries(t.id),
    db.select({ personId: tournamentVoters.personId }).from(tournamentVoters).where(eq(tournamentVoters.tournamentId, t.id)),
  ]);
  const matchIds = matchRows.map((m) => m.id);
  const [voteCounts, voterNames] = await Promise.all([
    matchIds.length
      ? db
          .select({ matchId: votes.matchId, entryId: votes.entryId, n: sql<number>`count(*)::int` })
          .from(votes)
          .where(inArray(votes.matchId, matchIds))
          .groupBy(votes.matchId, votes.entryId)
      : Promise.resolve([]),
    // Sólo se leen los nombres si la edición tiene votos públicos.
    t.showVoters && matchIds.length
      ? db
          .select({
            matchId: votes.matchId,
            entryId: votes.entryId,
            id: people.id,
            name: t.voterLabel === "username" ? sql<string>`coalesce('@' || ${people.username}, ${people.displayName})` : people.displayName,
            color: people.avatarColor,
            emoji: people.avatarEmoji,
          })
          .from(votes)
          .innerJoin(people, eq(people.id, votes.personId))
          .where(inArray(votes.matchId, matchIds))
          .orderBy(asc(people.displayName))
      : Promise.resolve([]),
  ]);
  return { roundRows, matchRows, entryRows, voterIds: voterRows.map((v) => v.personId), voteCounts, voterNames };
}

export type TournamentData = Awaited<ReturnType<typeof loadTournamentData>>;

/** Los votos de una persona en una edición (lo único personal de la vista). */
export async function loadMyVotes(tournamentId: number, personId: number) {
  return db
    .select({ matchId: votes.matchId, entryId: votes.entryId })
    .from(votes)
    .innerJoin(matches, eq(matches.id, votes.matchId))
    .where(and(eq(votes.personId, personId), eq(matches.tournamentId, tournamentId)));
}

/**
 * Arma la vista que ve cada uno, aplicando las reglas de visibilidad.
 * Los datos crudos pueden venir de la caché: el filtrado se hace siempre acá, por pedido.
 */
export function buildTournamentView(
  t: Tournament,
  data: TournamentData,
  viewer: Viewer | null,
  myVotes: { matchId: number; entryId: number }[],
): TournamentView {
  const { roundRows, matchRows, entryRows, voterIds, voteCounts, voterNames } = data;
  const entryById = new Map<number, EntryView>(entryRows.map((e) => [e.id, e]));
  const isAdmin = viewer?.isAdmin ?? false;

  const view = (m: (typeof matchRows)[number]): MatchView => {
    const counts = voteCounts.filter((v) => v.matchId === m.id);
    const live = (id: number | null) => counts.find((c) => c.entryId === id)?.n ?? 0;
    const votedCount = counts.reduce((s, c) => s + c.n, 0);
    const closed = m.status === "pending_decision" || m.status === "decided";
    let votesA: number | null = null;
    let votesB: number | null = null;
    if (!m.isBye) {
      if (m.status === "published" || (closed && (isAdmin || t.liveResults))) {
        votesA = m.votesA;
        votesB = m.votesB;
      } else if (m.status === "open" && t.liveResults) {
        votesA = live(m.entryAId);
        votesB = live(m.entryBId);
      }
    }
    const winnerVisible = m.status === "published" || (isAdmin && m.status === "decided");
    const namesVisible = t.showVoters && votesA !== null;
    const namesFor = (entryId: number | null): VoterChip[] =>
      voterNames
        .filter((v) => v.matchId === m.id && v.entryId === entryId)
        .map((v) => ({ id: v.id, name: v.name, color: v.color, emoji: v.emoji }));
    return {
      id: m.id,
      roundId: m.roundId,
      position: m.position,
      groupIndex: m.groupIndex,
      status: m.status,
      isBye: m.isBye,
      a: m.entryAId !== null ? (entryById.get(m.entryAId) ?? null) : null,
      b: m.entryBId !== null ? (entryById.get(m.entryBId) ?? null) : null,
      votesA,
      votesB,
      winnerId: winnerVisible ? m.winnerEntryId : null,
      votersA: namesVisible ? namesFor(m.entryAId) : null,
      votersB: namesVisible ? namesFor(m.entryBId) : null,
      votedCount: m.status === "open" ? votedCount : m.votesA !== null ? (m.votesA ?? 0) + (m.votesB ?? 0) : votedCount,
      myVote: myVotes.find((v) => v.matchId === m.id)?.entryId ?? null,
      closedBy: m.closedBy,
      resolution: winnerVisible ? m.resolution : null,
    };
  };

  const roundViews: RoundView[] = roundRows.map((r) => {
    const ms = matchRows.filter((m) => m.roundId === r.id).map(view);
    return {
      id: r.id,
      number: r.number,
      name: r.name,
      stage: r.stage,
      isThirdPlace: r.isThirdPlace,
      status: roundStatus(ms.map((m) => m.status)),
      matches: ms,
    };
  });

  return {
    tournament: t,
    rounds: roundViews,
    mainRounds: roundViews.filter((r) => !r.isThirdPlace),
    knockoutRounds: roundViews.filter((r) => !r.isThirdPlace && r.stage === "knockout"),
    groupRounds: roundViews.filter((r) => r.stage === "group"),
    groups:
      t.format === "groups" && t.groupCount && t.groupSize
        ? (() => {
            const config = { groupCount: t.groupCount, groupSize: t.groupSize, advance: t.groupAdvance ?? 0 };
            return { config, ...groupStage(config, entryRows, matchRows) };
          })()
        : null,
    thirdPlace: roundViews.find((r) => r.isThirdPlace) ?? null,
    voterCount: voterIds.length,
    isVoter: viewer ? voterIds.includes(viewer.id) : false,
    entries: entryRows,
  };
}

/** Vista sin caché (la usan los tests y el panel cuando hace falta el dato al instante). */
export async function getTournamentView(t: Tournament, viewer: Viewer | null): Promise<TournamentView> {
  const [data, myVotes] = await Promise.all([loadTournamentData(t), viewer ? loadMyVotes(t.id, viewer.id) : Promise.resolve([])]);
  return buildTournamentView(t, data, viewer, myVotes);
}

/** La edición que se muestra en la portada: la que está en curso, o la próxima, o la última jugada. */
export const getFeaturedTournament = cache(async () => {
  const [t] = await db
    .select()
    .from(tournaments)
    .where(
      and(
        inArray(tournaments.status, ["in_progress", "ready", "finished"]),
        // Una edición anterior a medio cargar no se muestra en la portada.
        sql`not (${tournaments.kind} = 'historical_detailed' and ${tournaments.status} <> 'finished')`,
      ),
    )
    .orderBy(
      sql`case ${tournaments.status} when 'in_progress' then 0 when 'ready' then 1 else 2 end`,
      desc(tournaments.year),
      desc(tournaments.id),
    )
    .limit(1);
  return t ?? null;
});

/** Admin: quiénes votaron cada cruce abierto (nunca por quién). */
export async function getParticipation(tournamentId: number, label: "name" | "username" = "name") {
  const voters = await db
    .select({
      id: people.id,
      name: label === "username" ? sql<string>`coalesce('@' || ${people.username}, ${people.displayName})` : people.displayName,
      color: people.avatarColor,
      emoji: people.avatarEmoji,
    })
    .from(tournamentVoters)
    .innerJoin(people, eq(people.id, tournamentVoters.personId))
    .where(eq(tournamentVoters.tournamentId, tournamentId))
    .orderBy(asc(people.displayName));
  const rows = await db
    .select({ matchId: votes.matchId, personId: votes.personId })
    .from(votes)
    .innerJoin(matches, eq(matches.id, votes.matchId))
    .where(and(eq(matches.tournamentId, tournamentId), eq(matches.status, "open")));
  const byMatch = new Map<number, Set<number>>();
  for (const r of rows) {
    if (!byMatch.has(r.matchId)) byMatch.set(r.matchId, new Set());
    byMatch.get(r.matchId)!.add(r.personId);
  }
  return { voters, byMatch };
}

export type PodiumSticker = { id: number; name: string; thumb: string | null; full: string | null } | null;

async function stickerCards(ids: (number | null)[]) {
  const valid = [...new Set(ids.filter((x): x is number => x !== null))];
  if (!valid.length) return new Map<number, NonNullable<PodiumSticker>>();
  const rows = await db
    .select({ id: stickers.id, name: stickers.name, thumb: stickerImages.urlThumb, full: stickerImages.urlFull })
    .from(stickers)
    .leftJoin(stickerImages, eq(stickerImages.id, stickers.currentImageId))
    .where(inArray(stickers.id, valid));
  return new Map(rows.map((r) => [r.id, r]));
}

export async function getPodium(t: Tournament) {
  const cards = await stickerCards([t.championStickerId, t.runnerUpStickerId, t.thirdStickerId]);
  const pick = (id: number | null) => (id ? (cards.get(id) ?? null) : null);
  return { champion: pick(t.championStickerId), runnerUp: pick(t.runnerUpStickerId), third: pick(t.thirdStickerId) };
}

export type HistoryItem = {
  tournament: Tournament;
  champion: PodiumSticker;
  runnerUp: PodiumSticker;
  third: PodiumSticker;
  entryCount: number;
};

/** Ediciones visibles en el histórico (todo menos borradores), de la más nueva a la más vieja. */
export async function getHistory(): Promise<HistoryItem[]> {
  const list = await db
    .select()
    .from(tournaments)
    .where(
      and(
        ne(tournaments.status, "draft"),
        sql`not (${tournaments.kind} = 'historical_detailed' and ${tournaments.status} <> 'finished')`,
      ),
    )
    .orderBy(desc(tournaments.year), desc(tournaments.id));
  const cards = await stickerCards(list.flatMap((t) => [t.championStickerId, t.runnerUpStickerId, t.thirdStickerId]));
  const counts = list.length
    ? await db
        .select({ tournamentId: entries.tournamentId, n: sql<number>`count(*)::int` })
        .from(entries)
        .where(
          inArray(
            entries.tournamentId,
            list.map((t) => t.id),
          ),
        )
        .groupBy(entries.tournamentId)
    : [];
  return list.map((t) => ({
    tournament: t,
    champion: t.championStickerId ? (cards.get(t.championStickerId) ?? null) : null,
    runnerUp: t.runnerUpStickerId ? (cards.get(t.runnerUpStickerId) ?? null) : null,
    third: t.thirdStickerId ? (cards.get(t.thirdStickerId) ?? null) : null,
    entryCount: counts.find((c) => c.tournamentId === t.id)?.n ?? 0,
  }));
}

export type StickerStats = {
  id: number;
  name: string;
  thumb: string | null;
  titles: number;
  finals: number;
  played: number;
  wins: number;
  editions: number;
};

/** Estadísticas históricas por sticker (de las ediciones jugadas en la app). */
export async function getStickerStats(): Promise<StickerStats[]> {
  const published = await db
    .select({
      a: matches.entryAId,
      b: matches.entryBId,
      winner: matches.winnerEntryId,
    })
    .from(matches)
    .where(and(eq(matches.status, "published"), eq(matches.isBye, false)));
  const entryRows = await db.select({ id: entries.id, stickerId: entries.stickerId }).from(entries);
  const stickerOfEntry = new Map(entryRows.map((e) => [e.id, e.stickerId]));
  const stats = new Map<number, { played: number; wins: number; editions: Set<number> }>();
  const get = (sid: number) => {
    if (!stats.has(sid)) stats.set(sid, { played: 0, wins: 0, editions: new Set() });
    return stats.get(sid)!;
  };
  for (const m of published) {
    for (const e of [m.a, m.b]) {
      if (e === null) continue;
      const sid = stickerOfEntry.get(e);
      if (sid === undefined) continue;
      const s = get(sid);
      s.played++;
      if (m.winner === e) s.wins++;
    }
  }
  const allEntries = await db.select({ stickerId: entries.stickerId, tournamentId: entries.tournamentId }).from(entries);
  for (const e of allEntries) get(e.stickerId).editions.add(e.tournamentId);

  const finished = await db
    .select({ champion: tournaments.championStickerId, runnerUp: tournaments.runnerUpStickerId, id: tournaments.id })
    .from(tournaments)
    .where(eq(tournaments.status, "finished"));
  const titles = new Map<number, number>();
  const finals = new Map<number, number>();
  for (const t of finished) {
    if (t.champion) {
      titles.set(t.champion, (titles.get(t.champion) ?? 0) + 1);
      finals.set(t.champion, (finals.get(t.champion) ?? 0) + 1);
      get(t.champion).editions.add(t.id);
    }
    if (t.runnerUp) {
      finals.set(t.runnerUp, (finals.get(t.runnerUp) ?? 0) + 1);
      get(t.runnerUp).editions.add(t.id);
    }
  }
  const cards = await stickerCards([...stats.keys()]);
  return [...stats.entries()]
    .map(([id, s]) => ({
      id,
      name: cards.get(id)?.name ?? "?",
      thumb: cards.get(id)?.thumb ?? null,
      titles: titles.get(id) ?? 0,
      finals: finals.get(id) ?? 0,
      played: s.played,
      wins: s.wins,
      editions: s.editions.size,
    }))
    .filter((s) => s.played > 0 || s.finals > 0);
}

export async function getAuditLog(limit = 200) {
  return db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      entityType: auditLog.entityType,
      entityId: auditLog.entityId,
      reason: auditLog.reason,
      before: auditLog.before,
      after: auditLog.after,
      createdAt: auditLog.createdAt,
      actor: people.displayName,
      tournament: tournaments.name,
    })
    .from(auditLog)
    .leftJoin(people, eq(people.id, auditLog.actorId))
    .leftJoin(tournaments, eq(tournaments.id, auditLog.tournamentId))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(limit);
}

export async function listTournaments() {
  return db.select().from(tournaments).orderBy(desc(tournaments.year), desc(tournaments.id));
}

export async function stickerOptions() {
  return db
    .select({ id: stickers.id, name: stickers.name, thumb: stickerImages.urlThumb })
    .from(stickers)
    .leftJoin(stickerImages, eq(stickerImages.id, stickers.currentImageId))
    .orderBy(asc(stickers.name));
}
