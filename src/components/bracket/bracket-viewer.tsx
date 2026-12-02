"use client";

import { Maximize2, Minus, Plus, Scan, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clampScale, clampView, fitView, stepZoom, zoomAt, type Size, type ZoomView } from "@/lib/zoom";

/**
 * Bracket completo pensado para el celular:
 * - En la página: una vista previa entera (sin gestos, para no trabar el scroll). Tocarla abre el visor.
 * - El visor ocupa toda la pantalla (y pide pantalla completa al navegador si se puede):
 *   pellizcar con dos dedos para acercar o alejar, arrastrar para moverse, doble toque para
 *   acercar ahí, y botones +, − y "Ajustar". Funciona en vertical y en horizontal.
 * - "Cerrar" está siempre arriba a la derecha; también cierra con el botón atrás del celular o Esc.
 */
export function BracketViewer({ children, width, height, title }: { children: ReactNode; width: number; height: number; title: string }) {
  const [open, setOpen] = useState(false);
  const content = useMemo<Size>(() => ({ width, height }), [width, height]);
  // Estable: si la página se vuelve a pintar (por ejemplo, al votar), el visor no se cierra ni se reinicia.
  const close = useCallback(() => setOpen(false), []);

  return (
    <div>
      <Preview content={content} onOpen={() => setOpen(true)}>
        {children}
      </Preview>
      <div className="mt-3 flex justify-center">
        <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
          <Maximize2 className="h-4 w-4" /> Ver en pantalla completa
        </button>
      </div>
      {open && (
        <Viewer content={content} title={title} onClose={close}>
          {children}
        </Viewer>
      )}
    </div>
  );
}

function Preview({ children, content, onOpen }: { children: ReactNode; content: Size; onOpen: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / content.width);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [content.width]);
  return (
    <div
      ref={box}
      role="button"
      tabIndex={0}
      aria-label="Abrir el bracket en pantalla completa"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onOpen();
      }}
      className="relative cursor-zoom-in overflow-hidden rounded-2xl border border-line"
      style={{ height: scale ? content.height * scale : 240 }}
    >
      {scale > 0 && (
        <div className="pointer-events-none" style={{ width: content.width, height: content.height, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
          {children}
        </div>
      )}
      <span className="absolute bottom-2 right-2 rounded-full bg-ink/80 px-3 py-1 text-xs font-medium text-bg">Tocá para agrandar</span>
    </div>
  );
}

type Pointer = { x: number; y: number };

