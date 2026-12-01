"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { AppError, runAction } from "@/lib/errors";
import { castVote, removeVote } from "@/server/play";

async function voter() {
  const viewer = await getViewer();
  if (!viewer) throw new AppError("LOGIN_REQUIRED", "Entrá con tu usuario para votar.");
  return viewer;
}

export async function voteAction(matchId: number, entryId: number) {
  return runAction(async () => {
    const v = await voter();
    const r = await castVote(v.id, matchId, entryId);
    revalidatePath("/", "layout");
    return r;
  });
}

export async function removeVoteAction(matchId: number) {
  return runAction(async () => {
    const v = await voter();
    await removeVote(v.id, matchId);
    revalidatePath("/", "layout");
  });
}
