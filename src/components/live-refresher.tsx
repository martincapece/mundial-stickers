"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Cada cuánto pregunta si hay cambios mientras el bracket está en vivo. */
export const LIVE_INTERVAL_MS = 2500;
/** Con el modo en vivo apagado, sólo chequea de vez en cuando si el admin lo prendió. */
export const IDLE_INTERVAL_MS = 30000;
const MAX_INTERVAL_MS = 60000;

/** Próxima espera: más larga si viene fallando (para no insistir si hay un problema). */
export function nextDelay(live: boolean, failures: number) {
  const base = live ? LIVE_INTERVAL_MS : IDLE_INTERVAL_MS;
  return Math.min(base * 2 ** Math.min(failures, 5), MAX_INTERVAL_MS);
}

/**
 * ¿Hay que recargar la página? Sólo si cambió lo que se ve y el modo en vivo está prendido,
 * o se acaba de apagar en esta consulta (el último cambio, por ejemplo el campeón, igual se muestra).
 */
export function shouldRefresh(wasLive: boolean, live: boolean, version: string | null, current: string) {
  return (live || wasLive) && version !== null && version !== current;
}

/**
 * Mantiene actualizada la página cuando el admin prendió el bracket en vivo.
 * - Pregunta a /api/live/<slug> (respuesta mínima y cacheada en la CDN).
 * - Sólo recarga la página si la huella cambió: sin cambios, no hay trabajo extra.
 * - No pregunta con la pantalla bloqueada o la pestaña en segundo plano.
 */
export function LiveRefresher({ slug, live: initialLive, version }: { slug: string; live: boolean; version: string }) {
  const router = useRouter();
  const [live, setLive] = useState(initialLive);
  const liveRef = useRef(initialLive);
  const versionRef = useRef(version);

  // Después de recargar, el servidor manda la huella nueva.
  useEffect(() => {
    versionRef.current = version;
  }, [version]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let stopped = false;

    const schedule = () => {
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(tick, nextDelay(liveRef.current, failures));
    };

    async function tick() {
      if (document.hidden) return; // se retoma al volver a la pestaña
      try {
        // Un mismo "balde" de 2 s para todos: la CDN responde una vez y sirve al resto.
        const bucket = Math.floor(Date.now() / 2000);
        const res = await fetch(`/api/live/${encodeURIComponent(slug)}?b=${bucket}`);
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { live: boolean; version: string | null };
        failures = 0;
        // Si recién se apagó (por ejemplo, porque se publicó la final y hay campeón),
        // igual se muestra ese último cambio: si no, la tele se quedaría sin ver al campeón.
        const wasLive = liveRef.current;
        liveRef.current = data.live;
        setLive(data.live);
        if (shouldRefresh(wasLive, data.live, data.version, versionRef.current)) {
          versionRef.current = data.version!;
          router.refresh();
        }
      } catch {
        failures++;
      }
      schedule();
    }

    const onVisibility = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        tick();
      }
    };

    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [slug, router]);

  if (!live) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-sun px-2.5 py-1 text-xs font-medium text-on-sun" role="status">
      <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" /> En vivo
    </span>
  );
}
