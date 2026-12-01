import { Image as ImageIcon, ListChecks, Trophy, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, Notice, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { people, stickers } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { getFeaturedTournament, getTournamentView, listTournaments } from "@/server/queries";
import { and, eq, isNull, sql } from "drizzle-orm";
import { DemoLoader } from "./demo-loader";

// Cargar los datos de prueba puede tardar (sube imágenes y simula votos).
export const maxDuration = 300;

export const metadata: Metadata = { title: "Panel" };

export default async function AdminHome() {
  const admin = await requireAdmin();
  const [featured, all, [{ nStickers }], [{ nPeople }]] = await Promise.all([
    getFeaturedTournament(),
    listTournaments(),
    db.select({ nStickers: sql<number>`count(*)::int` }).from(stickers).where(isNull(stickers.archivedAt)),
    db.select({ nPeople: sql<number>`count(*)::int` }).from(people).where(and(eq(people.active, true))),
  ]);
  const drafts = all.filter((t) => t.status === "draft");
  const live = featured && featured.kind === "played" && (featured.status === "in_progress" || featured.status === "ready") ? featured : null;
  const view = live ? await getTournamentView(live, admin) : null;

  const alerts: { tone: "ok" | "warn" | "error" | "info"; text: string }[] = [];
  if (view) {
    const matches = view.rounds.flatMap((r) => r.matches);
    const pendingDecision = matches.filter((m) => m.status === "pending_decision").length;
    const open = matches.filter((m) => m.status === "open");
    const autoClosed = matches.filter((m) => m.status === "decided" && m.closedBy === "auto").length;
    const closedRound = view.rounds.find((r) => r.status === "closed");
    const nextRound = view.rounds.find((r, i, arr) => r.status === "ready" && (i === 0 || arr.filter((x) => !x.isThirdPlace && x.number === r.number - 1).every((x) => x.status === "published")));
    if (open.length) {
      const voted = open.reduce((s, m) => s + m.votedCount, 0);
      alerts.push({ tone: "ok", text: `${open.length} cruces abiertos · ${voted} de ${open.length * view.voterCount} votos posibles.` });
    }
    if (autoClosed) alerts.push({ tone: "info", text: `${autoClosed} ${autoClosed === 1 ? "cruce se cerró solo" : "cruces se cerraron solos"} porque votaron todos.` });
    if (pendingDecision) alerts.push({ tone: "error", text: `${pendingDecision} ${pendingDecision === 1 ? "cruce espera" : "cruces esperan"} que elijas al ganador (empate o votación incompleta).` });
    if (closedRound && !pendingDecision) alerts.push({ tone: "warn", text: `${closedRound.name} está lista para publicar.` });
    if (nextRound && !open.length && !closedRound) alerts.push({ tone: "info", text: `${nextRound.name} está lista para lanzar.` });
  }

  return (
    <div className="space-y-6">
      <PageHeader kicker={`Hola, ${admin.displayName}`} title="Panel" />
      {process.env.VERCEL_ENV !== "production" && all.length === 0 && <DemoLoader />}

      {live ? (
        <Link href={`/admin/ediciones/${live.id}`} className="card block p-5 hover:bg-surface-2">
          <div className="text-xs font-bold text-accent">{live.status === "ready" ? "Lista para arrancar" : "En curso"}</div>
          <div className="display mt-1 text-3xl">{live.name}</div>
          <div className="mt-3 space-y-2">
            {alerts.length ? alerts.map((a, i) => <Notice key={i} tone={a.tone}>{a.text}</Notice>) : <p className="text-sm text-muted">Todo tranquilo.</p>}
          </div>
          <div className="mt-4 text-sm font-bold text-accent">Ir al control de rondas →</div>
        </Link>
      ) : (
        <EmptyState emoji="🏟️" title="No hay ninguna edición en curso">
          <Link href="/admin/ediciones" className="btn-primary mt-4">
            Crear una edición
          </Link>
        </EmptyState>
      )}

      {drafts.length > 0 && (
        <section>
          <h2 className="display mb-2 text-xl">Borradores</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {drafts.map((t) => (
              <Link key={t.id} href={`/admin/ediciones/${t.id}`} className="figurita rounded-2xl p-4 hover:brightness-110">
                <div className="font-bold">{t.name}</div>
                <div className="text-xs text-muted">{t.year} · seguir armando →</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { href: "/admin/ediciones", label: "Ediciones", value: all.length, icon: Trophy },
          { href: "/admin/stickers", label: "Stickers", value: nStickers, icon: ImageIcon },
          { href: "/admin/personas", label: "Personas", value: nPeople, icon: Users },
          { href: "/admin/auditoria", label: "Auditoría", value: "Ver", icon: ListChecks },
        ].map((c) => (
          <Link key={c.href} href={c.href} className="card p-4 hover:bg-surface-2">
            <c.icon className="h-5 w-5 text-accent" />
            <div className="display mt-2 text-3xl">{c.value}</div>
            <div className="text-xs font-semibold text-muted">{c.label}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
