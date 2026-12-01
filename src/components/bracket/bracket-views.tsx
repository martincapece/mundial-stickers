"use client";

import { LayoutList, Network } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { shortRoundName } from "@/domain/bracket";
import type { RoundStatus } from "@/domain/lifecycle";

export type RoundTab = { id: number; name: string; status: RoundStatus; content: ReactNode };

const DOT: Record<RoundStatus, string> = {
  waiting: "bg-surface-3",
  ready: "bg-muted",
  open: "bg-accent live-dot",
  closed: "bg-accent/60",
  published: "bg-accent",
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
            className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition ${
              t.id === current?.id ? "border-ink bg-ink text-bg" : "border-line bg-surface text-muted"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${t.id === current?.id ? "bg-bg/70" : DOT[t.status]}`} />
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
