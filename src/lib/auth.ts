import "server-only";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db/client";
import { people } from "@/db/schema";
import { readSession } from "./session";

export type Viewer = {
  id: number;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarEmoji: string | null;
  isAdmin: boolean;
};

/** Persona logueada (o null). Se memoiza por request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const session = await readSession();
  if (!session) return null;
  const [p] = await db.select().from(people).where(eq(people.id, session.uid)).limit(1);
  if (!p || !p.active || !p.username || p.sessionVersion !== session.ver) return null;
  return {
    id: p.id,
    username: p.username,
    displayName: p.displayName,
    avatarColor: p.avatarColor,
    avatarEmoji: p.avatarEmoji,
    isAdmin: p.role === "admin",
  };
});

export async function requireViewer(next = "/"): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/entrar?next=${encodeURIComponent(next)}`);
  return viewer;
}

export async function requireAdmin(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/entrar?next=/admin");
  if (!viewer.isAdmin) redirect("/");
  return viewer;
}
