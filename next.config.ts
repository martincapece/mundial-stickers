import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Todo el sitio muestra datos que cambian con cada voto: renderizado dinámico clásico (sin Cache Components).
  serverExternalPackages: ["@electric-sql/pglite", "sharp"],
  experimental: {
    serverActions: {
      // Las imágenes llegan hasta 4 MB (el navegador achica las más grandes antes de subir).
      bodySizeLimit: "5mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
