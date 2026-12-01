import "server-only";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { db, type DB } from "@/db/client";
import { entries, matches, rounds, tournaments, tournamentVoters, votes, type Match, type Round } from "@/db/schema";
import { THIRD_PLACE_NAME } from "@/domain/bracket";
import { planResultChange, type CascadePlan } from "@/domain/cascade";
import { canLaunch, canPublish, type MatchStatus } from "@/domain/lifecycle";
import { computeStandings } from "@/domain/standings";
import { outcomeOf, shouldAutoClose } from "@/domain/tally";
import { AppError } from "@/lib/errors";
import { audit } from "./audit";
import { advanceWinner, loadTournament } from "./tournaments";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

async function voterCount(tx: Tx, tournamentId: number) {
  const [{ n }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(tournamentVoters)
    .where(eq(tournamentVoters.tournamentId, tournamentId));
  return n;
}

async function countVotes(tx: Tx, m: Match) {
  const rows = await tx
    .select({ entryId: votes.entryId, n: sql<number>`count(*)::int` })
    .from(votes)
    .where(eq(votes.matchId, m.id))
    .groupBy(votes.entryId);
  const get = (id: number | null) => rows.find((r) => r.entryId === id)?.n ?? 0;
  return { a: get(m.entryAId), b: get(m.entryBId) };
}

async function loadRound(tx: Tx, roundId: number) {
  const [r] = await tx.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
  if (!r) throw new AppError("NOT_FOUND", "No existe esa ronda.");
  return r;
}

async function roundMatches(tx: Tx, roundId: number, lock = false) {
  const q = tx.select().from(matches).where(eq(matches.roundId, roundId)).orderBy(asc(matches.position));
  return lock ? q.for("update") : q;
}

async function finalRoundNumber(tx: Tx, tournamentId: number) {
  const [{ n }] = await tx
    .select({ n: sql<number>`max(${rounds.number})::int` })
    .from(rounds)
    .where(and(eq(rounds.tournamentId, tournamentId), eq(rounds.isThirdPlace, false)));
  return n;
}

/** La ronda que tiene que estar publicada antes de lanzar ésta (para el 3.er puesto: las semis). */
async function previousRound(tx: Tx, r: Round): Promise<Round | null> {
  const number = r.isThirdPlace ? r.number - 1 : r.number - 1;
  if (number < 1) return null;
  const [prev] = await tx
    .select()
    .from(rounds)
    .where(and(eq(rounds.tournamentId, r.tournamentId), eq(rounds.number, number), eq(rounds.isThirdPlace, false)))
    .limit(1);
  return prev ?? null;
}

/** Cierra un cruce abierto: congela el conteo y decide si hay ganador automático o queda en espera. */
async function closeMatch(tx: Tx, m: Match, voters: number, by: "auto" | "admin") {
  const { a, b } = await countVotes(tx, m);
  const outcome = outcomeOf(a, b, voters);
  const now = new Date();
  if (outcome.kind === "winner") {
    await tx
      .update(matches)
      .set({
        status: "decided",
        votesA: a,
        votesB: b,
        closedBy: by,
        closedAt: now,
        decidedAt: now,
        winnerEntryId: outcome.side === "a" ? m.entryAId : m.entryBId,
        resolution: "votes",
      })
      .where(eq(matches.id, m.id));
  } else {
    await tx
      .update(matches)
      .set({ status: "pending_decision", votesA: a, votesB: b, closedBy: by, closedAt: now, winnerEntryId: null, resolution: null })
      .where(eq(matches.id, m.id));
  }
}

export async function launchRound(actorId: number, roundId: number) {
  await db.transaction(async (tx) => {
    const r = await loadRound(tx, roundId);
    const t = await loadTournament(tx, r.tournamentId, true);
    if (t.status !== "ready" && t.status !== "in_progress") throw new AppError("NOT_PLAYABLE", "La edición no está en juego.");
    if (t.kind !== "played") throw new AppError("HISTORICAL", "En una edición anterior los resultados se cargan a mano, sin votación.");
    if (t.status === "ready") {
      const [other] = await tx
        .select({ name: tournaments.name })
        .from(tournaments)
        .where(and(eq(tournaments.status, "in_progress"), ne(tournaments.id, t.id)))
        .limit(1);
      if (other) throw new AppError("ANOTHER_IN_PROGRESS", `Ya hay otra edición en curso (${other.name}).`);
    }
    const list = await roundMatches(tx, roundId, true);
    const prev = await previousRound(tx, r);
    const prevStatuses = prev ? (await roundMatches(tx, prev.id)).map((m) => m.status) : null;
    const check = canLaunch(
      list.map((m) => m.status),
      prevStatuses,
    );
    if (!check.ok) throw new AppError("CANNOT_LAUNCH", check.reason);
    const now = new Date();
    await tx
      .update(matches)
      .set({ status: "open", openedAt: now })
      .where(and(eq(matches.roundId, roundId), eq(matches.status, "ready")));
    await tx.update(rounds).set({ openedAt: now, closedAt: null, publishedAt: null }).where(eq(rounds.id, roundId));
    if (t.status === "ready") await tx.update(tournaments).set({ status: "in_progress", startedAt: now }).where(eq(tournaments.id, t.id));
    await audit(tx, { actorId, action: "round.launch", entityType: "round", entityId: roundId, tournamentId: t.id, after: { name: r.name } });
  });
}

export async function closeRound(actorId: number, roundId: number) {
  await db.transaction(async (tx) => {
    const r = await loadRound(tx, roundId);
    await loadTournament(tx, r.tournamentId, true);
    const list = (await roundMatches(tx, roundId, true)).filter((m) => m.status === "open");
    if (!list.length) throw new AppError("NOTHING_OPEN", "No hay cruces abiertos en esta ronda.");
    const voters = await voterCount(tx, r.tournamentId);
    for (const m of list) await closeMatch(tx, m, voters, "admin");
    await tx.update(rounds).set({ closedAt: new Date() }).where(eq(rounds.id, roundId));
    await audit(tx, { actorId, action: "round.close", entityType: "round", entityId: roundId, tournamentId: r.tournamentId });
  });
}

/**
 * "Sentenciar": el admin termina un cruce abierto cuando quiere, voten cuantos voten,
 * y elige al ganador en el mismo paso. El conteo queda exactamente con los votos que
 * hubo hasta ese momento (si iba 5-0, queda 5-0). El resto de la ronda sigue abierta.
 */
export async function sentenceMatch(actorId: number, matchId: number, winnerEntryId: number) {
  await db.transaction(async (tx) => {
    const [m] = await tx.select().from(matches).where(eq(matches.id, matchId)).limit(1).for("update");
    if (!m) throw new AppError("NOT_FOUND", "No existe el cruce.");
    if (m.status !== "open") throw new AppError("NOT_OPEN", "Este cruce no está abierto.");
    if (winnerEntryId !== m.entryAId && winnerEntryId !== m.entryBId) throw new AppError("INVALID_ENTRY", "Ese sticker no juega este cruce.");
    const { a, b } = await countVotes(tx, m);
    const now = new Date();
    await tx
      .update(matches)
      .set({
        status: "decided",
        votesA: a,
        votesB: b,
        closedBy: "admin",
        closedAt: now,
        decidedAt: now,
        winnerEntryId,
        resolution: "admin",
      })
      .where(eq(matches.id, matchId));
    await audit(tx, {
      actorId,
      action: "match.sentence",
      entityType: "match",
      entityId: matchId,
      tournamentId: m.tournamentId,
      after: { winnerEntryId, votesA: a, votesB: b },
    });
  });
}

/** El admin elige al ganador de un cruce cerrado (en espera, o para corregir uno decidido sin publicar). */
export async function decideMatch(actorId: number, matchId: number, winnerEntryId: number) {
  await db.transaction(async (tx) => {
    const [m] = await tx.select().from(matches).where(eq(matches.id, matchId)).limit(1).for("update");
    if (!m) throw new AppError("NOT_FOUND", "No existe el cruce.");
    if (m.status !== "pending_decision" && m.status !== "decided") {
      throw new AppError("NOT_PENDING", "Este cruce no está esperando una decisión.");
    }
    if (winnerEntryId !== m.entryAId && winnerEntryId !== m.entryBId) throw new AppError("INVALID_ENTRY", "Ese sticker no juega este cruce.");
    await tx
      .update(matches)
      .set({ status: "decided", winnerEntryId, resolution: "admin", decidedAt: new Date() })
      .where(eq(matches.id, matchId));
    await audit(tx, {
      actorId,
      action: "match.decide",
      entityType: "match",
      entityId: matchId,
      tournamentId: m.tournamentId,
      before: { status: m.status, winnerEntryId: m.winnerEntryId, votesA: m.votesA, votesB: m.votesB },
      after: { winnerEntryId },
    });
  });
}

export async function publishRound(actorId: number, roundId: number) {
  await db.transaction(async (tx) => {
    const r = await loadRound(tx, roundId);
    await loadTournament(tx, r.tournamentId, true);
    const list = await roundMatches(tx, roundId, true);
    const check = canPublish(list.map((m) => m.status));
    if (!check.ok) throw new AppError("CANNOT_PUBLISH", check.reason);
    const now = new Date();
    const finalNumber = await finalRoundNumber(tx, r.tournamentId);
    const isSemi = !r.isThirdPlace && r.number === finalNumber - 1;
    const third = isSemi ? await thirdPlaceMatch(tx, r.tournamentId) : null;
    for (const m of list.filter((x) => x.status === "decided")) {
      await tx.update(matches).set({ status: "published", publishedAt: now }).where(eq(matches.id, m.id));
      await advanceWinner(tx, m.nextMatchId, m.nextSlot, m.winnerEntryId);
      if (third) {
        const loser = m.winnerEntryId === m.entryAId ? m.entryBId : m.entryAId;
        await advanceWinner(tx, third.id, m.position % 2 === 0 ? "a" : "b", loser);
      }
    }
    await tx.update(rounds).set({ publishedAt: now }).where(eq(rounds.id, roundId));
    await audit(tx, { actorId, action: "round.publish", entityType: "round", entityId: roundId, tournamentId: r.tournamentId });
    await syncCompletion(tx, r.tournamentId, actorId);
  });
}

async function thirdPlaceMatch(tx: Tx, tournamentId: number) {
  const [row] = await tx
    .select({ match: matches })
    .from(matches)
    .innerJoin(rounds, eq(rounds.id, matches.roundId))
    .where(and(eq(matches.tournamentId, tournamentId), eq(rounds.isThirdPlace, true)))
    .limit(1);
  return row?.match ?? null;
}

/** Habilita (o descarta) el partido por el 3.er puesto. Se puede decidir hasta que se publique la final. */
export async function setThirdPlace(actorId: number, tournamentId: number, play: boolean) {
  await db.transaction(async (tx) => {
    const t = await loadTournament(tx, tournamentId, true);
    if (t.status !== "ready" && t.status !== "in_progress") throw new AppError("NOT_PLAYABLE", "La edición no está en juego.");
    const finalNumber = await finalRoundNumber(tx, tournamentId);
    if (finalNumber < 2) throw new AppError("NO_SEMIS", "Este bracket no tiene semifinales.");
    const [final] = await tx
      .select()
      .from(rounds)
      .where(and(eq(rounds.tournamentId, tournamentId), eq(rounds.number, finalNumber), eq(rounds.isThirdPlace, false)))
      .limit(1);
    const [finalMatch] = await roundMatches(tx, final.id);
    if (finalMatch.status === "published") throw new AppError("FINAL_PLAYED", "La final ya se publicó.");
    const existing = await thirdPlaceMatch(tx, tournamentId);

    if (!play) {
      if (existing && existing.status !== "ready" && existing.status !== "waiting") {
        throw new AppError("THIRD_STARTED", "El partido por el 3.er puesto ya arrancó.");
      }
      if (existing) await tx.delete(rounds).where(eq(rounds.id, existing.roundId));
      await tx.update(tournaments).set({ thirdPlace: "skipped" }).where(eq(tournaments.id, tournamentId));
      await audit(tx, { actorId, action: "third_place.skip", entityType: "tournament", entityId: tournamentId, tournamentId });
      return;
    }
    if (existing) return;
    const [round] = await tx
      .insert(rounds)
      .values({ tournamentId, number: finalNumber, name: THIRD_PLACE_NAME, isThirdPlace: true })
      .returning();
    // Si las semis ya se publicaron, los perdedores entran directo.
    const [semis] = await tx
      .select()
      .from(rounds)
      .where(and(eq(rounds.tournamentId, tournamentId), eq(rounds.number, finalNumber - 1), eq(rounds.isThirdPlace, false)))
      .limit(1);
    const semiMatches = await roundMatches(tx, semis.id);
    const loserOf = (m: Match) =>
      m.status === "published" && m.winnerEntryId !== null ? (m.winnerEntryId === m.entryAId ? m.entryBId : m.entryAId) : null;
    const a = semiMatches[0] ? loserOf(semiMatches[0]) : null;
    const b = semiMatches[1] ? loserOf(semiMatches[1]) : null;
    await tx.insert(matches).values({
      tournamentId,
      roundId: round.id,
      position: 0,
      entryAId: a,
      entryBId: b,
      status: a !== null && b !== null ? "ready" : "waiting",
    });
    await tx.update(tournaments).set({ thirdPlace: "played" }).where(eq(tournaments.id, tournamentId));
    await audit(tx, { actorId, action: "third_place.play", entityType: "tournament", entityId: tournamentId, tournamentId });
  });
}

/**
 * Finaliza la edición cuando la final (y el 3.er puesto, si se juega) están publicados,
 * o la reabre si un cambio de resultado dejó la final sin definir.
 */
async function syncCompletion(tx: Tx, tournamentId: number, actorId: number) {
  const t = await loadTournament(tx, tournamentId);
  const all = await tx
    .select({ match: matches, round: rounds })
    .from(matches)
    .innerJoin(rounds, eq(rounds.id, matches.roundId))
    .where(eq(matches.tournamentId, tournamentId));
  const finalNumber = Math.max(...all.filter((x) => !x.round.isThirdPlace).map((x) => x.round.number));
  const final = all.find((x) => !x.round.isThirdPlace && x.round.number === finalNumber)?.match;
  const third = all.find((x) => x.round.isThirdPlace)?.match;
  const done = final?.status === "published" && (!third || third.status === "published");

  if (!done) {
    if (t.status === "finished") {
      await tx
        .update(tournaments)
        .set({ status: "in_progress", finishedAt: null, championStickerId: null, runnerUpStickerId: null, thirdStickerId: null })
        .where(eq(tournaments.id, tournamentId));
      await tx.update(entries).set({ finalPosition: null }).where(eq(entries.tournamentId, tournamentId));
      await audit(tx, { actorId, action: "tournament.reopen", entityType: "tournament", entityId: tournamentId, tournamentId });
    }
    return;
  }

  const counts = new Map<number, number>();
  for (const x of all) counts.set(x.round.id, (counts.get(x.round.id) ?? 0) + 1);
  const standings = computeStandings(
    all.map((x) => ({
      roundNumber: x.round.number,
      isThirdPlace: x.round.isThirdPlace,
      roundMatchCount: counts.get(x.round.id)!,
      entryAId: x.match.entryAId,
      entryBId: x.match.entryBId,
      winnerEntryId: x.match.winnerEntryId,
      isBye: x.match.isBye,
    })),
    finalNumber,
  );
  const list = await tx.select().from(entries).where(eq(entries.tournamentId, tournamentId));
  const stickerOf = (entryId: number | null) => list.find((e) => e.id === entryId)?.stickerId ?? null;
  for (const e of list) {
    await tx
      .update(entries)
      .set({ finalPosition: standings.positions.get(e.id) ?? null })
      .where(eq(entries.id, e.id));
  }
  await tx
    .update(tournaments)
    .set({
      status: "finished",
      finishedAt: t.finishedAt ?? new Date(),
      thirdPlace: t.thirdPlace === "undecided" ? "skipped" : t.thirdPlace,
      championStickerId: stickerOf(standings.champion),
      runnerUpStickerId: stickerOf(standings.runnerUp),
      thirdStickerId: stickerOf(standings.third),
    })
    .where(eq(tournaments.id, tournamentId));
  if (t.status !== "finished") {
    await audit(tx, {
      actorId,
      action: "tournament.finish",
      entityType: "tournament",
      entityId: tournamentId,
      tournamentId,
      after: { champion: stickerOf(standings.champion), runnerUp: stickerOf(standings.runnerUp) },
    });
  }
}

/**
 * Edición anterior cargada a mano: el admin marca el ganador (y opcionalmente el conteo)
 * y el cruce queda publicado en el acto.
 */
export async function recordHistoricalResult(
  actorId: number,
  matchId: number,
  winnerEntryId: number,
  votesA: number | null,
  votesB: number | null,
) {
  await db.transaction(async (tx) => {
    const [m] = await tx.select().from(matches).where(eq(matches.id, matchId)).limit(1).for("update");
    if (!m) throw new AppError("NOT_FOUND", "No existe el cruce.");
    const t = await loadTournament(tx, m.tournamentId, true);
    if (t.kind !== "historical_detailed") throw new AppError("NOT_HISTORICAL", "Esta edición se juega votando.");
    if (m.status !== "ready") throw new AppError("NOT_READY", "Este cruce todavía no tiene a sus dos stickers (o ya tiene resultado).");
    if (winnerEntryId !== m.entryAId && winnerEntryId !== m.entryBId) throw new AppError("INVALID_ENTRY", "Ese sticker no juega este cruce.");
    for (const v of [votesA, votesB]) {
      if (v !== null && (!Number.isInteger(v) || v < 0 || v > 999)) throw new AppError("INVALID", "Conteo inválido.");
    }
    const now = new Date();
    await tx
      .update(matches)
      .set({
        status: "published",
        winnerEntryId,
        votesA,
        votesB,
        resolution: "admin",
        decidedAt: now,
        publishedAt: now,
      })
      .where(eq(matches.id, matchId));
    await advanceWinner(tx, m.nextMatchId, m.nextSlot, winnerEntryId);
    const [r] = await tx.select().from(rounds).where(eq(rounds.id, m.roundId)).limit(1);
    const finalNumber = await finalRoundNumber(tx, m.tournamentId);
    if (!r.isThirdPlace && r.number === finalNumber - 1) {
      const third = await thirdPlaceMatch(tx, m.tournamentId);
      if (third) {
        const loser = winnerEntryId === m.entryAId ? m.entryBId : m.entryAId;
        await advanceWinner(tx, third.id, m.position % 2 === 0 ? "a" : "b", loser);
      }
    }
    await audit(tx, { actorId, action: "match.decide", entityType: "match", entityId: matchId, tournamentId: t.id, after: { winnerEntryId, votesA, votesB } });
    await syncCompletion(tx, m.tournamentId, actorId);
  });
}

/* ───────────────────────────── Votos ───────────────────────────── */

async function lockOpenMatchForVoter(tx: Tx, personId: number, matchId: number) {
  const [m] = await tx.select().from(matches).where(eq(matches.id, matchId)).limit(1).for("update");
  if (!m) throw new AppError("NOT_FOUND", "No existe el cruce.");
  if (m.status !== "open") throw new AppError("MATCH_CLOSED", "Esta votación ya cerró.");
  const [voter] = await tx
    .select({ id: tournamentVoters.personId })
    .from(tournamentVoters)
    .where(and(eq(tournamentVoters.tournamentId, m.tournamentId), eq(tournamentVoters.personId, personId)))
    .limit(1);
  if (!voter) throw new AppError("NOT_A_VOTER", "No estás en el padrón de esta edición.");
  return m;
}

/** Vota o cambia el voto. Si con este voto ya votó todo el padrón, el cruce se cierra solo. */
export async function castVote(personId: number, matchId: number, entryId: number) {
  return db.transaction(async (tx) => {
    const m = await lockOpenMatchForVoter(tx, personId, matchId);
    if (entryId !== m.entryAId && entryId !== m.entryBId) throw new AppError("INVALID_ENTRY", "Ese sticker no juega este cruce.");
    await tx
      .insert(votes)
      .values({ matchId, personId, entryId })
      .onConflictDoUpdate({ target: [votes.matchId, votes.personId], set: { entryId, updatedAt: new Date() } });
    const voters = await voterCount(tx, m.tournamentId);
    const { a, b } = await countVotes(tx, m);
    if (shouldAutoClose(a + b, voters)) {
      await closeMatch(tx, m, voters, "auto");
      return { closed: true };
    }
    return { closed: false };
  });
}

export async function removeVote(personId: number, matchId: number) {
  await db.transaction(async (tx) => {
    await lockOpenMatchForVoter(tx, personId, matchId);
    await tx.delete(votes).where(and(eq(votes.matchId, matchId), eq(votes.personId, personId)));
  });
}

/* ─────────────────────── Cambio excepcional ─────────────────────── */

async function buildPlan(tx: Tx, matchId: number, newWinner: number): Promise<{ plan: CascadePlan; match: Match }> {
  const [m] = await tx.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!m) throw new AppError("NOT_FOUND", "No existe el cruce.");
  if (m.isBye) throw new AppError("INVALID", "Un BYE no tiene resultado para cambiar.");
  const all = await tx
    .select({ match: matches, round: rounds })
    .from(matches)
    .innerJoin(rounds, eq(rounds.id, matches.roundId))
    .where(eq(matches.tournamentId, m.tournamentId));
  const finalNumber = Math.max(...all.filter((x) => !x.round.isThirdPlace).map((x) => x.round.number));
  try {
    const plan = planResultChange(
      all.map((x) => ({
        id: x.match.id,
        roundNumber: x.round.number,
        position: x.match.position,
        isThirdPlace: x.round.isThirdPlace,
        nextMatchId: x.match.nextMatchId,
        nextSlot: x.match.nextSlot,
        entryAId: x.match.entryAId,
        entryBId: x.match.entryBId,
        winnerEntryId: x.match.winnerEntryId,
        status: x.match.status as MatchStatus,
      })),
      matchId,
      newWinner,
      finalNumber,
    );
    return { plan, match: m };
  } catch (err) {
    throw new AppError("INVALID", err instanceof Error ? err.message : "Cambio inválido.");
  }
}

