import "./env";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { databaseMode } from "../src/db/mode";

async function main() {
  const mode = databaseMode();
  if (mode.kind === "pglite") {
    console.log(`→ Migrando PGlite local (${mode.path})`);
    const client = new PGlite(mode.path);
    await migratePglite(drizzlePglite(client), { migrationsFolder: "./drizzle" });
    await client.close();
  } else {
    console.log("→ Migrando Postgres (Neon)");
    // La integración de Vercel también define la URL directa (sin pooler), mejor para migrar.
    const client = postgres(process.env.DATABASE_URL_UNPOOLED || mode.url, { prepare: false, max: 1 });
    await migratePostgres(drizzlePostgres(client), { migrationsFolder: "./drizzle" });
    await client.end();
  }
  console.log("✓ Migraciones aplicadas");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
