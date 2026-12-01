/**
 * Prepara la base descartable para la prueba de estrés (ver scripts/stress.ts):
 * la borra entera, aplica las migraciones, crea un admin de prueba y carga los datos de ejemplo
 * (2026 en juego con octavos abiertos). Prende "en vivo", "resultados en tiempo real" y
 * "votos públicos" para probar el caso más pesado.
 *
 * Nunca contra Neon: se niega si la URL no es local.
 */
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db } from "../src/db/client";
import { people, tournaments } from "../src/db/schema";
import { loadDemo } from "../src/server/demo";

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  if (!/^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
    throw new Error("La prueba de estrés sólo corre contra un Postgres local descartable (se borra entero)");
  }
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  await migrate(db, { migrationsFolder: "./drizzle" });

  const password = process.env.STRESS_ADMIN_PASSWORD;
  if (!password) throw new Error("Falta STRESS_ADMIN_PASSWORD");
  await db.insert(people).values({ username: "admin", displayName: "Admin", role: "admin", passwordHash: await bcrypt.hash(password, 10) });
  console.log(`· ${await loadDemo()}`);

  const [t] = await db.update(tournaments).set({ liveBracket: true, liveResults: true, showVoters: true }).where(eq(tournaments.year, 2026)).returning();
  console.log(`· Edición ${t.slug} (id ${t.id}) con en vivo, resultados en tiempo real y votos públicos.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
