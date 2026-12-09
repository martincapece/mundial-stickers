/**
 * Fase de grupos: armado, fixture, tabla de posiciones y cruce de la eliminatoria.
 * Todo es lógica pura (sin base de datos) para poder probarlo aparte.
 */
import { placeEntries, roundName, shortRoundName } from "./bracket";

export const GROUP_MIN = 3;
export const GROUP_MAX = 6;
export const GROUPS_MAX = 16;

/** Puntos por partido, como en el fútbol. */
export const POINTS = { win: 3, draw: 1, loss: 0 } as const;

export const groupLetter = (i: number) => String.fromCharCode(65 + i);

export type GroupConfig = { groupCount: number; groupSize: number; advance: number };

export type GroupPlan = {
  /** Stickers que hacen falta (grupos × tamaño). */
  entrants: number;
  /** Cuántos pasan directo (grupos × los que pasan de cada uno). */
  direct: number;
  /** Cuántos de la posición siguiente completan la llave (los "mejores terceros"). */
  bestOf: number;
  /** La posición de la que salen los mejores (advance + 1: 3 = terceros). */
  bestPosition: number;
  /** Tamaño de la eliminatoria. */
  knockoutSize: number;
  /** Fechas de la fase de grupos (todos contra todos). */
  matchdays: number;
  /** Nombre de la primera ronda de la eliminatoria ("Octavos", "16avos"...). */
  firstKnockoutRound: string;
};

const nextPow2 = (n: number) => {
  let p = 2;
  while (p < n) p *= 2;
  return p;
};

/** Fechas de un grupo de n: todos contra todos; con n impar, en cada fecha uno descansa. */
export const matchdaysFor = (n: number) => (n % 2 === 0 ? n - 1 : n);

/** Valida la configuración y calcula la llave. Si no cierra, devuelve el motivo. */
export function groupPlan(c: GroupConfig): { ok: true; plan: GroupPlan } | { ok: false; reason: string } {
  const { groupCount: g, groupSize: s, advance: a } = c;
  if (![g, s, a].every(Number.isInteger)) return { ok: false, reason: "Completá grupos, tamaño y cuántos pasan." };
  if (g < 2 || g > GROUPS_MAX) return { ok: false, reason: `Entre 2 y ${GROUPS_MAX} grupos.` };
  if (s < GROUP_MIN || s > GROUP_MAX) return { ok: false, reason: `Grupos de ${GROUP_MIN} a ${GROUP_MAX} stickers.` };
  if (a < 1 || a >= s) return { ok: false, reason: `De cada grupo pasan entre 1 y ${s - 1}.` };
  const direct = g * a;
  const size = nextPow2(direct);
  const bestOf = size - direct;
  if (bestOf > g) {
    return { ok: false, reason: `Con ${direct} clasificados la llave necesita ${size}: faltan ${bestOf} y sólo hay ${g} ${ordinal(a + 1)}s para completarla.` };
  }
  return {
    ok: true,
    plan: {
      entrants: g * s,
      direct,
      bestOf,
      bestPosition: a + 1,
      knockoutSize: size,
      matchdays: matchdaysFor(s),
      firstKnockoutRound: shortRoundName(roundName(size)),
    },
  };
}

export const ordinal = (n: number) => ["", "primero", "segundo", "tercero", "cuarto", "quinto", "sexto"][n] ?? `${n}.º`;

/** Resumen para mostrar: "8 grupos de 4 · pasan 2 de cada uno → Octavos (16)". */
export function describePlan(c: GroupConfig, plan: GroupPlan) {
  const best = plan.bestOf ? ` + los ${plan.bestOf} mejores ${ordinal(plan.bestPosition)}s` : "";
  return `${c.groupCount} grupos de ${c.groupSize} · pasan ${c.advance} de cada uno${best} → ${plan.firstKnockoutRound} (${plan.knockoutSize})`;
}

