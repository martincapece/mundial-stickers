import "server-only";
import { and, asc, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import { db, type DB } from "@/db/client";
import { entries, matches, people, rounds, stickers, tournaments, tournamentVoters, type Tournament } from "@/db/schema";
import {
  bracketSizeFor,
  describeSlotError,
  MAX_ENTRIES,
  MIN_ENTRIES,
  nextOf,
  placeEntries,
  roundSpecs,
  validateSlots,
} from "@/domain/bracket";
import { newSeed, shuffle } from "@/domain/draw";
import { groupPlan, roundRobin } from "@/domain/groups";
import { AppError } from "@/lib/errors";
import { audit } from "./audit";
import { processPoster } from "./images";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

export async function loadTournament(tx: Tx | DB, id: number, lock = false): Promise<Tournament> {
  const q = tx.select().from(tournaments).where(eq(tournaments.id, id)).limit(1);
  const [t] = lock ? await q.for("update") : await q;
  if (!t) throw new AppError("NOT_FOUND", "No existe esa edición.");
  return t;
}

function assertDraft(t: Tournament) {
  if (t.status !== "draft") throw new AppError("NOT_DRAFT", "El bracket ya está confirmado. Volvé la edición a borrador para cambiarlo.");
}

async function uniqueSlug(tx: Tx, year: number, excludeId?: number) {
  for (let i = 1; i < 50; i++) {
    const slug = i === 1 ? String(year) : `${year}-${i}`;
    const [taken] = await tx
      .select({ id: tournaments.id })
      .from(tournaments)
      .where(excludeId ? and(eq(tournaments.slug, slug), ne(tournaments.id, excludeId)) : eq(tournaments.slug, slug))
      .limit(1);
    if (!taken) return slug;
  }
  throw new AppError("SLUG", "No pude generar la dirección de la edición.");
}

export type TournamentInput = {
  name: string;
  year: number;
  editionNumber: number | null;
  description: string | null;
  liveResults: boolean;
  /** Mostrar quién votó a quién. */
  showVoters?: boolean;
  /** Cómo se muestra a cada votante: nombre o usuario. */
  voterLabel?: "name" | "username";
  /** Edición anterior cargada cruce por cruce (sin votación). */
  historical?: boolean;
  /** Eliminatoria directa o fase de grupos (sólo se elige antes de confirmar). */
  format?: "knockout" | "groups";
  groupCount?: number | null;
  groupSize?: number | null;
  groupAdvance?: number | null;
};

/** Configuración de grupos validada (o null si es eliminatoria directa). */
function groupsOf(input: TournamentInput) {
  if (input.format !== "groups" || input.historical) return null;
  const c = { groupCount: input.groupCount ?? NaN, groupSize: input.groupSize ?? NaN, advance: input.groupAdvance ?? NaN };
  const r = groupPlan(c);
  if (!r.ok) throw new AppError("INVALID_GROUPS", r.reason);
  return c;
}

/**
 * Lugares del armado: en eliminatoria, el bracket que entra en la cantidad de inscriptos;
 * en grupos, grupos × tamaño (fijo, no depende de cuántos haya inscriptos).
 */
function slotCountFor(t: Pick<Tournament, "format" | "groupCount" | "groupSize">, count: number) {
  if (t.format === "groups") return (t.groupCount ?? 0) * (t.groupSize ?? 0) || null;
  return count >= MIN_ENTRIES ? bracketSizeFor(count) : null;
}

function checkInput(input: TournamentInput) {
  if (!input.name.trim()) throw new AppError("REQUIRED", "Poné un nombre.");
  if (!Number.isInteger(input.year) || input.year < 2000 || input.year > 2100) throw new AppError("INVALID_YEAR", "Año inválido.");
}

export async function createTournament(actorId: number, input: TournamentInput) {
  checkInput(input);
  const groups = groupsOf(input);
  return db.transaction(async (tx) => {
    const slug = await uniqueSlug(tx, input.year);
    const [t] = await tx
      .insert(tournaments)
      .values({
        slug,
        name: input.name.trim(),
        year: input.year,
        editionNumber: input.editionNumber,
        description: input.description,
        liveResults: input.historical ? false : input.liveResults,
        showVoters: input.historical ? false : Boolean(input.showVoters),
        voterLabel: input.voterLabel ?? "name",
        kind: input.historical ? "historical_detailed" : "played",
        format: groups ? "groups" : "knockout",
        groupCount: groups?.groupCount ?? null,
        groupSize: groups?.groupSize ?? null,
        groupAdvance: groups?.advance ?? null,
        bracketSize: groups ? groups.groupCount * groups.groupSize : null,
      })
      .returning();
    // Padrón por defecto: todas las personas activas que pueden loguearse (no aplica a las históricas).
    const voters = input.historical
      ? []
      : await tx
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.active, true), isNotNull(people.username)));
    if (voters.length) await tx.insert(tournamentVoters).values(voters.map((v) => ({ tournamentId: t.id, personId: v.id })));
    await audit(tx, { actorId, action: "tournament.create", entityType: "tournament", entityId: t.id, tournamentId: t.id, after: input });
    return t;
  });
}

