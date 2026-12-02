import { describe, expect, it } from "vitest";
import {
  bracketSizeFor,
  isPreliminary,
  isPreliminaryRound,
  matchNumber,
  nextOf,
  placeEntries,
  roundName,
  roundSpecs,
  seedOrder,
  shortRoundName,
  splitHalves,
  validateSlots,
} from "./bracket";
import { planResultChange, type CascadeMatch } from "./cascade";
import { shuffle } from "./draw";
import { canLaunch, canPublish, roundStatus } from "./lifecycle";
import { computeStandings, type StandingMatch } from "./standings";
import { outcomeOf, shouldAutoClose } from "./tally";

const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from);

describe("bracket", () => {
  it("calcula el tamaño como la potencia de 2 siguiente", () => {
    expect(bracketSizeFor(4)).toBe(4);
    expect(bracketSizeFor(5)).toBe(8);
    expect(bracketSizeFor(27)).toBe(32);
    expect(bracketSizeFor(32)).toBe(32);
    expect(bracketSizeFor(33)).toBe(64);
    expect(() => bracketSizeFor(3)).toThrow();
    expect(() => bracketSizeFor(129)).toThrow();
  });

  it("genera el orden estándar de cabezas de serie", () => {
    expect(seedOrder(4)).toEqual([1, 4, 2, 3]);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    expect(new Set(seedOrder(64)).size).toBe(64);
  });

  it("con 32 stickers no hay BYE y hay 5 rondas de Dieciseisavos a Final", () => {
    const specs = roundSpecs(32);
    expect(specs.map((s) => s.name)).toEqual([
      "Dieciseisavos de final",
      "Octavos de final",
      "Cuartos de final",
      "Semifinal",
      "Final",
    ]);
    expect(specs.map((s) => s.matchCount)).toEqual([16, 8, 4, 2, 1]);
    const slots = placeEntries(range(32), 32);
    expect(slots.filter((s) => s === null)).toHaveLength(0);
  });

  it("con 70 stickers la primera ronda es una previa: 6 cruces y 58 pasan directo a 32avos", () => {
    const specs = roundSpecs(128, 70);
    expect(specs.map((s) => s.name)).toEqual([
      "Ronda previa",
      "Treintaidosavos de final",
      "Dieciseisavos de final",
      "Octavos de final",
      "Cuartos de final",
      "Semifinal",
      "Final",
    ]);
    const slots = placeEntries(range(70), 128);
    let real = 0;
    for (let p = 0; p < 64; p++) if (slots[2 * p] !== null && slots[2 * p + 1] !== null) real++;
    expect(real).toBe(6);
    expect(shortRoundName(specs[0].name)).toBe("Previa");
    // Con pocos BYE sigue siendo una ronda normal.
    expect(roundSpecs(16, 14)[0].name).toBe("Octavos de final");
    expect(isPreliminary(16, 14)).toBe(false);
    expect(isPreliminary(8, 5)).toBe(true);
  });

  it("numera los cruces de verdad de una ronda con BYE del 1 en adelante", () => {
    const ms = [
      { id: 1, position: 0, isBye: true },
      { id: 2, position: 1, isBye: false },
      { id: 3, position: 2, isBye: true },
      { id: 4, position: 3, isBye: false },
    ];
    expect(ms.map((m) => matchNumber(m, ms))).toEqual([1, 1, 3, 2]);
    expect(isPreliminaryRound(ms)).toBe(false);
    const full = [{ id: 9, position: 4, isBye: false }];
    expect(matchNumber(full[0], full)).toBe(5);
  });

  it("con 27 stickers reparte 5 BYE entre las dos mitades y nunca BYE contra BYE", () => {
    const ids = range(27);
    const slots = placeEntries(ids, 32);
    expect(slots.filter((s) => s === null)).toHaveLength(5);
    expect(validateSlots(slots, ids, 32)).toEqual([]);
    const leftByes = slots.slice(0, 16).filter((s) => s === null).length;
    const rightByes = slots.slice(16).filter((s) => s === null).length;
    expect(Math.abs(leftByes - rightByes)).toBeLessThanOrEqual(1);
  });

  it("valida brackets inválidos", () => {
    const ids = [1, 2, 3, 4, 5];
    expect(validateSlots([1, 2, 3, 4, 5, null, null, null], ids, 8).map((e) => e.code)).toContain("EMPTY_MATCH");
    expect(validateSlots([1, 1, 3, 4, null, 5, null, 2], ids, 8).map((e) => e.code)).toContain("DUPLICATE_ENTRY");
    expect(validateSlots([1, null, 3, 4, null, 5, null, null], ids, 8).map((e) => e.code)).toContain("MISSING_ENTRY");
    expect(validateSlots([1, 2], ids, 8)).toEqual([{ code: "WRONG_SIZE" }]);
  });

  it("enlaza cada cruce con el siguiente", () => {
    expect(nextOf(1, 0, 5)).toEqual({ round: 2, position: 0, slot: "a" });
    expect(nextOf(1, 3, 5)).toEqual({ round: 2, position: 1, slot: "b" });
    expect(nextOf(5, 0, 5)).toBeNull();
  });

  it("nombra rondas grandes", () => {
    expect(roundName(64)).toBe("Treintaidosavos de final");
    expect(roundName(128)).toBe("Ronda de 128");
  });

  it("divide en mitades", () => {
    expect(splitHalves([1, 2, 3, 4])).toEqual({ left: [1, 2], right: [3, 4] });
    expect(splitHalves([1])).toEqual({ left: [], right: [1] });
  });
});