export async function previewResultChange(matchId: number, newWinner: number) {
  return db.transaction(async (tx) => {
    const { plan } = await buildPlan(tx, matchId, newWinner);
    const ids = plan.updates.filter((u) => u.reset).map((u) => u.matchId);
    const affected = ids.length
      ? await tx
          .select({ id: matches.id, roundName: rounds.name, position: matches.position, status: matches.status })
          .from(matches)
          .innerJoin(rounds, eq(rounds.id, matches.roundId))
          .where(inArray(matches.id, ids))
      : [];
    return { requiresConfirmation: plan.requiresConfirmation, affected };
  });
}

export async function changeResult(actorId: number, matchId: number, newWinner: number, reason: string, confirmCascade: boolean) {
  if (!reason.trim()) throw new AppError("REASON_REQUIRED", "Contá por qué se cambia el resultado.");
  await db.transaction(async (tx) => {
    const { plan, match } = await buildPlan(tx, matchId, newWinner);
    await loadTournament(tx, match.tournamentId, true);
    if (plan.requiresConfirmation && !confirmCascade) {
      throw new AppError("CASCADE_NOT_CONFIRMED", "Este cambio reinicia cruces que ya arrancaron: confirmalo.");
    }
    await tx
      .update(matches)
      .set({ winnerEntryId: newWinner, resolution: "admin", decidedAt: new Date() })
      .where(eq(matches.id, matchId));
    for (const u of plan.updates) {
      if (u.reset) {
        await tx.delete(votes).where(eq(votes.matchId, u.matchId));
        await tx
          .update(matches)
          .set({
            entryAId: u.entryAId,
            entryBId: u.entryBId,
            status: u.status,
            votesA: null,
            votesB: null,
            closedBy: null,
            winnerEntryId: null,
            resolution: null,
            openedAt: null,
            closedAt: null,
            decidedAt: null,
            publishedAt: null,
          })
          .where(eq(matches.id, u.matchId));
      } else {
        await tx
          .update(matches)
          .set({ entryAId: u.entryAId, entryBId: u.entryBId, status: u.status })
          .where(eq(matches.id, u.matchId));
      }
    }
    await audit(tx, {
      actorId,
      action: "match.change_result",
      entityType: "match",
      entityId: matchId,
      tournamentId: match.tournamentId,
      before: { winnerEntryId: plan.oldWinner },
      after: { winnerEntryId: newWinner, resetMatches: plan.updates.filter((u) => u.reset).map((u) => u.matchId) },
      reason: reason.trim(),
    });
    await syncCompletion(tx, match.tournamentId, actorId);
  });
}