export async function updateTournament(actorId: number, id: number, input: TournamentInput) {
  checkInput(input);
  await db.transaction(async (tx) => {
    const t = await loadTournament(tx, id, true);
    const slug = t.year !== input.year ? await uniqueSlug(tx, input.year, id) : t.slug;
    // Formato y grupos: sólo en borrador. Si cambian, el armado vuelve a empezar.
    let formatPatch = {};
    if (input.format !== undefined && t.kind === "played") {
      const groups = groupsOf(input);
      const changed =
        (groups ? "groups" : "knockout") !== t.format ||
        (groups && (groups.groupCount !== t.groupCount || groups.groupSize !== t.groupSize || groups.advance !== t.groupAdvance));
      if (changed) {
        if (t.status !== "draft") throw new AppError("NOT_DRAFT", "El formato se cambia antes de confirmar. Volvé la edición a borrador.");
        const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(entries).where(eq(entries.tournamentId, id));
        const next = { format: groups ? ("groups" as const) : ("knockout" as const), groupCount: groups?.groupCount ?? null, groupSize: groups?.groupSize ?? null };
        await tx.update(entries).set({ slot: null, groupTiebreak: null }).where(eq(entries.tournamentId, id));
        formatPatch = { ...next, groupAdvance: groups?.advance ?? null, bracketSize: slotCountFor(next, n), drawMethod: null, drawSeed: null };
      }
    }
    await tx
      .update(tournaments)
      .set({
        ...formatPatch,
        name: input.name.trim(),
        year: input.year,
        slug,
        editionNumber: input.editionNumber,
        description: input.description,
        liveResults: input.liveResults,
        showVoters: Boolean(input.showVoters),
        voterLabel: input.voterLabel ?? t.voterLabel,
      })
      .where(eq(tournaments.id, id));
    await audit(tx, {
      actorId,
      action: "tournament.update",
      entityType: "tournament",
      entityId: id,
      tournamentId: id,
      before: { name: t.name, year: t.year, liveResults: t.liveResults, showVoters: t.showVoters },
      after: input,
    });
  });
}

/** Inscribe exactamente estos stickers. Cambiar la lista borra el bracket armado. */
/**
 * Cambia los stickers inscriptos.
 * - Si el bracket ya estaba armado y no cambia de tamaño, los que ya estaban no se mueven y los
 *   nuevos van a un lugar libre: contra alguien que pasaba directo (ronda previa).
 * - Si cambia de tamaño (por ejemplo, de 64 a 65 stickers), no hay forma de mantenerlo: se sortea de nuevo.
 * Con el bracket ya confirmado (y la primera ronda sin lanzar) también se puede: se vuelve a confirmar solo.
 */
