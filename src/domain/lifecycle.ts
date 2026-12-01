/** Estados derivados de rondas y reglas de transición. */

export type MatchStatus = "waiting" | "ready" | "open" | "pending_decision" | "decided" | "published";

export type RoundStatus =
  /** Todavía no se puede lanzar (faltan stickers de la ronda anterior). */
  | "waiting"
  /** Lista para lanzar. */
  | "ready"
  | "open"
  /** Cerrada: hay cruces en espera de decisión o decididos sin publicar. */
  | "closed"
  | "published";

export function roundStatus(statuses: MatchStatus[]): RoundStatus {
  if (statuses.length === 0) return "waiting";
  if (statuses.every((s) => s === "published")) return "published";
  if (statuses.some((s) => s === "open")) return "open";
  if (statuses.some((s) => s === "pending_decision" || s === "decided")) return "closed";
  if (statuses.some((s) => s === "waiting")) return "waiting";
  return "ready";
}

export type LaunchCheck = { ok: true } | { ok: false; reason: string };

/**
 * Una ronda se lanza sólo si la anterior está entera publicada y ninguno de sus cruces
 * espera stickers. Lanzar abre todos los cruces "ready" (los BYE ya están publicados).
 */
export function canLaunch(round: MatchStatus[], previousRound: MatchStatus[] | null): LaunchCheck {
  if (previousRound && !previousRound.every((s) => s === "published")) {
    return { ok: false, reason: "La ronda anterior todavía no está publicada entera." };
  }
  if (round.some((s) => s === "waiting")) return { ok: false, reason: "Hay cruces que todavía no tienen sus dos stickers." };
  if (!round.some((s) => s === "ready")) return { ok: false, reason: "No hay cruces para abrir en esta ronda." };
  return { ok: true };
}

export function canPublish(round: MatchStatus[]): LaunchCheck {
  if (round.some((s) => s === "open")) return { ok: false, reason: "Primero cerrá la votación de la ronda." };
  if (round.some((s) => s === "pending_decision")) return { ok: false, reason: "Hay cruces esperando que elijas al ganador." };
  if (!round.some((s) => s === "decided")) return { ok: false, reason: "No hay resultados nuevos para publicar." };
  return { ok: true };
}

export const MATCH_STATUS_LABEL: Record<MatchStatus, string> = {
  waiting: "Esperando rivales",
  ready: "Por arrancar",
  open: "Votación abierta",
  pending_decision: "En espera",
  decided: "Cerrado",
  published: "Finalizado",
};

export const ROUND_STATUS_LABEL: Record<RoundStatus, string> = {
  waiting: "Esperando",
  ready: "Lista para lanzar",
  open: "Votación abierta",
  closed: "Cerrada",
  published: "Publicada",
};
