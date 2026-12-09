import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  cancelTournamentAction,
  confirmBracketAction,
  deleteTournamentAction,
  revertToDraftAction,
} from "@/app/actions/admin";
import { ActionButton } from "@/components/action-button";
import { ShareImageButton } from "@/components/share-buttons";
import { Notice, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { people, tournamentVoters } from "@/db/schema";
import { bracketSizeFor, MIN_ENTRIES } from "@/domain/bracket";
import { requireAdmin } from "@/lib/auth";
import { getParticipation, getTournamentById, getTournamentEntries, getTournamentView, stickerOptions } from "@/server/queries";
import { listStickers } from "@/server/stickers";
import { HistoricalForm } from "../historical-form";
import { TournamentForm } from "../tournament-form";
import { HistoricalRoundCard, PreviewLink, RoundCard, SkipThirdPlace, ThirdPlacePrompt } from "./control";
import { GroupsAdmin } from "./groups-admin";
import { BracketEditor, EntriesPicker, VotersPicker } from "./setup";

export const metadata: Metadata = { title: "Edición" };

async function originOf() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

function Step({ n, title, children, done }: { n: number; title: string; children: React.ReactNode; done?: boolean }) {
  return (
    <section className="card p-4 sm:p-5">
      <h2 className="mb-4 flex items-center gap-3">
        <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-black ${done ? "bg-accent text-on-accent" : "bg-accent text-on-accent"}`}>
          {done ? "✓" : n}
        </span>
        <span className="display text-2xl">{title}</span>
      </h2>
      {children}
    </section>
  );
}

export default async function EditionPage({ params }: PageProps<"/admin/ediciones/[id]">) {
  const admin = await requireAdmin();
  const id = Number((await params).id);
  const t = Number.isInteger(id) ? await getTournamentById(id) : null;
  if (!t) notFound();

  const dangerZone = (
    <div className="flex flex-wrap gap-2">
      {(t.status === "draft" || t.kind !== "played") && (
        <ActionButton action={deleteTournamentAction.bind(null, t.id)} className="btn-danger" confirm={`¿Borrar "${t.name}" para siempre?`}>
          Borrar edición
        </ActionButton>
      )}
      {(t.status === "ready" || t.status === "in_progress") && (
        <ActionButton action={cancelTournamentAction.bind(null, t.id)} className="btn-danger" confirm="¿Cancelar esta edición? Queda en el histórico como cancelada.">
          Cancelar edición
        </ActionButton>
      )}
    </div>
  );

  /* ───── Edición histórica con foto ───── */
  if (t.kind === "historical_photo") {
    const options = await stickerOptions();
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <PageHeader kicker="Edición histórica" title={t.name} actions={<PreviewLink slug={t.slug} />} />
        <div className="card p-5">
          <HistoricalForm
            options={options.map((o) => ({ id: o.id, name: o.name }))}
            values={{
              id: t.id,
              name: t.name,
              year: t.year,
              editionNumber: t.editionNumber,
              description: t.description,
              posterUrl: t.posterUrl,
              championId: t.championStickerId,
              runnerUpId: t.runnerUpStickerId,
              thirdId: t.thirdStickerId,
            }}
          />
        </div>
        {dangerZone}
      </div>
    );
  }

  const settings = (
    <TournamentForm
      values={{ id: t.id, name: t.name, year: t.year, editionNumber: t.editionNumber, description: t.description, liveResults: t.liveResults, showVoters: t.showVoters, voterLabel: t.voterLabel,
        format: t.format, groupCount: t.groupCount, groupSize: t.groupSize, groupAdvance: t.groupAdvance,
        formatLocked: t.status !== "draft" || t.kind !== "played" }}
    />
  );

  const [allPeople, voterRows] = await Promise.all([
    db.select().from(people).where(eq(people.active, true)).orderBy(asc(people.displayName)),
    db.select({ id: tournamentVoters.personId }).from(tournamentVoters).where(eq(tournamentVoters.tournamentId, t.id)),
  ]);
  const voters = (
    <VotersPicker
      tournamentId={t.id}
      people={allPeople.map((p) => ({ id: p.id, name: p.displayName, color: p.avatarColor, emoji: p.avatarEmoji, canLogin: Boolean(p.username) }))}
      selected={voterRows.map((v) => v.id)}
    />
  );

  /* ───── Borrador: armado ───── */
  if (t.status === "draft") {
    const [stickers, entries] = await Promise.all([listStickers({ sort: "name" }), getTournamentEntries(t.id)]);
    const count = entries.length;
    const groups = t.format === "groups";
    // En grupos, los lugares son fijos (grupos × tamaño) y tienen que estar todos ocupados.
    const size = groups ? t.bracketSize : count >= MIN_ENTRIES ? bracketSizeFor(count) : null;
    const slots: (number | null)[] = size ? Array.from({ length: size }, () => null) : [];
    for (const e of entries) if (size && e.slot !== null && e.slot < size) slots[e.slot] = e.id;
    const placedCount = slots.filter((s) => s !== null).length;
    const bracketReady = groups
      ? size !== null && count === size && placedCount === count
      : size !== null && placedCount === count && t.bracketSize === size;

    return (
      <div className="space-y-5">
        <PageHeader kicker={`Borrador · ${t.year}`} title={t.name} subtitle={t.kind === "played" ? "Armá la edición en 4 pasos. Nadie la ve hasta que confirmes el bracket." : "Edición anterior: inscribí los stickers y armá el bracket tal cual fue (con «Vaciar» lo armás a mano)."} />
        <Step n={1} title="Datos" done>
          {settings}
        </Step>
        <Step n={2} title="Stickers inscriptos" done={groups ? count === size : count >= MIN_ENTRIES}>
          <EntriesPicker
            tournamentId={t.id}
            stickers={stickers.map((s) => ({ id: s.id, name: s.name, thumb: s.thumb, editionId: s.editionId, special: s.special }))}
            selected={entries.map((e) => e.stickerId)}
            drawnSize={placedCount > 0 ? t.bracketSize : null}
            groupsNeed={groups ? size : null}
          />
          {stickers.length === 0 && (
            <p className="mt-3 text-sm text-muted">
              Primero cargá stickers en{" "}
              <Link href="/admin/stickers" className="font-bold text-accent">
                Stickers
              </Link>
              .
            </p>
          )}
        </Step>
        {t.kind === "played" && (
          <Step n={3} title="Padrón" done={voterRows.length > 0}>
            {voters}
          </Step>
        )}
        <Step n={t.kind === "played" ? 4 : 3} title={groups ? "Grupos" : "Bracket"} done={bracketReady}>
          {size ? (
            <BracketEditor
              tournamentId={t.id}
              size={size}
              slots={slots}
              entries={entries.map((e) => ({ id: e.id, name: e.name, thumb: e.thumb }))}
              drawMethod={t.drawMethod}
              seed={t.drawSeed}
              groupSize={groups ? (t.groupSize ?? undefined) : undefined}
            />
          ) : (
            <p className="text-sm text-muted">Inscribí al menos {MIN_ENTRIES} stickers y guardá.</p>
          )}
        </Step>
        <section className="card flex flex-wrap items-center justify-between gap-3 border-accent/40 p-4">
          <div className="text-sm text-muted">
            {t.kind === "played"
              ? "Al confirmar, la edición queda visible para todos (así pueden revisarla). Todavía no arranca la votación: hasta que lances la primera ronda podés seguir sumando stickers, intercambiando cruces o volviendo a sortear."
              : "Al confirmar se generan todas las rondas. Después cargás el resultado de cada cruce."}
          </div>
          <ActionButton
            action={confirmBracketAction.bind(null, t.id)}
            className="btn-primary"
            confirm={
              t.kind === "played"
                ? "¿Confirmar el bracket? Tus amigos ya lo van a poder ver. Hasta que lances la primera ronda podés seguir cambiando stickers y cruces."
                : "¿Confirmar el bracket?"
            }
            disabled={!bracketReady}
          >
            Confirmar bracket
          </ActionButton>
        </section>
        {dangerZone}
      </div>
    );
  }

  /* ───── En juego / terminada ───── */
  const editable = t.kind === "played" && t.status === "ready";
  const [view, participation, origin, editStickers, editEntries] = await Promise.all([
    getTournamentView(t, admin),
    getParticipation(t.id, t.voterLabel),
    originOf(),
    editable ? listStickers({ sort: "name" }) : Promise.resolve([]),
    editable ? getTournamentEntries(t.id) : Promise.resolve([]),
  ]);
  const voted: Record<number, number[]> = {};
  for (const [matchId, set] of participation.byMatch) voted[matchId] = [...set];

  const main = view.mainRounds;
  const final = main[main.length - 1];
  const semis = main.length >= 2 ? main[main.length - 2] : null;
  const finalPublished = final?.matches[0]?.status === "published";
  const showThirdPrompt =
    semis && t.thirdPlace === "undecided" && !finalPublished && (t.status === "in_progress" || t.status === "ready");
  const semisPublished = semis?.status === "published";
  const isPublished = (n: number) => n < 1 || main.find((r) => r.number === n)?.status === "published";

  const statusText = { ready: "Preparada", in_progress: "En curso", finished: "Finalizada", cancelled: "Cancelada" }[t.status];
  const historical = t.kind === "historical_detailed";

  return (
    <div className="space-y-5">
      <PageHeader
        kicker={`${statusText} · ${t.year}`}
        title={t.name}
        actions={
          <>
            <ShareImageButton url={`/mundial/${t.slug}/imagen`} filename={`mundial-pdm-${t.slug}.png`} text={t.name} />
            <PreviewLink slug={t.slug} />
          </>
        }
      />
      {historical && t.status === "ready" && (
        <Notice tone="info">
          Edición anterior: marcá quién ganó cada cruce, ronda por ronda (el conteo es opcional). Cuando cargues la final, queda finalizada y entra en la
          historia y el Hall of Fame. Nadie la ve hasta entonces.
        </Notice>
      )}
      {!historical && t.status === "ready" && (
        <Notice tone="info">
          El bracket está confirmado y ya lo ven todos. Hasta que lances la primera ronda podés cambiar stickers y cruces en «Cambiar inscriptos o cruces».{" "}
          <ActionButton action={revertToDraftAction.bind(null, t.id)} className="font-bold underline" confirm="¿Volver a borrador? Se borran las rondas generadas.">
            Volver a borrador
          </ActionButton>
        </Notice>
      )}
      {editable && t.bracketSize && (
        <details className="card group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 sm:p-5">
            <div>
              <div className="display text-2xl">Cambiar inscriptos o cruces</div>
              <div className="text-sm text-muted">Sumar a uno que faltaba, intercambiar stickers o volver a sortear. Se puede hasta lanzar la primera ronda.</div>
            </div>
            <span className="text-muted transition group-open:rotate-180">▾</span>
          </summary>
          <div className="space-y-6 border-t border-line p-4 sm:p-5">
            <EntriesPicker
              tournamentId={t.id}
              stickers={editStickers.map((s) => ({ id: s.id, name: s.name, thumb: s.thumb, editionId: s.editionId, special: s.special }))}
              selected={editEntries.map((e) => e.stickerId)}
              drawnSize={t.bracketSize}
              groupsNeed={t.format === "groups" ? t.bracketSize : null}
              live
            />
            <BracketEditor
              tournamentId={t.id}
              size={t.bracketSize}
              slots={(() => {
                const slots: (number | null)[] = Array.from({ length: t.bracketSize }, () => null);
                for (const e of editEntries) if (e.slot !== null && e.slot < t.bracketSize) slots[e.slot] = e.id;
                return slots;
              })()}
              entries={editEntries.map((e) => ({ id: e.id, name: e.name, thumb: e.thumb }))}
              drawMethod={t.drawMethod}
              seed={t.drawSeed}
              groupSize={t.format === "groups" ? (t.groupSize ?? undefined) : undefined}
              live
            />
          </div>
        </details>
      )}
      {t.status === "finished" && <Notice tone="ok">Edición finalizada. Sólo se pueden hacer correcciones excepcionales (quedan en la auditoría).</Notice>}
      {t.liveResults && <Notice tone="warn">Resultados en tiempo real activados: todos ven el conteo mientras se vota.</Notice>}
      {t.showVoters && <Notice tone="warn">Votos públicos activados: todos ven quién votó a cada sticker cuando se ve el conteo.</Notice>}

      {historical &&
        [...main.slice(0, -1), ...(view.thirdPlace ? [view.thirdPlace] : []), ...main.slice(-1)].map((r) => <HistoricalRoundCard key={r.id} round={r} />)}
      {historical && showThirdPrompt && <ThirdPlacePrompt tournamentId={t.id} semisPublished={Boolean(semisPublished)} />}

      {view.groups && (
        <GroupsAdmin
          tournamentId={t.id}
          groups={view.groups}
          entries={view.entries}
          built={Boolean(view.knockoutRounds[0]?.matches.some((m) => m.a || m.b))}
          knockoutStarted={Boolean(view.knockoutRounds[0]?.matches.some((m) => m.status !== "waiting" && m.status !== "ready"))}
        />
      )}
      {!historical && main.map((r) => (
        <div key={r.id} className="space-y-3">
          {r === final && view.thirdPlace && (
            <>
              <RoundCard
                round={view.thirdPlace}
                previousPublished={Boolean(semisPublished)}
                voters={participation.voters}
                voted={voted}
                origin={origin}
                tName={t.name}
                slug={t.slug}
              />
              {view.thirdPlace.status !== "open" && view.thirdPlace.status !== "closed" && view.thirdPlace.status !== "published" && (
                <SkipThirdPlace tournamentId={t.id} />
              )}
            </>
          )}
          {r === final && showThirdPrompt && <ThirdPlacePrompt tournamentId={t.id} semisPublished={Boolean(semisPublished)} />}
          <RoundCard
            round={r}
            previousPublished={Boolean(isPublished(r.number - 1))}
            voters={participation.voters}
            voted={voted}
            origin={origin}
            tName={t.name}
            slug={t.slug}
          />
        </div>
      ))}

      {t.status !== "cancelled" && (
        <details className="card p-4">
          <summary className="cursor-pointer font-bold">Datos de la edición</summary>
          <div className="mt-4">{settings}</div>
        </details>
      )}
      {!historical && t.status !== "finished" && t.status !== "cancelled" && (
        <details className="card p-4">
          <summary className="cursor-pointer font-bold">Padrón ({voterRows.length} votantes)</summary>
          <div className="mt-4">{voters}</div>
        </details>
      )}
      {dangerZone}
    </div>
  );
}
