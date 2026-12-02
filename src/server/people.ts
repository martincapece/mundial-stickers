import "server-only";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gt, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { people } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { AVATAR_COLORS } from "@/lib/form";
import { audit } from "./audit";

const INVITE_DAYS = 30;
const MAX_FAILED = 5;
const LOCK_MINUTES = 10;
// Hash de relleno para que un usuario inexistente tarde lo mismo que uno real.
const DUMMY_HASH = bcrypt.hashSync("mundial-dummy", 10);

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function normalizeUsername(raw: string) {
  const u = raw.trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,24}$/.test(u)) {
    throw new AppError("INVALID_USERNAME", "El usuario tiene que tener de 2 a 24 letras, números, punto o guion, sin espacios.");
  }
  return u;
}

function checkPassword(password: string) {
  if (password.length < 6) throw new AppError("WEAK_PASSWORD", "La contraseña tiene que tener al menos 6 caracteres.");
  if (password.length > 72) throw new AppError("WEAK_PASSWORD", "La contraseña es demasiado larga.");
}

export async function listPeople() {
  return db.select().from(people).orderBy(asc(people.displayName));
}

export async function createPerson(actorId: number, input: { displayName: string; username: string; avatarEmoji?: string | null }) {
  const displayName = input.displayName.trim();
  if (!displayName) throw new AppError("REQUIRED", "Poné un nombre.");
  const username = normalizeUsername(input.username);
  return db.transaction(async (tx) => {
    const [taken] = await tx.select({ id: people.id }).from(people).where(eq(people.username, username)).limit(1);
    if (taken) throw new AppError("USERNAME_TAKEN", `Ya existe el usuario "${username}".`);
    const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(people);
    const [created] = await tx
      .insert(people)
      .values({
        displayName,
        username,
        avatarEmoji: input.avatarEmoji || null,
        avatarColor: AVATAR_COLORS[count % AVATAR_COLORS.length],
      })
      .returning();
    await audit(tx, { actorId, action: "person.create", entityType: "person", entityId: created.id, after: { displayName, username } });
    return created;
  });
}

export async function updatePerson(
  actorId: number,
  id: number,
  input: { displayName: string; username: string; avatarEmoji: string | null; avatarColor: string },
) {
  const displayName = input.displayName.trim();
  if (!displayName) throw new AppError("REQUIRED", "Poné un nombre.");
  const username = normalizeUsername(input.username);
  if (!AVATAR_COLORS.includes(input.avatarColor)) throw new AppError("INVALID", "Color inválido.");
  await db.transaction(async (tx) => {
    const [taken] = await tx.select({ id: people.id }).from(people).where(eq(people.username, username)).limit(1);
    if (taken && taken.id !== id) throw new AppError("USERNAME_TAKEN", `Ya existe el usuario "${username}".`);
    await tx
      .update(people)
      .set({ displayName, username, avatarEmoji: input.avatarEmoji, avatarColor: input.avatarColor })
      .where(eq(people.id, id));
    await audit(tx, { actorId, action: "person.update", entityType: "person", entityId: id, after: { displayName, username } });
  });
}

export async function setPersonActive(actorId: number, id: number, active: boolean) {
  if (actorId === id && !active) throw new AppError("SELF", "No te podés desactivar a vos mismo.");
  await db.transaction(async (tx) => {
    await tx
      .update(people)
      .set({ active, sessionVersion: sql`${people.sessionVersion} + 1` })
      .where(eq(people.id, id));
    await audit(tx, { actorId, action: active ? "person.activate" : "person.deactivate", entityType: "person", entityId: id });
  });
}

export async function revokeSessions(actorId: number, id: number) {
  await db.transaction(async (tx) => {
    await tx.update(people).set({ sessionVersion: sql`${people.sessionVersion} + 1` }).where(eq(people.id, id));
    await audit(tx, { actorId, action: "person.revoke_sessions", entityType: "person", entityId: id });
  });
}

/**
 * El admin le pone una contraseña nueva a alguien que se la olvidó.
 * Cierra sus sesiones abiertas e invalida cualquier link de invitación pendiente.
 */
export async function setPasswordByAdmin(actorId: number, id: number, password: string) {
  if (actorId === id) throw new AppError("SELF", "Tu propia contraseña la cambiás desde tu perfil.");
  checkPassword(password);
  const hash = await bcrypt.hash(password, 10);
  await db.transaction(async (tx) => {
    const [p] = await tx.select().from(people).where(eq(people.id, id)).limit(1);
    if (!p) throw new AppError("NOT_FOUND", "No existe esa persona.");
    if (!p.username) throw new AppError("NO_USERNAME", "Primero asignale un usuario.");
    await tx
      .update(people)
      .set({
        passwordHash: hash,
        inviteTokenHash: null,
        inviteExpiresAt: null,
        failedLogins: 0,
        lockedUntil: null,
        sessionVersion: sql`${people.sessionVersion} + 1`,
      })
      .where(eq(people.id, id));
    // Nunca se guarda la contraseña en la auditoría.
    await audit(tx, { actorId, action: "person.set_password", entityType: "person", entityId: id });
  });
}