describe("sorteo", () => {
  it("la misma semilla da el mismo orden", () => {
    const ids = range(32);
    expect(shuffle(ids, "abc")).toEqual(shuffle(ids, "abc"));
    expect(shuffle(ids, "abc")).not.toEqual(shuffle(ids, "xyz"));
    expect([...shuffle(ids, "abc")].sort((a, b) => a - b)).toEqual(ids);
  });
});

describe("conteo", () => {
  it("decide solo si votaron todos y no hay empate", () => {
    expect(outcomeOf(9, 5, 14)).toEqual({ kind: "winner", side: "a" });
    expect(outcomeOf(7, 7, 14)).toEqual({ kind: "tie" });
    expect(outcomeOf(3, 8, 14)).toEqual({ kind: "incomplete", leader: "b" });
    expect(outcomeOf(0, 0, 14)).toEqual({ kind: "empty" });
    expect(outcomeOf(2, 2, 14)).toEqual({ kind: "tie" });
  });

  it("se cierra solo con el padrón completo", () => {
    expect(shouldAutoClose(14, 14)).toBe(true);
    expect(shouldAutoClose(13, 14)).toBe(false);
    expect(shouldAutoClose(0, 0)).toBe(false);
  });
});

describe("rondas", () => {
  it("deriva el estado de la ronda", () => {
    expect(roundStatus(["published", "ready", "ready"])).toBe("ready");
    expect(roundStatus(["waiting", "ready"])).toBe("waiting");
    expect(roundStatus(["open", "decided"])).toBe("open");
    expect(roundStatus(["decided", "pending_decision"])).toBe("closed");
    expect(roundStatus(["published", "published"])).toBe("published");
  });

  it("no lanza si la anterior no está publicada", () => {
    expect(canLaunch(["ready"], ["published", "decided"]).ok).toBe(false);
    expect(canLaunch(["ready", "waiting"], ["published"]).ok).toBe(false);
    expect(canLaunch(["ready", "published"], null).ok).toBe(true);
  });

  it("no publica con cruces en espera o abiertos", () => {
    expect(canPublish(["decided", "pending_decision"]).ok).toBe(false);
    expect(canPublish(["decided", "open"]).ok).toBe(false);
    expect(canPublish(["decided", "published"]).ok).toBe(true);
  });
});

describe("posiciones", () => {
  const base = { isBye: false, isThirdPlace: false };
  const matches: StandingMatch[] = [
    { ...base, roundNumber: 1, roundMatchCount: 2, entryAId: 1, entryBId: 2, winnerEntryId: 1 },
    { ...base, roundNumber: 1, roundMatchCount: 2, entryAId: 3, entryBId: 4, winnerEntryId: 4 },
    { ...base, roundNumber: 2, roundMatchCount: 1, entryAId: 1, entryBId: 4, winnerEntryId: 4 },
  ];

  it("sin 3.er puesto, los semifinalistas comparten el 3.º", () => {
    const s = computeStandings(matches, 2);
    expect(s.champion).toBe(4);
    expect(s.runnerUp).toBe(1);
    expect(s.third).toBeNull();
    expect(s.positions.get(2)).toBe(3);
    expect(s.positions.get(3)).toBe(3);
  });

  it("con 3.er puesto, hay 3.º y 4.º", () => {
    const s = computeStandings(
      [...matches, { ...base, isThirdPlace: true, roundNumber: 2, roundMatchCount: 1, entryAId: 2, entryBId: 3, winnerEntryId: 3 }],
      2,
    );
    expect(s.third).toBe(3);
    expect(s.positions.get(3)).toBe(3);
    expect(s.positions.get(2)).toBe(4);
  });
});

