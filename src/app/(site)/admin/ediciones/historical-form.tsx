"use client";

import { ImagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createHistoricalAction, createStickerAction, updateHistoricalAction } from "@/app/actions/admin";
import { nameFromFile, prepareUpload } from "@/lib/shrink";

type Option = { id: number; name: string };
type Spot = { mode: "existing" | "new"; id: string; name: string; file: File | null };

const emptySpot = (id: number | null = null): Spot => ({ mode: "existing", id: id ? String(id) : "", name: "", file: null });

function SpotPicker({ label, spot, onChange, options, optional }: { label: string; spot: Spot; onChange: (s: Spot) => void; options: Option[]; optional?: boolean }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <div className="label">{label}</div>
      <select
        className="input"
        value={spot.mode === "new" ? "__new" : spot.id}
        onChange={(e) => (e.target.value === "__new" ? onChange({ ...spot, mode: "new" }) : onChange({ ...spot, mode: "existing", id: e.target.value }))}
      >
        <option value="">{optional ? "— No hubo / no me acuerdo —" : "Elegí un sticker…"}</option>
        <option value="__new">＋ Crear un sticker nuevo</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      {spot.mode === "new" && (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input className="input" placeholder="Nombre del sticker" value={spot.name} onChange={(e) => onChange({ ...spot, name: e.target.value })} />
          <label className="btn-ghost cursor-pointer">
            <ImagePlus className="h-4 w-4" /> {spot.file ? spot.file.name.slice(0, 18) : "Imagen del sticker"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                // El nombre sale del archivo, salvo que ya hayas escrito otro a mano.
                const auto = !spot.name.trim() || (spot.file && spot.name === nameFromFile(spot.file.name));
                onChange({ ...spot, file, name: file && auto ? nameFromFile(file.name) : spot.name });
              }}
            />
          </label>
        </div>
      )}
    </div>
  );
}

export function HistoricalForm({
  options,
  values,
}: {
  options: Option[];
  values?: {
    id: number;
    name: string;
    year: number;
    editionNumber: number | null;
    description: string | null;
    posterUrl: string | null;
    championId: number | null;
    runnerUpId: number | null;
    thirdId: number | null;
  };
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [poster, setPoster] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(values?.posterUrl ?? null);
  const [champion, setChampion] = useState<Spot>(emptySpot(values?.championId));
  const [runnerUp, setRunnerUp] = useState<Spot>(emptySpot(values?.runnerUpId));
  const [third, setThird] = useState<Spot>(emptySpot(values?.thirdId));
  const router = useRouter();

  async function resolveSpot(s: Spot, required: boolean, label: string): Promise<string> {
    if (s.mode === "existing") {
      if (!s.id && required) throw new Error(`Elegí al ${label}.`);
      return s.id;
    }
    if (!s.name.trim() || !s.file) throw new Error(`Completá nombre e imagen del ${label}.`);
    const fd = new FormData();
    fd.set("name", s.name);
    fd.set("file", await prepareUpload(s.file));
    const r = await createStickerAction(fd);
    if (!r.ok) throw new Error(r.error);
    return String(r.data!.id);
  }

  return (
    <form
      className="space-y-4"
      action={(fd) =>
        start(async () => {
          setError(null);
          setOk(null);
          try {
            const c = await resolveSpot(champion, true, "campeón");
            setChampion({ ...emptySpot(Number(c)) });
            const r = await resolveSpot(runnerUp, true, "subcampeón");
            setRunnerUp({ ...emptySpot(Number(r)) });
            const th = await resolveSpot(third, false, "tercero");
            if (th) setThird({ ...emptySpot(Number(th)) });
            fd.set("championId", c);
            fd.set("runnerUpId", r);
            fd.set("thirdId", th);
            if (poster) fd.set("poster", await prepareUpload(poster, 2400));
            else fd.delete("poster");
            const res = values ? await updateHistoricalAction(values.id, fd) : await createHistoricalAction(fd);
            if (!res.ok) setError(res.error);
            else if (res.message) setOk(res.message);
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Error");
          }
        })
      }
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_7rem_7rem]">
        <div>
          <label className="label" htmlFor="h-name">
            Nombre
          </label>
          <input id="h-name" name="name" className="input" defaultValue={values?.name ?? ""} placeholder="Mundial Stickers PDM I" required />
        </div>
        <div>
          <label className="label" htmlFor="h-year">
            Año
          </label>
          <input id="h-year" name="year" type="number" className="input" defaultValue={values?.year ?? 2024} required />
        </div>
        <div>
          <label className="label" htmlFor="h-ed">
            Edición N.º
          </label>
          <input id="h-ed" name="editionNumber" type="number" className="input" defaultValue={values?.editionNumber ?? ""} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="h-desc">
          Descripción (opcional)
        </label>
        <textarea id="h-desc" name="description" className="input min-h-16" defaultValue={values?.description ?? ""} />
      </div>

      <div>
        <div className="label">Foto del bracket</div>
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed border-line p-4 text-center hover:border-accent/50">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Vista previa" className="max-h-72 rounded-lg" />
          ) : (
            <>
              <ImagePlus className="h-8 w-8 text-accent" />
              <span className="text-sm text-muted">Subí el screenshot del bracket (JPG o PNG)</span>
            </>
          )}
          <input
            type="file"
            name="poster"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setPoster(f);
              if (f) setPreview(URL.createObjectURL(f));
            }}
          />
        </label>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <SpotPicker label="🥇 Campeón" spot={champion} onChange={setChampion} options={options} />
        <SpotPicker label="🥈 Subcampeón" spot={runnerUp} onChange={setRunnerUp} options={options} />
        <SpotPicker label="🥉 Tercero (opcional)" spot={third} onChange={setThird} options={options} optional />
      </div>
      <p className="text-xs text-faint">Los stickers nuevos quedan en el catálogo, así se pueden volver a usar y suman al Hall of Fame.</p>
      {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      {ok && <p className="text-sm text-success">{ok}</p>}
      <button className="btn-primary" disabled={pending}>
        {pending ? "Guardando…" : values ? "Guardar cambios" : "Cargar edición"}
      </button>
    </form>
  );
}
