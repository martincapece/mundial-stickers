/**
 * Prueba de punta a punta de una edición contra un Postgres en memoria (PGlite):
 * armado, BYE, votos, cierre automático, empates, publicación, 3.er puesto,
 * campeón, visibilidad de resultados y cambio de resultado con cascada.
 */
import { and, eq, inArray } from "drizzle-orm";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { auditLog, entries, matches, people, rounds, stickers, tournaments, votes } from "@/db/schema";
import type { Viewer } from "@/lib/auth";
import * as play from "./play";
import { getTournamentView } from "./queries";
import * as tour from "./tournaments";

let adminId = 0;
const voters: number[] = [];
let tournamentId = 0;

const viewerOf = (id: number, isAdmin = false): Viewer => ({
  id,
  username: `u${id}`,
  displayName: `U${id}`,
  avatarColor: "#fff",
  avatarEmoji: null,
  isAdmin,
});

async function load() {
  const [t] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId));
  return t;
}

async function roundsOf() {
  const rs = await db.select().from(rounds).where(eq(rounds.tournamentId, tournamentId));
  const ms = await db.select().from(matches).where(eq(matches.tournamentId, tournamentId));
  return rs
    .sort((a, b) => a.number - b.number || Number(a.isThirdPlace) - Number(b.isThirdPlace))
    .map((r) => ({ ...r, matches: ms.filter((m) => m.roundId === r.id).sort((a, b) => a.position - b.position) }));
}

/** Todos votan al lado "a" salvo que se indique otra cosa. */
async function voteAll(matchId: number, pick: (voterIndex: number) => "a" | "b" = () => "a", howMany = voters.length) {
  const [m] = await db.select().from(matches).where(eq(matches.id, matchId));
  for (let i = 0; i < howMany; i++) {
    const side = pick(i);
    await play.castVote(voters[i], matchId, (side === "a" ? m.entryAId : m.entryBId)!);
  }
}

beforeAll(async () => {
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  const [admin] = await db.insert(people).values({ displayName: "Admin", username: "admin", role: "admin" }).returning();
  adminId = admin.id;
  voters.push(admin.id);
  for (let i = 1; i < 14; i++) {
    const [p] = await db.insert(people).values({ displayName: `P${i}`, username: `p${i}` }).returning();
    voters.push(p.id);
  }
  // 6 stickers → bracket de 8 con 2 BYE.
  for (let i = 1; i <= 6; i++) await db.insert(stickers).values({ name: `Sticker ${i}`, special: true });
});

