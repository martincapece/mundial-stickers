"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { AppError, runAction } from "@/lib/errors";
import { file, int, optStr, str } from "@/lib/form";
import * as peopleSvc from "@/server/people";
import * as play from "@/server/play";
import * as stickerSvc from "@/server/stickers";
import { invalidateAll } from "@/server/invalidate";
import * as tour from "@/server/tournaments";
import { loadDemo } from "@/server/demo";

const refresh = () => invalidateAll();

/* ───────────── Personas ───────────── */

export async function createPersonAction(formData: FormData) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await peopleSvc.createPerson(admin.id, {
      displayName: str(formData, "displayName"),
      username: str(formData, "username"),
      avatarEmoji: optStr(formData, "avatarEmoji"),
    });
    refresh();
  }, "Persona creada.");
}

export async function updatePersonAction(id: number, formData: FormData) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await peopleSvc.updatePerson(admin.id, id, {
      displayName: str(formData, "displayName"),
      username: str(formData, "username"),
      avatarEmoji: optStr(formData, "avatarEmoji"),
      avatarColor: str(formData, "avatarColor"),
    });
    refresh();
  }, "Guardado.");
}

export async function setPersonActiveAction(id: number, active: boolean) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await peopleSvc.setPersonActive(admin.id, id, active);
    refresh();
  });
}

export async function revokeSessionsAction(id: number) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await peopleSvc.revokeSessions(admin.id, id);
    refresh();
  }, "Sesiones cerradas.");
}

export async function setPasswordAction(id: number, password: string) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await peopleSvc.setPasswordByAdmin(admin.id, id, password);
    refresh();
  }, "Contraseña cambiada. Ya puede entrar con la nueva.");
}

export async function generateInviteAction(id: number) {
  return runAction(async () => {
    const admin = await requireAdmin();
    return peopleSvc.generateInvite(admin.id, id);
  });
}

export async function resetAllAccessAction() {
  return runAction(async () => {
    const admin = await requireAdmin();
    const out = await peopleSvc.resetAllAccess(admin.id);
    refresh();
    return out;
  });
}

/* ───────────── Stickers ───────────── */

export async function createStickerAction(formData: FormData) {
  return runAction(async () => {
    await requireAdmin();
    const f = file(formData, "file");
    if (!f) throw new AppError("REQUIRED", "Elegí una imagen.");
    const s = await stickerSvc.createSticker({
      name: str(formData, "name"),
      description: optStr(formData, "description"),
      file: f,
      editionId: int(formData, "editionId"),
    });
    refresh();
    return { id: s.id, name: s.name, thumb: s.thumb };
  });
}

export async function updateStickerAction(id: number, formData: FormData) {
  return runAction(async () => {
    await requireAdmin();
    await stickerSvc.updateSticker(id, {
      name: str(formData, "name"),
      description: optStr(formData, "description"),
      editionId: formData.has("editionId") ? int(formData, "editionId") : undefined,
      special: formData.has("specialField") ? formData.get("special") === "on" : undefined,
    });
    refresh();
  }, "Guardado.");
}

export async function replaceStickerImageAction(id: number, formData: FormData) {
  return runAction(async () => {
    const admin = await requireAdmin();
    const f = file(formData, "file");
    if (!f) throw new AppError("REQUIRED", "Elegí una imagen.");
    await stickerSvc.replaceStickerImage(admin.id, id, f);
    refresh();
  }, "Imagen reemplazada.");
}

export async function archiveStickerAction(id: number, archived: boolean) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await stickerSvc.archiveSticker(admin.id, id, archived);
    refresh();
  });
}

export async function deleteStickerAction(id: number) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await stickerSvc.deleteSticker(admin.id, id);
    refresh();
  });
}

/* ───────────── Ediciones ───────────── */

function tournamentInput(formData: FormData): tour.TournamentInput {
  return {
    name: str(formData, "name"),
    year: int(formData, "year") ?? NaN,
    editionNumber: int(formData, "editionNumber"),
    description: optStr(formData, "description"),
    liveResults: formData.get("liveResults") === "on",
    showVoters: formData.get("showVoters") === "on",
    voterLabel: formData.get("voterLabel") === "username" ? "username" : "name",
    ...(formData.has("format")
      ? {
          format: formData.get("format") === "groups" ? ("groups" as const) : ("knockout" as const),
          groupCount: int(formData, "groupCount"),
          groupSize: int(formData, "groupSize"),
          groupAdvance: int(formData, "groupAdvance"),
        }
      : {}),
    historical: formData.get("historical") === "on",
  };
}

export async function createTournamentAction(formData: FormData) {
  const result = await runAction(async () => {
    const admin = await requireAdmin();
    const t = await tour.createTournament(admin.id, tournamentInput(formData));
    refresh();
    return t.id;
  });
  if (result.ok) redirect(`/admin/ediciones/${result.data}`);
  return result;
}

export async function updateTournamentAction(id: number, formData: FormData) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await tour.updateTournament(admin.id, id, tournamentInput(formData));
    refresh();
  }, "Guardado.");
}

export async function setEntriesAction(id: number, stickerIds: number[]) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await tour.setEntries(id, stickerIds, admin.id);
    refresh();
  }, "Inscripción guardada.");
}

export async function setVotersAction(id: number, personIds: number[]) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await tour.setVoters(admin.id, id, personIds);
    refresh();
  }, "Padrón guardado.");
}

export async function drawBracketAction(id: number) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await tour.drawBracket(admin.id, id);
    refresh();
  });
}