export async function setEntries(id: number, stickerIds: number[], actorId: number | null = null) {
  const unique = [...new Set(stickerIds)];
  if (unique.length > MAX_ENTRIES) throw new AppError("SIZE_OUT_OF_RANGE", `Máximo ${MAX_ENTRIES} stickers.`);
  await editBracket(actorId, id, async (tx, t) => {
    const before = await readSlots(tx, t);
    const hadDraw = before.slots.some((x) => x !== null);
    const current = before.list;
    const keep = new Set(unique);
    const toRemove = current.filter((e) => !keep.has(e.stickerId)).map((e) => e.id);
    const existing = new Set(current.map((e) => e.stickerId));
    const toAdd = unique.filter((s) => !existing.has(s));
    if (toRemove.length) await tx.delete(entries).where(inArray(entries.id, toRemove));
    if (toAdd.length) {
      const rows = await tx
        .select({ id: stickers.id, name: stickers.name, imageId: stickers.currentImageId, editionId: stickers.editionId, special: stickers.special })
        .from(stickers)
        .where(inArray(stickers.id, toAdd));
      // Un sticker juega una sola edición, salvo los especiales.
      const taken = rows.find((s) => !s.special && s.editionId !== null && s.editionId !== id);
      if (taken) {
        const [other] = await tx.select({ name: tournaments.name }).from(tournaments).where(eq(tournaments.id, taken.editionId!));
        throw new AppError("STICKER_TAKEN", `"${taken.name}" ya es de otra edición (${other?.name ?? "otra"}). Marcalo como especial o cambiale la edición.`);
      }
      // Los libres quedan ligados a esta edición.
      const free = rows.filter((s) => !s.special && s.editionId === null).map((s) => s.id);
      if (free.length) await tx.update(stickers).set({ editionId: id }).where(inArray(stickers.id, free));
      await tx
        .insert(entries)
        .values(rows.map((s) => ({ tournamentId: id, stickerId: s.id, displayName: s.name, imageId: s.imageId })));
    }
    const count = unique.length;
    const size = slotCountFor(t, count);
    if (t.format === "groups" && size !== null && count > size) {
      throw new AppError("TOO_MANY", `La fase de grupos es para ${size} stickers (${t.groupCount} grupos de ${t.groupSize}): sobran ${count - size}.`);
    }

    if (hadDraw && size !== null && size === t.bracketSize) {
      // Se mantiene el sorteo: los que siguen quedan en su lugar; los nuevos, a un lugar libre.
      const { list, slots } = await readSlots(tx, t);
      const unplaced = list.filter((e) => !slots.includes(e.id)).map((e) => e.id);
      for (const entryId of unplaced) {
        const free = freeSlotFor(slots, newSeed());
        if (free === null) break;
        slots[free] = entryId;
      }
      await writeSlots(tx, id, slots);
      if (t.drawMethod === "random") await tx.update(tournaments).set({ drawMethod: "random_edited" }).where(eq(tournaments.id, id));
      return;
    }
    if (hadDraw && size !== null) {
      // Cambió el tamaño del bracket: se sortea de nuevo.
      await tx.update(tournaments).set({ bracketSize: size }).where(eq(tournaments.id, id));
      await drawInTx(tx, actorId, { ...t, bracketSize: size }, newSeed());
      return;
    }
    await tx.update(entries).set({ slot: null }).where(eq(entries.tournamentId, id));
    await tx.update(tournaments).set({ bracketSize: size, drawMethod: null, drawSeed: null }).where(eq(tournaments.id, id));
  });
}

/**
 * Un lugar libre para un sticker que llega tarde. Primero, uno cuyo compañero de cruce ya está
 * (así juega la previa contra alguien que pasaba directo); si no hay, cualquier lugar vacío.
 */
export function freeSlotFor(slots: (number | null)[], seed: string): number | null {
  const empty = slots.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
  const vsSomeone = empty.filter((i) => slots[i ^ 1] !== null);
  const pool = vsSomeone.length ? vsSomeone : empty;
  if (!pool.length) return null;
  return shuffle(pool, seed)[0];
}

