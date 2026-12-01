"use client";

import { LayoutList, Minus, Network, Plus } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { shortRoundName } from "@/domain/bracket";
import type { RoundStatus } from "@/domain/lifecycle";

export type RoundTab = { id: number; name: string; status: RoundStatus; content: ReactNode };

const DOT: Record<RoundStatus, string> = {
  waiting: "bg-surface-3",
  ready: "bg-muted",
  open: "bg-pitch live-dot",
  closed: "bg-gold/60",
  published: "bg-gold",
};

/** Rondas en pestañas deslizables (la vista por defecto en el celular). */
export function RoundTabs({ tabs, initial }: { tabs: RoundTab[]; initial: number }) {
  const [active, setActive] = useState(initial);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bar.current?.querySelector<HTMLElement>(`[data-tab="${active}"]`)?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  return (
    <div>
      <div ref={bar} className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            data-tab={t.id}
            type="button"
            onClick={() => setActive(t.id)}
            className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold transition ${
              t.id === current?.id ? "border-gold bg-gold text-black" : "border-line bg-surface-2 text-muted"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${t.id === current?.id ? "bg-black/60" : DOT[t.status]}`} />
            {shortRoundName(t.name)}
          </button>
        ))}
      </div>
      <div key={current?.id} className="animate-pop-in">
        {current?.content}
      </div>
    </div>
  );
}

/** Contenedor del póster con zoom (botones) y desplazamiento libre. */
export function PosterViewport({ children, width, height }: { children: ReactNode; width: number; height: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => {
      const f = Math.min(1, el.clientWidth / width);
      setFit(f);
      setZoom((z) => (z === 1 ? Math.max(f, 0.35) : z));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  const set = (z: number) => setZoom(Math.min(1.6, Math.max(0.3, Math.round(z * 100) / 100)));
  return (
    <div className="relative">
      <div className="absolute right-2 top-2 z-10 flex items-center gap-1 rounded-xl border border-line bg-bg/90 p-1 backdrop-blur">
        <button type="button" className="btn min-h-9 px-2.5 py-1.5 text-muted hover:text-ink" onClick={() => set(zoom - 0.15)} aria-label="Alejar">
          <Minus className="h-4 w-4" />
        </button>
        <button type="button" className="min-w-12 text-xs font-bold tabular-nums text-muted" onClick={() => set(fit)}>
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" className="btn min-h-9 px-2.5 py-1.5 text-muted hover:text-ink" onClick={() => set(zoom + 0.15)} aria-label="Acercar">
          <Plus className="h-4 w-4" />
        </button>
      </div>
      <div ref={box} className="overflow-auto rounded-2xl border border-line" style={{ maxHeight: "78vh", touchAction: "pan-x pan-y" }}>
        <div style={{ width: width * zoom, height: height * zoom }}>
          <div style={{ width, height, transform: `scale(${zoom})`, transformOrigin: "0 0" }}>{children}</div>
        </div>
      </div>
    </div>
  );
}

export function ViewSwitch({ list, poster, defaultView }: { list: ReactNode; poster: ReactNode; defaultView?: "list" | "poster" }) {
  const [view, setView] = useState<"list" | "poster">(defaultView ?? "list");
  return (
    <div>
      <div className="mb-4 inline-flex rounded-xl border border-line bg-surface-2 p-1">
        {(
          [
            ["list", "Por ronda", LayoutList],
            ["poster", "Bracket completo", Network],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold transition ${
              view === key ? "bg-surface-3 text-ink" : "text-muted"
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
      {view === "list" ? list : poster}
    </div>
  );
}
