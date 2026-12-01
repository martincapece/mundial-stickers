import type { ReactNode } from "react";

/**
 * "Duelo": los dos stickers en diagonal, apenas inclinados como figuritas pegadas,
 * con un VS gigante sólo contorneado de fondo. Es el único gesto llamativo de la pantalla.
 */
export function Duel({ a, b }: { a: ReactNode; b: ReactNode }) {
  return (
    <div className="relative py-2">
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-6 left-0 w-[44%] select-none text-center text-[6.5rem] font-extrabold leading-none text-transparent [-webkit-text-stroke:2px_color-mix(in_srgb,var(--color-faint)_45%,transparent)] sm:text-[9rem]"
      >
        VS
      </div>
      <div className="relative flex flex-col">
        <div className="z-10 w-[56%] -rotate-3 self-start sm:w-[46%]">{a}</div>
        <div className="-mt-6 w-[56%] rotate-2 self-end sm:-mt-20 sm:w-[46%]">{b}</div>
      </div>
    </div>
  );
}

/** Etiqueta inclinada que se "pega" sobre el sticker (tu voto, pasa de ronda). */
export function DuelTag({ children, tone = "accent" }: { children: ReactNode; tone?: "accent" | "muted" }) {
  return (
    <span
      className={`absolute -right-2 top-3 z-10 rotate-6 rounded-full px-2.5 py-1 text-xs font-bold shadow-sm ${
        tone === "accent" ? "bg-accent text-on-accent" : "bg-surface-3 text-ink"
      }`}
    >
      {children}
    </span>
  );
}