export async function setVoters(actorId: number, id: number, personIds: number[]) {
  await db.transaction(async (tx) => {
    const t = await loadTournament(tx, id, true);
    if (t.status === "finished" || t.status === "cancelled") throw new AppError("CLOSED", "La edición ya terminó.");
    const before = await tx.select({ id: tournamentVoters.personId }).from(tournamentVoters).where(eq(tournamentVoters.tournamentId, id));
    await tx.delete(tournamentVoters).where(eq(tournamentVoters.tournamentId, id));
    const unique = [...new Set(personIds)];
    if (unique.length) await tx.insert(tournamentVoters).values(unique.map((personId) => ({ tournamentId: id, personId })));
    await audit(tx, {
      actorId,
      action: "tournament.voters",
      entityType: "tournament",
      entityId: id,
      tournamentId: id,
      before: before.map((b) => b.id),
      after: unique,
    });
  });
}

/**
 * Aplica un cambio al armado del bracket.
 * - En borrador: directo.
 * - Confirmada y sin arrancar: se deshace la confirmación, se aplica el cambio y se vuelve a
 *   confirmar, todo en la misma transacción. Si algo no cierra (por ejemplo, queda un sticker sin
 *   lugar), no cambia nada y se explica por qué. El bracket publicado se actualiza para todos.
 */
async function editBracket(actorId: number | null, id: number, op: (tx: Tx, t: Tournament) => Promise<void>) {
  await db.transaction(async (tx) => {
    const t = await loadTournament(tx, id, true);
    if (t.status === "ready" && t.kind === "played") {
      await unconfirmInTx(tx, t);
      await op(tx, { ...t, status: "draft" });
      await confirmInTx(tx, actorId, await loadTournament(tx, id));
      return;
    }
    assertDraft(t);
    await op(tx, t);
  });
}

async function writeSlots(tx: Tx, tournamentId: number, slots: (number | null)[]) {
  await tx.update(entries).set({ slot: null }).where(eq(entries.tournamentId, tournamentId));
  for (let slot = 0; slot < slots.length; slot++) {
    const entryId = slots[slot];
    if (entryId !== null) await tx.update(entries).set({ slot }).where(eq(entries.id, entryId));
  }
}

async function readSlots(tx: Tx, t: Tournament) {
  const list = await tx.select().from(entries).where(eq(entries.tournamentId, t.id)).orderBy(asc(entries.id));
  const size = t.bracketSize ?? 0;
  const slots: (number | null)[] = Array.from({ length: size }, () => null);
  for (const e of list) if (e.slot !== null && e.slot < size) slots[e.slot] = e.id;
  return { list, slots };
}

export async function drawBracket(actorId: number, id: number, seed = newSeed()) {
  await editBracket(actorId, id, (tx, t) => drawInTx(tx, actorId, t, seed));
}

async function drawInTx(tx: Tx, actorId: number | null, t: Tournament, seed: string) {
  const { list } = await readSlots(tx, t);
  if (list.length < MIN_ENTRIES) throw new AppError("SIZE_OUT_OF_RANGE", `Inscribí al menos ${MIN_ENTRIES} stickers.`);
  const size = slotCountFor(t, list.length)!;
  const order = shuffle(
    list.map((e) => e.id),
    seed,
  );
  // En grupos, se reparten en orden: los primeros N al grupo A, los siguientes al B...
  const slots = t.format === "groups" ? Array.from({ length: size }, (_, i) => order[i] ?? null) : placeEntries(order, size);
  await writeSlots(tx, t.id, slots);
  await tx.update(tournaments).set({ bracketSize: size, drawMethod: "random", drawSeed: seed }).where(eq(tournaments.id, t.id));
  await audit(tx, { actorId, action: "tournament.draw", entityType: "tournament", entityId: t.id, tournamentId: t.id, after: { seed } });
}

export async function clearBracket(id: number) {
  await editBracket(null, id, async (tx) => {
    await tx.update(entries).set({ slot: null }).where(eq(entries.tournamentId, id));
    await tx.update(tournaments).set({ drawMethod: "manual", drawSeed: null }).where(eq(tournaments.id, id));
  });
}

