import "server-only";
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, sql } from "drizzle-orm";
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
  archivedAt: Date | null;
  createdAt: Date;
  thumb: string | null;
  full: string | null;
  animated: boolean;
  editions: number;
};

export async function listStickers(opts: { q?: string; sort?: StickerSort; archived?: boolean } = {}): Promise<StickerRow[]> {
  const where = [opts.archived ? isNotNull(stickers.archivedAt) : isNull(stickers.archivedAt)];
  if (opts.q) where.push(ilike(stickers.name, `%${opts.q.replace(/[%_]/g, "")}%`));
  const order =
    opts.sort === "name" ? asc(stickers.name) : opts.sort === "oldest" ? asc(stickers.createdAt) : desc(stickers.createdAt);
  const rows = await db
    .select({
      id: stickers.id,
      name: stickers.name,
      description: stickers.description,
      archivedAt: stickers.archivedAt,
      createdAt: stickers.createdAt,
      thumb: stickerImages.urlThumb,
      full: stickerImages.urlFull,
      animated: stickerImages.animated,
      editions: sql<number>`(select count(*)::int from ${entries} where ${entries.stickerId} = ${stickers.id})`,
    })
    .from(stickers)
    .leftJoin(stickerImages, eq(stickerImages.id, stickers.currentImageId))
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

export async function createSticker(input: { name: string; description?: string | null; file: File }) {
  const name = cleanName(input.name);
  const img = await processStickerImage(input.file);
  return db.transaction(async (tx) => {
    const [s] = await tx.insert(stickers).values({ name, description: input.description || null }).returning();
    const [image] = await tx.insert(stickerImages).values({ stickerId: s.id, ...img }).returning();
    await tx.update(stickers).set({ currentImageId: image.id }).where(eq(stickers.id, s.id));
    return { ...s, currentImageId: image.id, thumb: image.urlThumb };
  });
}

export async function updateSticker(id: number, input: { name: string; description: string | null }) {
  const name = cleanName(input.name);
  await db
    .update(stickers)
    .set({ name, description: input.description, updatedAt: new Date() })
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
