import "server-only";
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { entries, stickerImages, stickers, tournaments } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { audit } from "./audit";
import { processStickerImage } from "./images";

export type StickerSort = "recent" | "name" | "oldest";

export type StickerRow = {
  id: number;
  name: string;
  description: string | null;
  /** Edición a la que pertenece (null = libre). */
  editionId: number | null;
  editionName: string | null;
  special: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  thumb: string | null;
  full: string | null;
  animated: boolean;
  editions: number;
};

/** Filtro por edición: todas, las libres ("none"), las especiales o las de una edición. */
export type EditionFilter = "all" | "none" | "special" | number;

export async function listStickers(
  opts: { q?: string; sort?: StickerSort; archived?: boolean; edition?: EditionFilter } = {},
): Promise<StickerRow[]> {
  const where = [opts.archived ? isNotNull(stickers.archivedAt) : isNull(stickers.archivedAt)];
  if (opts.q) where.push(ilike(stickers.name, `%${opts.q.replace(/[%_]/g, "")}%`));
  if (opts.edition === "none") where.push(isNull(stickers.editionId));
  else if (opts.edition === "special") where.push(eq(stickers.special, true));
  else if (typeof opts.edition === "number") where.push(eq(stickers.editionId, opts.edition));
  const order =
    opts.sort === "name" ? asc(stickers.name) : opts.sort === "oldest" ? asc(stickers.createdAt) : desc(stickers.createdAt);
  const rows = await db
    .select({
      id: stickers.id,
      name: stickers.name,
      description: stickers.description,
      editionId: stickers.editionId,
      editionName: tournaments.name,
      special: stickers.special,
      archivedAt: stickers.archivedAt,
      createdAt: stickers.createdAt,
      thumb: stickerImages.urlThumb,
      full: stickerImages.urlFull,
      animated: stickerImages.animated,
      editions: sql<number>`(select count(*)::int from ${entries} where ${entries.stickerId} = ${stickers.id})`,
    })
    .from(stickers)
    .leftJoin(stickerImages, eq(stickerImages.id, stickers.currentImageId))
    .leftJoin(tournaments, eq(tournaments.id, stickers.editionId))
    .where(and(...where))
    .orderBy(order, desc(stickers.id));
  return rows.map((r) => ({ ...r, animated: r.animated ?? false }));
}

/** Todos los nombres del catálogo (también los archivados), para avisar si se sube uno repetido. */
export async function listStickerNames() {
  const rows = await db.select({ name: stickers.name }).from(stickers);
  return rows.map((r) => r.name);
}

export async function getSticker(id: number) {
  const [row] = await db
    .select({ sticker: stickers, image: stickerImages })
    .from(stickers)
    .leftJoin(stickerImages, eq(stickerImages.id, stickers.currentImageId))
    .where(eq(stickers.id, id))
    .limit(1);
  return row ?? null;
}

function cleanName(raw: string) {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) throw new AppError("REQUIRED", "Poné un nombre.");
  if (name.length > 60) throw new AppError("TOO_LONG", "El nombre es demasiado largo (máximo 60).");
  return name;
}

/** Ediciones para elegir a cuál pertenece un sticker (las más nuevas primero). */
export async function editionOptions() {
  return db
    .select({ id: tournaments.id, name: tournaments.name, year: tournaments.year })
    .from(tournaments)
    .where(ne(tournaments.status, "cancelled"))
    .orderBy(desc(tournaments.year), desc(tournaments.id));
}

async function checkEdition(editionId: number | null | undefined) {
  if (editionId === null || editionId === undefined) return null;
  const [t] = await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, editionId)).limit(1);
  if (!t) throw new AppError("NOT_FOUND", "Esa edición no existe.");
  return t.id;
}

export async function createSticker(input: { name: string; description?: string | null; file: File; editionId?: number | null; special?: boolean }) {
  const name = cleanName(input.name);
  const editionId = await checkEdition(input.editionId);
  const img = await processStickerImage(input.file);
  return db.transaction(async (tx) => {
    const [s] = await tx
      .insert(stickers)
      .values({ name, description: input.description || null, editionId, special: Boolean(input.special) })
      .returning();
    const [image] = await tx.insert(stickerImages).values({ stickerId: s.id, ...img }).returning();
    await tx.update(stickers).set({ currentImageId: image.id }).where(eq(stickers.id, s.id));
    return { ...s, currentImageId: image.id, thumb: image.urlThumb };
  });
}

