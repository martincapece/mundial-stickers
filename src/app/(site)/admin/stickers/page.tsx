import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { editionOptions, listStickerNames, listStickers, type EditionFilter, type StickerSort } from "@/server/stickers";
import { StickerGrid } from "./sticker-editor";
import { StickerUploader } from "./uploader";

export const metadata: Metadata = { title: "Stickers" };

export default async function StickersPage({ searchParams }: PageProps<"/admin/stickers">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const sort = (["recent", "name", "oldest"].includes(String(sp.orden)) ? sp.orden : "recent") as StickerSort;
  const archived = sp.archivados === "1";
  // ?edicion=sin (libres) · especiales · <id de la edición>
  const ed = typeof sp.edicion === "string" ? sp.edicion : "";
  const edition: EditionFilter = ed === "sin" ? "none" : ed === "especiales" ? "special" : Number(ed) > 0 ? Number(ed) : "all";
  const [stickers, names, editions] = await Promise.all([
    listStickers({ q, sort, archived, edition }),
    archived ? [] : listStickerNames(),
    editionOptions(),
  ]);

  const link = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const merged = { q: q || null, orden: sort === "recent" ? null : sort, archivados: archived ? "1" : null, edicion: ed || null, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return `/admin/stickers${s ? `?${s}` : ""}`;
  };
  const chip = (value: string | null, label: string) => (
    <Link
      key={value ?? "todas"}
      href={link({ edicion: value })}
      className={`rounded-full px-3 py-1.5 text-sm font-medium ${(ed || null) === value ? "bg-ink text-bg" : "bg-surface-2 text-muted hover:text-ink"}`}
    >
      {label}
    </Link>
  );

  return (
    <div>
      <PageHeader title="Stickers" subtitle={`${stickers.length} ${archived ? "archivados" : "en el catálogo"}`} />
      {!archived && (
        <div className="mb-6">
          <StickerUploader existing={names} editions={editions} />
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <form className="min-w-0 flex-1" action="/admin/stickers">
          <input name="q" defaultValue={q} placeholder="Buscar por nombre…" className="input" />
          {sort !== "recent" && <input type="hidden" name="orden" value={sort} />}
          {archived && <input type="hidden" name="archivados" value="1" />}
          {ed && <input type="hidden" name="edicion" value={ed} />}
        </form>
        <div className="flex rounded-xl border border-line bg-surface-2 p-1 text-sm font-bold">
          {(
            [
              ["recent", "Recientes"],
              ["name", "A-Z"],
              ["oldest", "Antiguos"],
            ] as const
          ).map(([k, label]) => (
            <Link key={k} href={link({ orden: k === "recent" ? null : k })} className={`rounded-lg px-3 py-1.5 ${sort === k ? "bg-surface-3" : "text-muted"}`}>
              {label}
            </Link>
          ))}
        </div>
        <Link href={link({ archivados: archived ? null : "1" })} className="btn-ghost min-h-10 py-2">
          {archived ? "Ver activos" : "Ver archivados"}
        </Link>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-1.5" aria-label="Filtrar por edición">
        {chip(null, "Todas")}
        {chip("sin", "Sin edición")}
        {editions.map((e) => chip(String(e.id), e.name))}
        {chip("especiales", "Especiales")}
      </div>
      {stickers.length === 0 ? (
        <EmptyState
          emoji="🖼️"
          title={q ? "No hay resultados" : archived ? "No hay archivados" : edition !== "all" ? "No hay stickers en este filtro" : "Todavía no hay stickers"}
        />
      ) : (
        <StickerGrid stickers={stickers} editions={editions} />
      )}
    </div>
  );
}
