"use client";

import { Check, KeyRound, Link2, LogOut, Pencil, RotateCcw, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  createPersonAction,
  generateInviteAction,
  resetAllAccessAction,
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

/** El mensaje de WhatsApp con el link de invitación de una persona. */
function inviteMessage(origin: string, name: string, username: string | null, token: string) {
  return `🏆 *Mundial de Stickers PDM*\n${name}, entrá con este link y elegí tu contraseña para votar:\n${origin}/invitacion/${token}\n\nTu usuario es: ${username}`;
}

/**
 * Copia un texto que todavía está llegando del servidor. El pedido al portapapeles se hace en el
 * mismo toque (Safari lo exige; si se espera a la respuesta, no copia nada). Si no se puede, false.
 */
function copyWhenReady(text: Promise<string | null>): Promise<boolean> {
  const fallback = async () => {
    try {
      const t = await text;
      if (t === null) return false;
      await navigator.clipboard.writeText(t);
      return true;
    } catch {
      return false;
    }
  };
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      const blob = text.then((t) => {
        if (t === null) throw new Error("sin texto");
        return new Blob([t], { type: "text/plain" });
      });
      return navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]).then(
        () => true,
        () => fallback(),
      );
    }
  } catch {
    // sigue abajo
  }
  return fallback();
}

/** Aviso entre tarjetas: al generar un link, las demás esconden el suyo (que no quede uno viejo a mano). */
const INVITE_EVENT = "mundial:invite-shown";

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

  const [copied, setCopied] = useState<boolean | null>(null);
  const link = invite ? `${origin}/invitacion/${invite}` : null;
  const waText = invite ? inviteMessage(origin, p.displayName, p.username, invite) : "";

  useEffect(() => {
    const onOther = (e: Event) => {
      if ((e as CustomEvent<number>).detail !== p.id) {
        setInvite(null);
        setCopied(null);
      }
    };
    window.addEventListener(INVITE_EVENT, onOther);
    return () => window.removeEventListener(INVITE_EVENT, onOther);
  }, [p.id]);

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
            onClick={() => {
              setCopied(null);
              setMsg(null);
              window.dispatchEvent(new CustomEvent(INVITE_EVENT, { detail: p.id }));
              const generated = generateInviteAction(p.id).then((r) => {
                if (r.ok && r.data) {
                  setInvite(r.data);
                  return inviteMessage(origin, p.displayName, p.username, r.data);
                }
                if (!r.ok) setMsg(r.error);
                return null;
              });
              // El mensaje se copia solo, en el mismo toque.
              const copying = copyWhenReady(generated);
              start(async () => {
                const text = await generated;
                if (text !== null) setCopied(await copying);
                router.refresh();
              });
            }}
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
          {copied === true && (
            <div className="flex items-center gap-1.5 text-sm font-bold text-success" role="status">
              <Check className="h-4 w-4" /> Mensaje de {p.displayName} copiado. Pegalo en su chat.
            </div>
          )}
          {copied === false && <div className="text-sm text-warning">No se pudo copiar solo: tocá «Copiar mensaje».</div>}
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

/**
 * Empezar de cero: borra las contraseñas de todos (menos los admins), cierra sus sesiones,
 * invalida los links viejos y muestra uno nuevo para cada uno, para ir copiando y mandando.
 */
export function ResetAllAccess({ origin }: { origin: string }) {
  const [pending, start] = useTransition();
  const [list, setList] = useState<{ id: number; name: string; username: string; token: string }[] | null>(null);
  const [sent, setSent] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function copy(id: number, text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      window.prompt("Copiá el mensaje:", text);
    }
    setSent((prev) => new Set(prev).add(id));
  }

  if (!list) {
    return (
      <details className="card">
        <summary className="cursor-pointer list-none p-4 text-sm">
          <span className="font-bold">Empezar de cero con los accesos</span>{" "}
          <span className="text-muted">· si se mezclaron los links y no sabés a quién le mandaste cuál</span>
        </summary>
        <div className="space-y-3 border-t border-line p-4 text-sm">
          <p className="text-muted">
            Se borran las contraseñas de todos (menos la tuya), se cierran sus sesiones y los links que mandaste dejan de servir. Después te muestro
            un link nuevo para cada uno, para que los copies y los mandes de a uno. Los votos no se tocan.
          </p>
          <button
            type="button"
            className="btn-danger"
            disabled={pending}
            onClick={() => {
              if (!confirm("¿Reiniciar los accesos de todos? Van a tener que entrar de nuevo con el link nuevo que les mandes.")) return;
              start(async () => {
                const r = await resetAllAccessAction();
                if (r.ok && r.data) {
                  setList(r.data);
                  setError(null);
                } else if (!r.ok) setError(r.error);
                router.refresh();
              });
            }}
          >
            <RotateCcw className="h-4 w-4" /> {pending ? "Reiniciando…" : "Reiniciar accesos de todos"}
          </button>
          {error && <p className="text-danger">{error}</p>}
        </div>
      </details>
    );
  }

  return (
    <section className="card border-accent/40 p-4">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="display text-xl">Links nuevos</h2>
        <span className="text-sm font-bold text-accent">
          Mandados {sent.size} de {list.length}
        </span>
      </div>
      <p className="mb-3 text-xs text-muted">
        Tocá «Copiar» y pegalo en el chat de esa persona. Los links se ven sólo acá: no cierres esta pantalla hasta mandarlos todos (si se cierra, generá
        el de cada uno desde su tarjeta).
      </p>
      {list.length === 0 && <p className="text-sm text-muted">No hay nadie más con usuario.</p>}
      <div className="space-y-2">
        {list.map((x) => {
          const text = inviteMessage(origin, x.name, x.username, x.token);
          const done = sent.has(x.id);
          return (
            <div key={x.id} className={`flex flex-wrap items-center gap-2 rounded-xl p-2.5 ${done ? "bg-success/10" : "bg-surface-2"}`}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{x.name}</div>
                <div className="text-xs text-muted">@{x.username}</div>
              </div>
              {done && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-success">
                  <Check className="h-3.5 w-3.5" /> Copiado
                </span>
              )}
              <button type="button" className={done ? "btn-ghost min-h-9 py-1.5" : "btn-primary min-h-9 py-1.5"} onClick={() => copy(x.id, text)}>
                {done ? "Copiar otra vez" : "Copiar"}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(text)}`}
                target="_blank"
                rel="noreferrer"
                className="btn-ghost min-h-9 py-1.5"
                onClick={() => setSent((prev) => new Set(prev).add(x.id))}
              >
                WhatsApp
              </a>
            </div>
          );
        })}
      </div>
    </section>
  );
}