/** Intercambia el contenido de dos lugares del bracket (un sticker o un BYE). */
export async function swapSlots(id: number, a: number, b: number) {
  await editBracket(null, id, async (tx, t) => {
    const size = t.bracketSize ?? 0;
    if (![a, b].every((s) => Number.isInteger(s) && s >= 0 && s < size) || a === b) {
      throw new AppError("INVALID_SLOT", "Lugar inválido.");
    }
    const { slots } = await readSlots(tx, t);
    [slots[a], slots[b]] = [slots[b], slots[a]];
    await writeSlots(tx, id, slots);
    if (t.drawMethod === "random") await tx.update(tournaments).set({ drawMethod: "random_edited" }).where(eq(tournaments.id, id));
  });
}

/** Ubica un sticker en un lugar. Si estaba ocupado, el que estaba pasa al lugar viejo del sticker (o queda sin ubicar). */
export async function placeEntry(id: number, entryId: number, slot: number) {
  await editBracket(null, id, async (tx, t) => {
    const size = t.bracketSize ?? 0;
    if (!Number.isInteger(slot) || slot < 0 || slot >= size) throw new AppError("INVALID_SLOT", "Lugar inválido.");
    const { list, slots } = await readSlots(tx, t);
    const entry = list.find((e) => e.id === entryId);
    if (!entry) throw new AppError("NOT_FOUND", "Ese sticker no está inscripto.");
    const from = slots.indexOf(entryId);
    const occupant = slots[slot];
    slots[slot] = entryId;
    if (from >= 0) slots[from] = occupant;
    await writeSlots(tx, id, slots);
    await tx
      .update(tournaments)
      .set({ drawMethod: t.drawMethod === "random" || t.drawMethod === "random_edited" ? "random_edited" : "manual" })
      .where(eq(tournaments.id, id));
  });
}

export async function unplaceSlot(id: number, slot: number) {
  await editBracket(null, id, async (tx, t) => {
    const { slots } = await readSlots(tx, t);
    if (slot < 0 || slot >= slots.length) throw new AppError("INVALID_SLOT", "Lugar inválido.");
    slots[slot] = null;
    await writeSlots(tx, id, slots);
  });
}

/** Confirma el bracket: genera todas las rondas y cruces y resuelve los BYE. */
export async function confirmBracket(actorId: number, id: number) {
  await db.transaction(async (tx) => {
    const t = await loadTournament(tx, id, true);
    assertDraft(t);
    await confirmInTx(tx, actorId, t);
  });
}

async function confirmInTx(tx: Tx, actorId: number | null, t: Tournament) {
  if (t.format === "groups") return confirmGroupsInTx(tx, actorId, t);
  const id = t.id;
  const { list, slots } = await readSlots(tx, t);
  if (list.length < MIN_ENTRIES) throw new AppError("SIZE_OUT_OF_RANGE", `Inscribí al menos ${MIN_ENTRIES} stickers.`);
  const size = bracketSizeFor(list.length);
  if (t.bracketSize !== size) throw new AppError("BRACKET_INCOMPLETE", "El bracket no está armado. Sorteá o ubicá los stickers.");
  const names = new Map(list.map((e) => [e.id, e.displayName]));
  const errors = validateSlots(
    slots,
    list.map((e) => e.id),
    size,
  );
  if (errors.length) {
    throw new AppError("BRACKET_INCOMPLETE", describeSlotError(errors[0], (i) => names.get(i) ?? "un sticker"));
  }
  const [{ voters }] = await tx
    .select({ voters: sql<number>`count(*)::int` })
    .from(tournamentVoters)
    .where(eq(tournamentVoters.tournamentId, id));
  if (voters === 0 && t.kind === "played") throw new AppError("NO_VOTERS", "El padrón está vacío: agregá a quienes votan.");

  const firstRoundId = await createKnockout(tx, id, roundSpecs(size, list.length), 0, slots);

  // BYE: pasa directo y avanza.
  const now = new Date();
  const firstRound = await tx.select().from(matches).where(eq(matches.roundId, firstRoundId));
  for (const m of firstRound) {
    if (m.entryAId !== null && m.entryBId !== null) continue;
    const winner = (m.entryAId ?? m.entryBId)!;
    await tx
      .update(matches)
      .set({ status: "published", isBye: true, winnerEntryId: winner, resolution: "bye", decidedAt: now, publishedAt: now })
      .where(eq(matches.id, m.id));
    await advanceWinner(tx, m.nextMatchId, m.nextSlot, winner);
  }

  await tx.update(tournaments).set({ status: "ready", confirmedAt: now, bracketSize: size }).where(eq(tournaments.id, id));
  await audit(tx, {
    actorId,
    action: "tournament.confirm",
    entityType: "tournament",
    entityId: id,
    tournamentId: id,
    after: { size, entries: list.length, drawMethod: t.drawMethod, seed: t.drawSeed },
  });
}

