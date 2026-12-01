import "./scripts/env";
import { defineConfig } from "drizzle-kit";

// Solo se usa para generar migraciones SQL (`npm run db:generate`).
// Aplicarlas: `npm run db:migrate` (funciona con Neon y con PGlite local).
export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
});
