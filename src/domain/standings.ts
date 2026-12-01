/** Posiciones finales y podio a partir de los cruces publicados. */

export type StandingMatch = {
  roundNumber: number;
  isThirdPlace: boolean;
  /** Cantidad de cruces de esa ronda (para calcular la posición de los eliminados). */
  roundMatchCount: number;
  entryAId: number | null;
  entryBId: number | null;
  winnerEntryId: number | null;
  isBye: boolean;
};

export type Standings = {
  positions: Map<number, number>;
  champion: number | null;
  runnerUp: number | null;
  third: number | null;
};

function loserOf(m: StandingMatch): number | null {
  if (m.isBye || m.winnerEntryId === null) return null;
  return m.winnerEntryId === m.entryAId ? m.entryBId : m.entryAId;
}

/**
 * Quien pierde en una ronda de M cruces termina en la posición M + 1
 * (final → 2.º, semis → 3.º, cuartos → 5.º…). Con partido por el 3.er puesto,
 * el ganador queda 3.º y el perdedor 4.º; sin él, los dos semifinalistas comparten el 3.º.
 */
export function computeStandings(matches: StandingMatch[], finalRoundNumber: number): Standings {
  const positions = new Map<number, number>();
  for (const m of matches) {
    if (m.isThirdPlace) continue;
    const loser = loserOf(m);
    if (loser !== null) positions.set(loser, m.roundMatchCount + 1);
  }
  const final = matches.find((m) => !m.isThirdPlace && m.roundNumber === finalRoundNumber);
  const champion = final?.winnerEntryId ?? null;
  const runnerUp = final ? loserOf(final) : null;
  if (champion !== null) positions.set(champion, 1);

  let third: number | null = null;
  const thirdMatch = matches.find((m) => m.isThirdPlace);
  if (thirdMatch?.winnerEntryId != null) {
    third = thirdMatch.winnerEntryId;
    positions.set(third, 3);
    const fourth = loserOf(thirdMatch);
    if (fourth !== null) positions.set(fourth, 4);
  }
  return { positions, champion, runnerUp, third };
}
