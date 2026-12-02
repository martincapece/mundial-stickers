import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { listStickerNames, listStickers, type StickerSort } from "@/server/stickers";
import { StickerGrid } from "./sticker-editor";
import { StickerUploader } from "./uploader";

export const metadata: Metadata = { title: "Stickers" };

export default async function StickersPage({ searchParams }: PageProps<"/admin/stickers">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const sort = (["recent", "name", "oldest"].includes(String(sp.orden)) ? sp.orden : "recent") as StickerSort;
  const archived = sp.archivados === "1";
  const [stickers, names] = await Promise.all([listStickers({ q, sort, archived }), archived ? [] : listStickerNames()]);

  const link = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const merged = { q: q || null, orden: sort === "recent" ? null : sort, archivados: archived ? "1" : null, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return `/admin/stickers${s ? `?${s}` : ""}`;
  };

  return (
    <div>
      <PageHeader title="Stickers" subtitle={`${stickers.length} ${archived ? "archivados" : "en el catálogo"}`} />
      {!archived && (
        <div className="mb-6">
          <StickerUploader existing={names} />
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <form className="min-w-0 flex-1" action="/admin/stickers">
          <input name="q" defaultValue={q} placeholder="Buscar por nombre…" className="input" />
          {sort !== "recent" && <input type="hidden" name="orden" value={sort} />}
          {archived && <input type="hidden" name="archivados" value="1" />}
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
      {stickers.length === 0 ? (
        <EmptyState emoji="🖼️" title={q ? "No hay resultados" : archived ? "No hay archivados" : "Todavía no hay stickers"} />
      ) : (
        <StickerGrid stickers={stickers} />
      )}
    </div>
  );
}
