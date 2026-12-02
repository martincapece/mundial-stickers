/**
 * Prueba de estrés "noche del Mundial": un Chrome de verdad por persona, todos a la vez.
 *
 * - 14 votantes (13 amigos + el admin) entran, votan todos sus cruces, a veces cambian
 *   o quitan el voto, y vuelven a mirar si hay cruces nuevos.
 * - El admin, en otra pestaña, hace lo de la noche: sentencia un cruce por ronda, decide
 *   los empates, publica y lanza la ronda siguiente, hasta que hay campeón.
 * - N pantallas sin usuario miran el bracket y el inicio, y recargan cada tanto (la tele, los celulares).
 *
 * Se mide cuánto tarda el servidor en cada voto y en cada página, los errores (5xx,
 * errores de la página, mensajes de error en pantalla) y si las pantallas ven al campeón al recargar.
 *
 * Uso (ver docs/ESTRES.md): STRESS_URL=http://localhost:3200 STRESS_ADMIN_PASSWORD=... npx tsx scripts/stress.ts
 * Con datos reales (una copia de la base): STRESS_USERS=ana,beto,... STRESS_USER_PASSWORD=... STRESS_ADMIN_USER=...
 */
import { writeFileSync } from "node:fs";
import { chromium, type BrowserContext, type Locator, type Page } from "playwright-core";

const BASE = (process.env.STRESS_URL ?? "http://localhost:3200").replace(/\/$/, "");
const SLUG = process.env.STRESS_SLUG ?? "2026";
const ADMIN_PASSWORD = process.env.STRESS_ADMIN_PASSWORD ?? "";
const ADMIN_USER = process.env.STRESS_ADMIN_USER ?? "admin";
// Por defecto, los integrantes de los datos de ejemplo (contraseña "demo").
const FRIENDS = process.env.STRESS_USERS?.split(",").map((u) => u.trim()).filter(Boolean) ?? [
  "titi", "daro", "juli", "nico", "fede", "lucho", "santi", "tomi", "pipe", "rami", "gonza", "mati", "leo",
];
const FRIENDS_PASSWORD = process.env.STRESS_USER_PASSWORD ?? "demo";
const SPECTATORS = Number(process.env.STRESS_SPECTATORS ?? 14);
const MAX_MINUTES = Number(process.env.STRESS_MINUTES ?? 15);
const CHROME = process.env.STRESS_CHROME ?? "chrome";
const REPORT = process.env.STRESS_REPORT ?? "stress-report.json";