/**
 * Fixture de un grupo de n (método del círculo): para cada fecha, los pares [i, j] de índices.
 * Cada uno juega una vez contra cada otro; con n impar, uno descansa por fecha.
 */
export function roundRobin(n: number): [number, number][][] {
  const ids: (number | null)[] = Array.from({ length: n }, (_, i) => i);
  if (n % 2 === 1) ids.push(null);
  const m = ids.length;
  const days: [number, number][][] = [];
  const rot = [...ids];
  for (let d = 0; d < m - 1; d++) {
    const day: [number, number][] = [];
    for (let k = 0; k < m / 2; k++) {
      const x = rot[k];
      const y = rot[m - 1 - k];
      if (x !== null && y !== null) day.push(d % 2 === 0 ? [x, y] : [y, x]);
    }
    days.push(day);
    // El primero queda fijo; el resto gira.
    rot.splice(1, 0, rot.pop()!);
  }
  return days;
}

/* ───────────────────────────── Tabla ───────────────────────────── */

export type GroupResult = {
  a: number;
  b: number;
  votesA: number;
  votesB: number;
  /** null = empate. */
  winner: number | null;
};

export type TableRow = {
  entryId: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  votesFor: number;
  votesAgainst: number;
  diff: number;
  points: number;
  /** Puesto en el grupo (1 = primero). */
  position: number;
  /** Empatado en todo con otro (ni el cruce entre ellos lo resuelve) y sin orden elegido por el admin. */
  unresolvedTie: boolean;
};

/**
 * Tabla de un grupo. Orden: puntos, diferencia de votos, votos a favor, el resultado entre los
 * empatados (puntos entre ellos) y, si siguen iguales, el orden que eligió el admin.
 */
export function groupTable(entryIds: number[], results: GroupResult[], manual: Map<number, number | null> = new Map()): TableRow[] {
  const rows = new Map<number, TableRow>(
    entryIds.map((id) => [
      id,
      { entryId: id, played: 0, won: 0, drawn: 0, lost: 0, votesFor: 0, votesAgainst: 0, diff: 0, points: 0, position: 0, unresolvedTie: false },
    ]),
  );
  for (const r of results) {
    const a = rows.get(r.a);
    const b = rows.get(r.b);
    if (!a || !b) continue;
    a.played++;
    b.played++;
    a.votesFor += r.votesA;
    a.votesAgainst += r.votesB;
    b.votesFor += r.votesB;
    b.votesAgainst += r.votesA;
    if (r.winner === null) {
      a.drawn++;
      b.drawn++;
      a.points += POINTS.draw;
      b.points += POINTS.draw;
    } else if (r.winner === r.a) {
      a.won++;
      b.lost++;
      a.points += POINTS.win;
    } else {
      b.won++;
      a.lost++;
      b.points += POINTS.win;
    }
  }
  for (const row of rows.values()) row.diff = row.votesFor - row.votesAgainst;

  const base = (x: TableRow) => [x.points, x.diff, x.votesFor] as const;
  const sameBase = (x: TableRow, y: TableRow) => base(x).every((v, i) => v === base(y)[i]);
  // Puntos sacados sólo contra los otros empatados.
  const h2h = (x: TableRow, tied: TableRow[]) => {
    const ids = new Set(tied.map((t) => t.entryId));
    let pts = 0;
    for (const r of results) {
      if (!ids.has(r.a) || !ids.has(r.b)) continue;
      if (r.a !== x.entryId && r.b !== x.entryId) continue;
      pts += r.winner === null ? POINTS.draw : r.winner === x.entryId ? POINTS.win : 0;
    }
    return pts;
  };

  const list = [...rows.values()];
  const cmp = (x: TableRow, y: TableRow) => {
    for (let i = 0; i < 3; i++) if (base(x)[i] !== base(y)[i]) return base(y)[i] - base(x)[i];
    const tied = list.filter((t) => sameBase(t, x));
    const hx = h2h(x, tied);
    const hy = h2h(y, tied);
    if (hx !== hy) return hy - hx;
    const mx = manual.get(x.entryId) ?? null;
    const my = manual.get(y.entryId) ?? null;
    if (mx !== null && my !== null && mx !== my) return mx - my;
    if (mx !== null && my === null) return -1;
    if (my !== null && mx === null) return 1;
    return entryIds.indexOf(x.entryId) - entryIds.indexOf(y.entryId);
  };
  list.sort(cmp);
  list.forEach((row, i) => {
    row.position = i + 1;
  });
  // Empates que los criterios no resuelven (y el admin no ordenó).
  for (const row of list) {
    const tied = list.filter((t) => t !== row && sameBase(t, row));
    row.unresolvedTie = tied.some((t) => {
      if (h2h(t, [...tied, row]) !== h2h(row, [...tied, row])) return false;
      const mt = manual.get(t.entryId) ?? null;
      const mr = manual.get(row.entryId) ?? null;
      return mt === null || mr === null || mt === mr;
    });
  }
  return list;
}

