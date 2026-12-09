/**
 * Datos de prueba: 13 integrantes, 27 stickers y tres ediciones en estados reales
 * (una con foto, una cargada cruce por cruce y una en juego con votos).
 * Usa los mismos servicios que la app, así que todo pasa por las reglas de verdad.
 *
 * Se usa desde el seed (versiones de prueba de Vercel y local) y desde el botón
 * "Cargar datos de prueba" del panel, que nunca aparece en producción.
 */
import "server-only";
import bcrypt from "bcryptjs";
import { and, asc, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { db } from "@/db/client";
import { matches, people, rounds, stickers, tournaments } from "@/db/schema";
import { createRng } from "@/domain/draw";
import * as play from "./play";
import { createSticker } from "./stickers";
import * as tour from "./tournaments";

const PEOPLE = ["Titi", "Daro", "Juli", "Nico", "Fede", "Lucho", "Santi", "Tomi", "Pipe", "Rami", "Gonza", "Mati", "Leo"];
const PEOPLE_COLORS = ["#ef4444", "#ec4899", "#a855f7", "#6366f1", "#3b82f6", "#06b6d4", "#10b981", "#84cc16", "#f97316", "#f5b301"];

const STICKERS = [
  "Mono Gorila",
  "Judío Cargoso",
  "Juárez Marontent",
  "Primo",
  "Titi Veneditas",
  "Oreja Violín",
  "Daro Sapo",
  "Titi Chad",
  "Carancho Anotando",
  "El Ingeniero",
  "Pibe Termo",
  "Señor Tostada",
  "Fede Fantasma",
  "Cara de Lunes",
  "El Profeta",
  "Rami Rabioso",
  "Nico Napolitano",
  "Lucho Lagarto",
  "El Abuelo",
  "Gonza Gourmet",
  "Mati Microondas",
  "Leo León",
  "Santi Siesta",
  "Tomi Tsunami",
  "Pipe Pirata",
  "Juli Jaguar",
  "El Turco",
];
const STICKER_COLORS = ["#f59e0b", "#ef4444", "#ec4899", "#a855f7", "#6366f1", "#3b82f6", "#06b6d4", "#10b981", "#84cc16", "#f97316"];

const rng = createRng("mundial-pdm-demo");
const pick = <T>(list: T[]) => list[Math.floor(rng() * list.length)];

async function stickerFile(name: string, color: string) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <circle cx="256" cy="256" r="226" fill="${color}" stroke="#ffffff" stroke-width="22"/>
    <text x="256" y="300" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="150" text-anchor="middle" fill="#ffffff">${initials}</text>
  </svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return new File([new Uint8Array(png)], `${name}.png`, { type: "image/png" });
}

