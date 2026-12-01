"use client";

import { useActionState } from "react";
import { acceptInviteAction } from "@/app/actions/auth";

export function InviteForm({ token, username }: { token: string; username: string }) {
  const [state, action, pending] = useActionState(acceptInviteAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <div>
        <span className="label">Tu usuario</span>
        <div className="input select-all font-bold text-gold">{username}</div>
        <input type="hidden" name="username" value={username} autoComplete="username" />
      </div>
      <div>
        <label className="label" htmlFor="password">
          Elegí una contraseña
        </label>
        <input id="password" name="password" type="password" className="input" autoComplete="new-password" minLength={6} required autoFocus />
      </div>
      <div>
        <label className="label" htmlFor="confirm">
          Repetila
        </label>
        <input id="confirm" name="confirm" type="password" className="input" autoComplete="new-password" minLength={6} required />
      </div>
      {state?.error && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn-primary w-full py-3.5 text-base" disabled={pending}>
        {pending ? "Guardando…" : "Entrar al Mundial"}
      </button>
    </form>
  );
}