export async function clearBracketAction(id: number) {
  return runAction(async () => {
    await requireAdmin();
    await tour.clearBracket(id);
    refresh();
  });
}

export async function swapSlotsAction(id: number, a: number, b: number) {
  return runAction(async () => {
    await requireAdmin();
    await tour.swapSlots(id, a, b);
    refresh();
  });
}

export async function placeEntryAction(id: number, entryId: number, slot: number) {
  return runAction(async () => {
    await requireAdmin();
    await tour.placeEntry(id, entryId, slot);
    refresh();
  });
}

export async function unplaceSlotAction(id: number, slot: number) {
  return runAction(async () => {
    await requireAdmin();
    await tour.unplaceSlot(id, slot);
    refresh();
  });
}

export async function confirmBracketAction(id: number) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await tour.confirmBracket(admin.id, id);
    refresh();
  }, "¡Bracket confirmado!");
}

export async function revertToDraftAction(id: number) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await tour.revertToDraft(admin.id, id);
    refresh();
  });
}

export async function cancelTournamentAction(id: number) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await tour.cancelTournament(admin.id, id, null);
    refresh();
  });
}

export async function deleteTournamentAction(id: number) {
  const result = await runAction(async () => {
    const admin = await requireAdmin();
    await tour.deleteTournament(admin.id, id);
    refresh();
  });
  if (result.ok) redirect("/admin/ediciones");
  return result;
}

function historicalInput(formData: FormData) {
  const championId = int(formData, "championId");
  const runnerUpId = int(formData, "runnerUpId");
  if (!championId || !runnerUpId) throw new AppError("REQUIRED", "Elegí al campeón y al subcampeón.");
  return {
    ...tournamentInput(formData),
    liveResults: false,
    poster: file(formData, "poster"),
    championId,
    runnerUpId,
    thirdId: int(formData, "thirdId"),
  };
}

export async function createHistoricalAction(formData: FormData) {
  const result = await runAction(async () => {
    const admin = await requireAdmin();
    const input = historicalInput(formData);
    if (!input.poster) throw new AppError("REQUIRED", "Subí la foto del bracket.");
    const t = await tour.createHistoricalTournament(admin.id, input);
    refresh();
    return t.slug;
  });
  if (result.ok) redirect(`/mundial/${result.data}`);
  return result;
}

export async function updateHistoricalAction(id: number, formData: FormData) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await tour.updateHistoricalTournament(admin.id, id, historicalInput(formData));
    refresh();
  }, "Guardado.");
}

/* ───────────── Juego ───────────── */

export async function recordHistoricalResultAction(matchId: number, winnerEntryId: number, votesA: number | null, votesB: number | null) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await play.recordHistoricalResult(admin.id, matchId, winnerEntryId, votesA, votesB);
    refresh();
  });
}

export async function launchRoundAction(roundId: number) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await play.launchRound(admin.id, roundId);
    refresh();
  }, "¡Ronda lanzada!");
}

export async function closeRoundAction(roundId: number) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await play.closeRound(admin.id, roundId);
    refresh();
  }, "Votación cerrada.");
}

/** winnerEntryId null = empate (sólo en la fase de grupos). */
export async function sentenceMatchAction(matchId: number, winnerEntryId: number | null) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await play.sentenceMatch(admin.id, matchId, winnerEntryId);
    refresh();
  }, "Cruce sentenciado.");
}

export async function decideMatchAction(matchId: number, winnerEntryId: number | null) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await play.decideMatch(admin.id, matchId, winnerEntryId);
    refresh();
  });
}

export async function publishRoundAction(roundId: number) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await play.publishRound(admin.id, roundId);
    refresh();
  }, "¡Resultados publicados!");
}

export async function setThirdPlaceAction(tournamentId: number, playIt: boolean) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await play.setThirdPlace(admin.id, tournamentId, playIt);
    refresh();
  });
}

export async function previewResultChangeAction(matchId: number, newWinner: number) {
  return runAction(async () => {
    await requireAdmin();
    return play.previewResultChange(matchId, newWinner);
  });
}

export async function changeResultAction(matchId: number, newWinner: number, reason: string, confirmCascade: boolean) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await play.changeResult(admin.id, matchId, newWinner, reason, confirmCascade);
    refresh();
  }, "Resultado cambiado.");
}

export async function buildKnockoutAction(tournamentId: number) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await play.buildKnockout(admin.id, tournamentId);
    refresh();
  }, "¡Eliminatoria armada!");
}

export async function setGroupTiebreakAction(tournamentId: number, orderedEntryIds: number[]) {
  return runAction(async () => {
    const admin = await requireAdmin();
    await play.setGroupTiebreak(admin.id, tournamentId, orderedEntryIds);
    refresh();
  });
}

/* ───────────── Datos de prueba (nunca en producción) ───────────── */

export async function loadDemoAction() {
  return runAction(async () => {
    await requireAdmin();
    if (process.env.VERCEL_ENV === "production") {
      throw new AppError("PRODUCTION", "Los datos de prueba no se cargan en la app real.");
    }
    try {
      const summary = await loadDemo();
      refresh();
      return summary;
    } catch (err) {
      refresh();
      if (err instanceof AppError) throw err;
      // Sólo en versiones de prueba y sólo para el admin: se muestra el error real para poder arreglarlo.
      console.error(err);
      throw new AppError("DEMO_FAILED", `No se pudieron cargar los datos de prueba: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
}
