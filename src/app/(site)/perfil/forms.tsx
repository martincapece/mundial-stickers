"use client";

import { useActionState, useState } from "react";
import { changePasswordAction, updateProfileAction, type FormState } from "@/app/actions/auth";
import { Avatar } from "@/components/ui";
import { AVATAR_COLORS } from "@/lib/form";

function Msg({ state }: { state: FormState }) {
  if (state?.error) return <p className="text-sm text-red-300">{state.error}</p>;
  if (state?.ok) return <p className="text-sm text-green-300">{state.ok}</p>;
  return null;
}

export function ProfileForm({ name, emoji, color }: { name: string; emoji: string | null; color: string }) {
  const [state, action, pending] = useActionState(updateProfileAction, undefined);
  const [c, setC] = useState(color);
  const [e, setE] = useState(emoji ?? "");
  const [n, setN] = useState(name);
  return (
    <form action={action} className="space-y-4">
      <div className="flex items-center gap-3">
        <Avatar name={n || "?"} color={c} emoji={e || null} size={56} />
        <div className="flex flex-wrap gap-1.5">
          {AVATAR_COLORS.map((col) => (
            <button
              key={col}
              type="button"
              onClick={() => setC(col)}
              className={`h-7 w-7 rounded-full ${c === col ? "ring-2 ring-white ring-offset-2 ring-offset-bg" : ""}`}
              style={{ background: col }}
              aria-label={`Color ${col}`}
            />
          ))}
        </div>
      </div>
      <input type="hidden" name="avatarColor" value={c} />
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <div>
          <label className="label" htmlFor="displayName">
            Nombre
          </label>
          <input id="displayName" name="displayName" className="input" value={n} onChange={(ev) => setN(ev.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="avatarEmoji">
            Emoji
          </label>
          <input id="avatarEmoji" name="avatarEmoji" className="input" value={e} onChange={(ev) => setE(ev.target.value)} maxLength={4} />
        </div>
      </div>
      <Msg state={state} />
      <button className="btn-primary" disabled={pending}>
        Guardar
      </button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <input name="username" autoComplete="username" className="hidden" readOnly />
      <div>
        <label className="label" htmlFor="current">
          Contraseña actual
        </label>
        <input id="current" name="current" type="password" className="input" autoComplete="current-password" required />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="next">
            Nueva
          </label>
          <input id="next" name="next" type="password" className="input" autoComplete="new-password" minLength={6} required />
        </div>
        <div>
          <label className="label" htmlFor="confirm">
            Repetila
          </label>
          <input id="confirm" name="confirm" type="password" className="input" autoComplete="new-password" minLength={6} required />
        </div>
      </div>
      <Msg state={state} />
      <button className="btn-ghost" disabled={pending}>
        Cambiar contraseña
      </button>
    </form>
  );
}