/**
 * Crea las rondas y cruces de una eliminatoria, enlazados (cada ganador sabe a qué cruce va).
 * `offset`: rondas que ya hay antes (las fechas de la fase de grupos). Con `slots`, la primera
 * ronda ya tiene a sus stickers; sin ellos, queda vacía hasta que se arme la llave.
 * Devuelve el id de la primera ronda.
 */
async function createKnockout(tx: Tx, id: number, specs: ReturnType<typeof roundSpecs>, offset: number, slots: (number | null)[] | null) {
  const total = specs.length;
  const roundIds = new Map<number, number>();
  for (const spec of specs) {
    const [r] = await tx.insert(rounds).values({ tournamentId: id, number: offset + spec.number, name: spec.name }).returning();
    roundIds.set(spec.number, r.id);
  }
  // De la final hacia atrás, para conocer el id del cruce siguiente.
  const matchIds = new Map<string, number>();
  const key = (r: number, p: number) => `${r}:${p}`;
  for (let r = total; r >= 1; r--) {
    const spec = specs[r - 1];
    const values = Array.from({ length: spec.matchCount }, (_, p) => {
      const next = nextOf(r, p, total);
      const a = r === 1 && slots ? slots[2 * p] : null;
      const b = r === 1 && slots ? slots[2 * p + 1] : null;
      return {
        tournamentId: id,
        roundId: roundIds.get(r)!,
        position: p,
        entryAId: a,
        entryBId: b,
        nextMatchId: next ? matchIds.get(key(next.round, next.position))! : null,
        nextSlot: next?.slot ?? null,
        status: (r === 1 && a !== null && b !== null ? "ready" : "waiting") as "ready" | "waiting",
      };
    });
    const inserted = await tx.insert(matches).values(values).returning({ id: matches.id, position: matches.position });
    for (const m of inserted) matchIds.set(key(r, m.position), m.id);
  }
  return roundIds.get(1)!;
}

/**
 * Confirma una edición con fase de grupos: genera las fechas (todos contra todos en cada grupo)
 * y la eliminatoria vacía, que se completa cuando termina la fase de grupos.
 */
