/**
 * Prueba de carga de sólo lectura contra el sitio publicado (Vercel + Neon de verdad).
 * No entra con ningún usuario ni cambia nada: simula pantallas mirando el bracket en vivo
 * (consultan /api/live cada 2,5 s) y gente navegando el inicio, el bracket y la historia.
 *
 * Uso:
 *   npx tsx scripts/stress-read.ts https://tu-sitio.vercel.app 2026
 * Opcionales: STRESS_VIEWERS (30), STRESS_MINUTES (2).
 */
const [base = "", slug = "2026"] = process.argv.slice(2);
if (!/^https?:\/\//.test(base)) {
  console.error("Uso: npx tsx scripts/stress-read.ts https://tu-sitio.vercel.app 2026");
  process.exit(1);
}
const BASE = base.replace(/\/$/, "");
const VIEWERS = Number(process.env.STRESS_VIEWERS ?? 30);
const MINUTES = Number(process.env.STRESS_MINUTES ?? 2);
let PAGES = ["/", `/mundial/${slug}`, "/historico", `/mundial/${slug}`];

const live: number[] = [];
const pages: number[] = [];
const errors: string[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const end = Date.now() + MINUTES * 60_000;

async function hit(path: string, bucket: number[]) {
  const t0 = Date.now();
  try {
    const res = await fetch(BASE + path, { redirect: "manual", headers: { "user-agent": "mundial-stress-read" } });
    await res.arrayBuffer();
    bucket.push(Date.now() - t0);
    if (res.status >= 300 && !(path === "/votar" && res.status < 400)) errors.push(`${res.status} ${path}`);
  } catch (e) {
    errors.push(`${(e as Error).message} ${path}`);
  }
}

async function viewer(i: number) {
  await sleep(Math.random() * 2500);
  let n = 0;
  while (Date.now() < end) {
    await hit(`/api/live/${slug}?b=${Math.floor(Date.now() / 2000)}`, live);
    if (n++ % 4 === i % 4) await hit(PAGES[(i + n) % PAGES.length], pages);
    await sleep(2500);
  }
}

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))] ?? 0;

(async () => {
  console.log(`→ ${BASE}: ${VIEWERS} pantallas durante ${MINUTES} min (sólo lectura)`);
  // Si la edición todavía no existe (sitio sin datos), se prueban sólo las otras páginas.
  const probe = await fetch(`${BASE}/mundial/${slug}`, { redirect: "manual" });
  if (probe.status === 404) {
    console.log(`· /mundial/${slug} todavía no existe: se prueban el inicio y la historia`);
    PAGES = ["/", "/historico", "/votar"];
  }
  await Promise.all(Array.from({ length: VIEWERS }, (_, i) => viewer(i)));
  const report = {
    consultasEnVivo: { n: live.length, p50: pct(live, 50), p95: pct(live, 95), max: Math.max(0, ...live) },
    paginas: { n: pages.length, p50: pct(pages, 50), p95: pct(pages, 95), max: Math.max(0, ...pages) },
    errores: errors.length,
    ejemplosDeErrores: [...new Set(errors)].slice(0, 10),
  };
  console.log(JSON.stringify(report, null, 2));
  const ok = errors.length === 0 && pct(pages, 95) < 3000;
  console.log(ok ? "✓ PASÓ" : "✗ FALLÓ");
  process.exit(ok ? 0 : 1);
})();
