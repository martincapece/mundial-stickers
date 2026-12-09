"use client";

import { Check, Dices, Eraser, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  clearBracketAction,
  drawBracketAction,
  placeEntryAction,
  setEntriesAction,
  setVotersAction,
  swapSlotsAction,
  unplaceSlotAction,
} from "@/app/actions/admin";
import { Avatar, StickerImg } from "@/components/ui";
import { groupLetter } from "@/domain/groups";
import { bracketSizeFor, isPreliminary, MAX_ENTRIES, MIN_ENTRIES, roundName, roundSpecs, shortRoundName } from "@/domain/bracket";

function useAction() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error ?? "Error" });
      router.refresh();
    });
  return { pending, msg, run };
}

function Msg({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return <p className={`text-sm ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>;
}

/* ───────────── Inscripción ───────────── */

export function EntriesPicker({
  tournamentId,
  stickers,
  selected,
  drawnSize = null,
  groupsNeed = null,
  live = false,
}: {
  tournamentId: number;
  stickers: { id: number; name: string; thumb: string | null; editionId: number | null; special: boolean }[];
  selected: number[];
  /** Tamaño del bracket ya armado (null = todavía no se sorteó ni se ubicó a nadie). */
  drawnSize?: number | null;
  /** Fase de grupos: cuántos stickers hacen falta exactos (grupos × tamaño). */
  groupsNeed?: number | null;
  /** El bracket ya está confirmado y visible: los cambios se ven al instante. */
  live?: boolean;
}) {
  const [sel, setSel] = useState(new Set(selected));
  const [q, setQ] = useState("");
  // Sólo se pueden inscribir los libres, los de esta edición y los especiales.
  const [scope, setScope] = useState<"all" | "mine" | "free" | "special">("all");
  const { pending, msg, run } = useAction();
  const dirty = sel.size !== selected.length || selected.some((id) => !sel.has(id));
  const eligible = useMemo(
    () => stickers.filter((s) => selected.includes(s.id) || s.special || s.editionId === null || s.editionId === tournamentId),
    [stickers, selected, tournamentId],
  );
  const hiddenCount = stickers.length - eligible.length;
  const inScope = (s: (typeof stickers)[number]) =>
    scope === "all" ||
    (scope === "mine" ? s.editionId === tournamentId : scope === "free" ? s.editionId === null && !s.special : s.special);
  const list = useMemo(
    () => eligible.filter((s) => inScope(s) && s.name.toLowerCase().includes(q.toLowerCase())),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eligible, q, scope],
  );
  const n = sel.size;
  const size = n >= MIN_ENTRIES && n <= MAX_ENTRIES ? bracketSizeFor(n) : null;
  const resize = !groupsNeed && drawnSize !== null && size !== null && size !== drawnSize;
  const added = [...sel].filter((id) => !selected.includes(id)).length;
  const toggle = (id: number) =>
    setSel((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-accent/15 px-3 py-1 font-bold text-accent">{n} inscriptos</span>
        {groupsNeed ? (
          <span className={n === groupsNeed ? "text-muted" : "font-medium text-warning"}>
            {n === groupsNeed
              ? "Justo para los grupos"
              : n < groupsNeed
                ? `Faltan ${groupsNeed - n} para completar los grupos (${groupsNeed})`
                : `Sobran ${n - groupsNeed}: los grupos son para ${groupsNeed}`}
          </span>
        ) : size ? (
          <span className="text-muted">
            {isPreliminary(size, n)
              ? `Ronda previa de ${n - size / 2} cruces · ${size - n} pasan directo a ${shortRoundName(roundName(size / 2))} · ${roundSpecs(size).length} rondas`
              : `Bracket de ${size} · ${roundSpecs(size).length} rondas · ${size - n} BYE`}
          </span>
        ) : (
          <span className="text-muted">
            Mínimo {MIN_ENTRIES}, máximo {MAX_ENTRIES}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <input className="input pl-9" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button type="button" className="btn-ghost" onClick={() => setSel(new Set([...sel, ...list.map((s) => s.id)]))}>
          Todos
        </button>
        <button type="button" className="btn-ghost" onClick={() => setSel(new Set())}>
          Ninguno
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        {(
          [
            ["all", "Todos los disponibles"],
            ["mine", "De esta edición"],
            ["free", "Sin edición"],
            ["special", "Especiales"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setScope(k)}
            className={`rounded-full px-3 py-1.5 font-medium ${scope === k ? "bg-ink text-bg" : "bg-surface-2 text-muted hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
        {hiddenCount > 0 && (
          <span className="text-xs text-faint">
            {hiddenCount} {hiddenCount === 1 ? "sticker ya jugó" : "stickers ya jugaron"} otra edición y no{" "}
            {hiddenCount === 1 ? "aparece" : "aparecen"}.
          </span>
        )}
      </div>
      <div className="grid max-h-[26rem] grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-5 lg:grid-cols-7">
        {list.map((s) => {
          const on = sel.has(s.id);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => toggle(s.id)}
              className={`relative rounded-xl p-1.5 text-left transition ${on ? "bg-accent/15 ring-2 ring-accent" : "bg-surface-2 opacity-60 hover:opacity-100"}`}
            >
              <StickerImg src={s.thumb} name={s.name} className="checker aspect-square w-full" rounded="rounded-lg" />
              <div className="mt-1 line-clamp-2 text-[11px] font-bold leading-tight">{s.name}</div>
              {on && (
                <span className="absolute right-1 top-1 rounded-full bg-accent p-0.5 text-on-accent">
                  <Check className="h-3 w-3" />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-primary"
          disabled={!dirty || pending}
          onClick={() => {
            if (
              resize &&
              !confirm(`Con ${n} stickers el bracket pasa de ${drawnSize} a ${size} lugares, así que se sortea todo de nuevo. ¿Seguir?`)
            )
              return;
            run(() => setEntriesAction(tournamentId, [...sel]));
          }}
        >
          {pending ? "Guardando…" : "Guardar inscripción"}
        </button>
        {dirty && (
          <span className="text-xs text-accent">
            {drawnSize === null
              ? "Hay cambios sin guardar."
              : resize
                ? `Con ${n} stickers el bracket pasa de ${drawnSize} a ${size} lugares: se sortea de nuevo.`
                : added > 0
                  ? "Los nuevos se suman al sorteo, contra alguien que pasaba directo. El resto no se mueve."
                  : "El resto del sorteo no se mueve."}
            {live && " Se ve al instante en el bracket publicado."}
          </span>
        )}
        <Msg msg={msg} />
      </div>
    </div>
  );
}

/* ───────────── Padrón ───────────── */

export function VotersPicker({
  tournamentId,
  people,
  selected,
}: {
  tournamentId: number;
  people: { id: number; name: string; color: string; emoji: string | null; canLogin: boolean }[];
  selected: number[];
}) {
  const [sel, setSel] = useState(new Set(selected));
  const { pending, msg, run } = useAction();
  const dirty = sel.size !== selected.length || selected.some((id) => !sel.has(id));
  return (
    <div className="space-y-3">
      <div className="text-sm text-muted">
        <span className="font-bold text-ink">{sel.size} votantes.</span> Cuando votan todos y no hay empate, el cruce se cierra solo.
      </div>
      <div className="flex flex-wrap gap-2">
        {people.map((p) => {
          const on = sel.has(p.id);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                setSel((prev) => {
                  const next = new Set(prev);
                  if (next.has(p.id)) next.delete(p.id);
                  else next.add(p.id);
                  return next;
                })
              }
              className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm font-semibold transition ${
                on ? "bg-accent/15 text-ink ring-1 ring-accent" : "bg-surface-2 text-faint"
              }`}
            >
              <Avatar name={p.name} color={p.color} emoji={p.emoji} size={26} />
              {p.name}
              {!p.canLogin && <span className="text-[10px] text-faint">(sin usuario)</span>}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-primary"
          disabled={!dirty || pending}
          onClick={() => run(() => setVotersAction(tournamentId, [...sel]))}
        >
          Guardar padrón
        </button>
        <Msg msg={msg} />
      </div>
    </div>
  );
}

/* ───────────── Armado del bracket ───────────── */

type SlotEntry = { id: number; name: string; thumb: string | null };

export function BracketEditor({
  tournamentId,
  size,
  slots,
  entries,
  drawMethod,
  seed,
  live = false,
  groupSize,
}: {
  tournamentId: number;
  size: number;
  slots: (number | null)[];
  entries: SlotEntry[];
  drawMethod: string | null;
  seed: string | null;
  /** Bracket ya confirmado: se puede intercambiar y volver a sortear, y se ve al instante. */
  live?: boolean;
  /** Fase de grupos: los lugares se muestran por grupo (de este tamaño), sin BYE. */
  groupSize?: number;
}) {
  const [selected, setSelected] = useState<{ kind: "slot"; slot: number } | { kind: "entry"; id: number } | null>(null);
  const { pending, msg, run } = useAction();
  const byId = new Map(entries.map((e) => [e.id, e]));
  const placed = new Set(slots.filter((s): s is number => s !== null));
  const unplaced = entries.filter((e) => !placed.has(e.id));
  const byes = groupSize ? 0 : size - entries.length;
  const emptySlots = slots.filter((s) => s === null).length;

  function tapSlot(slot: number) {
    if (pending) return;
    if (selected?.kind === "entry") {
      run(() => placeEntryAction(tournamentId, selected.id, slot));
      setSelected(null);
    } else if (selected?.kind === "slot") {
      if (selected.slot !== slot) run(() => swapSlotsAction(tournamentId, selected.slot, slot));
      setSelected(null);
    } else {
      setSelected({ kind: "slot", slot });
    }
  }

  const half = size / 2;
  const pairs = Array.from({ length: size / 2 }, (_, p) => p);

  const slotBtn = (slot: number) => {
    const id = slots[slot];
    const e = id !== null ? byId.get(id) : null;
    const on = selected?.kind === "slot" && selected.slot === slot;
    return (
      <button
        key={slot}
        type="button"
        onClick={() => tapSlot(slot)}
        className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition ${
          on
            ? "bg-accent text-on-accent"
            : e
              ? "bg-surface-2 hover:bg-surface-3"
              : "border border-dashed border-line text-faint hover:border-accent/50"
        }`}
      >
        {e ? (
          <>
            <StickerImg src={e.thumb} name={e.name} size={30} className="checker" rounded="rounded-md" />
            <span className="truncate font-semibold">{e.name}</span>
          </>
        ) : (
          <span className="px-1 py-1.5 text-xs font-bold">{groupSize ? "Vacío" : "BYE / vacío"}</span>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn-primary"
          disabled={pending}
          onClick={() => {
            if (live && !confirm("¿Volver a sortear todos los cruces? El bracket cambia para todos.")) return;
            run(() => drawBracketAction(tournamentId));
          }}
        >
          <Dices className="h-4 w-4" /> {drawMethod || live ? "Volver a sortear" : "Sortear"}
        </button>
        {!live && (
          <button type="button" className="btn-ghost" disabled={pending} onClick={() => run(() => clearBracketAction(tournamentId))}>
            <Eraser className="h-4 w-4" /> Vaciar (armado manual)
          </button>
        )}
        {!live && selected?.kind === "slot" && slots[selected.slot] !== null && (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              run(() => unplaceSlotAction(tournamentId, selected.slot));
              setSelected(null);
            }}
          >
            <X className="h-4 w-4" /> Sacar de ese lugar
          </button>
        )}
        {seed && <span className="text-xs text-faint">Semilla del sorteo: {seed}</span>}
      </div>
      <p className="text-sm text-muted">
        {selected
          ? selected.kind === "entry"
            ? "Ahora tocá el lugar donde va."
            : "Tocá otro lugar para intercambiarlos."
          : groupSize
            ? `Tocá un sticker y después otro para intercambiarlos, también entre grupos.${live ? " Se ve al instante." : ""}`
            : live
              ? "Tocá un sticker y después otro para intercambiarlos. Se ve al instante en el bracket publicado."
              : "Tocá un lugar y después otro para intercambiarlos. Los lugares vacíos son BYE (pasa directo)."}{" "}
        {byes > 0 && `Este bracket tiene ${byes} BYE.`}
      </p>

      {unplaced.length > 0 && (
        <div className="rounded-xl border border-accent/30 bg-accent/5 p-3">
          <div className="mb-2 text-xs font-bold text-accent">Sin ubicar ({unplaced.length}) · tocá uno y después un lugar</div>
          <div className="flex flex-wrap gap-2">
            {unplaced.map((e) => {
              const on = selected?.kind === "entry" && selected.id === e.id;
              return (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setSelected(on ? null : { kind: "entry", id: e.id })}
                  className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm font-semibold ${on ? "bg-accent text-on-accent" : "bg-surface-2"}`}
                >
                  <StickerImg src={e.thumb} name={e.name} size={26} className="checker" rounded="rounded-full" />
                  {e.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {groupSize ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: Math.floor(size / groupSize) }, (_, g) => (
            <div key={g} className="rounded-xl bg-surface p-2 ring-1 ring-line">
              <div className="mb-1.5 px-1 text-xs font-bold text-faint">Grupo {groupLetter(g)}</div>
              <div className="grid gap-1.5">{Array.from({ length: groupSize }, (_, i) => slotBtn(g * groupSize + i))}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {[pairs.slice(0, half / 2), pairs.slice(half / 2)].map((group, gi) => (
            <div key={gi} className="space-y-2">
              <div className="text-xs font-bold text-faint">{gi === 0 ? "Mitad izquierda" : "Mitad derecha"}</div>
              {group.map((p) => (
                <div key={p} className="flex items-center gap-2 rounded-xl bg-surface p-2 ring-1 ring-line">
                  <span className="w-6 text-center text-xs font-bold text-faint">{p + 1}</span>
                  <div className="grid min-w-0 flex-1 gap-1.5">
                    {slotBtn(2 * p)}
                    {slotBtn(2 * p + 1)}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <Msg msg={msg} />
      {emptySlots > byes && <p className="text-sm text-accent">Faltan ubicar stickers antes de confirmar.</p>}
    </div>
  );
}
