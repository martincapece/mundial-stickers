"use client";

import { Check, Copy, Download, Share2 } from "lucide-react";
import { useState } from "react";

/** Comparte la imagen del bracket: en el celular abre el menú nativo (WhatsApp), en la compu la descarga. */
export function ShareImageButton({ url, filename, text }: { url: string; filename: string; text: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${url}?t=${Date.now()}`);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text });
          return;
        } catch (e) {
          if ((e as Error).name === "AbortError") return;
        }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch {
      setError("No pude generar la imagen. Probá de nuevo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" className="btn-primary" onClick={go} disabled={busy}>
        {busy ? (
          "Generando…"
        ) : (
          <>
            <Share2 className="h-4 w-4" /> Compartir imagen
          </>
        )}
      </button>
      {error && <span className="text-xs text-red-300">{error}</span>}
    </span>
  );
}

export function DownloadLink({ url, filename }: { url: string; filename: string }) {
  return (
    <a href={url} download={filename} className="btn-ghost">
      <Download className="h-4 w-4" /> Descargar
    </a>
  );
}

/** Copia un texto (p. ej. el mensaje para el grupo de WhatsApp). */
export function CopyButton({ text, label = "Copiar mensaje", className = "btn-ghost" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          window.prompt("Copiá el mensaje:", text);
        }
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
    >
      {done ? <Check className="h-4 w-4 text-pitch" /> : <Copy className="h-4 w-4" />} {done ? "¡Copiado!" : label}
    </button>
  );
}
