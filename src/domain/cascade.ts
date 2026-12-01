/**
 * Qué pasa con el resto del bracket cuando el admin cambia el ganador de un cruce ya publicado.
 *
 * - El cruce siguiente recibe al nuevo ganador en el lado correspondiente.
 * - Si ese cruce ya había arrancado (abierto, cerrado o publicado), se reinicia:
 *   se borran sus votos y su resultado, y si estaba publicado, se vacía el lugar que
 *   había ocupado su ganador más adelante (y así sucesivamente).
 * - Si el cruce es una semifinal y se juega el 3.er puesto, el nuevo perdedor va al 3.er puesto.
 */

import type { MatchStatus } from "./lifecycle";

export type CascadeMatch = {
  id: number;
  roundNumber: number;
  position: number;
  isThirdPlace: boolean;
  nextMatchId: number | null;
  nextSlot: "a" | "b" | null;
  entryAId: number | null;
  entryBId: number | null;
  winnerEntryId: number | null;
  status: MatchStatus;
};

export type CascadeUpdate = {
  matchId: number;
  entryAId: number | null;
  entryBId: number | null;
  /** true = se borran votos y resultado. */
  reset: boolean;
  status: MatchStatus;
};

export type CascadePlan = {
  matchId: number;
  oldWinner: number;
  newWinner: number;
  updates: CascadeUpdate[];
  /** Hay cruces que ya habían arrancado y se reinician: hace falta confirmar. */
  requiresConfirmation: boolean;
};

const STARTED: MatchStatus[] = ["open", "pending_decision", "decided", "published"];

export function planResultChange(
  all: CascadeMatch[],
  matchId: number,
  newWinner: number,
  finalRoundNumber: number,
): CascadePlan {
  const byId = new Map(all.map((m) => [m.id, m]));
  const match = byId.get(matchId);
  if (!match) throw new Error("No existe el cruce");
  if (match.status !== "published") throw new Error("Sólo se puede cambiar el resultado de un cruce publicado");
  if (match.winnerEntryId === null) throw new Error("El cruce no tiene ganador");
  if (newWinner !== match.entryAId && newWinner !== match.entryBId) throw new Error("Ese sticker no juega este cruce");
  if (newWinner === match.winnerEntryId) throw new Error("Ese sticker ya es el ganador");
  const oldWinner = match.winnerEntryId;

  const thirdPlace = all.find((m) => m.isThirdPlace) ?? null;
  const isSemi = (m: CascadeMatch) => !m.isThirdPlace && m.roundNumber === finalRoundNumber - 1;

  const updates = new Map<number, CascadeUpdate>();
  const upd = (m: CascadeMatch): CascadeUpdate => {
    let u = updates.get(m.id);
    if (!u) {
      u = { matchId: m.id, entryAId: m.entryAId, entryBId: m.entryBId, reset: false, status: m.status };
      updates.set(m.id, u);
    }
    return u;
  };

  const setSlot = (target: CascadeMatch, side: "a" | "b", entryId: number | null) => {
    const u = upd(target);
    if (side === "a") u.entryAId = entryId;
    else u.entryBId = entryId;
    if (!u.reset && !STARTED.includes(target.status)) {
      u.status = u.entryAId !== null && u.entryBId !== null ? "ready" : "waiting";
    }
  };

  const reset = (target: CascadeMatch) => {
    const u = upd(target);
    if (u.reset || !STARTED.includes(target.status)) {
      if (!u.reset) u.status = u.entryAId !== null && u.entryBId !== null ? "ready" : "waiting";
      return;
    }
    u.reset = true;
    u.status = u.entryAId !== null && u.entryBId !== null ? "ready" : "waiting";
    if (target.status === "published") {
      // Su resultado ya había avanzado: hay que vaciar ese lugar.
      if (target.nextMatchId !== null && target.nextSlot !== null) {
        const next = byId.get(target.nextMatchId)!;
        setSlot(next, target.nextSlot, null);
        reset(next);
      }
      if (thirdPlace && isSemi(target)) {
        setSlot(thirdPlace, target.position % 2 === 0 ? "a" : "b", null);
        reset(thirdPlace);
      }
    }
  };

  if (match.nextMatchId !== null && match.nextSlot !== null) {
    const next = byId.get(match.nextMatchId)!;
    setSlot(next, match.nextSlot, newWinner);
    reset(next);
  }
  if (thirdPlace && isSemi(match)) {
    setSlot(thirdPlace, match.position % 2 === 0 ? "a" : "b", oldWinner);
    reset(thirdPlace);
  }

  // Un cruce reiniciado vuelve a "ready" sólo si tiene los dos stickers.
  for (const u of updates.values()) {
    if (u.reset || u.status === "ready" || u.status === "waiting") {
      u.status = u.entryAId !== null && u.entryBId !== null ? "ready" : "waiting";
    }
  }

  const list = [...updates.values()];
  return { matchId, oldWinner, newWinner, updates: list, requiresConfirmation: list.some((u) => u.reset) };
}