describe("edición completa", () => {
  it("crea la edición con el padrón por defecto e inscribe stickers", async () => {
    const t = await tour.createTournament(adminId, { name: "PDM Test", year: 2026, editionNumber: 3, description: null, liveResults: false });
    tournamentId = t.id;
    const all = await db.select().from(stickers);
    await tour.setEntries(tournamentId, all.map((s) => s.id));
    const t2 = await load();
    expect(t2.bracketSize).toBe(8);
    expect(t2.slug).toBe("2026");
  });

  it("no confirma sin bracket armado", async () => {
    await expect(tour.confirmBracket(adminId, tournamentId)).rejects.toThrow(/ubicar|bracket/i);
  });

  it("sortea, confirma y resuelve los BYE", async () => {
    await tour.drawBracket(adminId, tournamentId, "semilla-fija");
    await tour.confirmBracket(adminId, tournamentId);
    const rs = await roundsOf();
    expect(rs.map((r) => r.name)).toEqual(["Cuartos de final", "Semifinal", "Final"]);
    const byes = rs[0].matches.filter((m) => m.isBye);
    expect(byes).toHaveLength(2);
    expect(byes.every((m) => m.status === "published")).toBe(true);
    expect((await load()).status).toBe("ready");
  });

  it("no deja votar antes de lanzar la ronda ni lanzar la siguiente", async () => {
    const rs = await roundsOf();
    const m = rs[0].matches.find((x) => !x.isBye)!;
    await expect(play.castVote(voters[1], m.id, m.entryAId!)).rejects.toThrow(/cerró/);
    await expect(play.launchRound(adminId, rs[1].id)).rejects.toThrow(/anterior/);
  });

  it("lanza la ronda y pone la edición en curso", async () => {
    const rs = await roundsOf();
    await play.launchRound(adminId, rs[0].id);
    const after = await roundsOf();
    expect(after[0].matches.filter((m) => !m.isBye).every((m) => m.status === "open")).toBe(true);
    expect((await load()).status).toBe("in_progress");
  });

  it("valida el voto en el servidor", async () => {
    const rs = await roundsOf();
    const [m, other] = rs[0].matches.filter((x) => !x.isBye);
    await expect(play.castVote(voters[1], m.id, other.entryAId!)).rejects.toThrow(/no juega/);
    const [outsider] = await db.insert(people).values({ displayName: "Fuera", username: "fuera" }).returning();
    await expect(play.castVote(outsider.id, m.id, m.entryAId!)).rejects.toThrow(/padrón/);
  });

  it("permite cambiar y quitar el voto sin duplicarlo", async () => {
    const rs = await roundsOf();
    const m = rs[0].matches.find((x) => !x.isBye)!;
    await play.castVote(voters[1], m.id, m.entryAId!);
    await play.castVote(voters[1], m.id, m.entryBId!);
    let mine = await db.select().from(votes).where(and(eq(votes.matchId, m.id), eq(votes.personId, voters[1])));
    expect(mine).toHaveLength(1);
    expect(mine[0].entryId).toBe(m.entryBId);
    await play.removeVote(voters[1], m.id);
    mine = await db.select().from(votes).where(and(eq(votes.matchId, m.id), eq(votes.personId, voters[1])));
    expect(mine).toHaveLength(0);
  });

  it("no muestra conteos ni ganador antes de publicar (ni al admin mientras está abierto)", async () => {
    const rs = await roundsOf();
    const m = rs[0].matches.find((x) => !x.isBye)!;
    await play.castVote(voters[2], m.id, m.entryAId!);
    const t = await load();
    for (const v of [null, viewerOf(voters[3]), viewerOf(adminId, true)]) {
      const view = await getTournamentView(t, v);
      const mv = view.rounds[0].matches.find((x) => x.id === m.id)!;
      expect(mv.votesA).toBeNull();
      expect(mv.votesB).toBeNull();
      expect(mv.winnerId).toBeNull();
      expect(mv.votedCount).toBe(1);
    }
    await play.removeVote(voters[2], m.id);
  });

  it("se cierra solo cuando votan los 14 y hay ganador; con empate queda en espera", async () => {
    const rs = await roundsOf();
    const [m1, m2, m3, m4] = rs[0].matches.filter((x) => !x.isBye).concat(rs[0].matches.filter((x) => !x.isBye));
    void m3;
    void m4;
    await voteAll(m1.id, (i) => (i < 9 ? "a" : "b"));
    await voteAll(m2.id, (i) => (i < 7 ? "a" : "b"));
    const [c1] = await db.select().from(matches).where(eq(matches.id, m1.id));
    const [c2] = await db.select().from(matches).where(eq(matches.id, m2.id));
    expect(c1.status).toBe("decided");
    expect(c1.closedBy).toBe("auto");
    expect(c1.winnerEntryId).toBe(m1.entryAId);
    expect([c1.votesA, c1.votesB]).toEqual([9, 5]);
    expect(c2.status).toBe("pending_decision");
    expect([c2.votesA, c2.votesB]).toEqual([7, 7]);
    // Cerrado: ya no se puede votar.
    await expect(play.castVote(voters[0], m1.id, m1.entryBId!)).rejects.toThrow(/cerró/);
  });

  it("el resultado de un cruce cerrado solo no se ve hasta publicar (salvo para el admin)", async () => {
    const rs = await roundsOf();
    const m1 = rs[0].matches.filter((x) => !x.isBye)[0];
    const t = await load();
    const pub = (await getTournamentView(t, viewerOf(voters[4]))).rounds[0].matches.find((x) => x.id === m1.id)!;
    expect(pub.votesA).toBeNull();
    expect(pub.winnerId).toBeNull();
    const adm = (await getTournamentView(t, viewerOf(adminId, true))).rounds[0].matches.find((x) => x.id === m1.id)!;
    expect(adm.votesA).toBe(9);
    expect(adm.winnerId).toBe(m1.entryAId);
    // El ganador no aparece todavía en el cruce siguiente.
    const next = rs[1].matches.find((x) => x.id === m1.nextMatchId)!;
    expect([next.entryAId, next.entryBId]).not.toContain(m1.entryAId);
  });

  it("no publica con cruces en espera; el admin decide y publica", async () => {
    const rs = await roundsOf();
    const real = rs[0].matches.filter((x) => !x.isBye);
    // Los dos cruces se cerraron solos (votaron los 14): no queda nada abierto para cerrar.
    await expect(play.closeRound(adminId, rs[0].id)).rejects.toThrow(/abiertos/);
    await expect(play.publishRound(adminId, rs[0].id)).rejects.toThrow(/ganador/);
    const after = (await roundsOf())[0].matches.filter((x) => !x.isBye);
    for (const m of after.filter((x) => x.status === "pending_decision")) {
      await play.decideMatch(adminId, m.id, m.entryBId!);
    }
    await play.publishRound(adminId, rs[0].id);
    const published = await roundsOf();
    expect(published[0].matches.every((m) => m.status === "published")).toBe(true);
    // Las semis quedan con sus dos stickers y cerradas.
    expect(published[1].matches.every((m) => m.status === "ready")).toBe(true);
    expect(real.length).toBe(2);
  });

  it("habilita el 3.er puesto y juega semis, 3.er puesto y final", async () => {
    await play.setThirdPlace(adminId, tournamentId, true);
    let rs = await roundsOf();
    const semis = rs.find((r) => r.name === "Semifinal")!;
    await play.launchRound(adminId, semis.id);
    for (const m of semis.matches) await voteAll(m.id, (i) => (i < 10 ? "a" : "b"));
    await play.publishRound(adminId, semis.id);

    rs = await roundsOf();
    const third = rs.find((r) => r.isThirdPlace)!;
    const final = rs.find((r) => r.name === "Final")!;
    expect(third.matches[0].status).toBe("ready");
    expect(final.matches[0].status).toBe("ready");
    expect(third.matches[0].entryAId).toBe(semis.matches[0].entryBId);

    await play.launchRound(adminId, third.id);
    await play.launchRound(adminId, final.id);
    await voteAll(third.matches[0].id, (i) => (i < 8 ? "b" : "a"));
    await voteAll(final.matches[0].id, (i) => (i < 12 ? "a" : "b"));
    await play.publishRound(adminId, final.id);
    expect((await load()).status).toBe("in_progress"); // falta publicar el 3.er puesto
    await play.publishRound(adminId, third.id);

    const t = await load();
    expect(t.status).toBe("finished");
    const champEntry = final.matches[0].entryAId!;
    const [ce] = await db.select().from(entries).where(eq(entries.id, champEntry));
    expect(t.championStickerId).toBe(ce.stickerId);
    expect(ce.finalPosition).toBe(1);
    const [thirdWinner] = await db.select().from(entries).where(eq(entries.id, third.matches[0].entryBId!));
    expect(t.thirdStickerId).toBe(thirdWinner.stickerId);
    expect(thirdWinner.finalPosition).toBe(3);
  });

  it("cambiar un resultado de cuartos reinicia lo que siguió y reabre la edición", async () => {
    const rs = await roundsOf();
    const qf = rs[0].matches.find((m) => !m.isBye && m.resolution === "votes")!;
    const loser = qf.winnerEntryId === qf.entryAId ? qf.entryBId! : qf.entryAId!;
    const preview = await play.previewResultChange(qf.id, loser);
    expect(preview.requiresConfirmation).toBe(true);
    await expect(play.changeResult(adminId, qf.id, loser, "error de conteo", false)).rejects.toThrow(/confirm/);
    await play.changeResult(adminId, qf.id, loser, "error de conteo", true);

    const after = await roundsOf();
    const semi = after[1].matches.find((m) => m.id === qf.nextMatchId)!;
    expect([semi.entryAId, semi.entryBId]).toContain(loser);
    expect(semi.status).toBe("ready");
    const semiVotes = await db.select().from(votes).where(eq(votes.matchId, semi.id));
    expect(semiVotes).toHaveLength(0);
    const t = await load();
    expect(t.status).toBe("in_progress");
    expect(t.championStickerId).toBeNull();
    const log = await db.select().from(auditLog).where(eq(auditLog.action, "match.change_result"));
    expect(log[0].reason).toBe("error de conteo");
  });
});

