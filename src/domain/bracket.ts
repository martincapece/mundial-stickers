/**
 * Estructura del bracket de eliminación directa. Lógica pura: sin base, sin UI.
 *
 * Convenciones:
 * - `slots` es un array de largo `size` (potencia de 2) con el id de la inscripción o `null` (BYE).
 * - El cruce `p` de la primera ronda enfrenta a los slots `2p` y `2p + 1`.
 * - El cruce `p` de la ronda `r` alimenta al cruce `floor(p / 2)` de la ronda `r + 1`,
 *   en el lado "a" si `p` es par y en el "b" si es impar.
 */

export const MIN_ENTRIES = 4;
export const MAX_ENTRIES = 128;

export function bracketSizeFor(entrantCount: number): number {
  if (!Number.isInteger(entrantCount) || entrantCount < MIN_ENTRIES || entrantCount > MAX_ENTRIES) {
    throw new Error(`La cantidad de stickers tiene que estar entre ${MIN_ENTRIES} y ${MAX_ENTRIES}`);
  }
  let size = 2;
  while (size < entrantCount) size *= 2;
  return size;
}

export function roundCountFor(size: number): number {
  return Math.log2(size);
}

/**
 * Orden estándar de cabezas de serie: `result[slot]` = número de cabeza de serie (1-based).
 * Para 8: [1, 8, 4, 5, 2, 7, 3, 6]. Así el 1 y el 2 sólo se cruzan en la final y,
 * si hay BYE (las cabezas de serie más bajas no existen), quedan repartidos en las dos mitades.
 */
export function seedOrder(size: number): number[] {
  let order = [1, 2];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

/** Ubica las inscripciones (ya en orden de sorteo) en los slots y deja los BYE en su lugar. */
export function placeEntries<T>(orderedEntries: T[], size: number): (T | null)[] {
  if (orderedEntries.length > size) throw new Error("Hay más stickers que lugares en el bracket");
  const order = seedOrder(size);
  return order.map((seed) => (seed <= orderedEntries.length ? orderedEntries[seed - 1] : null));
}

export function roundName(competitorsLeft: number): string {
  switch (competitorsLeft) {
    case 2:
      return "Final";
    case 4:
      return "Semifinal";
    case 8:
      return "Cuartos de final";
    case 16:
      return "Octavos de final";
    case 32:
      return "Dieciseisavos de final";
    case 64:
      return "Treintaidosavos de final";
    default:
      return `Ronda de ${competitorsLeft}`;
  }
}

export const THIRD_PLACE_NAME = "Tercer puesto";
export const PRELIMINARY_NAME = "Ronda previa";

/** Nombre corto para pestañas y la imagen exportable. */
export function shortRoundName(name: string): string {
  return name
    .replace(" de final", "")
    .replace("Dieciseisavos", "16avos")
    .replace("Treintaidosavos", "32avos")
    .replace(PRELIMINARY_NAME, "Previa");
}

/**
 * ¿La primera ronda es una "ronda previa"? Pasa cuando la mayoría pasa directo (BYE):
 * por ejemplo, 70 stickers en un bracket de 128 → 6 cruces de verdad y 58 directo a 32avos.
 */
export function isPreliminary(size: number, entrants: number) {
  const byes = size - entrants;
  const real = entrants - size / 2;
  return byes > real;
}

/** Lo mismo, mirando los cruces ya generados de una ronda. */
export function isPreliminaryRound(roundMatches: { isBye: boolean }[]) {
  const byes = roundMatches.filter((m) => m.isBye).length;
  return byes > roundMatches.length - byes;
}

/**
 * Número de cruce para mostrar: si la ronda tiene BYE, se cuentan sólo los cruces de verdad
 * (así una previa de 6 cruces va del 1 al 6 y no salta al 59).
 */
export function matchNumber(m: { id: number; position: number; isBye: boolean }, roundMatches: { id: number; position: number; isBye: boolean }[]) {
  if (!roundMatches.some((x) => x.isBye)) return m.position + 1;
  const real = roundMatches.filter((x) => !x.isBye).sort((a, b) => a.position - b.position);
  const i = real.findIndex((x) => x.id === m.id);
  return i >= 0 ? i + 1 : m.position + 1;
}

export type RoundSpec = { number: number; name: string; matchCount: number };

export function roundSpecs(size: number, entrants = size): RoundSpec[] {
  const total = roundCountFor(size);
  const specs: RoundSpec[] = [];
  for (let r = 1; r <= total; r++) {
    const competitors = size / 2 ** (r - 1);
    const name = r === 1 && total > 1 && isPreliminary(size, entrants) ? PRELIMINARY_NAME : roundName(competitors);
    specs.push({ number: r, name, matchCount: competitors / 2 });
  }
  return specs;
}

export function nextOf(round: number, position: number, totalRounds: number) {
  if (round >= totalRounds) return null;
  return { round: round + 1, position: Math.floor(position / 2), slot: (position % 2 === 0 ? "a" : "b") as "a" | "b" };
}

export type SlotError =
  | { code: "WRONG_SIZE" }
  | { code: "MISSING_ENTRY"; entryId: number }
  | { code: "DUPLICATE_ENTRY"; entryId: number }
  | { code: "UNKNOWN_ENTRY"; entryId: number }
  | { code: "EMPTY_MATCH"; position: number };

/** Valida un bracket armado (sorteado o a mano). Vacío = válido. */
export function validateSlots(slots: (number | null)[], entryIds: number[], size: number): SlotError[] {
  const errors: SlotError[] = [];
  if (slots.length !== size) return [{ code: "WRONG_SIZE" }];
  const known = new Set(entryIds);
  const seen = new Set<number>();
  for (const id of slots) {
    if (id === null) continue;
    if (!known.has(id)) errors.push({ code: "UNKNOWN_ENTRY", entryId: id });
    else if (seen.has(id)) errors.push({ code: "DUPLICATE_ENTRY", entryId: id });
    seen.add(id);
  }
  for (const id of entryIds) if (!seen.has(id)) errors.push({ code: "MISSING_ENTRY", entryId: id });
  for (let p = 0; p < size / 2; p++) {
    if (slots[2 * p] === null && slots[2 * p + 1] === null) errors.push({ code: "EMPTY_MATCH", position: p });
  }
  return errors;
}

export function describeSlotError(e: SlotError, nameOf: (id: number) => string): string {
  switch (e.code) {
    case "WRONG_SIZE":
      return "El bracket no tiene el tamaño correcto. Volvé a sortear.";
    case "MISSING_ENTRY":
      return `Falta ubicar a ${nameOf(e.entryId)}.`;
    case "DUPLICATE_ENTRY":
      return `${nameOf(e.entryId)} aparece más de una vez.`;
    case "UNKNOWN_ENTRY":
      return "Hay un sticker que ya no está inscripto. Volvé a sortear.";
    case "EMPTY_MATCH":
      return `El cruce ${e.position + 1} quedó sin stickers (BYE contra BYE).`;
  }
}

/**
 * Divide los cruces de una ronda en las dos mitades del póster.
 * En la final (1 cruce) la mitad izquierda queda vacía y el cruce va al centro.
 */
export function splitHalves<T>(roundMatches: T[]): { left: T[]; right: T[] } {
  if (roundMatches.length < 2) return { left: [], right: roundMatches };
  const half = roundMatches.length / 2;
  return { left: roundMatches.slice(0, half), right: roundMatches.slice(half) };
}
