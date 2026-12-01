import { ImageResponse } from "next/og";
import { BracketPoster, IMAGE_PALETTE, posterSize } from "@/components/bracket/poster";
import { cachedTournamentBySlug, cachedTournamentView } from "@/server/cached";
import { loadFile } from "@/server/storage";

/**
 * Imagen del bracket para compartir por WhatsApp. Siempre con la vista pública
 * (sólo lo publicado), aunque la pida el admin.
 */
export async function GET(_req: Request, ctx: RouteContext<"/mundial/[slug]/imagen">) {
  const { slug } = await ctx.params;
  const t = await cachedTournamentBySlug(slug);
  if (!t || t.kind === "historical_photo" || t.status === "draft") return new Response("No encontrado", { status: 404 });

  const view = await cachedTournamentView(t, null);
  const images = new Map<number, string>();
  await Promise.all(
    view.entries.map(async (e) => {
      if (!e.png) return;
      try {
        const buf = await loadFile(e.png);
        images.set(e.id, `data:image/png;base64,${buf.toString("base64")}`);
      } catch {
        // Sin imagen: se dibuja el casillero vacío.
      }
    }),
  );

  const { width, height } = posterSize(view);
  return new ImageResponse(<BracketPoster view={view} img={(e) => images.get(e.id) ?? null} palette={IMAGE_PALETTE} />, {
    width,
    height,
    headers: {
      "Cache-Control": "no-store",
      "Content-Disposition": `inline; filename="mundial-pdm-${t.slug}.png"`,
    },
  });
}