describe("cierre incompleto y resultados en tiempo real", () => {
  let tid = 0;
  it("con tiempo real, todos ven el conteo mientras se vota", async () => {
    // La edición anterior quedó reabierta por el cambio de resultado: se cancela para liberar el lugar.
    await tour.cancelTournament(adminId, tournamentId, "test");
    const t = await tour.createTournament(adminId, { name: "Live", year: 2027, editionNumber: null, description: null, liveResults: true });
    tid = t.id;
    const all = await db.select().from(stickers);
    await tour.setEntries(tid, all.slice(0, 4).map((s) => s.id));
    await tour.drawBracket(adminId, tid, "x");
    await tour.confirmBracket(adminId, tid);
    const [r1] = await db.select().from(rounds).where(and(eq(rounds.tournamentId, tid), eq(rounds.number, 1)));
    await play.launchRound(adminId, r1.id);
    const [m] = await db.select().from(matches).where(and(eq(matches.roundId, r1.id), eq(matches.position, 0)));
    await play.castVote(voters[1], m.id, m.entryAId!);
    await play.castVote(voters[2], m.id, m.entryAId!);
    await play.castVote(voters[3], m.id, m.entryBId!);
    const [tt] = await db.select().from(tournaments).where(eq(tournaments.id, tid));
    const view = await getTournamentView(tt, null);
    const mv = view.rounds[0].matches.find((x) => x.id === m.id)!;
    expect([mv.votesA, mv.votesB]).toEqual([2, 1]);
    expect(mv.winnerId).toBeNull();
  });

  it("si el admin cierra con votos faltantes, el cruce queda en espera de su decisión", async () => {
    const [r1] = await db.select().from(rounds).where(and(eq(rounds.tournamentId, tid), eq(rounds.number, 1)));
    await play.closeRound(adminId, r1.id);
    const ms = await db.select().from(matches).where(eq(matches.roundId, r1.id));
    const m0 = ms.find((x) => x.position === 0)!;
    const m1 = ms.find((x) => x.position === 1)!;
    expect(m0.status).toBe("pending_decision");
    expect([m0.votesA, m0.votesB]).toEqual([2, 1]);
    expect(m1.status).toBe("pending_decision"); // sin votos
    await expect(play.decideMatch(adminId, m0.id, m1.entryAId!)).rejects.toThrow(/no juega/);
  });

  it("no deja lanzar una segunda edición mientras hay otra en curso", async () => {
    const t = await tour.createTournament(adminId, { name: "Otra", year: 2028, editionNumber: null, description: null, liveResults: false });
    const all = await db.select().from(stickers);
    await tour.setEntries(t.id, all.slice(0, 4).map((s) => s.id));
    await tour.drawBracket(adminId, t.id, "y");
    await tour.confirmBracket(adminId, t.id);
    const [r1] = await db.select().from(rounds).where(and(eq(rounds.tournamentId, t.id), eq(rounds.number, 1)));
    await expect(play.launchRound(adminId, r1.id)).rejects.toThrow(/otra edición en curso/);
  });
});

