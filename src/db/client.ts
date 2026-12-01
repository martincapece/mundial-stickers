import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseMode } from "./mode";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;

function createDb(): DB {
  const mode = databaseMode();
  if (mode.kind === "pglite") {
    const client = new PGlite(mode.path);
    return drizzlePglite(client, { schema }) as unknown as DB;
  }
  const client = postgres(mode.url, { prepare: false, max: 5 });
  return drizzlePostgres(client, { schema });
}

const globalForDb = globalThis as unknown as { __mundialDb?: DB };

function getDb(): DB {
  if (!globalForDb.__mundialDb) globalForDb.__mundialDb = createDb();
  return globalForDb.__mundialDb;
}

/** Se conecta recién en el primer uso (así el build no abre la base al importar). */
export const db: DB = new Proxy({} as DB, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});