async function posterFile() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900">
    <rect width="1600" height="900" fill="#1b1e25"/>
    <text x="800" y="420" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="72" text-anchor="middle" fill="#eceef2">Mundial Stickers PDM I</text>
    <text x="800" y="500" font-family="Arial, Helvetica, sans-serif" font-size="36" text-anchor="middle" fill="#9aa0ae">Foto de ejemplo del bracket (acá va el screenshot del Canva)</text>
  </svg>`;
  const jpg = await sharp(Buffer.from(svg)).jpeg().toBuffer();
  return new File([new Uint8Array(jpg)], "bracket-2024.jpg", { type: "image/jpeg" });
}

async function roundsOf(tournamentId: number) {
  return db.select().from(rounds).where(eq(rounds.tournamentId, tournamentId)).orderBy(asc(rounds.number), asc(rounds.isThirdPlace));
}

async function matchesOf(roundId: number) {
  return db.select().from(matches).where(eq(matches.roundId, roundId)).orderBy(asc(matches.position));
}

/** Cada votante elige un lado al azar (con algún favorito, para que no sea todo parejo). */
async function voteMatch(matchId: number, voterIds: number[]) {
  const [m] = await db.select().from(matches).where(eq(matches.id, matchId));
  const bias = 0.25 + rng() * 0.5;
  for (const personId of voterIds) {
    const entryId = rng() < bias ? m.entryAId! : m.entryBId!;
    await play.castVote(personId, matchId, entryId);
  }
}

/** Cierra lo que haya quedado en espera eligiendo al que iba ganando (o al primero, si hay empate). */
async function decidePending(adminId: number, roundId: number) {
  for (const m of await matchesOf(roundId)) {
    if (m.status !== "pending_decision") continue;
    const winner = (m.votesB ?? 0) > (m.votesA ?? 0) ? m.entryBId! : m.entryAId!;
    await play.decideMatch(adminId, m.id, winner);
  }
}

export async function loadDemo(): Promise<string> {
  const [admin] = await db.select().from(people).where(eq(people.role, "admin")).limit(1);
  if (!admin) throw new Error("Primero tiene que existir el admin");
  // Las ediciones son lo último que se crea: si ya hay alguna, no se toca nada.
  const [{ n: existing }] = await db.select({ n: sql<number>`count(*)::int` }).from(tournaments);
  if (existing > 0) return "Ya hay ediciones cargadas: no se cargan los datos de ejemplo.";

  // Integrantes (contraseña "demo"). Se puede retomar: los que ya existen se saltean.
  const hash = await bcrypt.hash("demo", 10);
  await db
    .insert(people)
    .values(
      PEOPLE.map((name, i) => ({ displayName: name, username: name.toLowerCase(), passwordHash: hash, avatarColor: PEOPLE_COLORS[i % PEOPLE_COLORS.length] })),
    )
    .onConflictDoNothing();
  const voterIds = (await db.select({ id: people.id }).from(people).where(eq(people.active, true))).map((p) => p.id);
  const friends = voterIds.filter((id) => id !== admin.id);

  // Stickers. También se retoma: los que ya están (por nombre) se reutilizan.
  const already = new Map((await db.select({ id: stickers.id, name: stickers.name }).from(stickers)).map((s) => [s.name, s.id]));
  const stickerIds: number[] = [];
  for (const [i, name] of STICKERS.entries()) {
    const found = already.get(name);
    if (found) {
      stickerIds.push(found);
      continue;
    }
    try {
      // Especiales: los datos de ejemplo reusan los mismos stickers en varias ediciones.
      const s = await createSticker({ name, special: true, file: await stickerFile(name, STICKER_COLORS[i % STICKER_COLORS.length]) });
      stickerIds.push(s.id);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(`No pude guardar la imagen del sticker "${name}": ${detail}`);
    }
  }

  // 2024: edición anterior con foto.
  await tour.createHistoricalTournament(admin.id, {
    name: "Mundial Stickers PDM I",
    year: 2024,
    editionNumber: 1,
    description: null,
    liveResults: false,
    poster: await posterFile(),
    championId: stickerIds[0],
    runnerUpId: stickerIds[6],
    thirdId: stickerIds[3],
  });

  // 2025: edición anterior cargada cruce por cruce.
  const t25 = await tour.createTournament(admin.id, {
    name: "Mundial Stickers PDM II",
    year: 2025,
    editionNumber: 2,
    description: null,
    liveResults: false,
    historical: true,
  });
  await tour.setEntries(t25.id, stickerIds.slice(4, 20));
  await tour.drawBracket(admin.id, t25.id, "pdm-2025");
  await tour.confirmBracket(admin.id, t25.id);
  for (const r of await roundsOf(t25.id)) {
    for (const m of await matchesOf(r.id)) {
      const fresh = (await db.select().from(matches).where(eq(matches.id, m.id)))[0];
      if (fresh.status !== "ready") continue;
      const a = 3 + Math.floor(rng() * 8);
      const b = 14 - a;
      await play.recordHistoricalResult(admin.id, m.id, a >= b ? fresh.entryAId! : fresh.entryBId!, a, b);
    }
  }


  // 2026: en juego. Primera ronda votada y publicada; octavos abiertos con votos a medias.
  const t26 = await tour.createTournament(admin.id, {
    name: "Mundial Stickers PDM III",
    year: 2026,
    editionNumber: 3,
    description: "Edición de prueba con datos de ejemplo.",
    liveResults: false,
    showVoters: true,
  });
  await tour.setEntries(t26.id, stickerIds);
  await tour.drawBracket(admin.id, t26.id, "pdm-2026");
  await tour.confirmBracket(admin.id, t26.id);
  const [r1, r2] = await roundsOf(t26.id);
  await play.launchRound(admin.id, r1.id);
  for (const m of await matchesOf(r1.id)) {
    if (m.status === "open") await voteMatch(m.id, voterIds);
  }
  await decidePending(admin.id, r1.id);
  await play.publishRound(admin.id, r1.id);
  await play.launchRound(admin.id, r2.id);
  for (const m of await matchesOf(r2.id)) {
    // Votan algunos amigos; vos (admin) y el resto todavía no.
    const some = friends.filter(() => rng() < 0.6);
    if (m.status === "open") await voteMatch(m.id, some.length ? some : [pick(friends)]);
  }
  const open = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(matches)
    .where(and(eq(matches.roundId, r2.id), eq(matches.status, "open")));
  return `Listo: ${PEOPLE.length} integrantes (contraseña "demo"), ${stickerIds.length} stickers, ediciones 2024 y 2025 terminadas y 2026 en juego con ${open[0].n} cruces de octavos para votar.`;
}
