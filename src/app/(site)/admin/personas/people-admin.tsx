"use client";

import { KeyRound, Link2, LogOut, Pencil, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  createPersonAction,
  generateInviteAction,
  revokeSessionsAction,
  setPasswordAction,
  setPersonActiveAction,
  updatePersonAction,
} from "@/app/actions/admin";
import { CopyButton } from "@/components/share-buttons";
import { Avatar } from "@/components/ui";
import { AVATAR_COLORS } from "@/lib/form";

export type PersonRow = {
  id: number;
  displayName: string;
  username: string | null;
  role: "admin" | "voter";
  avatarColor: string;
  avatarEmoji: string | null;
  active: boolean;
  hasPassword: boolean;
  inviteActive: boolean;
};

export function NewPersonForm() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(0);
  const router = useRouter();
  return (
    <form
      key={key}
      action={(fd) =>
        start(async () => {
          const r = await createPersonAction(fd);
          if (!r.ok) setError(r.error);
          else {
            setError(null);
            setKey((k) => k + 1);
          }
          router.refresh();
        })
      }
      className="card grid gap-3 p-4 sm:grid-cols-[1fr_1fr_6rem_auto] sm:items-end"
    >
      <div>
        <label className="label" htmlFor="p-name">
          Nombre
        </label>
        <input id="p-name" name="displayName" className="input" placeholder="Titi" required />
      </div>
      <div>
        <label className="label" htmlFor="p-user">
          Usuario
        </label>
        <input id="p-user" name="username" className="input" placeholder="titi" autoCapitalize="none" required />
      </div>
      <div>
        <label className="label" htmlFor="p-emoji">
          Emoji
        </label>
        <input id="p-emoji" name="avatarEmoji" className="input" maxLength={4} />
      </div>
      <button className="btn-primary" disabled={pending}>
        <UserPlus className="h-4 w-4" /> Agregar
      </button>
      {error && <p className="text-sm text-danger sm:col-span-4">{error}</p>}
    </form>
  );
}