function Viewer({ children, content, title, onClose }: { children: ReactNode; content: Size; title: string; onClose: () => void }) {
  const shell = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const view = useRef<ZoomView>({ scale: 1, x: 0, y: 0 });
  const fit = useRef<ZoomView>({ scale: 1, x: 0, y: 0 });
  const touched = useRef(false);
  const pointers = useRef(new Map<number, Pointer>());
  const gesture = useRef<{ start: ZoomView; p0: Pointer; d0?: number; m0?: Pointer } | null>(null);
  const moved = useRef(0);
  const lastTap = useRef(0);
  const [hint, setHint] = useState(true);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  const viewport = useCallback((): Size => {
    const el = stage.current;
    return { width: el?.clientWidth ?? window.innerWidth, height: el?.clientHeight ?? window.innerHeight };
  }, []);

  const apply = useCallback((v: ZoomView) => {
    view.current = v;
    if (layer.current) layer.current.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.scale})`;
  }, []);

  const refit = useCallback(() => {
    const vp = viewport();
    fit.current = fitView(content, vp);
    apply(touched.current ? clampView({ ...view.current, scale: clampScale(view.current.scale, fit.current) }, content, vp) : fit.current);
  }, [apply, content, viewport]);

  // Abrir: pantalla completa si se puede, sin scroll de fondo, y "atrás" cierra el visor.
  useEffect(() => {
    const el = shell.current;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el?.requestFullscreen?.().catch(() => {
      // iPhone y algunos navegadores no lo permiten: igual el visor ocupa toda la pantalla.
    });
    history.pushState({ bracketViewer: true }, "");
    const onPop = () => closeRef.current();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") history.back();
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => setHint(false), 3500);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
      clearTimeout(t);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  // Ajusta al abrir y cada vez que cambia el tamaño (girar el celular, barra del navegador).
  useEffect(() => {
    refit();
    const ro = new ResizeObserver(refit);
    if (stage.current) ro.observe(stage.current);
    window.addEventListener("orientationchange", refit);
    return () => {
      ro.disconnect();
      window.removeEventListener("orientationchange", refit);
    };
  }, [refit]);

  // Rueda del mouse / trackpad (compu): acercar donde está el cursor.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      touched.current = true;
      const factor = Math.exp(-e.deltaY * 0.0015);
      const next = zoomAt(view.current, clampScale(view.current.scale * factor, fit.current), e.clientX - r.left, e.clientY - r.top);
      apply(clampView(next, content, viewport()));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [apply, content, viewport]);

  const local = (e: React.PointerEvent): Pointer => {
    const r = stage.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const startGesture = () => {
    const pts = [...pointers.current.values()];
    if (pts.length >= 2) {
      const [a, b] = pts;
      gesture.current = { start: view.current, p0: a, d0: Math.hypot(b.x - a.x, b.y - a.y), m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    } else if (pts.length === 1) {
      gesture.current = { start: view.current, p0: pts[0] };
    } else {
      gesture.current = null;
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    try {
      stage.current?.setPointerCapture(e.pointerId);
    } catch {
      // Algunos navegadores no dejan capturar el puntero: el gesto igual funciona.
    }
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 1) moved.current = 0;
    setHint(false);
    startGesture();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, local(e));
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    const vp = viewport();
    if (pts.length >= 2 && g.d0 && g.m0) {
      const [a, b] = pts;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const scaled = zoomAt(g.start, clampScale(g.start.scale * (d / g.d0), fit.current), g.m0.x, g.m0.y);
      apply(clampView({ ...scaled, x: scaled.x + (m.x - g.m0.x), y: scaled.y + (m.y - g.m0.y) }, content, vp));
      moved.current += 10;
      touched.current = true;
    } else if (pts.length === 1) {
      const dx = pts[0].x - g.p0.x;
      const dy = pts[0].y - g.p0.y;
      moved.current = Math.max(moved.current, Math.abs(dx) + Math.abs(dy));
      if (moved.current > 4) touched.current = true;
      apply(clampView({ ...g.start, x: g.start.x + dx, y: g.start.y + dy }, content, vp));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const p = pointers.current.get(e.pointerId);
    pointers.current.delete(e.pointerId);
    startGesture();
    // Doble toque: acerca ahí; si ya está cerca, vuelve a ver todo.
    if (pointers.current.size === 0 && p && moved.current < 8) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        lastTap.current = 0;
        touched.current = true;
        const near = view.current.scale > fit.current.scale * 1.8;
        apply(
          near
            ? fit.current
            : clampView(zoomAt(view.current, clampScale(Math.max(fit.current.scale * 3, 1), fit.current), p.x, p.y), content, viewport()),
        );
      } else {
        lastTap.current = now;
      }
    }
  };

  const step = (factor: number) => {
    touched.current = true;
    apply(stepZoom(view.current, factor, fit.current, content, viewport()));
  };

  return (
    <div ref={shell} className="fixed inset-0 z-[60] flex flex-col bg-bg" role="dialog" aria-modal="true" aria-label={`Bracket de ${title}`}>
      <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <span className="min-w-0 truncate text-sm font-bold">{title}</span>
        <button type="button" onClick={() => history.back()} className="btn-primary min-h-10 shrink-0 px-4 py-2">
          <X className="h-5 w-5" /> Cerrar
        </button>
      </div>
      <div
        ref={stage}
        className="relative flex-1 touch-none select-none overflow-hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(e) => {
          // Si fue un arrastre o un pellizco, no es un toque sobre un cruce.
          if (moved.current > 8) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        <div ref={layer} className="absolute left-0 top-0 origin-top-left will-change-transform" style={{ width: content.width, height: content.height }}>
          {children}
        </div>
        {hint && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
            <span className="rounded-full bg-ink/85 px-3 py-1.5 text-xs font-medium text-bg">Pellizcá para acercar y arrastrá para moverte</span>
          </div>
        )}
        <div className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] right-3 flex items-center gap-1 rounded-2xl border border-line bg-surface/95 p-1 shadow-sm">
          <button type="button" className="btn min-h-11 px-3 text-ink" onClick={() => step(1 / 1.4)} aria-label="Alejar">
            <Minus className="h-5 w-5" />
          </button>
          <button
            type="button"
            className="btn min-h-11 px-3 text-ink"
            onClick={() => {
              touched.current = false;
              apply(fit.current);
            }}
            aria-label="Ver todo el bracket"
          >
            <Scan className="h-5 w-5" />
          </button>
          <button type="button" className="btn min-h-11 px-3 text-ink" onClick={() => step(1.4)} aria-label="Acercar">
            <Plus className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