describe("cascada", () => {
  // Bracket de 4: semis 1 (A=1 vs B=2) y 2 (A=3 vs B=4), final 3, 3.er puesto 4.
  const make = (over: Partial<Record<number, Partial<CascadeMatch>>> = {}): CascadeMatch[] => {
    const ms: CascadeMatch[] = [
      { id: 1, roundNumber: 1, position: 0, isThirdPlace: false, nextMatchId: 3, nextSlot: "a", entryAId: 1, entryBId: 2, winnerEntryId: 1, status: "published" },
      { id: 2, roundNumber: 1, position: 1, isThirdPlace: false, nextMatchId: 3, nextSlot: "b", entryAId: 3, entryBId: 4, winnerEntryId: 4, status: "published" },
      { id: 3, roundNumber: 2, position: 0, isThirdPlace: false, nextMatchId: null, nextSlot: null, entryAId: 1, entryBId: 4, winnerEntryId: null, status: "ready" },
    ];
    return ms.map((m) => ({ ...m, ...(over[m.id] ?? {}) }));
  };

  it("si el siguiente no arrancó, sólo cambia el lado y no pide confirmación", () => {
    const plan = planResultChange(make(), 1, 2, 2);
    expect(plan.requiresConfirmation).toBe(false);
    expect(plan.updates).toEqual([{ matchId: 3, entryAId: 2, entryBId: 4, reset: false, status: "ready" }]);
  });

  it("si el siguiente ya se votó, lo reinicia y pide confirmación", () => {
    const plan = planResultChange(make({ 3: { status: "open" } }), 1, 2, 2);
    expect(plan.requiresConfirmation).toBe(true);
    expect(plan.updates).toEqual([{ matchId: 3, entryAId: 2, entryBId: 4, reset: true, status: "ready" }]);
  });

  it("si la final ya estaba publicada, la reinicia", () => {
    const plan = planResultChange(make({ 3: { status: "published", winnerEntryId: 1 } }), 2, 3, 2);
    expect(plan.updates).toEqual([{ matchId: 3, entryAId: 1, entryBId: 3, reset: true, status: "ready" }]);
  });

  it("manda al nuevo perdedor de una semi al 3.er puesto", () => {
    const ms = make();
    ms.push({ id: 4, roundNumber: 2, position: 0, isThirdPlace: true, nextMatchId: null, nextSlot: null, entryAId: 2, entryBId: 3, winnerEntryId: null, status: "ready" });
    const plan = planResultChange(ms, 1, 2, 2);
    const third = plan.updates.find((u) => u.matchId === 4)!;
    expect(third).toEqual({ matchId: 4, entryAId: 1, entryBId: 3, reset: false, status: "ready" });
  });

  it("vacía los lugares de rondas más adelante", () => {
    // Bracket de 8: el cruce 1 alimenta al 5, que alimenta al 7 (final).
    const ms: CascadeMatch[] = [
      { id: 1, roundNumber: 1, position: 0, isThirdPlace: false, nextMatchId: 5, nextSlot: "a", entryAId: 1, entryBId: 2, winnerEntryId: 1, status: "published" },
      { id: 5, roundNumber: 2, position: 0, isThirdPlace: false, nextMatchId: 7, nextSlot: "a", entryAId: 1, entryBId: 3, winnerEntryId: 1, status: "published" },
      { id: 7, roundNumber: 3, position: 0, isThirdPlace: false, nextMatchId: null, nextSlot: null, entryAId: 1, entryBId: 9, winnerEntryId: null, status: "open" },
    ];
    const plan = planResultChange(ms, 1, 2, 3);
    expect(plan.updates).toEqual([
      { matchId: 5, entryAId: 2, entryBId: 3, reset: true, status: "ready" },
      { matchId: 7, entryAId: null, entryBId: 9, reset: true, status: "waiting" },
    ]);
  });

  it("rechaza cambios inválidos", () => {
    expect(() => planResultChange(make(), 1, 1, 2)).toThrow();
    expect(() => planResultChange(make(), 1, 3, 2)).toThrow();
    expect(() => planResultChange(make(), 3, 1, 2)).toThrow();
  });
});
