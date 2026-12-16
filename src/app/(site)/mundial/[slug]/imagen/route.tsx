import { ImageResponse } from "next/og";
import sharp from "sharp";
import { BracketPoster, IMAGE_PALETTE, posterSize } from "@/components/bracket/poster";
import { cachedTournamentBySlug, cachedTournamentView } from "@/server/cached";
import { loadFile } from "@/server/storage";

const toUri = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

/**
 * El póster exportable dibuja cada sticker como fondo de un cuadrado: se completa con transparente.
 * También se prepara la versión apagada, para los que quedaron afuera.
 */
async function stickerImages(buf: Buffer) {
  const square = await sharp(buf)
    .resize(160, 160, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .png()
    .toBuffer();
  const dim = await sharp(square).linear([1, 1, 1, 0.36], [0, 0, 0, 0]).png().toBuffer();
  return { normal: toUri(square), dim: toUri(dim) };
}

/**
 * Imagen del bracket para compartir por WhatsApp. Siempre con la vista pública
 * (sólo lo publicado), aunque la pida el admin.
 */
export async function GET(_req: Request, ctx: RouteContext<"/mundial/[slug]/imagen">) {
  const { slug } = await ctx.params;
  const t = await cachedTournamentBySlug(slug);
  if (!t || t.kind === "historical_photo" || t.status === "draft") return new Response("No encontrado", { status: 404 });

  const view = await cachedTournamentView(t, null);
  const images = new Map<number, { normal: string; dim: string }>();
  await Promise.all(
    view.entries.map(async (e) => {
      if (!e.png) return;
      try {
        images.set(e.id, await stickerImages(await loadFile(e.png)));
      } catch {
        // Sin imagen: se dibuja el casillero vacío.
      }
    }),
  );

  const { width, height } = posterSize(view);
  return new ImageResponse(<BracketPoster view={view} img={(e, dim) => images.get(e.id)?.[dim ? "dim" : "normal"] ?? null} palette={IMAGE_PALETTE} />, {
    width,
    height,
    headers: {
      "Cache-Control": "no-store",
      "Content-Disposition": `inline; filename="mundial-pdm-${t.slug}.png"`,
    },
  });
}
