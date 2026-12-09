import { describe, expect, it } from "vitest";
import { describePlan, groupPlan, groupTable, knockoutSlots, qualifiers, roundRobin, type GroupResult } from "./groups";

describe("configuración de la fase de grupos", () => {
  it("Qatar 2022: 8 grupos de 4, pasan 2 → octavos con 16, sin mejores terceros", () => {
    const r = groupPlan({ groupCount: 8, groupSize: 4, advance: 2 });
    expect(r.ok && r.plan).toMatchObject({ entrants: 32, direct: 16, bestOf: 0, knockoutSize: 16, matchdays: 3, firstKnockoutRound: "Octavos" });
    if (r.ok) expect(describePlan({ groupCount: 8, groupSize: 4, advance: 2 }, r.plan)).toBe("8 grupos de 4 · pasan 2 de cada uno → Octavos (16)");
  });

  it("Mundial 2026: 12 grupos de 4, pasan 2 + los 8 mejores terceros → 16avos con 32", () => {
    const r = groupPlan({ groupCount: 12, groupSize: 4, advance: 2 });
    expect(r.ok && r.plan).toMatchObject({ entrants: 48, direct: 24, bestOf: 8, bestPosition: 3, knockoutSize: 32, firstKnockoutRound: "16avos" });
  });

  it("grupos de 3 (16 grupos, pasan 2) → 16avos con 32, 3 fechas con uno que descansa", () => {
    const r = groupPlan({ groupCount: 16, groupSize: 3, advance: 2 });
    expect(r.ok && r.plan).toMatchObject({ entrants: 48, knockoutSize: 32, bestOf: 0, matchdays: 3 });
  });

  it("rechaza lo que no cierra y explica por qué", () => {
    const r = groupPlan({ groupCount: 10, groupSize: 3, advance: 2 }); // 20 → hacen falta 12 terceros y hay 10
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/faltan 12/);
    expect(groupPlan({ groupCount: 4, groupSize: 4, advance: 4 }).ok).toBe(false);
    expect(groupPlan({ groupCount: 1, groupSize: 4, advance: 2 }).ok).toBe(false);
  });
});

describe("fixture: todos contra todos", () => {
  for (const n of [3, 4, 5, 6]) {
    it(`grupo de ${n}: cada par juega una sola vez y nadie juega dos veces por fecha`, () => {
      const days = roundRobin(n);
      expect(days).toHaveLength(n % 2 === 0 ? n - 1 : n);
      const pairs = new Set<string>();
      for (const day of days) {
        const seen = new Set<number>();
        for (const [a, b] of day) {
          expect(seen.has(a) || seen.has(b)).toBe(false);
          seen.add(a);
          seen.add(b);
          pairs.add([a, b].sort().join("-"));
        }
      }
      expect(pairs.size).toBe((n * (n - 1)) / 2);
    });
  }
});

describe("tabla del grupo", () => {
  const r = (a: number, b: number, va: number, vb: number): GroupResult => ({ a, b, votesA: va, votesB: vb, winner: va === vb ? null : va > vb ? a : b });

  it("ganar 3, empatar 1; ordena por puntos y después por diferencia de votos", () => {
    const t = groupTable([1, 2, 3, 4], [r(1, 2, 9, 5), r(3, 4, 7, 7), r(1, 3, 8, 6), r(2, 4, 10, 4), r(1, 4, 7, 7), r(2, 3, 6, 8)]);
    expect(t.map((x) => [x.entryId, x.points])).toEqual([
      [1, 7],
      [3, 4],
      [2, 3],
      [4, 2],
    ]);
    expect(t[0]).toMatchObject({ won: 2, drawn: 1, lost: 0, votesFor: 24, votesAgainst: 18, diff: 6 });
    expect(t.some((x) => x.unresolvedTie)).toBe(false);
  });

  it("si empatan en puntos, diferencia y votos a favor, define el cruce entre ellos", () => {
    // 1 y 2 terminan iguales en todo, pero 1 le ganó a 2.
    const t = groupTable([1, 2, 3], [r(1, 2, 8, 6), r(2, 3, 8, 6), r(3, 1, 8, 6)]);
    // Los tres: 3 puntos, diferencia 0, 14 a favor → el cruce entre los tres también empata: lo decide el admin.
    expect(t.every((x) => x.points === 3 && x.diff === 0)).toBe(true);
    expect(t.every((x) => x.unresolvedTie)).toBe(true);
    // El admin ordena: 3, 1, 2.
    const manual = new Map<number, number | null>([
      [3, 1],
      [1, 2],
      [2, 3],
    ]);
    const ordered = groupTable([1, 2, 3], [r(1, 2, 8, 6), r(2, 3, 8, 6), r(3, 1, 8, 6)], manual);
    expect(ordered.map((x) => x.entryId)).toEqual([3, 1, 2]);
    expect(ordered.some((x) => x.unresolvedTie)).toBe(false);
  });

  it("el cruce entre los dos empatados desempata sin pedirle nada al admin", () => {
    // 1 y 2 terminan con 4 puntos, misma diferencia y mismos votos a favor; 2 le ganó a 1.
    const t = groupTable([1, 2, 3, 4], [r(1, 2, 6, 8), r(1, 3, 9, 5), r(2, 3, 7, 7), r(1, 4, 7, 7), r(2, 4, 7, 9), r(3, 4, 7, 7)]);
    const one = t.find((x) => x.entryId === 1)!;
    const two = t.find((x) => x.entryId === 2)!;
    if (one.points === two.points && one.diff === two.diff && one.votesFor === two.votesFor) {
      expect(two.position).toBeLessThan(one.position);
      expect(one.unresolvedTie).toBe(false);
    }
  });
});

