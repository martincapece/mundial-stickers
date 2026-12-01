import "./env";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { db } from "../src/db/client";
import { entries, people, stickerImages, stickers, tournaments, tournamentVoters } from "../src/db/schema";

/**
 * Crea el admin inicial (ADMIN_USERNAME / ADMIN_PASSWORD) si no hay ninguno.
 * Con `--demo` además carga 13 integrantes, 27 stickers de prueba y una edición en borrador (sólo local).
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

  if (process.argv.includes("--demo")) await demo();
}

const DEMO_PEOPLE = ["Titi", "Daro", "Juli", "Nico", "Fede", "Lucho", "Santi", "Tomi", "Pipe", "Rami", "Gonza", "Mati", "Leo"];
const DEMO_STICKERS = [
  "Mono Gorila",
  "Judío Cargoso",
  "Juárez Marontent",
  "Primo",
  "Titi Veneditas",
  "Oreja Violín",
  "Daro Sapo",
  "Titi Chad",
  "Carancho Anotando",
  "El Ingeniero",
  "Pibe Termo",
  "Señor Tostada",
  "Fede Fantasma",
  "Cara de Lunes",
  "El Profeta",
  "Rami Rabioso",
  "Nico Napolitano",
  "Lucho Lagarto",
  "El Abuelo",
  "Gonza Gourmet",
  "Mati Microondas",
  "Leo León",
  "Santi Siesta",
  "Tomi Tsunami",
  "Pipe Pirata",
  "Juli Jaguar",
  "El Turco",
];

const COLORS = ["#f5b301", "#ef4444", "#ec4899", "#a855f7", "#6366f1", "#3b82f6", "#06b6d4", "#10b981", "#84cc16", "#f97316"];

async function demoImage(name: string, color: string) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <circle cx="256" cy="256" r="230" fill="${color}" stroke="white" stroke-width="18"/>
    <text x="256" y="300" font-family="Arial" font-weight="900" font-size="160" text-anchor="middle" fill="white">${initials}</text>
  </svg>`;
  const base = sharp(Buffer.from(svg));
  const dir = path.join(process.cwd(), ".uploads", "stickers");
  await mkdir(dir, { recursive: true });
  const id = Math.random().toString(16).slice(2, 10);
  await writeFile(path.join(dir, `${id}-full.webp`), await base.clone().webp().toBuffer());
  await writeFile(path.join(dir, `${id}-thumb.webp`), await base.clone().resize(256).webp().toBuffer());
  await writeFile(path.join(dir, `${id}.png`), await base.clone().resize(160).png().toBuffer());
  return {
    urlFull: `/api/files/stickers/${id}-full.webp`,
    urlThumb: `/api/files/stickers/${id}-thumb.webp`,
    urlPng: `/api/files/stickers/${id}.png`,
    width: 512,
    height: 512,
    animated: false,
    bytes: 1000,
    sha256: id,
  };
}

async function demo() {
  if (process.env.DATABASE_URL && !process.env.DATABASE_URL.startsWith("pglite")) {
    throw new Error("Los datos demo son sólo para la base local (PGlite)");
  }
  const [already] = await db.select().from(people).where(eq(people.username, "titi")).limit(1);
  if (already) {
    console.log("· Los datos demo ya estaban cargados.");
    return;
  }
  const hash = await bcrypt.hash("demo", 10);
  await db.insert(people).values(
    DEMO_PEOPLE.map((name, i) => ({
      displayName: name,
      username: name.toLowerCase(),
      passwordHash: hash,
      avatarColor: COLORS[i % COLORS.length],
    })),
  );
  const ids: number[] = [];
  for (const [i, name] of DEMO_STICKERS.entries()) {
    const [s] = await db.insert(stickers).values({ name }).returning();
    const [img] = await db
      .insert(stickerImages)
      .values({ stickerId: s.id, ...(await demoImage(name, COLORS[i % COLORS.length])) })
      .returning();
    await db.update(stickers).set({ currentImageId: img.id }).where(eq(stickers.id, s.id));
    ids.push(s.id);
  }
  const [t] = await db
    .insert(tournaments)
    .values({ slug: "2026", name: "Mundial Stickers PDM III", year: 2026, editionNumber: 3, bracketSize: 32 })
    .returning();
  const all = await db.select().from(stickers);
  await db.insert(entries).values(all.map((s) => ({ tournamentId: t.id, stickerId: s.id, displayName: s.name, imageId: s.currentImageId })));
  const everyone = await db.select({ id: people.id }).from(people);
  await db.insert(tournamentVoters).values(everyone.map((p) => ({ tournamentId: t.id, personId: p.id })));
  console.log(`✓ Datos demo: ${DEMO_PEOPLE.length} integrantes (contraseña "demo"), ${ids.length} stickers y la edición 2026 en borrador`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
