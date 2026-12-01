import "./env";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { people } from "../src/db/schema";
import { loadDemo } from "../src/server/demo";

/**
 * Crea el admin inicial (ADMIN_USERNAME / ADMIN_PASSWORD) si no hay ninguno.
 *
 * Datos de prueba (ver src/server/demo.ts):
 * - En las versiones de prueba de Vercel (VERCEL_ENV=preview) se cargan solos.
 * - En local, con `npm run db:seed -- --demo`.
 * - En producción, nunca.
 */
async function main() {
  const username = (process.env.ADMIN_USERNAME || "martin").toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const displayName = process.env.ADMIN_NAME || "Martín";

  const [existing] = await db.select().from(people).where(eq(people.role, "admin")).limit(1);
  if (existing) {
    console.log(`✓ Ya existe un admin (@${existing.username}), no se crea otro.`);
  } else {
    if (!password) throw new Error("Definí ADMIN_PASSWORD (en .env o en Vercel) para crear el admin");
    await db
      .insert(people)
      .values({ username, displayName, role: "admin", passwordHash: await bcrypt.hash(password, 10), avatarEmoji: "👑" });
    console.log(`✓ Admin creado: @${username}`);
  }

  const env = process.env.VERCEL_ENV;
  const isLocal = !process.env.DATABASE_URL || process.env.DATABASE_URL.startsWith("pglite");
  if (env === "production") return;

  if (env === "preview") {
    if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
      console.warn("· Sin Blob en Preview: no se cargan los datos de prueba (hacen falta para las imágenes).");
      return;
    }
    // En una versión de prueba, un error con los datos de ejemplo no debe frenar el deploy.
    try {
      console.log(`· Versión de prueba: ${await loadDemo()}`);
    } catch (err) {
      console.error("· No se pudieron cargar los datos de prueba:", err);
    }
    return;
  }

  if (process.argv.includes("--demo")) {
    if (!isLocal) throw new Error("Los datos de prueba sólo se cargan en la base local o en las versiones de prueba de Vercel");
    console.log(`· ${await loadDemo()}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