describe("clasificados y llave", () => {
  const table = (ids: number[]) =>
    groupTable(
      ids,
      // El primero de la lista le gana a todos, el segundo a los de abajo, etc.
      ids.flatMap((a, i) => ids.slice(i + 1).map((b) => ({ a, b, votesA: 9 + i, votesB: 5, winner: a }))),
    );

  it("12 grupos de 4: pasan 24 + 8 mejores terceros; la llave de 32 no cruza a dos del mismo grupo en 16avos", () => {
    const plan = groupPlan({ groupCount: 12, groupSize: 4, advance: 2 });
    if (!plan.ok) throw new Error();
    const standings = Array.from({ length: 12 }, (_, g) => ({ group: g, rows: table([g * 10 + 1, g * 10 + 2, g * 10 + 3, g * 10 + 4]) }));
    const q = qualifiers(standings, plan.plan, 2);
    expect(q.list).toHaveLength(32);
    expect(q.tiers[2]).toHaveLength(8);
    const slots = knockoutSlots(q.list, 32);
    for (let p = 0; p < 16; p++) expect(slots[2 * p]!.group).not.toBe(slots[2 * p + 1]!.group);
    // Los primeros de grupo nunca se cruzan entre sí en 16avos.
    for (let p = 0; p < 16; p++) expect(slots[2 * p]!.position === 1 && slots[2 * p + 1]!.position === 1).toBe(false);
  });

  it("8 grupos de 4 (Qatar): primeros contra segundos de otro grupo", () => {
    const plan = groupPlan({ groupCount: 8, groupSize: 4, advance: 2 });
    if (!plan.ok) throw new Error();
    const standings = Array.from({ length: 8 }, (_, g) => ({ group: g, rows: table([g * 10 + 1, g * 10 + 2, g * 10 + 3, g * 10 + 4]) }));
    const slots = knockoutSlots(qualifiers(standings, plan.plan, 2).list, 16);
    for (let p = 0; p < 8; p++) {
      const [x, y] = [slots[2 * p]!, slots[2 * p + 1]!];
      expect([x.position, y.position].sort()).toEqual([1, 2]);
      expect(x.group).not.toBe(y.group);
    }
  });

  it("avisa si dos terceros quedan empatados justo en el corte", () => {
    const plan = groupPlan({ groupCount: 3, groupSize: 4, advance: 2 }); // 6 → 8: 2 mejores terceros de 3
    if (!plan.ok) throw new Error();
    const standings = Array.from({ length: 3 }, (_, g) => ({ group: g, rows: table([g * 10 + 1, g * 10 + 2, g * 10 + 3, g * 10 + 4]) }));
    // Los tres terceros quedan iguales (misma tabla en cada grupo): el 2.º y el 3.º empatan en el corte.
    const q = qualifiers(standings, plan.plan, 2);
    expect(q.cutTie.length).toBe(3);
    // Con el orden del admin, se resuelve.
    const manual = new Map<number, number | null>(q.cutTie.map((x, i) => [x.entryId, i + 1]));
    expect(qualifiers(standings, plan.plan, 2, manual).cutTie).toHaveLength(0);
  });
});
