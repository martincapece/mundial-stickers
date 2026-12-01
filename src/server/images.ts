import "server-only";
import { createHash, randomBytes } from "node:crypto";
import sharp from "sharp";
import { AppError } from "@/lib/errors";
import { saveFile } from "./storage";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

type Detected = "png" | "jpeg" | "webp" | "gif";

/** Detecta el formato real por los primeros bytes (no confía en la extensión ni en el MIME). */
export function sniff(buf: Buffer): Detected | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buf.toString("ascii", 0, 3) === "GIF") return "gif";
  return null;
}

async function readUpload(file: File): Promise<Buffer> {
  if (file.size > MAX_UPLOAD_BYTES) throw new AppError("FILE_TOO_BIG", `"${file.name}" pesa más de 4 MB.`);
  const buf = Buffer.from(await file.arrayBuffer());
  if (!sniff(buf)) throw new AppError("NOT_AN_IMAGE", `"${file.name}" no es una imagen válida (PNG, JPG, WebP o GIF).`);
  return buf;
}

export type ProcessedSticker = {
  urlFull: string;
  urlThumb: string;
  urlPng: string;
  width: number;
  height: number;
  animated: boolean;
  bytes: number;
  sha256: string;
};

/**
 * Genera las variantes de un sticker conservando transparencia y animación:
 * - full: WebP de hasta 768 px
 * - thumb: WebP de hasta 256 px
 * - png: PNG de 160 px (primer cuadro), para la imagen exportable del bracket
 */
export async function processStickerImage(file: File): Promise<ProcessedSticker> {
  const buf = await readUpload(file);
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(buf, { animated: true }).metadata();
  } catch {
    throw new AppError("NOT_AN_IMAGE", `No pude leer "${file.name}".`);
  }
  const animated = (meta.pages ?? 1) > 1;
  const width = meta.width ?? 0;
  const height = meta.pageHeight ?? meta.height ?? 0;
  if (width < 32 || height < 32) throw new AppError("TOO_SMALL", `"${file.name}" es demasiado chica.`);
  if (width > 6000 || height > 6000) throw new AppError("TOO_LARGE", `"${file.name}" es demasiado grande.`);

  const fit = { fit: "inside" as const, withoutEnlargement: true };
  const [full, thumb, png] = await Promise.all([
    sharp(buf, { animated }).rotate().resize(768, 768, fit).webp({ quality: 85, effort: 4 }).toBuffer(),
    sharp(buf, { animated }).rotate().resize(256, 256, fit).webp({ quality: 80, effort: 4 }).toBuffer(),
    sharp(buf).rotate().resize(160, 160, fit).png({ compressionLevel: 9 }).toBuffer(),
  ]);

  const id = randomBytes(8).toString("hex");
  const [urlFull, urlThumb, urlPng] = await Promise.all([
    saveFile(`stickers/${id}-full.webp`, full, "image/webp"),
    saveFile(`stickers/${id}-thumb.webp`, thumb, "image/webp"),
    saveFile(`stickers/${id}.png`, png, "image/png"),
  ]);
  return {
    urlFull,
    urlThumb,
    urlPng,
    width,
    height,
    animated,
    bytes: buf.length,
    sha256: createHash("sha256").update(buf).digest("hex"),
  };
}

/** Foto de un bracket histórico: se guarda como WebP de hasta 2400 px. */
export async function processPoster(file: File): Promise<string> {
  const buf = await readUpload(file);
  const out = await sharp(buf)
    .rotate()
    .resize(2400, 2400, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer();
  return saveFile(`posters/${randomBytes(8).toString("hex")}.webp`, out, "image/webp");
}