async function confirmGroupsInTx(tx: Tx, actorId: number | null, t: Tournament) {
  const id = t.id;
  const g = t.groupCount ?? 0;
  const size = t.groupSize ?? 0;
  const plan = groupPlan({ groupCount: g, groupSize: size, advance: t.groupAdvance ?? 0 });
  if (!plan.ok) throw new AppError("INVALID_GROUPS", plan.reason);
  const { list, slots } = await readSlots(tx, t);
  if (list.length !== plan.plan.entrants) {
    throw new AppError("BRACKET_INCOMPLETE", `La fase de grupos es para ${plan.plan.entrants} stickers y hay ${list.length} inscriptos.`);
  }
  if (slots.length !== plan.plan.entrants || slots.some((s) => s === null)) {
    throw new AppError("BRACKET_INCOMPLETE", "Faltan ubicar stickers en los grupos. Sorteá o ubicalos a mano.");
  }
  const [{ voters }] = await tx
    .select({ voters: sql<number>`count(*)::int` })
    .from(tournamentVoters)
    .where(eq(tournamentVoters.tournamentId, id));
  if (voters === 0) throw new AppError("NO_VOTERS", "El padrón está vacío: agregá a quienes votan.");

  const days = roundRobin(size);
  for (const [d, day] of days.entries()) {
    const [r] = await tx.insert(rounds).values({ tournamentId: id, number: d + 1, name: `Fecha ${d + 1}`, stage: "group" }).returning();
    let position = 0;
    const values = [];
    for (let gi = 0; gi < g; gi++) {
      for (const [i, j] of day) {
        values.push({
          tournamentId: id,
          roundId: r.id,
          position: position++,
          groupIndex: gi,
          entryAId: slots[gi * size + i],
          entryBId: slots[gi * size + j],
          status: "ready" as const,
        });
      }
    }
    await tx.insert(matches).values(values);
  }
  await createKnockout(tx, id, roundSpecs(plan.plan.knockoutSize), days.length, null);

  const now = new Date();
  await tx.update(tournaments).set({ status: "ready", confirmedAt: now }).where(eq(tournaments.id, id));
  await audit(tx, {
    actorId,
    action: "tournament.confirm",
    entityType: "tournament",
    entityId: id,
    tournamentId: id,
    after: { format: "groups", groups: g, size, advance: t.groupAdvance, entries: list.length, seed: t.drawSeed },
  });
}

/** Escribe el ganador en el cruce siguiente y lo deja "ready" si ya tiene a sus dos stickers. */
export async function advanceWinner(tx: Tx, nextMatchId: number | null, slot: "a" | "b" | null, winner: number | null) {
  if (nextMatchId === null || slot === null) return;
  const [next] = await tx.select().from(matches).where(eq(matches.id, nextMatchId)).limit(1).for("update");
  const a = slot === "a" ? winner : next.entryAId;
  const b = slot === "b" ? winner : next.entryBId;
  const status = next.status === "waiting" || next.status === "ready" ? (a !== null && b !== null ? "ready" : "waiting") : next.status;
  await tx.update(matches).set({ entryAId: a, entryBId: b, status }).where(eq(matches.id, nextMatchId));
}

export async function revertToDraft(actorId: number, id: number) {
  await db.transaction(async (tx) => {
    const t = await loadTournament(tx, id, true);
    await unconfirmInTx(tx, t);
    await audit(tx, { actorId, action: "tournament.revert", entityType: "tournament", entityId: id, tournamentId: id });
  });
}

/** Deshace la confirmación (borra rondas y cruces). Sólo si todavía no se votó ni se cargó ningún resultado. */
async function unconfirmInTx(tx: Tx, t: Tournament) {
  if (t.status !== "ready") throw new AppError("VOTING_STARTED", "Sólo se puede cambiar antes de lanzar la primera ronda.");
  const [started] = await tx
    .select({ id: matches.id })
    .from(matches)
    .where(and(eq(matches.tournamentId, t.id), or(isNotNull(matches.openedAt), and(eq(matches.isBye, false), isNotNull(matches.winnerEntryId)))))
    .limit(1);
  if (started) throw new AppError("VOTING_STARTED", "Ya se votó (o se cargó un resultado) en esta edición.");
  await tx.delete(matches).where(eq(matches.tournamentId, t.id));
  await tx.delete(rounds).where(eq(rounds.tournamentId, t.id));
  await tx.update(tournaments).set({ status: "draft", confirmedAt: null, thirdPlace: "undecided" }).where(eq(tournaments.id, t.id));
}

export async function cancelTournament(actorId: number, id: number, reason: string | null) {
  await db.transaction(async (tx) => {
    const t = await loadTournament(tx, id, true);
    if (t.status === "finished" || t.status === "cancelled") throw new AppError("CLOSED", "La edición ya terminó.");
    await tx.update(tournaments).set({ status: "cancelled" }).where(eq(tournaments.id, id));
    await audit(tx, { actorId, action: "tournament.cancel", entityType: "tournament", entityId: id, tournamentId: id, reason });
  });
}

