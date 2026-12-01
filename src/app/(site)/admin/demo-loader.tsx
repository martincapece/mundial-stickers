"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { loadDemoAction } from "@/app/actions/admin";

/** Sólo aparece fuera de producción: carga integrantes, stickers y ediciones de ejemplo. */
export function DemoLoader() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  return (
    <section className="card border-dashed p-4">
      <div className="font-bold">Versión de prueba</div>
      <p className="mt-1 text-sm text-muted">
        Cargá 13 integrantes, 27 stickers y tres ediciones de ejemplo (2024 con foto, 2025 terminada y 2026 en juego) para probar todo. Tarda
        alrededor de un minuto. En la app real este botón no aparece.
      </p>
      <button
        type="button"
        className="btn-primary mt-3"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setMsg(null);
            const r = await loadDemoAction();
            setMsg(r.ok ? { ok: true, text: String(r.data ?? "Listo.") } : { ok: false, text: r.error });
            router.refresh();
          })
        }
      >
        {pending ? "Cargando datos…" : "Cargar datos de prueba"}
      </button>
      {msg && <p className={`mt-3 text-sm ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </section>
  );
}
