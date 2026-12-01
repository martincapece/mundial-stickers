import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Pruebas de concurrencia contra un Postgres real (ver src/server/concurrency.pg.test.ts). */
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Falta TEST_DATABASE_URL (un Postgres descartable: se borra entero)");
if (/neon\.tech|vercel/i.test(url)) throw new Error("TEST_DATABASE_URL no puede ser la base de Neon: se borra entera");

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./src/test/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.pg.test.ts"],
    env: { DATABASE_URL: url },
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
