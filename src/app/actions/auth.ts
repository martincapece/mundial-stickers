"use server";

import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { str } from "@/lib/form";
import { createSession, destroySession } from "@/lib/session";
import { invalidateAll } from "@/server/invalidate";
import { acceptInvite, changePassword, updateProfile, verifyLogin } from "@/server/people";

export type FormState = { error?: string; ok?: string } | undefined;

function safeNext(next: string) {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const username = str(formData, "username");
  const password = str(formData, "password");
  if (!username || !password) return { error: "Completá usuario y contraseña." };
  try {
    await createSession(await verifyLogin(username, password));
  } catch (err) {
    if (err instanceof AppError) return { error: err.message };
    throw err;
  }
  redirect(safeNext(str(formData, "next")));
}

export async function acceptInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const password = str(formData, "password");
  if (password !== str(formData, "confirm")) return { error: "Las contraseñas no coinciden." };
  try {
    await createSession(await acceptInvite(str(formData, "token"), password));
    invalidateAll();
  } catch (err) {
    if (err instanceof AppError) return { error: err.message };
    throw err;
  }
  redirect("/?bienvenida=1");
}

export async function logoutAction() {
  await destroySession();
  redirect("/");
}

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireViewer("/perfil");
  const next = str(formData, "next");
  if (next !== str(formData, "confirm")) return { error: "Las contraseñas nuevas no coinciden." };
  try {
    await changePassword(viewer.id, str(formData, "current"), next);
    invalidateAll();
    return { ok: "Contraseña actualizada." };
  } catch (err) {
    if (err instanceof AppError) return { error: err.message };
    throw err;
  }
}

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireViewer("/perfil");
  try {
    await updateProfile(viewer.id, {
      displayName: str(formData, "displayName"),
      avatarEmoji: str(formData, "avatarEmoji") || null,
      avatarColor: str(formData, "avatarColor"),
    });
    invalidateAll();
    return { ok: "Perfil guardado." };
  } catch (err) {
    if (err instanceof AppError) return { error: err.message };
    throw err;
  }
}
