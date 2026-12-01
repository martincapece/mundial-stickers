/**
 * Prueba de estrés contra un Postgres de verdad (no PGlite, que hace una cosa por vez):
 * los 14 votando EXACTAMENTE al mismo tiempo, cambiando y quitando votos a la vez,
 * el admin sentenciando mientras llegan votos y muchas lecturas en paralelo.
 *
 * Se corre con `npm run test:pg` (necesita TEST_DATABASE_URL; en CI la pone GitHub Actions).
 * Borra y recrea la base que se le pase: nunca apuntarla a Neon.
 */
import { and, eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { auditLog, matches, people, rounds, stickers, tournaments, votes } from "@/db/schema";
import type { Viewer } from "@/lib/auth";
import * as play from "./play";
import { getTournamentView } from "./queries";
import * as tour from "./tournaments";

const VOTERS = 14;
let adminId = 0;
const voters: number[] = [];
let tournamentId = 0;
type M = typeof matches.$inferSelect;
let open: M[] = [];

/** Todos salen juntos: cada uno espera la misma señal antes de mandar su pedido. */
async function together<T>(jobs: (() => Promise<T>)[]) {
  let go!: () => void;
  const gate = new Promise<void>((r) => (go = r));
  const running = jobs.map(async (job) => {
    await gate;
    return job();
  });
  go();
  return Promise.allSettled(running);
}

const rejected = (rs: PromiseSettledResult<unknown>[]) =>
  rs.filter((r): r is PromiseRejectedResult => r.status === "rejected").map((r) => String(r.reason?.message ?? r.reason));

async function matchById(id: number) {
  const [m] = await db.select().from(matches).where(eq(matches.id, id));
  return m;
}

async function votesOf(matchId: number) {
  return db.select().from(votes).where(eq(votes.matchId, matchId));
}

beforeAll(async () => {
  // Base limpia en cada corrida.
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  await migrate(db, { migrationsFolder: "./drizzle" });

  const [admin] = await db.insert(people).values({ displayName: "Admin", username: "admin", role: "admin" }).returning();
  adminId = admin.id;
  voters.push(admin.id);
  for (let i = 1; i < VOTERS; i++) {
    const [p] = await db.insert(people).values({ displayName: `P${i}`, username: `p${i}` }).returning();
    voters.push(p.id);
  }
  for (let i = 1; i <= 16; i++) await db.insert(stickers).values({ name: `Sticker ${i}` });

  const t = await tour.createTournament(adminId, { name: "Estrés", year: 2030, editionNumber: 9, description: null, liveResults: true });
  tournamentId = t.id;
  await tour.setEntries(tournamentId, (await db.select().from(stickers)).map((s) => s.id));
  await tour.drawBracket(adminId, tournamentId, "estres");
  await tour.confirmBracket(adminId, tournamentId);
  const [first] = await db
    .select()
    .from(rounds)
    .where(and(eq(rounds.tournamentId, tournamentId), eq(rounds.number, 1)));
  await play.launchRound(adminId, first.id);
  open = (await db.select().from(matches).where(eq(matches.roundId, first.id))).sort((a, b) => a.position - b.position);
  expect(open).toHaveLength(8);
  expect(open.every((m) => m.status === "open")).toBe(true);
});

describe("14 personas al mismo tiempo", () => {
  it("los 14 votan juntos: se guardan los 14 votos y el cruce se cierra solo una vez", async () => {
    const m = open[0];
    const rs = await together(voters.map((id, i) => () => play.castVote(id, m.id, (i < 9 ? m.entryAId : m.entryBId)!)));
    expect(rejected(rs)).toEqual([]);
    const closedBy = rs.filter((r) => r.status === "fulfilled" && (r.value as { closed: boolean }).closed);
    expect(closedBy).toHaveLength(1); // exactamente un voto (el último) lo cerró

    const after = await matchById(m.id);
    expect(after.status).toBe("decided");
    expect([after.votesA, after.votesB]).toEqual([9, 5]);
    expect(after.winnerEntryId).toBe(m.entryAId);
    expect(await votesOf(m.id)).toHaveLength(VOTERS);
  });

  it("empate 7 a 7 votando juntos: queda en espera para el admin, sin ganador", async () => {
    const m = open[1];
    const rs = await together(voters.map((id, i) => () => play.castVote(id, m.id, (i % 2 ? m.entryAId : m.entryBId)!)));
    expect(rejected(rs)).toEqual([]);
    const after = await matchById(m.id);
    expect(after.status).toBe("pending_decision");
    expect([after.votesA, after.votesB]).toEqual([7, 7]);
    expect(after.winnerEntryId).toBeNull();
  });

  it("muchos cambios y arrepentimientos a la vez: un solo voto por persona y nada roto", async () => {
    const m = open[2];
    // Cada uno vota, cambia, quita y vuelve a votar, todos mezclados. Uno (el último) no vota, así no cierra.
    const jobs: (() => Promise<unknown>)[] = [];
    for (const [i, id] of voters.slice(0, VOTERS - 1).entries()) {
      jobs.push(
        () => play.castVote(id, m.id, m.entryAId!),
        () => play.castVote(id, m.id, m.entryBId!),
        () => play.removeVote(id, m.id),
        () => play.castVote(id, m.id, (i % 3 ? m.entryAId : m.entryBId)!),
      );
    }
    for (let round = 0; round < 3; round++) {
      const rs = await together(jobs);
      expect(rejected(rs)).toEqual([]);
    }
    const vs = await votesOf(m.id);
    const perPerson = new Map<number, number>();
    for (const v of vs) perPerson.set(v.personId, (perPerson.get(v.personId) ?? 0) + 1);
    expect([...perPerson.values()].every((n) => n === 1)).toBe(true);
    // Con alguno sin votar (porque el que quitó el voto llegó último), sigue abierto.
    expect((await matchById(m.id)).status).toBe("open");

    // Ahora los 14 confirman su voto a la vez: se cierra una vez, con los 14.
    const final = await together(voters.map((id, i) => () => play.castVote(id, m.id, (i % 3 ? m.entryAId : m.entryBId)!)));
    expect(rejected(final)).toEqual([]);
    const after = await matchById(m.id);
    expect(after.status === "decided" || after.status === "pending_decision").toBe(true);
    expect((after.votesA ?? 0) + (after.votesB ?? 0)).toBe(VOTERS);
  });

  it("el admin sentencia mientras llegan votos: el conteo queda con los votos reales y no entra ninguno después", async () => {
    const m = open[3];
    const jobs: (() => Promise<unknown>)[] = voters.slice(1).map((id) => () => play.castVote(id, m.id, m.entryBId!));
    jobs.splice(6, 0, () => play.sentenceMatch(adminId, m.id, m.entryAId!));
    const rs = await together(jobs);
    // Los que llegaron tarde reciben "ya cerró"; nada más.
    expect(rejected(rs).every((e) => /cerró/.test(e))).toBe(true);
    const after = await matchById(m.id);
    expect(after.status).toBe("decided");
    expect(after.winnerEntryId).toBe(m.entryAId);
    const stored = await votesOf(m.id);
    expect((after.votesA ?? 0) + (after.votesB ?? 0)).toBe(stored.length);
    const sentences = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "match.sentence"), eq(auditLog.entityId, m.id)));
    expect(sentences).toHaveLength(1);
  });

  it("dos clics del admin a la vez en sentenciar: se aplica uno solo", async () => {
    const m = open[4];
    const rs = await together([() => play.sentenceMatch(adminId, m.id, m.entryAId!), () => play.sentenceMatch(adminId, m.id, m.entryBId!)]);
    expect(rs.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(rejected(rs).every((e) => /abierto/.test(e))).toBe(true);
    expect((await matchById(m.id)).status).toBe("decided");
  });

  it("todos votando en los 3 cruces que quedan + 60 pantallas leyendo a la vez", async () => {
    const [t] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId));
    const rest = open.slice(5);
    const writes = rest.flatMap((m, k) => voters.map((id, i) => () => play.castVote(id, m.id, ((i + k) % 2 ? m.entryAId : m.entryBId)!)));
    const viewer = (id: number): Viewer => ({ id, username: "x", displayName: "x", avatarColor: "#fff", avatarEmoji: null, isAdmin: id === adminId });
    const reads = Array.from({ length: 60 }, (_, i) => () => getTournamentView(t, i % 3 === 0 ? null : viewer(voters[i % VOTERS])));
    const started = Date.now();
    const rs = await together<unknown>([...writes, ...reads]);
    const took = Date.now() - started;
    expect(rejected(rs)).toEqual([]);
    for (const m of rest) {
      const after = await matchById(m.id);
      expect(after.status === "decided" || after.status === "pending_decision").toBe(true);
      expect((after.votesA ?? 0) + (after.votesB ?? 0)).toBe(VOTERS);
    }
    // 42 votos + 60 lecturas en una base local: debería sobrar tiempo.
    expect(took).toBeLessThan(15_000);
  });

  it("cerrar la ronda mientras votan: los votos tardíos reciben 'ya cerró' y la ronda queda coherente", async () => {
    // Ronda nueva para esto: se resuelven y publican los cruces de la primera.
    const [first] = await db
      .select()
      .from(rounds)
      .where(and(eq(rounds.tournamentId, tournamentId), eq(rounds.number, 1)));
    for (const m of await db.select().from(matches).where(eq(matches.roundId, first.id))) {
      if (m.status === "pending_decision") await play.decideMatch(adminId, m.id, m.entryAId!);
    }
    await play.publishRound(adminId, first.id);
    const [second] = await db
      .select()
      .from(rounds)
      .where(and(eq(rounds.tournamentId, tournamentId), eq(rounds.number, 2)));
    await play.launchRound(adminId, second.id);
    const ms = await db.select().from(matches).where(eq(matches.roundId, second.id));
    const jobs: (() => Promise<unknown>)[] = ms.flatMap((m) => voters.slice(0, 10).map((id) => () => play.castVote(id, m.id, m.entryAId!)));
    jobs.splice(15, 0, () => play.closeRound(adminId, second.id));
    const rs = await together(jobs);
    expect(rejected(rs).every((e) => /cerró/.test(e))).toBe(true);
    for (const m of await db.select().from(matches).where(eq(matches.roundId, second.id))) {
      expect(m.status).not.toBe("open");
      expect((m.votesA ?? 0) + (m.votesB ?? 0)).toBe((await votesOf(m.id)).length);
    }
  });
});
