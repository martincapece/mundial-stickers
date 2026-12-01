import "server-only";
import { put } from "@vercel/blob";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Almacenamiento de imágenes:
 * - Con Vercel Blob conectado → Vercel Blob, servido por CDN. Puede venir como
 *   BLOB_READ_WRITE_TOKEN (forma clásica) o como BLOB_STORE_ID, que se autentica con el
 *   token OIDC que Vercel le da a cada deploy (forma nueva).
 * - Sin token (desarrollo local) → carpeta .uploads, servida por /api/files/...
 */
const LOCAL_DIR = path.join(process.cwd(), ".uploads");
const LOCAL_PREFIX = "/api/files/";

export function usingBlob() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

export async function saveFile(key: string, data: Buffer, contentType: string): Promise<string> {
  if (usingBlob()) {
    const blob = await put(key, data, {
      access: "public",
      contentType,
      addRandomSuffix: true,
      cacheControlMaxAge: 60 * 60 * 24 * 365,
    });
    return blob.url;
  }
  if (process.env.VERCEL) {
    throw new Error("Falta conectar Vercel Blob al proyecto (no hay BLOB_STORE_ID ni BLOB_READ_WRITE_TOKEN) para guardar imágenes");
  }
  const file = localPathFor(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data);
  return LOCAL_PREFIX + key;
}

/** Lee un archivo guardado (para armar la imagen exportable). */
export async function loadFile(url: string): Promise<Buffer> {
  if (url.startsWith(LOCAL_PREFIX)) return readFile(localPathFor(url.slice(LOCAL_PREFIX.length)));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No pude leer ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

export function localPathFor(key: string): string {
  const file = path.normalize(path.join(LOCAL_DIR, key));
  if (!file.startsWith(LOCAL_DIR + path.sep)) throw new Error("Ruta inválida");
  return file;
}