/** Borrar sólo se permite en borradores y en ediciones históricas (las jugadas se cancelan). */
export async function deleteTournament(actorId: number, id: number) {
  await db.transaction(async (tx) => {
    const t = await loadTournament(tx, id, true);
    if (t.status !== "draft" && t.kind === "played") {
      throw new AppError("NOT_DELETABLE", "Sólo se pueden borrar borradores. Esta edición se puede cancelar.");
    }
    // Sus stickers quedan libres.
    await tx.update(stickers).set({ editionId: null }).where(eq(stickers.editionId, id));
    await tx.delete(tournaments).where(eq(tournaments.id, id));
    await audit(tx, { actorId, action: "tournament.delete", entityType: "tournament", entityId: id, before: { name: t.name, year: t.year } });
  });
}

export type PodiumPick = { stickerId: number } | null;

/** Edición histórica rápida: foto del bracket + podio. Queda finalizada. */
export async function createHistoricalTournament(
  actorId: number,
  input: TournamentInput & { poster: File | null; championId: number; runnerUpId: number; thirdId: number | null },
) {
  checkInput(input);
  if (input.championId === input.runnerUpId) throw new AppError("INVALID", "El campeón y el subcampeón tienen que ser distintos.");
  const posterUrl = input.poster ? await processPoster(input.poster) : null;
  return db.transaction(async (tx) => {
    const slug = await uniqueSlug(tx, input.year);
    const now = new Date();
    const [t] = await tx
      .insert(tournaments)
      .values({
        slug,
        name: input.name.trim(),
        year: input.year,
        editionNumber: input.editionNumber,
        description: input.description,
        kind: "historical_photo",
        posterUrl,
        status: "finished",
        championStickerId: input.championId,
        runnerUpStickerId: input.runnerUpId,
        thirdStickerId: input.thirdId,
        confirmedAt: now,
        startedAt: now,
        finishedAt: now,
      })
      .returning();
    await audit(tx, {
      actorId,
      action: "tournament.historical",
      entityType: "tournament",
      entityId: t.id,
      tournamentId: t.id,
      after: { name: t.name, year: t.year, championId: input.championId, runnerUpId: input.runnerUpId, thirdId: input.thirdId },
    });
    return t;
  });
}

export async function updateHistoricalTournament(
  actorId: number,
  id: number,
  input: TournamentInput & { poster: File | null; championId: number; runnerUpId: number; thirdId: number | null },
) {
  checkInput(input);
  if (input.championId === input.runnerUpId) throw new AppError("INVALID", "El campeón y el subcampeón tienen que ser distintos.");
  const posterUrl = input.poster ? await processPoster(input.poster) : null;
  await db.transaction(async (tx) => {
    const t = await loadTournament(tx, id, true);
    if (t.kind !== "historical_photo") throw new AppError("INVALID", "Esta edición no es histórica.");
    const slug = t.year !== input.year ? await uniqueSlug(tx, input.year, id) : t.slug;
    await tx
      .update(tournaments)
      .set({
        name: input.name.trim(),
        year: input.year,
        slug,
        editionNumber: input.editionNumber,
        description: input.description,
        posterUrl: posterUrl ?? t.posterUrl,
        championStickerId: input.championId,
        runnerUpStickerId: input.runnerUpId,
        thirdStickerId: input.thirdId,
      })
      .where(eq(tournaments.id, id));
    await audit(tx, {
      actorId,
      action: "tournament.update",
      entityType: "tournament",
      entityId: id,
      tournamentId: id,
      before: { championId: t.championStickerId, runnerUpId: t.runnerUpStickerId, thirdId: t.thirdStickerId },
      after: { championId: input.championId, runnerUpId: input.runnerUpId, thirdId: input.thirdId },
    });
  });
}
