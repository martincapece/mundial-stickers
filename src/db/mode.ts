/**
 * DATABASE_URL:
 *  - postgres://...  → Neon (o cualquier Postgres)
 *  - pglite:./.pglite (o vacío) → Postgres embebido en un archivo local, ideal para desarrollar sin Neon.
 */
export function databaseMode(): { kind: "pglite"; path: string } | { kind: "postgres"; url: string } {
  const url = process.env.DATABASE_URL?.trim();
  if (!url && process.env.VERCEL) {
    throw new Error("Falta DATABASE_URL: conectá la base de Neon al proyecto desde la pestaña Storage de Vercel");
  }
  if (!url || url.startsWith("pglite:")) {
    return { kind: "pglite", path: url?.slice("pglite:".length) || "./.pglite" };
  }
  return { kind: "postgres", url };
}
