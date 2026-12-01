/** Conteo de un cruce y qué pasa al cerrarlo. */

export type Side = "a" | "b";

export type Outcome =
  | { kind: "winner"; side: Side }
  | { kind: "tie" }
  | { kind: "incomplete"; leader: Side }
  | { kind: "empty" };

/**
 * - Votaron todos y no hay empate → ganador automático.
 * - Empate (con todos o no) → lo decide el admin.
 * - Faltan votos → lo decide el admin, con el que va ganando como sugerencia.
 * - Sin votos → lo decide el admin.
 */
export function outcomeOf(votesA: number, votesB: number, voterCount: number): Outcome {
  const total = votesA + votesB;
  if (total === 0) return { kind: "empty" };
  if (votesA === votesB) return { kind: "tie" };
  const leader: Side = votesA > votesB ? "a" : "b";
  if (voterCount > 0 && total >= voterCount) return { kind: "winner", side: leader };
  return { kind: "incomplete", leader };
}

/** El cruce se cierra solo cuando votó todo el padrón. */
export function shouldAutoClose(totalVotes: number, voterCount: number): boolean {
  return voterCount > 0 && totalVotes >= voterCount;
}

export function suggestedSide(o: Outcome): Side | null {
  if (o.kind === "winner") return o.side;
  if (o.kind === "incomplete") return o.leader;
  return null;
}
