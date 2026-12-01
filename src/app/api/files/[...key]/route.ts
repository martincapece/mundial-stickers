import { readFile } from "node:fs/promises";
import { localPathFor, usingBlob } from "@/server/storage";

const TYPES: Record<string, string> = { webp: "image/webp", png: "image/png", jpg: "image/jpeg", gif: "image/gif" };

/** Sólo para desarrollo local: sirve las imágenes guardadas en .uploads. */
export async function GET(_req: Request, ctx: RouteContext<"/api/files/[...key]">) {
  if (usingBlob()) return new Response("No encontrado", { status: 404 });
  const { key } = await ctx.params;
  try {
    const file = localPathFor(key.join("/"));
    const data = await readFile(file);
    const ext = file.split(".").pop() ?? "";
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("No encontrado", { status: 404 });
  }
}