export async function updateSticker(
  id: number,
  input: { name: string; description: string | null; editionId?: number | null; special?: boolean },
) {
  const name = cleanName(input.name);
  const editionId = input.editionId === undefined ? undefined : await checkEdition(input.editionId);
  await db
    .update(stickers)
    .set({
      name,
      description: input.description,
      updatedAt: new Date(),
      ...(editionId !== undefined ? { editionId } : {}),
      ...(input.special !== undefined ? { special: input.special } : {}),
    })
    .where(eq(stickers.id, id));
  // El nombre también se actualiza en las ediciones que todavía no arrancaron.
  const editable = db
    .select({ id: tournaments.id })
    .from(tournaments)
    .where(inArray(tournaments.status, ["draft", "ready"]));
  await db
    .update(entries)
    .set({ displayName: name })
    .where(and(eq(entries.stickerId, id), inArray(entries.tournamentId, editable)));
}

/** Crea una versión nueva de la imagen. Las ediciones pasadas conservan la suya. */
export async function replaceStickerImage(actorId: number, id: number, file: File) {
  const img = await processStickerImage(file);
  await db.transaction(async (tx) => {
    const [s] = await tx.select().from(stickers).where(eq(stickers.id, id)).limit(1);
    if (!s) throw new AppError("NOT_FOUND", "No existe ese sticker.");
    const [image] = await tx.insert(stickerImages).values({ stickerId: id, ...img }).returning();
    await tx.update(stickers).set({ currentImageId: image.id, updatedAt: new Date() }).where(eq(stickers.id, id));
    // Las ediciones que no arrancaron usan la imagen nueva.
    const editable = tx
      .select({ id: tournaments.id })
      .from(tournaments)
      .where(inArray(tournaments.status, ["draft", "ready"]));
    await tx
      .update(entries)
      .set({ imageId: image.id })
      .where(and(eq(entries.stickerId, id), inArray(entries.tournamentId, editable)));
    await audit(tx, {
      actorId,
      action: "sticker.replace_image",
      entityType: "sticker",
      entityId: id,
      before: { imageId: s.currentImageId },
      after: { imageId: image.id },
    });
  });
}

async function activeUsage(id: number) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(entries)
    .innerJoin(tournaments, eq(tournaments.id, entries.tournamentId))
    .where(and(eq(entries.stickerId, id), inArray(tournaments.status, ["draft", "ready", "in_progress"])));
  return row.count;
}

export async function archiveSticker(actorId: number, id: number, archived: boolean) {
  if (archived && (await activeUsage(id)) > 0) {
    throw new AppError("STICKER_IN_USE", "Está inscripto en una edición que no terminó. Sacalo de ahí primero.");
  }
  await db.transaction(async (tx) => {
    await tx
      .update(stickers)
      .set({ archivedAt: archived ? new Date() : null })
      .where(eq(stickers.id, id));
    await audit(tx, { actorId, action: archived ? "sticker.archive" : "sticker.unarchive", entityType: "sticker", entityId: id });
  });
}

/** Sólo se borra si nunca participó de una edición ni es parte de un podio. Si no, hay que archivarlo. */
export async function deleteSticker(actorId: number, id: number) {
  await db.transaction(async (tx) => {
    const [used] = await tx.select({ id: entries.id }).from(entries).where(eq(entries.stickerId, id)).limit(1);
    const [podium] = await tx
      .select({ id: tournaments.id })
      .from(tournaments)
      .where(
        sql`${tournaments.championStickerId} = ${id} or ${tournaments.runnerUpStickerId} = ${id} or ${tournaments.thirdStickerId} = ${id}`,
      )
      .limit(1);
    if (used || podium) {
      throw new AppError("STICKER_IN_USE", "Este sticker ya participó de una edición: archivalo en lugar de borrarlo.");
    }
    const [s] = await tx.select().from(stickers).where(eq(stickers.id, id)).limit(1);
    if (!s) return;
    await tx.update(stickers).set({ currentImageId: null }).where(eq(stickers.id, id));
    await tx.delete(stickerImages).where(eq(stickerImages.stickerId, id));
    await tx.delete(stickers).where(eq(stickers.id, id));
    await audit(tx, { actorId, action: "sticker.delete", entityType: "sticker", entityId: id, before: { name: s.name } });
  });
}
