import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./src/test/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["src/**/*.pg.test.ts", "node_modules/**"],
    env: { DATABASE_URL: "pglite:memory://" },
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