/* ───────────────────── Clasificados y cruce de la llave ───────────────────── */

export type GroupStanding = { group: number; rows: TableRow[] };

export type Qualifier = { entryId: number; group: number; position: number; row: TableRow };

/** Orden entre stickers de distintos grupos (para los mejores terceros y para ordenar cada tanda). */
const crossCmp = (manual: Map<number, number | null>) => (x: Qualifier, y: Qualifier) =>
  y.row.points - x.row.points ||
  y.row.diff - x.row.diff ||
  y.row.votesFor - x.row.votesFor ||
  (manual.get(x.entryId) ?? 1e9) - (manual.get(y.entryId) ?? 1e9) ||
  x.group - y.group;

/**
 * Quiénes pasan: los primeros `advance` de cada grupo y, si hace falta, los mejores de la
 * posición siguiente. Devuelve también los mejores de esa posición que quedaron empatados justo
 * en el corte (los tiene que ordenar el admin).
 */
export function qualifiers(standings: GroupStanding[], plan: GroupPlan, advance: number, manual: Map<number, number | null> = new Map()) {
  const at = (pos: number) =>
    standings
      .map((g) => g.rows.find((r) => r.position === pos))
      .filter((r): r is TableRow => !!r)
      .map((row) => ({ entryId: row.entryId, group: standings.find((g) => g.rows.includes(row))!.group, position: row.position, row }));
  const tiers: Qualifier[][] = [];
  for (let p = 1; p <= advance; p++) tiers.push(at(p).sort(crossCmp(manual)));
  let cutTie: Qualifier[] = [];
  if (plan.bestOf > 0) {
    const pool = at(plan.bestPosition).sort(crossCmp(manual));
    const picked = pool.slice(0, plan.bestOf);
    tiers.push(picked);
    // ¿Empate exacto entre el último que entra y el primero que queda afuera?
    const last = picked[picked.length - 1];
    const firstOut = pool[plan.bestOf];
    if (last && firstOut) {
      const same = (q: Qualifier) => q.row.points === last.row.points && q.row.diff === last.row.diff && q.row.votesFor === last.row.votesFor;
      if (same(firstOut) && (manual.get(last.entryId) ?? null) === (manual.get(firstOut.entryId) ?? null)) cutTie = pool.filter(same);
    }
  }
  return { tiers, list: tiers.flat(), cutTie };
}

/**
 * Llave de la eliminatoria: cabezas de serie por tanda (primeros, segundos, mejores terceros) y,
 * dentro de cada tanda, por rendimiento. Se ubican con el orden estándar (el mejor primero y el
 * segundo mejor sólo se cruzan en la final) y se evita que en la primera ronda se crucen dos del
 * mismo grupo.
 */