/** Genera un link de invitación nuevo (invalida el anterior). Devuelve el token en claro una sola vez. */
export async function generateInvite(actorId: number, id: number): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  await db.transaction(async (tx) => {
    const [p] = await tx.select().from(people).where(eq(people.id, id)).limit(1);
    if (!p) throw new AppError("NOT_FOUND", "No existe esa persona.");
    if (!p.username) throw new AppError("NO_USERNAME", "Primero asignale un usuario.");
    await tx
      .update(people)
      .set({ inviteTokenHash: hashToken(token), inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * 86400_000) })
      .where(eq(people.id, id));
    await audit(tx, { actorId, action: "person.invite", entityType: "person", entityId: id });
  });
  return token;
}

/**
 * Empezar de cero con los accesos de todos (menos los admins): se borran las contraseñas,
 * se cierran las sesiones abiertas, se invalidan los links viejos y se genera uno nuevo para cada uno.
 * Devuelve los links nuevos en claro (se ven una sola vez).
 */
export async function resetAllAccess(actorId: number) {
  const list = await db
    .select()
    .from(people)
    .where(and(eq(people.active, true), isNotNull(people.username), ne(people.role, "admin")))
    .orderBy(asc(people.displayName));
  const out: { id: number; name: string; username: string; token: string }[] = [];
  await db.transaction(async (tx) => {
    for (const p of list) {
      const token = randomBytes(24).toString("base64url");
      await tx
        .update(people)
        .set({
          passwordHash: null,
          inviteTokenHash: hashToken(token),
          inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * 86400_000),
          failedLogins: 0,
          lockedUntil: null,
          sessionVersion: sql`${people.sessionVersion} + 1`,
        })
        .where(eq(people.id, p.id));
      out.push({ id: p.id, name: p.displayName, username: p.username!, token });
    }
    await audit(tx, { actorId, action: "people.reset_access", entityType: "person", after: { people: out.map((o) => o.id) } });
  });
  return out;
}

export async function findInvite(token: string) {
  if (!token || token.length > 100) return null;
  const [p] = await db
    .select()
    .from(people)
    .where(and(eq(people.inviteTokenHash, hashToken(token)), gt(people.inviteExpiresAt, new Date()), eq(people.active, true)))
    .limit(1);
  return p ?? null;
}

/** Define la contraseña desde el link de invitación. Devuelve los datos para abrir la sesión. */
export async function acceptInvite(token: string, password: string) {
  checkPassword(password);
  const p = await findInvite(token);
  if (!p) throw new AppError("INVITE_INVALID", "El link venció o ya se usó. Pedile uno nuevo al admin.");
  const [updated] = await db
    .update(people)
    .set({
      passwordHash: await bcrypt.hash(password, 10),
      inviteTokenHash: null,
      inviteExpiresAt: null,
      failedLogins: 0,
      lockedUntil: null,
      sessionVersion: sql`${people.sessionVersion} + 1`,
    })
    .where(eq(people.id, p.id))
    .returning();
  return { uid: updated.id, ver: updated.sessionVersion };
}

export async function verifyLogin(rawUsername: string, password: string) {
  const username = rawUsername.trim().toLowerCase();
  const [p] = username ? await db.select().from(people).where(eq(people.username, username)).limit(1) : [];
  if (p?.lockedUntil && p.lockedUntil > new Date()) {
    throw new AppError("RATE_LIMITED", "Demasiados intentos. Esperá unos minutos y probá de nuevo.");
  }
  const ok = await bcrypt.compare(password, p?.passwordHash ?? DUMMY_HASH);
  if (!p || !p.passwordHash || !p.active || !ok) {
    if (p) {
      const failed = p.failedLogins + 1;
      await db
        .update(people)
        .set({
          failedLogins: failed >= MAX_FAILED ? 0 : failed,
          lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        })
        .where(eq(people.id, p.id));
    }
    throw new AppError("INVALID_CREDENTIALS", "Usuario o contraseña incorrectos.");
  }
  if (p.failedLogins > 0) await db.update(people).set({ failedLogins: 0, lockedUntil: null }).where(eq(people.id, p.id));
  return { uid: p.id, ver: p.sessionVersion };
}

export async function changePassword(id: number, current: string, next: string) {
  checkPassword(next);
  const [p] = await db.select().from(people).where(eq(people.id, id)).limit(1);
  if (!p?.passwordHash || !(await bcrypt.compare(current, p.passwordHash))) {
    throw new AppError("WRONG_PASSWORD", "La contraseña actual no es correcta.");
  }
  // Mantiene la versión de sesión: no te desloguea de este dispositivo.
  await db.update(people).set({ passwordHash: await bcrypt.hash(next, 10) }).where(eq(people.id, id));
}

export async function updateProfile(id: number, input: { displayName: string; avatarEmoji: string | null; avatarColor: string }) {
  const displayName = input.displayName.trim();
  if (!displayName) throw new AppError("REQUIRED", "Poné un nombre.");
  if (!AVATAR_COLORS.includes(input.avatarColor)) throw new AppError("INVALID", "Color inválido.");
  await db
    .update(people)
    .set({ displayName, avatarEmoji: input.avatarEmoji, avatarColor: input.avatarColor })
    .where(eq(people.id, id));
}
