import "server-only";
import { auditLog } from "@/db/schema";
import type { DB } from "@/db/client";

type Tx = Pick<DB, "insert">;

export type AuditInput = {
  actorId: number | null;
  action: string;
  entityType: string;
  entityId?: number | null;
  tournamentId?: number | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
};

/** Registra una acción crítica. Se llama dentro de la misma transacción que el cambio. */
export async function audit(tx: Tx, input: AuditInput) {
  await tx.insert(auditLog).values({
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    tournamentId: input.tournamentId ?? null,
    before: input.before ?? null,
    after: input.after ?? null,
    reason: input.reason ?? null,
  });
}

export const AUDIT_LABELS: Record<string, string> = {
  "person.create": "Creó a una persona",
  "person.update": "Editó a una persona",
  "person.deactivate": "Desactivó a una persona",
  "person.activate": "Reactivó a una persona",
  "person.invite": "Generó un link de invitación",
  "person.revoke_sessions": "Cerró las sesiones de una persona",
  "person.set_password": "Le cambió la contraseña a una persona",
  "people.reset_access": "Reinició los accesos de todos y generó links nuevos",
  "sticker.archive": "Archivó un sticker",
  "sticker.unarchive": "Restauró un sticker",
  "sticker.delete": "Borró un sticker",
  "sticker.replace_image": "Reemplazó la imagen de un sticker",
  "tournament.create": "Creó una edición",
  "tournament.update": "Editó una edición",
  "tournament.draw": "Sorteó el bracket",
  "tournament.confirm": "Confirmó el bracket",
  "tournament.revert": "Volvió la edición a borrador",
  "tournament.cancel": "Canceló la edición",
  "tournament.live_on": "Prendió el bracket en vivo",
  "tournament.live_off": "Apagó el bracket en vivo",
  "tournament.delete": "Borró una edición",
  "tournament.voters": "Cambió el padrón",
  "tournament.finish": "Finalizó la edición",
  "tournament.reopen": "Reabrió una edición finalizada",
  "tournament.historical": "Cargó una edición histórica",
  "round.launch": "Lanzó una ronda",
  "round.close": "Cerró una ronda",
  "round.publish": "Publicó una ronda",
  "match.decide": "Eligió al ganador de un cruce",
  "match.close": "Sentenció (cerró) un cruce",
  "match.sentence": "Sentenció un cruce y eligió al ganador",
  "match.change_result": "Cambió un resultado publicado",
  "third_place.play": "Habilitó el 3.er puesto",
  "third_place.skip": "Salteó el 3.er puesto",
};