export function PersonCard({ p, isMe, origin }: { p: PersonRow; isMe: boolean; origin: string }) {
  const [pending, start] = useTransition();
  const [invite, setInvite] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [color, setColor] = useState(p.avatarColor);
  const [msg, setMsg] = useState<string | null>(null);
  const [settingPassword, setSettingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const router = useRouter();

  const link = invite ? `${origin}/invitacion/${invite}` : null;
  const waText = link
    ? `🏆 *Mundial de Stickers PDM*\n${p.displayName}, entrá con este link y elegí tu contraseña para votar:\n${link}\n\nTu usuario es: ${p.username}`
    : "";

  return (
    <div className={`card p-4 ${p.active ? "" : "opacity-60"}`}>
      <div className="flex items-center gap-3">
        <Avatar name={p.displayName} color={p.avatarColor} emoji={p.avatarEmoji} size={42} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold">
            {p.displayName} {p.role === "admin" && <span className="ml-1 text-xs text-accent">ADMIN</span>}
          </div>
          <div className="text-xs text-muted">
            @{p.username ?? "—"} · {!p.active ? "Desactivado" : p.hasPassword ? "Ya entró" : p.inviteActive ? "Invitación enviada" : "Sin invitación"}
          </div>
        </div>
        <button type="button" className="rounded-lg p-2 text-muted hover:text-ink" onClick={() => setEditing((v) => !v)} aria-label="Editar">
          <Pencil className="h-4 w-4" />
        </button>
      </div>

      {editing && (
        <form
          className="mt-3 space-y-3 border-t border-line pt-3"
          action={(fd) =>
            start(async () => {
              fd.set("avatarColor", color);
              const r = await updatePersonAction(p.id, fd);
              setMsg(r.ok ? null : r.error);
              if (r.ok) setEditing(false);
              router.refresh();
            })
          }
        >
          <div className="grid grid-cols-[1fr_1fr_5rem] gap-2">
            <input name="displayName" defaultValue={p.displayName} className="input" required aria-label="Nombre" />
            <input name="username" defaultValue={p.username ?? ""} className="input" required aria-label="Usuario" autoCapitalize="none" />
            <input name="avatarEmoji" defaultValue={p.avatarEmoji ?? ""} className="input" maxLength={4} aria-label="Emoji" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`h-6 w-6 rounded-full ${color === c ? "ring-2 ring-white ring-offset-2 ring-offset-bg" : ""}`}
                style={{ background: c }}
                aria-label={c}
              />
            ))}
          </div>
          <button className="btn-primary w-full" disabled={pending}>
            Guardar
          </button>
        </form>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {p.active && p.username && (
          <button
            type="button"
            className="btn-ghost min-h-9 py-1.5"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await generateInviteAction(p.id);
                if (r.ok && r.data) setInvite(r.data);
                else if (!r.ok) setMsg(r.error);
                router.refresh();
              })
            }
          >
            <Link2 className="h-4 w-4" /> {p.hasPassword ? "Link para resetear" : "Link de invitación"}
          </button>
        )}
        {!isMe && p.active && p.username && (
          <button type="button" className="btn-ghost min-h-9 py-1.5" disabled={pending} onClick={() => setSettingPassword((v) => !v)}>
            <KeyRound className="h-4 w-4" /> Cambiar contraseña
          </button>
        )}
        {!isMe && (
          <>
            <button
              type="button"
              className="btn-ghost min-h-9 py-1.5"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await revokeSessionsAction(p.id);
                  setMsg(r.ok ? "Sesiones cerradas." : r.error);
                })
              }
            >
              <LogOut className="h-4 w-4" /> Cerrar sesiones
            </button>
            <button
              type="button"
              className={p.active ? "btn-danger min-h-9 py-1.5" : "btn-ghost min-h-9 py-1.5"}
              disabled={pending}
              onClick={() => {
                if (p.active && !confirm(`¿Desactivar a ${p.displayName}? No va a poder votar.`)) return;
                start(async () => {
                  const r = await setPersonActiveAction(p.id, !p.active);
                  if (!r.ok) setMsg(r.error);
                  router.refresh();
                });
              }}
            >
              {p.active ? "Desactivar" : "Reactivar"}
            </button>
          </>
        )}
      </div>

      {settingPassword && (
        <form
          className="mt-3 space-y-2 rounded-xl bg-surface-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await setPasswordAction(p.id, newPassword);
              setMsg(r.ok ? (r.message ?? "Listo.") : r.error);
              if (r.ok) {
                setSettingPassword(false);
                setNewPassword("");
              }
              router.refresh();
            });
          }}
        >
          <label className="label" htmlFor={`pw-${p.id}`}>
            Nueva contraseña para {p.displayName}
          </label>
          <div className="flex gap-2">
            <input
              id={`pw-${p.id}`}
              type="text"
              className="input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={6}
              autoComplete="off"
              autoCapitalize="none"
              placeholder="Mínimo 6 caracteres"
              required
            />
            <button className="btn-primary shrink-0" disabled={pending || newPassword.length < 6}>
              Guardar
            </button>
          </div>
          <div className="text-[11px] text-faint">
            Se cierran sus sesiones abiertas y entra con la nueva. Pasásela por privado; después la puede cambiar desde su perfil.
          </div>
        </form>
      )}

      {link && (
        <div className="mt-3 space-y-2 rounded-xl bg-surface-2 p-3">
          <div className="break-all text-xs text-muted">{link}</div>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={waText} label="Copiar mensaje" className="btn-primary min-h-9 py-1.5" />
            <a href={`https://wa.me/?text=${encodeURIComponent(waText)}`} target="_blank" rel="noreferrer" className="btn-ghost min-h-9 py-1.5">
              Abrir WhatsApp
            </a>
          </div>
          <div className="text-[11px] text-faint">Vale por 30 días y sirve una sola vez. Generar otro invalida este.</div>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-muted">{msg}</p>}
    </div>
  );
}
