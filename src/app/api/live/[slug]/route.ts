import { cachedTournamentBySlug, cachedTournamentView } from "@/server/cached";
import { isLive, liveVersion } from "@/server/live";

/**
 * Para el bracket en vivo: las pantallas abiertas preguntan acá cada ~2,5 s si algo cambió.
 *
 * Es barato a propósito:
 * - No lee la sesión ni cookies: la respuesta es igual para todos y sólo trae datos públicos
 *   (si está en vivo y una huella de lo que ya se ve), así la CDN la puede guardar.
 * - La CDN la guarda 2 s: con todos mirando a la vez, el servidor responde ~1 vez cada 2 s.
 * - Los datos salen de la caché de lecturas, que se renueva sola con cada voto o publicación.
 */
const HEADERS = {
  "Cache-Control": "public, max-age=0, s-maxage=2, stale-while-revalidate=4",
};

export async function GET(_req: Request, ctx: RouteContext<"/api/live/[slug]">) {
  const { slug } = await ctx.params;
  const t = await cachedTournamentBySlug(slug);
  const hidden = !t || t.status === "draft" || t.kind === "historical_photo" || (t.kind === "historical_detailed" && t.status !== "finished");
  if (hidden) return Response.json({ live: false, version: null }, { headers: HEADERS });
  const view = await cachedTournamentView(t, null);
  return Response.json({ live: isLive(view), version: liveVersion(view) }, { headers: HEADERS });
}
