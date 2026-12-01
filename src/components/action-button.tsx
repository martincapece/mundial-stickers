"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import type { ActionResult } from "@/lib/errors";

/**
 * Botón que ejecuta una Server Action y muestra el error (si lo hay) debajo.
 * `confirm` pide confirmación antes de ejecutar.
 */
export function ActionButton({
  action,
  children,
  className = "btn-ghost",
  confirm: confirmText,
  pendingLabel,
  onDone,
  disabled,
}: {
  action: () => Promise<ActionResult<unknown> | void>;
  children: ReactNode;
  className?: string;
  confirm?: string;
  pendingLabel?: ReactNode;
  onDone?: (r: ActionResult<unknown>) => void;
  disabled?: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        className={className}
        disabled={pending || disabled}
        onClick={() => {
          if (confirmText && !window.confirm(confirmText)) return;
          setError(null);
          start(async () => {
            const r = await action();
            if (r && !r.ok) setError(r.error);
            if (r) onDone?.(r);
            router.refresh();
          });
        }}
      >
        {pending ? (pendingLabel ?? "…") : children}
      </button>
      {error && (
        <span className="max-w-xs text-xs text-red-300" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
