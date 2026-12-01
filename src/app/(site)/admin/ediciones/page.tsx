import { ImageIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { listTournaments } from "@/server/queries";
import { TournamentForm } from "./tournament-form";

export const metadata: Metadata = { title: "Ediciones" };

const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Borrador", cls: "bg-surface-3 text-muted" },
  ready: { label: "Preparada", cls: "bg-sky/15 text-sky" },
  in_progress: { label: "En curso", cls: "bg-pitch/15 text-pitch" },
  finished: { label: "Finalizada", cls: "bg-gold/15 text-gold" },
  cancelled: { label: "Cancelada", cls: "bg-red-500/15 text-red-300" },
};

export default async function EditionsPage() {
  const list = await listTournaments();
  return (
    <div>
      <PageHeader title="Ediciones" />
      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-2">
          {list.length === 0 && <p className="text-sm text-muted">Todavía no hay ediciones.</p>}
          {list.map((t) => (
            <Link key={t.id} href={`/admin/ediciones/${t.id}`} className="figurita flex items-center gap-4 rounded-2xl p-4 hover:brightness-110">
              <div className="display w-16 text-3xl text-gold">{t.year}</div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{t.name}</div>
                <div className="text-xs text-faint">{t.kind === "historical_photo" ? "Histórica (foto)" : t.kind === "historical_detailed" ? "Histórica (cruce por cruce)" : "Jugada en la app"}</div>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${STATUS[t.status].cls}`}>{STATUS[t.status].label}</span>
            </Link>
          ))}
        </div>
        <div className="space-y-4">
          <section className="card p-4">
            <h2 className="display mb-3 text-xl">Nueva edición</h2>
            <TournamentForm submitLabel="Crear edición" />
          </section>
          <Link href="/admin/ediciones/historica" className="card flex items-center gap-3 p-4 hover:bg-surface-2">
            <ImageIcon className="h-6 w-6 text-gold" />
            <div>
              <div className="font-bold">Cargar una edición anterior</div>
              <div className="text-xs text-muted">Con la foto del bracket (screenshot del Canva) y el podio.</div>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
