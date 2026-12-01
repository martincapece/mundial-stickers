"use client";

import { ImagePlus, Loader2, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createStickerAction } from "@/app/actions/admin";
import { nameFromFile, prepareUpload } from "@/lib/shrink";

type Item = { key: string; file: File; preview: string; name: string; status: "idle" | "uploading" | "done" | "error"; error?: string };

/** Carga de varios stickers de una: elegís los archivos, ajustás los nombres y subís todo. */
export function StickerUploader() {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  function add(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    setItems((prev) => [
      ...prev,
      ...list.map((file) => ({
        key: `${file.name}-${file.size}-${Math.random()}`,
        file,
        preview: URL.createObjectURL(file),
        name: nameFromFile(file.name),
        status: "idle" as const,
      })),
    ]);
  }

  const update = (key: string, patch: Partial<Item>) => setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  async function uploadAll() {
    setBusy(true);
    for (const item of items) {
      if (item.status === "done") continue;
      if (!item.name.trim()) {
        update(item.key, { status: "error", error: "Falta el nombre" });
        continue;
      }
      update(item.key, { status: "uploading", error: undefined });
      try {
        const file = await prepareUpload(item.file);
        const fd = new FormData();
        fd.set("name", item.name);
        fd.set("file", file);
        const r = await createStickerAction(fd);
        update(item.key, r.ok ? { status: "done" } : { status: "error", error: r.error });
      } catch (e) {
        update(item.key, { status: "error", error: e instanceof Error ? e.message : "Error" });
      }
    }
    setBusy(false);
    router.refresh();
    setItems((prev) => prev.filter((i) => i.status !== "done"));
  }

  const pending = items.filter((i) => i.status !== "done").length;

  return (
    <div className="card p-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          add(e.dataTransfer.files);
        }}
        onClick={() => input.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
          drag ? "border-accent bg-accent/5" : "border-line hover:border-accent/50"
        }`}
      >
        <ImagePlus className="h-8 w-8 text-accent" />
        <div className="font-bold">Agregar stickers</div>
        <div className="text-xs text-muted">Elegí uno o varios archivos (PNG, JPG, WebP o GIF, hasta 4 MB). Los animados se mantienen animados.</div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {items.length > 0 && (
        <div className="mt-4 space-y-2">
          {items.map((i) => (
            <div key={i.key} className="flex items-center gap-3 rounded-xl bg-surface-2 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i.preview} alt="" className="checker h-14 w-14 shrink-0 rounded-lg object-contain" />
              <div className="min-w-0 flex-1">
                <input
                  className="input py-2"
                  value={i.name}
                  onChange={(e) => update(i.key, { name: e.target.value })}
                  disabled={busy || i.status === "done"}
                  placeholder="Nombre del sticker"
                />
                {i.error && <div className="mt-1 text-xs text-danger">{i.error}</div>}
              </div>
              {i.status === "uploading" ? (
                <Loader2 className="h-5 w-5 animate-spin text-accent" />
              ) : (
                <button
                  type="button"
                  className="rounded-lg p-2 text-faint hover:text-ink"
                  onClick={() => setItems((prev) => prev.filter((x) => x.key !== i.key))}
                  disabled={busy}
                  aria-label="Quitar"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
          <button type="button" className="btn-primary w-full" onClick={uploadAll} disabled={busy || pending === 0}>
            <Upload className="h-4 w-4" /> {busy ? "Subiendo…" : `Subir ${pending} ${pending === 1 ? "sticker" : "stickers"}`}
          </button>
        </div>
      )}
    </div>
  );
}