const stats = {
  votes: 0,
  changes: 0,
  removes: 0,
  ignoredTaps: 0, // toques mientras se guardaba el anterior (la pantalla los ignora)
  lateVotes: 0, // "ya cerró": esperado cuando el admin sentencia o cierra
  voteMs: [] as number[],
  pageMs: [] as number[],
  screenMs: [] as number[],
  adminMs: [] as number[],
  adminActions: [] as string[],
  errors: [] as string[],
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jitter = (min: number, max: number) => sleep(min + Math.random() * (max - min));
let done = false;
const started = Date.now();
const elapsed = () => `${((Date.now() - started) / 1000).toFixed(0)}s`;

function fail(who: string, what: string) {
  stats.errors.push(`[${elapsed()}] ${who}: ${what}`);
  console.log(`  ✗ ${who}: ${what}`);
}

/** Registra todo lo que salga mal en una pestaña. */
function watch(page: Page, who: string) {
  page.on("pageerror", (e) => fail(who, `error en la página: ${e.message}`));
  page.on("response", (r) => {
    if (r.status() >= 500) fail(who, `HTTP ${r.status()} en ${r.request().method()} ${r.url().replace(BASE, "")}`);
  });
  page.on("dialog", (d) => d.accept()); // confirmaciones del admin
}

async function timed<T>(bucket: number[], fn: () => Promise<T>) {
  const t0 = Date.now();
  const r = await fn();
  bucket.push(Date.now() - t0);
  return r;
}

async function login(page: Page, user: string, password: string) {
  await page.goto(`${BASE}/entrar`);
  await page.fill("#username", user);
  await page.fill("#password", password);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/entrar"), { timeout: 30_000 }), page.click("button:has-text('Entrar')")]);
}

/**
 * Toca un botón y espera la respuesta de la acción del servidor (POST).
 * Si el botón está deshabilitado (el cruce ya cerró), no es un error: devuelve "closed".
 */
async function action(page: Page, bucket: number[], target: Locator): Promise<"ok" | "closed"> {
  // Mientras se guarda el toque anterior, la pantalla ignora otro (para no votar dos veces).
  // Como haría una persona: si no pasó nada, vuelve a tocar.
  for (let attempt = 0; attempt < 5; attempt++) {
    if (!(await target.count()) || (await target.isDisabled())) return "closed";
    const t0 = Date.now();
    const response = page.waitForResponse((r) => r.request().method() === "POST" && r.url().startsWith(BASE), { timeout: 6_000 });
    try {
      await target.click({ timeout: 5_000 });
    } catch (e) {
      response.catch(() => {});
      if (await target.isDisabled().catch(() => true)) return "closed";
      throw e;
    }
    const res = await response.catch(() => null);
    if (!res) {
      stats.ignoredTaps++;
      await sleep(500);
      continue;
    }
    bucket.push(Date.now() - t0);
    if (res.status() >= 400) throw new Error(`HTTP ${res.status()}`);
    return "ok";
  }
  throw new Error("el servidor no respondió después de 5 toques");
}

async function screenError(page: Page) {
  const el = page.locator("p.text-danger, p.bg-danger\\/10").first();
  return (await el.count()) ? ((await el.textContent()) ?? "").trim() : "";
}

/* ───────────────────────────── Votante ───────────────────────────── */

async function voter(ctx: BrowserContext, user: string, password: string) {
  const page = await ctx.newPage();
  watch(page, user);
  await login(page, user, password);
  const pref = (matchId: number) => (matchId * 31 + user.length * 7 + user.charCodeAt(0)) % 2;

  while (!done) {
    try {
      await timed(stats.pageMs, () => page.goto(`${BASE}/votar`));
      const links = [...new Set(await page.locator("main a[href^='/cruce/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!)))];
      if (!links.length) {
        await jitter(1500, 3500);
        continue;
      }
      for (const href of links) {
        if (done) break;
        await timed(stats.pageMs, () => page.goto(`${BASE}${href}`));
        const buttons = page.locator("button[aria-label^='Votar a']");
        if ((await buttons.count()) < 2 || (await buttons.first().isDisabled())) continue; // ya cerró
        const id = Number(href.split("/").pop());
        const pick = (side: number) => page.locator("button[aria-label^='Votar a'], button[aria-pressed='true']").nth(side);
        await jitter(200, 1200); // lo que tarda en decidirse

        let r = await action(page, stats.voteMs, pick(pref(id)));
        if (r === "ok") stats.votes++;
        const roll = Math.random();
        if (r === "ok" && roll < 0.2) {
          // Se arrepiente y vuelve.
          await jitter(300, 900);
          r = await action(page, stats.voteMs, pick(1 - pref(id)));
          if (r === "ok") {
            await jitter(300, 900);
            r = await action(page, stats.voteMs, pick(pref(id)));
            stats.changes += 2;
          }
        } else if (r === "ok" && roll < 0.3) {
          // Quita el voto y lo vuelve a poner.
          r = await action(page, stats.voteMs, page.locator("button:has-text('Quitar mi voto')"));
          if (r === "ok") {
            await jitter(300, 900);
            r = await action(page, stats.voteMs, pick(pref(id)));
            stats.removes++;
          }
        }
        if (r === "closed") stats.lateVotes++;
        await sleep(400);
        const err = await screenError(page);
        if (err) {
          if (/cerró|cerrad/i.test(err)) stats.lateVotes++;
          else fail(user, `mensaje en pantalla: ${err}`);
        }
      }
    } catch (e) {
      if (!done) fail(user, (e as Error).message.split("\n")[0]);
      await sleep(1000);
    }
  }
}

/* ───────────────────────────── Admin ───────────────────────────── */

async function admin(ctx: BrowserContext, tournamentId: number) {
  const page = await ctx.newPage();
  watch(page, "admin");
  await login(page, ADMIN_USER, ADMIN_PASSWORD);
  const sentenced = new Set<string>();
  let launches = 0;
  let launchedAt = Date.now();
  const log = (s: string) => {
    stats.adminActions.push(`[${elapsed()}] ${s}`);
    console.log(`  · admin: ${s}`);
  };

  while (!done) {
    try {
      await timed(stats.pageMs, () => page.goto(`${BASE}/admin/ediciones/${tournamentId}`));

      // 1) Empates o cruces en espera: elige al primero.
      const pendingBox = page.locator("div.mt-3", { hasText: /Elegí al ganador/ }).first();
      if (await pendingBox.count()) {
        const btn = pendingBox.locator("button:not([disabled])").first();
        const name = (await btn.textContent())?.trim();
        await action(page, stats.adminMs, btn);
        log(`decide un empate/espera: ${name}`);
        continue;
      }

      // 2) Publicar resultados.
      const publish = page.locator("button:has-text('Publicar resultados'):not([disabled])").first();
      if (await publish.count()) {
        await action(page, stats.adminMs, publish);
        log("publica la ronda");
        await sleep(1500);
        continue;
      }

      // 3) Lanzar la ronda siguiente.
      const launch = page.locator("button:has-text('Lanzar ronda'):not([disabled])").first();
      if (await launch.count()) {
        await action(page, stats.adminMs, launch);
        log("lanza la ronda siguiente");
        launches++;
        launchedAt = Date.now();
        continue;
      }

      // 4) Sentencia un cruce por ronda mientras la gente vota.
      const open = page.locator("button:has-text('Sentenciar este cruce')");
      const key = `ronda-${launches}`;
      if ((await open.count()) >= 1 && !sentenced.has(key) && Date.now() - launchedAt > 4000) {
        await open.first().click();
        const gana = page.locator("div.rounded-lg.border", { hasText: "¿Quién gana?" }).locator("button:has-text('Gana')").first();
        if (await gana.count()) {
          const name = (await gana.textContent())?.trim();
          try {
            await action(page, stats.adminMs, gana);
            log(`sentencia un cruce: ${name}`);
          } catch (e) {
            log(`no pudo sentenciar (seguramente ya cerró solo): ${(e as Error).message.split("\n")[0]}`);
          }
          sentenced.add(key);
        }
      }
      const err = await screenError(page);
      if (err && !/abierto|cerró/i.test(err)) fail("admin", `mensaje en pantalla: ${err}`);
    } catch (e) {
      if (!done) fail("admin", (e as Error).message.split("\n")[0]);
    }
    await jitter(1500, 2500);
  }
}

/* ───────────────────────────── Pantallas ───────────────────────────── */

/** Una pantalla mirando el bracket (o el inicio) que se recarga cada 15 a 30 s, como haría alguien. */
async function spectator(ctx: BrowserContext, i: number) {
  const page = await ctx.newPage();
  watch(page, `pantalla ${i}`);
  const url = i % 3 === 2 ? `${BASE}/` : `${BASE}/mundial/${SLUG}`;
  await timed(stats.screenMs, () => page.goto(url));
  (async () => {
    while (!done) {
      await jitter(15_000, 30_000);
      if (done) break;
      try {
        await timed(stats.screenMs, () => page.reload());
      } catch (e) {
        if (!done) fail(`pantalla ${i}`, (e as Error).message.split("\n")[0]);
      }
    }
  })();
  return page;
}

/* ───────────────────────────── Main ───────────────────────────── */

async function main() {
  if (!ADMIN_PASSWORD) throw new Error("Falta STRESS_ADMIN_PASSWORD");
  const tournamentId = Number(process.env.STRESS_TOURNAMENT_ID);
  if (!tournamentId) throw new Error("Falta STRESS_TOURNAMENT_ID");

  console.log(`→ ${BASE}: ${FRIENDS.length + 1} votantes + admin + ${SPECTATORS} pantallas, hasta ${MAX_MINUTES} min`);
  const browser = await chromium.launch({ channel: CHROME, headless: true });
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const ctxs: BrowserContext[] = [];
  const newCtx = async () => {
    const c = await browser.newContext(phone);
    ctxs.push(c);
    return c;
  };

  const screens = await Promise.all(Array.from({ length: SPECTATORS }, async (_, i) => spectator(await newCtx(), i)));
  const workers = [
    ...FRIENDS.map(async (u) => voter(await newCtx(), u, FRIENDS_PASSWORD)),
    (async () => voter(await newCtx(), ADMIN_USER, ADMIN_PASSWORD))(),
    (async () => admin(await newCtx(), tournamentId))(),
  ];

  // Termina cuando una pantalla (que recarga cada tanto) muestra al campeón.
  const watcher = (async () => {
    const tv = screens[0];
    const deadline = started + MAX_MINUTES * 60_000;
    while (Date.now() < deadline) {
      if ((await tv.locator("text=¡Tenemos campeón!").count()) > 0) return true;
      await sleep(1000);
    }
    return false;
  })();
  const champion = await watcher;
  console.log(champion ? `✓ Campeón en pantalla a los ${elapsed()}` : "✗ No se llegó al campeón a tiempo");
  done = true;

  // Al recargar, todas las pantallas del bracket tienen que mostrar al campeón.
  const tvs = screens.filter((_, i) => i % 3 !== 2);
  const updated = (
    await Promise.all(
      tvs.map(async (p) => {
        await p.reload().catch(() => {});
        return (await p.locator("text=¡Tenemos campeón!").count()) > 0;
      }),
    )
  ).filter(Boolean).length;
  await Promise.race([Promise.allSettled(workers), sleep(20_000)]);
  await Promise.all(ctxs.map((c) => c.close().catch(() => {})));
  await browser.close();

  const pct = (xs: number[], p: number) => {
    if (!xs.length) return 0;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
  };
  const summary = {
    url: BASE,
    duracion: elapsed(),
    campeon: champion,
    pantallasConElCampeon: `${updated}/${tvs.length}`,
    votos: stats.votes,
    cambiosDeVoto: stats.changes,
    votosQuitados: stats.removes,
    votosTardios: stats.lateVotes,
    toquesIgnoradosYRepetidos: stats.ignoredTaps,
    voto_ms: { p50: pct(stats.voteMs, 50), p95: pct(stats.voteMs, 95), max: Math.max(0, ...stats.voteMs), n: stats.voteMs.length },
    pagina_ms: { p50: pct(stats.pageMs, 50), p95: pct(stats.pageMs, 95), max: Math.max(0, ...stats.pageMs), n: stats.pageMs.length },
    admin_ms: { p50: pct(stats.adminMs, 50), p95: pct(stats.adminMs, 95), max: Math.max(0, ...stats.adminMs), n: stats.adminMs.length },
    pantalla_ms: { p50: pct(stats.screenMs, 50), p95: pct(stats.screenMs, 95), max: Math.max(0, ...stats.screenMs), n: stats.screenMs.length },
    accionesAdmin: stats.adminActions,
    errores: stats.errors,
  };
  writeFileSync(REPORT, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ ...summary, accionesAdmin: summary.accionesAdmin.length, errores: summary.errores.slice(0, 30) }, null, 2));
  const ok = champion && stats.errors.length === 0 && updated === tvs.length;
  console.log(ok ? "✓ PASÓ" : "✗ FALLÓ");
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
