import type { ReactNode } from "react";
import type { MatchStatus } from "@/domain/lifecycle";

export function Avatar({ name, color, emoji, size = 32 }: { name: string; color: string; emoji?: string | null; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold text-black/80 ring-2 ring-black/30"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, ${color}, ${color}bb)`,
        fontSize: emoji ? size * 0.52 : size * 0.42,
      }}
      title={name}
    >
      {emoji || name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** Imagen de un sticker sobre fondo neutro, siempre entera (sin recortar). */
export function StickerImg({
  src,
  name,
  size,
  className = "",
  rounded = "rounded-xl",
  cut = false,
}: {
  src: string | null | undefined;
  name: string;
  size?: number;
  className?: string;
  rounded?: string;
  /** Troquelado: sin fondo, con borde blanco y sombra, como una figurita pegada. */
  cut?: boolean;
}) {
  if (cut) {
    return (
      <span className={`relative inline-flex shrink-0 items-center justify-center ${className}`} style={size ? { width: size, height: size } : undefined}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={name} loading="lazy" decoding="async" className="sticker-cut h-[88%] w-[88%] object-contain" draggable={false} />
        ) : (
          <span className={`flex h-[80%] w-[80%] items-center justify-center bg-surface-2 text-faint ${rounded}`} style={{ fontSize: size ? size * 0.35 : 24 }}>
            ?
          </span>
        )}
      </span>
    );
  }
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-surface-2 ${rounded} ${className}`}
      style={size ? { width: size, height: size } : undefined}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} loading="lazy" decoding="async" className="h-full w-full object-contain" draggable={false} />
      ) : (
        <span className="text-faint" style={{ fontSize: size ? size * 0.4 : 24 }}>
          ?
        </span>
      )}
    </span>
  );
}

export function PageHeader({ title, kicker, subtitle, actions }: { title: ReactNode; kicker?: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {kicker && <div className="mb-1 text-sm text-muted">{kicker}</div>}
        <h1 className="display text-[1.7rem] sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ emoji, title, children }: { emoji: string; title: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-3 text-4xl">{emoji}</div>
      <h3 className="display text-xl">{title}</h3>
      {children && <div className="mt-2 max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}

const STATUS_STYLE: Record<MatchStatus, { label: string; cls: string; dot?: boolean }> = {
  waiting: { label: "Esperando rivales", cls: "bg-surface-2 text-faint" },
  ready: { label: "Por arrancar", cls: "bg-surface-2 text-muted" },
  open: { label: "Abierto", cls: "bg-sun text-on-sun", dot: true },
  pending_decision: { label: "Cerrado", cls: "bg-surface-2 text-muted" },
  decided: { label: "Cerrado", cls: "bg-surface-2 text-muted" },
  published: { label: "Terminado", cls: "bg-surface-2 text-muted" },
};

export function StatusPill({ status, isBye, adminView = false }: { status: MatchStatus; isBye?: boolean; adminView?: boolean }) {
  if (isBye) return <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-muted">Pasa directo</span>;
  const s = STATUS_STYLE[status];
  const label = adminView && status === "pending_decision" ? "Esperando tu decisión" : adminView && status === "decided" ? "Decidido, sin publicar" : s.label;
  const cls = adminView && status === "pending_decision" ? "bg-danger/15 text-danger" : s.cls;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>
      {s.dot && <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" />}
      {label}
    </span>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "ok"; children: ReactNode }) {
  const cls = {
    info: "border-info/25 bg-info/10 text-info",
    warn: "border-warning/30 bg-warning/10 text-warning",
    error: "border-danger/30 bg-danger/10 text-danger",
    ok: "border-success/30 bg-success/10 text-success",
  }[tone];
  return <div className={`rounded-xl border px-3.5 py-2.5 text-sm ${cls}`}>{children}</div>;
}

export function formatDateTime(d: Date | null) {
  if (!d) return "";
  return d.toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });
}

type Chip = { id: number; name: string; color: string; emoji: string | null };

/** Quiénes votaron a un sticker (sólo con votos públicos). */
export function VoterList({ voters, align = "center" }: { voters: Chip[]; align?: "center" | "start" }) {
  // <span> en bloque (y no <p>): también se usa dentro de las tarjetas-botón de votación.
  const cls = `block text-sm leading-relaxed ${align === "center" ? "text-center" : ""}`;
  if (voters.length === 0) return <span className={`${cls} text-faint`}>Nadie</span>;
  return (
    <span className={cls}>
      <span className="text-muted">Lo votaron: </span>
      {voters.map((v) => v.name).join(", ")}
    </span>
  );
}

/** Versión compacta de la lista de nombres, para tarjetas. */
export function VoterNames({ voters }: { voters: Chip[] }) {
  if (voters.length === 0) return null;
  return <span className="line-clamp-2 block text-xs text-muted">{voters.map((v) => v.name).join(", ")}</span>;
}

/** Fila compacta de avatares (+N si son muchos). */
export function AvatarStack({ voters, max = 5 }: { voters: Chip[]; max?: number }) {
  if (voters.length === 0) return null;
  const shown = voters.slice(0, max);
  return (
    <span className="inline-flex items-center" title={voters.map((v) => v.name).join(", ")}>
      {shown.map((v, i) => (
        <span key={v.id} className={i ? "-ml-1.5" : ""}>
          <Avatar name={v.name} color={v.color} emoji={v.emoji} size={18} />
        </span>
      ))}
      {voters.length > max && <span className="ml-1 text-[11px] font-bold text-muted">+{voters.length - max}</span>}
    </span>
  );
}

/** Bloque gris animado para las pantallas de carga. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-surface-2 ${className}`} />;
}
