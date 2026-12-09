"use client";

import { Archive, ArchiveRestore, ImageUp, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { archiveStickerAction, deleteStickerAction, replaceStickerImageAction, updateStickerAction } from "@/app/actions/admin";
import { StickerImg } from "@/components/ui";
import type { StickerRow } from "@/server/stickers";
import { prepareUpload } from "@/lib/shrink";

type EditionOption = { id: number; name: string; year: number };

export function StickerGrid({ stickers, editions }: { stickers: StickerRow[]; editions: EditionOption[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const current = stickers.find((s) => s.id === open) ?? null;
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
        {stickers.map((s) => (
          <button key={s.id} type="button" onClick={() => setOpen(s.id)} className="figurita group rounded-2xl p-2 text-left transition hover:brightness-110">
            <StickerImg src={s.thumb} name={s.name} className="checker aspect-square w-full" />
            <div className="mt-1.5 line-clamp-2 text-xs font-bold leading-tight">{s.name}</div>
            <div className="text-[10px] text-faint">
              {s.animated && "Animado · "}
              {s.special ? "Especial" : (s.editionName ?? "Sin edición")}
            </div>
          </button>
        ))}
      </div>
      {current && <StickerEditor key={current.id} sticker={current} editions={editions} onClose={() => setOpen(null)} />}
    </>
  );
}

function StickerEditor({ sticker, editions, onClose }: { sticker: StickerRow; editions: EditionOption[]; onClose: () => void }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, close = false) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error ?? "Error" });
      router.refresh();
      if (r.ok && close) onClose();
    });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div className="card max-h-[92vh] w-full max-w-md overflow-y-auto rounded-b-none p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="display text-2xl">Editar sticker</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-muted hover:text-ink" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mb-4 flex justify-center">
          <StickerImg src={sticker.full ?? sticker.thumb} name={sticker.name} size={200} className="checker" rounded="rounded-2xl" />
        </div>
        <form
          action={(fd) => run(() => updateStickerAction(sticker.id, fd))}
          className="space-y-3"
        >
          <div>
            <label className="label" htmlFor="s-name">
              Nombre
            </label>
            <input id="s-name" name="name" defaultValue={sticker.name} className="input" required maxLength={60} />
          </div>
          <div>
            <label className="label" htmlFor="s-desc">
              Descripción (opcional)
            </label>
            <textarea id="s-desc" name="description" defaultValue={sticker.description ?? ""} className="input min-h-20" />
          </div>
          <div>
            <label className="label" htmlFor="s-edition">
              Edición
            </label>
            <select id="s-edition" name="editionId" defaultValue={sticker.editionId ?? ""} className="input">
              <option value="">Sin edición (libre)</option>
              {editions.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
          <input type="hidden" name="specialField" value="1" />
          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-surface-2 p-3">
            <input type="checkbox" name="special" defaultChecked={sticker.special} className="mt-1 h-4 w-4 accent-[#f5b301]" />
            <span>
              <span className="block text-sm font-bold">Especial</span>
              <span className="block text-xs text-muted">Puede jugar cualquier edición, aunque ya haya jugado otra.</span>
            </span>
          </label>
          <button className="btn-primary w-full" disabled={pending}>
            Guardar
          </button>
        </form>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost" onClick={() => file.current?.click()} disabled={pending}>
            <ImageUp className="h-4 w-4" /> Cambiar imagen
          </button>
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const prepared = await prepareUpload(f);
                const fd = new FormData();
                fd.set("file", prepared);
                run(() => replaceStickerImageAction(sticker.id, fd));
              } catch (err) {
                setMsg({ ok: false, text: err instanceof Error ? err.message : "Error" });
              }
            }}
          />
          {sticker.archivedAt ? (
            <button type="button" className="btn-ghost" onClick={() => run(() => archiveStickerAction(sticker.id, false), true)} disabled={pending}>
              <ArchiveRestore className="h-4 w-4" /> Restaurar
            </button>
          ) : (
            <button type="button" className="btn-ghost" onClick={() => run(() => archiveStickerAction(sticker.id, true), true)} disabled={pending}>
              <Archive className="h-4 w-4" /> Archivar
            </button>
          )}
        </div>
        {sticker.editions === 0 && (
          <button
            type="button"
            className="btn-danger mt-2 w-full"
            disabled={pending}
            onClick={() => {
              if (confirm(`¿Borrar "${sticker.name}" para siempre?`)) run(() => deleteStickerAction(sticker.id), true);
            }}
          >
            <Trash2 className="h-4 w-4" /> Borrar
          </button>
        )}
        {sticker.editions > 0 && (
          <p className="mt-3 text-xs text-faint">
            Participó de {sticker.editions} {sticker.editions === 1 ? "edición" : "ediciones"}: no se puede borrar, pero sí archivar. Cambiar la
            imagen no modifica cómo se ve en ediciones ya jugadas.
          </p>
        )}
        {msg && <p className={`mt-3 text-sm ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
      </div>
    </div>
  );
}
