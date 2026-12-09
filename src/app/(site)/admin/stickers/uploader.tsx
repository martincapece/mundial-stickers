"use client";

import { AlertTriangle, Check, ImagePlus, Loader2, Plus, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createStickerAction } from "@/app/actions/admin";
import { nameFromFile, prepareUpload } from "@/lib/shrink";

type Item = {
  key: string;
  file: File;
  preview: string;
  name: string;
  description: string;
  showDescription: boolean;
  status: "idle" | "uploading" | "error";
  error?: string;
};

const ACCEPT = "image/png,image/jpeg,image/webp,image/gif";

/** Para comparar nombres sin que importen mayúsculas, tildes ni espacios de más. */
export function sameName(name: string) {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Carga masiva: elegís (o arrastrás) todos los archivos, se abre una pantalla grande para
 * revisarlos, y subís uno por uno o todos juntos.
 */
export function StickerUploader({ existing, editions }: { existing: string[]; editions: { id: number; name: string }[] }) {
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [uploaded, setUploaded] = useState<string[]>([]);
  const [drag, setDrag] = useState(false);
  // A qué edición van los que se suben (se recuerda en este navegador).
  // (El selector sólo aparece en la pantalla de revisión, así que leerlo acá no desentona con el servidor.)
  const [editionId, setEditionId] = useState(() => {
    try {
      const saved = typeof window === "undefined" ? null : localStorage.getItem("stickers:edition");
      return saved && editions.some((e) => String(e.id) === saved) ? saved : "";
    } catch {
      return "";
    }
  });
  const chooseEdition = (value: string) => {
    setEditionId(value);
    try {
      localStorage.setItem("stickers:edition", value);
    } catch {
      // nada
    }
  };
  const input = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const router = useRouter();

  function add(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (list.length === 0) return;
    setItems((prev) => [
      ...prev,
      ...list.map((file) => ({
        key: `${file.name}-${file.size}-${Math.random()}`,
        file,
        preview: URL.createObjectURL(file),
        name: nameFromFile(file.name),
        description: "",
        showDescription: false,
        status: "idle" as const,
      })),
    ]);
    setOpen(true);
  }

  const update = (key: string, patch: Partial<Item>) => setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  function remove(keys: string[]) {
    setItems((prev) => {
      for (const i of prev) if (keys.includes(i.key)) URL.revokeObjectURL(i.preview);
      return prev.filter((i) => !keys.includes(i.key));
    });
  }

  // Avisos: nombres vacíos (no se puede subir) y repetidos (se puede, pero conviene mirarlo).
  const taken = useMemo(() => new Set([...existing, ...uploaded].map(sameName)), [existing, uploaded]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) m.set(sameName(i.name), (m.get(sameName(i.name)) ?? 0) + 1);
    return m;
  }, [items]);
  const warningOf = (i: Item) => {
    if (!i.name.trim()) return "Falta el nombre";
    if (taken.has(sameName(i.name))) return "Ya hay un sticker con este nombre";
    if ((counts.get(sameName(i.name)) ?? 0) > 1) return "Nombre repetido en esta carga";
    return null;
  };
  const warnings = items.filter((i) => i.status === "error" || warningOf(i)).length;

  /** Sube uno. Lee el estado más reciente, por si cambiaste el nombre mientras subían otros. */
  async function uploadOne(key: string) {
    const item = itemsRef.current.find((i) => i.key === key);
    if (!item) return false;
    if (!item.name.trim()) {
      update(key, { status: "error", error: "Falta el nombre" });
      return false;
    }
    update(key, { status: "uploading", error: undefined });
    try {
      const file = await prepareUpload(item.file);
      const fd = new FormData();
      fd.set("name", item.name);
      fd.set("description", item.description);
      if (editionId) fd.set("editionId", editionId);
      fd.set("file", file);
      const r = await createStickerAction(fd);
      if (!r.ok) {
        update(key, { status: "error", error: r.error });
        return false;
      }
      setUploaded((u) => [...u, item.name]);
      remove([key]);
      return true;
    } catch (e) {
      update(key, {
        status: "error",
        error: e instanceof Error ? e.message : "No se pudo subir",
      });
      return false;
    }
  }

  async function uploadAll() {
    const keys = itemsRef.current.filter((i) => i.status !== "uploading").map((i) => i.key);
    setBusy(true);
    setProgress({ done: 0, total: keys.length });
    for (const [n, key] of keys.entries()) {
      await uploadOne(key);
      setProgress({ done: n + 1, total: keys.length });
    }
    setBusy(false);
    setProgress(null);
    router.refresh();
  }

  async function uploadSingle(key: string) {
    if (await uploadOne(key)) router.refresh();
  }

  // La revisión se cierra sola cuando no queda nada por subir.
  const showReview = open && items.length > 0;

  // Con la revisión abierta: no se mueve la página de atrás y Escape la minimiza.
  useEffect(() => {
    if (!showReview) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [showReview]);

  // Que no se pierda lo cargado si cerrás la pestaña sin subir.
  useEffect(() => {
    if (items.length === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [items.length]);

  const dropHandlers = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setDrag(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDrag(false);
      add(e.dataTransfer.files);
    },
  };

  const count = (n: number) => `${n} ${n === 1 ? "sticker" : "stickers"}`;

  return (
    <div className="card p-4">
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) add(e.target.files);
          e.target.value = "";
        }}
      />

      {items.length > 0 && !showReview && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-sun/15 p-3">
          <div className="flex -space-x-3">
            {items.slice(0, 5).map((i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i.key} src={i.preview} alt="" className="checker h-10 w-10 rounded-lg border-2 border-surface object-contain" />
            ))}
          </div>
          <div className="min-w-0 flex-1 text-sm font-medium">{count(items.length)} sin subir</div>
          <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
            Revisar y subir
          </button>
        </div>
      )}

      {uploaded.length > 0 && items.length === 0 && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-success/10 p-3 text-sm font-medium text-success" role="status">
          <Check className="h-4 w-4" /> Se subieron {count(uploaded.length)}.
        </div>
      )}

      <div
        {...dropHandlers}
        onClick={() => input.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
          drag && !showReview ? "border-accent bg-accent/5" : "border-line hover:border-accent/50"
        }`}
      >
        <ImagePlus className="h-8 w-8 text-accent" />
        <div className="font-bold">Cargar stickers</div>
        <div className="max-w-md text-xs text-muted">
          Elegí o arrastrá todos los que quieras de una (PNG, JPG, WebP o GIF, hasta 4 MB cada uno). Antes de subirlos los revisás en
          pantalla grande. Los animados se mantienen animados.
        </div>
      </div>

      {showReview && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-bg"
          role="dialog"
          aria-modal="true"
          aria-label="Revisar stickers"
          {...dropHandlers}
        >
          <header className="border-b border-line bg-surface">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-muted hover:text-ink"
                aria-label="Minimizar"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="mr-auto min-w-0">
                <h2 className="display text-xl leading-tight sm:text-2xl">Revisar {count(items.length)}</h2>
                <div className="text-xs text-muted">
                  {progress ? (
                    `Subiendo ${Math.min(progress.done + 1, progress.total)} de ${progress.total}…`
                  ) : warnings > 0 ? (
                    <button
                      type="button"
                      className="font-medium text-warning underline-offset-2 hover:underline"
                      onClick={() =>
                        document.querySelector("[data-warn]")?.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                        })
                      }
                    >
                      {warnings === 1 ? "1 para mirar" : `${warnings} para mirar`}
                    </button>
                  ) : (
                    "Todo listo para subir"
                  )}
                  {uploaded.length > 0 && ` · ${uploaded.length} subidos`}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <span className="text-muted">Edición</span>
                <select className="input w-auto py-2" value={editionId} onChange={(e) => chooseEdition(e.target.value)} disabled={busy}>
                  <option value="">Sin edición</option>
                  {editions.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn-ghost" onClick={() => input.current?.click()} disabled={busy}>
                <Plus className="h-4 w-4" /> Agregar más
              </button>
              <button
                type="button"
                className="btn-ghost text-danger"
                disabled={busy || items.length === 0}
                onClick={() => {
                  if (confirm(`¿Descartar los ${count(items.length)} sin subir?`)) {
                    remove(items.map((i) => i.key));
                    setOpen(false);
                  }
                }}
              >
                Descartar
              </button>
              <button type="button" className="btn-primary" onClick={uploadAll} disabled={busy || items.length === 0}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {busy ? "Subiendo…" : `Subir todos (${items.length})`}
              </button>
            </div>
            {progress && (
              <div className="h-1 bg-surface-2">
                <div
                  className="h-full bg-accent transition-all"
                  style={{
                    width: `${(progress.done / progress.total) * 100}%`,
                  }}
                />
              </div>
            )}
          </header>

          <div className="flex-1 overflow-y-auto">
            <div className={`mx-auto max-w-7xl p-4 ${drag ? "opacity-60" : ""}`}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {items.map((i, n) => {
                  const warn = i.status === "error" ? i.error : warningOf(i);
                  const uploading = i.status === "uploading";
                  return (
                    <div
                      key={i.key}
                      data-warn={warn ? "" : undefined}
                      className={`card flex flex-col p-2.5 ${warn ? "border-warning/60" : ""} ${uploading ? "opacity-60" : ""}`}
                    >
                      <div className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={i.preview} alt="" className="checker aspect-square w-full rounded-xl object-contain p-2" />
                        <button
                          type="button"
                          className="absolute top-1.5 right-1.5 rounded-full bg-surface/90 p-1.5 text-muted shadow hover:text-danger"
                          onClick={() => remove([i.key])}
                          disabled={uploading}
                          aria-label={`Quitar ${i.name || "sticker"}`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <input
                        className="input mt-2 px-2.5 py-2 font-bold"
                        value={i.name}
                        maxLength={60}
                        data-name-input={n}
                        onChange={(e) =>
                          update(i.key, {
                            name: e.target.value,
                            ...(i.status === "error" ? { status: "idle", error: undefined } : {}),
                          })
                        }
                        onKeyDown={(e) => {
                          if (e.key !== "Enter") return;
                          e.preventDefault();
                          document.querySelector<HTMLInputElement>(`[data-name-input="${n + 1}"]`)?.focus();
                        }}
                        disabled={uploading}
                        placeholder="Nombre del sticker"
                        aria-label="Nombre del sticker"
                      />
                      {warn && (
                        <div className="mt-1 flex items-start gap-1 text-xs text-warning">
                          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" /> {warn}
                        </div>
                      )}
                      {i.showDescription ? (
                        <textarea
                          className="input mt-2 min-h-16 px-2.5 py-2 text-sm"
                          value={i.description}
                          onChange={(e) => update(i.key, { description: e.target.value })}
                          disabled={uploading}
                          placeholder="Descripción (opcional)"
                          aria-label="Descripción"
                          autoFocus
                        />
                      ) : null}
                      <div className="mt-auto flex items-center justify-between gap-1 pt-2">
                        {!i.showDescription ? (
                          <button
                            type="button"
                            className="py-1 text-xs whitespace-nowrap text-muted hover:text-ink"
                            onClick={() => update(i.key, { showDescription: true })}
                          >
                            + Descripción
                          </button>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap text-accent hover:bg-accent/10 disabled:opacity-50"
                          onClick={() => uploadSingle(i.key)}
                          disabled={busy || uploading || !i.name.trim()}
                        >
                          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                          {uploading ? "Subiendo" : "Subir"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