describe("edición histórica con foto", () => {
  it("se carga finalizada con su podio y aparece en la historia y el Hall of Fame", async () => {
    const sharp = (await import("sharp")).default;
    const poster = await sharp({ create: { width: 800, height: 500, channels: 3, background: "#111" } }).jpeg().toBuffer();
    const [champ, runner] = await db.select().from(stickers).limit(2);
    const t = await tour.createHistoricalTournament(adminId, {
      name: "Mundial Stickers PDM I",
      year: 2024,
      editionNumber: 1,
      description: null,
      liveResults: false,
      poster: new File([new Uint8Array(poster)], "bracket.jpg", { type: "image/jpeg" }),
      championId: champ.id,
      runnerUpId: runner.id,
      thirdId: null,
    });
    expect(t.status).toBe("finished");
    expect(t.posterUrl).toMatch(/posters\//);
    const { getHistory, getStickerStats } = await import("./queries");
    const history = await getHistory();
    const item = history.find((h) => h.tournament.id === t.id)!;
    expect(item.champion?.id).toBe(champ.id);
    expect(item.runnerUp?.id).toBe(runner.id);
    const stats = await getStickerStats();
    expect(stats.find((s) => s.id === champ.id)?.titles).toBeGreaterThanOrEqual(1);
    await expect(
      tour.createHistoricalTournament(adminId, { ...t, liveResults: false, poster: null, championId: champ.id, runnerUpId: champ.id, thirdId: null }),
    ).rejects.toThrow(/distintos/);
  });
});

describe("edición anterior cruce por cruce", () => {
  it("se carga sin votación, avanza sola y termina con campeón", async () => {
    const t = await tour.createTournament(adminId, {
      name: "Mundial Stickers PDM II",
      year: 2025,
      editionNumber: 2,
      description: null,
      liveResults: true,
      historical: true,
    });
    expect(t.kind).toBe("historical_detailed");
    expect(t.liveResults).toBe(false);
    const all = await db.select().from(stickers);
    await tour.setEntries(t.id, all.slice(0, 4).map((s) => s.id));
    await tour.drawBracket(adminId, t.id, "h");
    await tour.confirmBracket(adminId, t.id); // sin padrón: no hace falta
    const [r1] = await db.select().from(rounds).where(and(eq(rounds.tournamentId, t.id), eq(rounds.number, 1)));
    await expect(play.launchRound(adminId, r1.id)).rejects.toThrow(/a mano/);
    const semis = await db.select().from(matches).where(eq(matches.roundId, r1.id));
    for (const m of semis) await play.recordHistoricalResult(adminId, m.id, m.entryAId!, 8, 6);
    const [final] = await db
      .select()
      .from(matches)
      .where(and(eq(matches.tournamentId, t.id), eq(matches.position, 0), eq(matches.status, "ready")));
    await play.recordHistoricalResult(adminId, final.id, final.entryBId!, null, null);
    const [done] = await db.select().from(tournaments).where(eq(tournaments.id, t.id));
    expect(done.status).toBe("finished");
    const [champ] = await db.select().from(entries).where(eq(entries.id, final.entryBId!));
    expect(done.championStickerId).toBe(champ.stickerId);
  });
});

describe("votos públicos", () => {
  it("con la opción apagada nunca se ven nombres; prendida, sólo donde se ve el conteo", async () => {
    // Libera el lugar de "edición en curso".
    const live = await db.select().from(tournaments).where(eq(tournaments.status, "in_progress"));
    for (const x of live) await tour.cancelTournament(adminId, x.id, "test");

    const t = await tour.createTournament(adminId, {
      name: "Públicos",
      year: 2030,
      editionNumber: null,
      description: null,
      liveResults: false,
      showVoters: true,
    });
    expect(t.showVoters).toBe(true);
    const all = await db.select().from(stickers);
    await tour.setEntries(t.id, all.slice(0, 4).map((s) => s.id));
    await tour.drawBracket(adminId, t.id, "pub");
    await tour.confirmBracket(adminId, t.id);
    const [r1] = await db.select().from(rounds).where(and(eq(rounds.tournamentId, t.id), eq(rounds.number, 1)));
    await play.launchRound(adminId, r1.id);
    const [m] = await db.select().from(matches).where(and(eq(matches.roundId, r1.id), eq(matches.position, 0)));
    await play.castVote(voters[1], m.id, m.entryAId!);
    await play.castVote(voters[2], m.id, m.entryBId!);

    const read = async (v: Viewer | null) => {
      const [tt] = await db.select().from(tournaments).where(eq(tournaments.id, t.id));
      return (await getTournamentView(tt, v)).rounds[0].matches.find((x) => x.id === m.id)!;
    };
    // Abierto y sin tiempo real: ni conteo ni nombres, para nadie.
    for (const v of [null, viewerOf(voters[3]), viewerOf(adminId, true)]) {
      const mv = await read(v);
      expect(mv.votersA).toBeNull();
      expect(mv.votersB).toBeNull();
    }
    // Publicado: se ven los nombres de cada lado.
    await play.closeRound(adminId, r1.id);
    for (const x of await db.select().from(matches).where(eq(matches.roundId, r1.id))) {
      await play.decideMatch(adminId, x.id, x.entryAId!);
    }
    await play.publishRound(adminId, r1.id);
    const pub = await read(null);
    expect(pub.votersA?.map((v) => v.id)).toEqual([voters[1]]);
    expect(pub.votersB?.map((v) => v.id)).toEqual([voters[2]]);
    expect(pub.votersA?.[0].name).toBe("P1");

    // El admin elige mostrar el usuario en vez del nombre (si se pusieron nombres de broma).
    await tour.updateTournament(adminId, t.id, {
      name: "Públicos",
      year: 2030,
      editionNumber: null,
      description: null,
      liveResults: false,
      showVoters: true,
      voterLabel: "username",
    });
    expect((await read(null)).votersA?.[0].name).toBe("@p1");

    // Con la opción apagada, aunque esté publicado, no hay nombres.
    await tour.updateTournament(adminId, t.id, { name: "Públicos", year: 2030, editionNumber: null, description: null, liveResults: false, showVoters: false });
    const hidden = await read(viewerOf(adminId, true));
    expect(hidden.votesA).toBe(1);
    expect(hidden.votersA).toBeNull();
  });
});

describe("contraseña cambiada por el admin", () => {
  it("cambia la contraseña, cierra sesiones y deja entrar con la nueva", async () => {
    const { setPasswordByAdmin, verifyLogin } = await import("./people");
    const [before] = await db.select().from(people).where(eq(people.id, voters[5]));
    await setPasswordByAdmin(adminId, voters[5], "nueva123");
    const [after] = await db.select().from(people).where(eq(people.id, voters[5]));
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
    const session = await verifyLogin(after.username!, "nueva123");
    expect(session.uid).toBe(voters[5]);
    await expect(verifyLogin(after.username!, "otra-cosa")).rejects.toThrow(/incorrectos/);
    await expect(setPasswordByAdmin(adminId, voters[5], "123")).rejects.toThrow(/6 caracteres/);
    await expect(setPasswordByAdmin(adminId, adminId, "nueva123")).rejects.toThrow(/perfil/);
    const log = await db.select().from(auditLog).where(eq(auditLog.action, "person.set_password"));
    expect(JSON.stringify(log)).not.toContain("nueva123");
  });
});

describe("sentenciar un cruce", () => {
  it("el admin cierra un cruce abierto cuando quiere y elige al ganador, aunque vaya perdiendo", async () => {
    const live = await db.select().from(tournaments).where(eq(tournaments.status, "in_progress"));
    for (const x of live) await tour.cancelTournament(adminId, x.id, "test");
    const t = await tour.createTournament(adminId, { name: "Sentencia", year: 2031, editionNumber: null, description: null, liveResults: false });
    const all = await db.select().from(stickers);
    await tour.setEntries(t.id, all.slice(0, 4).map((s) => s.id));
    await tour.drawBracket(adminId, t.id, "s");
    await tour.confirmBracket(adminId, t.id);
    const [r1] = await db.select().from(rounds).where(and(eq(rounds.tournamentId, t.id), eq(rounds.number, 1)));
    await play.launchRound(adminId, r1.id);
    const [m, other] = await db.select().from(matches).where(eq(matches.roundId, r1.id)).orderBy(matches.position);
    for (let i = 1; i <= 3; i++) await play.castVote(voters[i], m.id, m.entryAId!);
    await play.castVote(voters[4], m.id, m.entryBId!);

    // Sentencia en un paso: gana el que iba perdiendo y el conteo queda tal cual (3-1, no suma 14).
    await play.sentenceMatch(adminId, m.id, m.entryBId!);
    const [done] = await db.select().from(matches).where(eq(matches.id, m.id));
    expect(done.status).toBe("decided");
    expect(done.winnerEntryId).toBe(m.entryBId);
    expect([done.votesA, done.votesB]).toEqual([3, 1]);
    // El otro cruce de la ronda sigue abierto y se puede votar.
    const [stillOpen] = await db.select().from(matches).where(eq(matches.id, other.id));
    expect(stillOpen.status).toBe("open");
    await play.castVote(voters[1], other.id, other.entryAId!);
    // El sentenciado ya no acepta votos.
    await expect(play.castVote(voters[5], m.id, m.entryAId!)).rejects.toThrow(/cerró/);
    // Se puede sentenciar a favor del que va perdiendo: queda 1-0 para el otro, con el ganador elegido.
    await play.sentenceMatch(adminId, other.id, other.entryBId!);
    const [zero] = await db.select().from(matches).where(eq(matches.id, other.id));
    expect([zero.votesA, zero.votesB]).toEqual([1, 0]);
    expect(zero.winnerEntryId).toBe(other.entryBId);
    await expect(play.sentenceMatch(adminId, m.id, m.entryAId!)).rejects.toThrow(/no está abierto/);
  });
});

describe("torneo cargado de antemano", () => {
  let tid = 0;
  const publicView = async () => {
    const [t] = await db.select().from(tournaments).where(eq(tournaments.id, tid));
    return getTournamentView(t, null);
  };

  it("con el bracket confirmado, todos ven los cruces pero nadie puede votar hasta lanzar la ronda", async () => {
    const live = await db.select().from(tournaments).where(eq(tournaments.status, "in_progress"));
    for (const x of live) await tour.cancelTournament(adminId, x.id, "test");
    const t = await tour.createTournament(adminId, { name: "Anticipada", year: 2032, editionNumber: null, description: null, liveResults: false });
    tid = t.id;
    const all = await db.select().from(stickers);
    await tour.setEntries(tid, all.slice(0, 6).map((s) => s.id));
    await tour.drawBracket(adminId, tid, "anticipada");
    await tour.confirmBracket(adminId, tid);

    const view = await publicView();
    expect(view.tournament.status).toBe("ready");
    const first = view.rounds[0].matches.filter((m) => !m.isBye);
    expect(first.length).toBeGreaterThan(0);
    // Se ven los dos stickers de cada cruce, sin votación abierta.
    for (const m of first) {
      expect(m.a).not.toBeNull();
      expect(m.b).not.toBeNull();
      expect(m.status).toBe("ready");
    }
    const [m] = await db.select().from(matches).where(and(eq(matches.tournamentId, tid), eq(matches.status, "ready")));
    await expect(play.castVote(voters[3], m.id, m.entryAId!)).rejects.toThrow(/cerró/);
    // Al lanzar, recién ahí se puede votar.
    const [r1] = await db.select().from(rounds).where(and(eq(rounds.tournamentId, tid), eq(rounds.number, 1)));
    await play.launchRound(adminId, r1.id);
    await play.castVote(voters[3], m.id, m.entryAId!);
  });
});

describe("cambios con el bracket ya confirmado (antes de lanzar la primera ronda)", () => {
  let tid = 0;
  let base: number[] = [];
  const late: number[] = [];
  const loadT = async () => (await db.select().from(tournaments).where(eq(tournaments.id, tid)))[0];
  const slotsOf = async () =>
    new Map((await db.select().from(entries).where(eq(entries.tournamentId, tid))).map((e) => [e.stickerId, e.slot] as const));
  const firstRound = async () => {
    const [r1] = await db.select().from(rounds).where(and(eq(rounds.tournamentId, tid), eq(rounds.number, 1)));
    return db.select().from(matches).where(eq(matches.roundId, r1.id));
  };

  beforeAll(async () => {
    base = (await db.select().from(stickers)).slice(0, 6).map((s) => s.id);
    for (let i = 1; i <= 3; i++) late.push((await db.insert(stickers).values({ name: `Tarde ${i}` }).returning())[0].id);
    const t = await tour.createTournament(adminId, { name: "Cambios", year: 2027, editionNumber: 4, description: null, liveResults: false });
    tid = t.id;
    await tour.setEntries(tid, base);
    await tour.drawBracket(adminId, tid, "cambios");
    await tour.confirmBracket(adminId, tid);
  });

  it("suma uno tarde sin tocar el sorteo: juega contra uno que pasaba directo", async () => {
    const before = await slotsOf();
    await tour.setEntries(tid, [...base, late[0]], adminId);
    const t = await loadT();
    expect(t.status).toBe("ready");
    const after = await slotsOf();
    for (const s of base) expect(after.get(s)).toBe(before.get(s));
    const slot = after.get(late[0])!;
    expect(slot).not.toBeNull();
    expect([...after.values()]).toContain(slot ^ 1);
    const r1 = await firstRound();
    expect(r1.filter((m) => !m.isBye)).toHaveLength(3);
    expect(r1.filter((m) => m.isBye)).toHaveLength(1);
  });

  it("intercambia dos stickers con el bracket confirmado", async () => {
    const before = await slotsOf();
    const [x, y] = [base[0], base[1]];
    await tour.swapSlots(tid, before.get(x)!, before.get(y)!);
    const after = await slotsOf();
    expect(after.get(x)).toBe(before.get(y));
    expect(after.get(y)).toBe(before.get(x));
    expect((await loadT()).status).toBe("ready");
  });

  it("vuelve a sortear con el bracket confirmado", async () => {
    await tour.drawBracket(adminId, tid, "otra-semilla");
    const t = await loadT();
    expect(t.status).toBe("ready");
    expect(t.drawSeed).toBe("otra-semilla");
  });

  it("si el bracket cambia de tamaño, se sortea de nuevo", async () => {
    await tour.setEntries(tid, [...base, ...late], adminId); // 9 → bracket de 16
    const t = await loadT();
    expect(t.status).toBe("ready");
    expect(t.bracketSize).toBe(16);
    expect(t.drawMethod).toBe("random");
    expect([...(await slotsOf()).values()].every((s) => s !== null)).toBe(true);
  });

  it("si algo no cierra, no cambia nada", async () => {
    await expect(tour.setEntries(tid, base.slice(0, 2), adminId)).rejects.toThrow(/al menos/);
    expect((await loadT()).status).toBe("ready");
    expect((await slotsOf()).size).toBe(9);
  });

  it("una vez que arrancó la votación, ya no se puede", async () => {
    const r1 = await firstRound();
    const m = r1.find((x) => !x.isBye)!;
    await db.update(matches).set({ openedAt: new Date() }).where(eq(matches.id, m.id));
    await expect(tour.swapSlots(tid, 0, 1)).rejects.toThrow(/votó/);
  });
});

describe("empezar de cero con los accesos", () => {
  it("borra contraseñas y sesiones de todos menos el admin, y da un link nuevo que funciona", async () => {
    const peopleSvc = await import("./people");
    const [before] = await db.select().from(people).where(eq(people.id, voters[1]));
    const [adminBefore] = await db.select().from(people).where(eq(people.id, adminId));
    const list = await peopleSvc.resetAllAccess(adminId);
    expect(list.length).toBeGreaterThanOrEqual(13);
    expect(list.some((x) => x.id === adminId)).toBe(false);
    const [after] = await db.select().from(people).where(eq(people.id, voters[1]));
    expect(after.passwordHash).toBeNull();
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
    const [adminAfter] = await db.select().from(people).where(eq(people.id, adminId));
    expect(adminAfter.sessionVersion).toBe(adminBefore.sessionVersion);
    const mine = list.find((x) => x.id === voters[1])!;
    const s = await peopleSvc.acceptInvite(mine.token, "nueva-clave-1");
    expect(s.uid).toBe(voters[1]);
    await expect(peopleSvc.acceptInvite(mine.token, "otra-clave-2")).rejects.toThrow(/venció|usó/);
  });
});

describe("stickers ligados a una edición", () => {
  it("un sticker juega una sola edición, salvo los especiales; los libres quedan ligados al inscribirlos", async () => {
    const made = [];
    for (let i = 1; i <= 5; i++) made.push((await db.insert(stickers).values({ name: `Ligado ${i}` }).returning())[0]);
    const ids = made.map((s) => s.id);
    const a = await tour.createTournament(adminId, { name: "Edición A", year: 2041, editionNumber: null, description: null, liveResults: false });
    await tour.setEntries(a.id, ids.slice(0, 4));
    const linked = await db.select().from(stickers).where(inArray(stickers.id, ids));
    expect(linked.filter((s) => s.editionId === a.id).map((s) => s.id).sort()).toEqual(ids.slice(0, 4).sort());

    const b = await tour.createTournament(adminId, { name: "Edición B", year: 2042, editionNumber: null, description: null, liveResults: false });
    await expect(tour.setEntries(b.id, [ids[0], ids[4]])).rejects.toThrow(/Edición A/);
    // Marcado como especial, puede jugar las dos.
    await db.update(stickers).set({ special: true }).where(eq(stickers.id, ids[0]));
    await tour.setEntries(b.id, [ids[0], ids[4], ids[1]].slice(0, 2));
    const [s0] = await db.select().from(stickers).where(eq(stickers.id, ids[0]));
    expect(s0.editionId).toBe(a.id); // el especial no cambia de edición

    // Si se borra la edición (borrador), sus stickers quedan libres.
    await tour.deleteTournament(adminId, a.id);
    const after = await db.select().from(stickers).where(inArray(stickers.id, ids.slice(1, 4)));
    expect(after.every((s) => s.editionId === null)).toBe(true);
  });
});

describe("mundial con fase de grupos", () => {
  it("2 grupos de 4: 3 fechas todos contra todos (con empate), tabla, llave y campeón", async () => {
    const live = await db.select().from(tournaments).where(eq(tournaments.status, "in_progress"));
    for (const x of live) await tour.cancelTournament(adminId, x.id, "test");
    const ids = [];
    for (let i = 1; i <= 8; i++) ids.push((await db.insert(stickers).values({ name: `Grupo ${i}` }).returning())[0].id);

    // Configuración inválida: se explica.
    await expect(
      tour.createTournament(adminId, { name: "Mal", year: 2050, editionNumber: null, description: null, liveResults: false, format: "groups", groupCount: 2, groupSize: 4, groupAdvance: 4 }),
    ).rejects.toThrow(/pasan entre 1 y 3/);

    const t = await tour.createTournament(adminId, {
      name: "Con grupos",
      year: 2050,
      editionNumber: null,
      description: null,
      liveResults: false,
      format: "groups",
      groupCount: 2,
      groupSize: 4,
      groupAdvance: 2,
    });
    expect(t).toMatchObject({ format: "groups", bracketSize: 8 });
    await expect(tour.setEntries(t.id, [...ids, (await db.insert(stickers).values({ name: "Sobra" }).returning())[0].id])).rejects.toThrow(/sobran 1/);
    await tour.setEntries(t.id, ids);
    await tour.setVoters(adminId, t.id, voters);
    await tour.drawBracket(adminId, t.id, "grupos");
    await tour.confirmBracket(adminId, t.id);

    const rs = await db.select().from(rounds).where(eq(rounds.tournamentId, t.id));
    const byNumber = rs.sort((a, b) => a.number - b.number);
    expect(byNumber.map((r) => `${r.name}:${r.stage}`)).toEqual(["Fecha 1:group", "Fecha 2:group", "Fecha 3:group", "Semifinal:knockout", "Final:knockout"]);
    const fecha = async (n: number) => db.select().from(matches).where(eq(matches.roundId, byNumber[n - 1].id));
    expect((await fecha(1)).length).toBe(4); // 2 por grupo
    // La eliminatoria arranca vacía y no se puede lanzar.
    await expect(play.launchRound(adminId, byNumber[3].id)).rejects.toThrow(/anterior|dos stickers/);

    // Se juegan las 3 fechas: en la primera, el primer cruce termina 7-7 (empate).
    for (let n = 1; n <= 3; n++) {
      await play.launchRound(adminId, byNumber[n - 1].id);
      for (const [k, m] of (await fecha(n)).entries()) {
        await voteAll(m.id, (i) => (n === 1 && k === 0 ? (i < 7 ? "a" : "b") : i < 9 ? "a" : "b"));
      }
      const closed = await fecha(n);
      expect(closed.every((m) => m.status === "decided")).toBe(true);
      if (n === 1) expect(closed[0].winnerEntryId).toBeNull(); // empate
      await play.publishRound(adminId, byNumber[n - 1].id);
    }

    const { stage } = await play.loadGroupStage(db as never, t.id);
    expect(stage.finished).toBe(true);
    expect(stage.standings.every((g) => g.rows.reduce((s, r) => s + r.played, 0) === 12)).toBe(true);
    const drawRow = stage.standings.flatMap((g) => g.rows).filter((r) => r.drawn > 0);
    expect(drawRow).toHaveLength(2);
    if (stage.ties.length) {
      for (const tie of stage.ties) await play.setGroupTiebreak(adminId, t.id, tie);
    }
    await play.buildKnockout(adminId, t.id);
    const semis = await fecha(4);
    expect(semis.every((m) => m.status === "ready" && m.entryAId !== null && m.entryBId !== null)).toBe(true);
    // Primeros contra segundos del otro grupo.
    const groupOf = (entryId: number) => stage.standings.find((g) => g.rows.some((r) => r.entryId === entryId))!.group;
    for (const m of semis) expect(groupOf(m.entryAId!)).not.toBe(groupOf(m.entryBId!));
    // Con la llave armada, los resultados de los grupos ya no se cambian.
    const [g1] = await fecha(1);
    await expect(play.changeResult(adminId, g1.id, g1.entryAId!, "test", false)).rejects.toThrow(/eliminatoria ya está armada/);

    // Eliminatoria hasta el campeón.
    for (const n of [4, 5]) {
      await play.launchRound(adminId, byNumber[n - 1].id);
      for (const m of await fecha(n)) await voteAll(m.id);
      await play.publishRound(adminId, byNumber[n - 1].id);
    }
    const [done] = await db.select().from(tournaments).where(eq(tournaments.id, t.id));
    expect(done.status).toBe("finished");
    expect(done.championStickerId).not.toBeNull();
    // Posiciones finales sólo para los de la eliminatoria (los eliminados en grupos, sin posición).
    const es = await db.select().from(entries).where(eq(entries.tournamentId, t.id));
    expect(es.filter((e) => e.finalPosition !== null)).toHaveLength(4);
  });
});