export function knockoutSlots(list: Qualifier[], size: number): (Qualifier | null)[] {
  const slots = placeEntries(list, size);
  const groupAt = (i: number) => slots[i]?.group ?? -1;
  const clash = (p: number) => groupAt(2 * p) !== -1 && groupAt(2 * p) === groupAt(2 * p + 1);
  for (let pass = 0; pass < 4; pass++) {
    let fixed = true;
    for (let p = 0; p < size / 2; p++) {
      if (!clash(p)) continue;
      fixed = false;
      // Cambia al de abajo (el de peor siembra) por otro de su misma tanda en otro cruce, sin crear otro choque.
      const i = (slots[2 * p + 1]?.position ?? 0) >= (slots[2 * p]?.position ?? 0) ? 2 * p + 1 : 2 * p;
      const mine = slots[i]!;
      for (let j = 0; j < size; j++) {
        const other = slots[j];
        if (!other || Math.floor(j / 2) === p || other.position !== mine.position) continue;
        const partnerJ = slots[j ^ 1];
        const partnerI = slots[i ^ 1];
        if (partnerJ && partnerJ.group === mine.group) continue;
        if (partnerI && partnerI.group === other.group) continue;
        [slots[i], slots[j]] = [slots[j], slots[i]];
        break;
      }
    }
    if (fixed) break;
  }
  return slots;
}

/* ───────────────────── Estado completo de la fase de grupos ───────────────────── */

export type StageEntry = { id: number; slot: number | null; groupTiebreak: number | null };
export type StageMatch = {
  groupIndex: number | null;
  entryAId: number | null;
  entryBId: number | null;
  votesA: number | null;
  votesB: number | null;
  winnerEntryId: number | null;
  status: string;
};

/**
 * Tablas de todos los grupos (sólo con los cruces publicados), quiénes pasan y qué empates
 * tiene que resolver el admin antes de armar la llave.
 */
export function groupStage(config: GroupConfig, entries: StageEntry[], groupMatches: StageMatch[]) {
  const planR = groupPlan(config);
  const manual = new Map(entries.map((e) => [e.id, e.groupTiebreak]));
  const standings: GroupStanding[] = Array.from({ length: config.groupCount }, (_, g) => {
    const ids = entries
      .filter((e) => e.slot !== null && Math.floor(e.slot / config.groupSize) === g)
      .sort((a, b) => a.slot! - b.slot!)
      .map((e) => e.id);
    const results: GroupResult[] = groupMatches
      .filter((m) => m.groupIndex === g && m.status === "published" && m.entryAId !== null && m.entryBId !== null)
      .map((m) => ({ a: m.entryAId!, b: m.entryBId!, votesA: m.votesA ?? 0, votesB: m.votesB ?? 0, winner: m.winnerEntryId }));
    return { group: g, rows: groupTable(ids, results, manual) };
  });
  const total = groupMatches.filter((m) => m.groupIndex !== null).length;
  const published = groupMatches.filter((m) => m.groupIndex !== null && m.status === "published").length;
  const finished = total > 0 && published === total;
  if (!planR.ok) return { standings, finished, plan: null, qualified: [] as Qualifier[], ties: [] as number[][] };
  const q = qualifiers(standings, planR.plan, config.advance, manual);
  // Empates sin resolver que importan: los que tocan los lugares que clasifican (o el de los mejores).
  const relevant = planR.plan.bestOf > 0 ? planR.plan.bestPosition : config.advance;
  const ties: number[][] = [];
  for (const g of standings) {
    const tied = g.rows.filter((r) => r.unresolvedTie);
    const groupsOfTie = new Map<string, number[]>();
    for (const r of tied) {
      const k = `${r.points}:${r.diff}:${r.votesFor}`;
      groupsOfTie.set(k, [...(groupsOfTie.get(k) ?? []), r.entryId]);
    }
    for (const ids of groupsOfTie.values()) {
      const minPos = Math.min(...ids.map((id) => g.rows.find((r) => r.entryId === id)!.position));
      if (ids.length > 1 && minPos <= relevant) ties.push(ids);
    }
  }
  if (q.cutTie.length > 1) ties.push(q.cutTie.map((x) => x.entryId));
  return { standings, finished, plan: planR.plan, qualified: q.list, ties };
}
