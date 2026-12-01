import type { CSSProperties, ReactNode } from "react";
import { shortRoundName, splitHalves } from "@/domain/bracket";
import type { EntryView, MatchView, RoundView, TournamentView } from "@/server/queries";

/*
 * Bracket "póster": dos mitades que se juntan en la final, como el de Canva.
 * Usa sólo estilos en línea y flexbox para que el MISMO componente sirva en la web
 * y en la imagen exportable (next/og, que no entiende Tailwind ni CSS grid).
 * Los colores llegan en una paleta: en la web son variables CSS (siguen el modo
 * claro/oscuro); en la imagen, colores fijos del modo claro.
 */

export const POSTER = {
  boxW: 178,
  rowH: 30,
  unitH: 80,
  connW: 18,
  finalW: 210,
  headerH: 140,
  footerH: 50,
  pad: 28,
};

export type PosterPalette = {
  bg: string;
  surface: string;
  tile: string;
  line: string;
  connector: string;
  ink: string;
  muted: string;
  accent: string;
  trophy: string;
};

/** Para la web: sigue el modo claro u oscuro del celular. */
export const WEB_PALETTE: PosterPalette = {
  bg: "var(--color-bg)",
  surface: "var(--color-surface)",
  tile: "var(--color-surface-2)",
  line: "var(--color-line)",
  connector: "color-mix(in srgb, var(--color-faint) 55%, transparent)",
  ink: "var(--color-ink)",
  muted: "var(--color-muted)",
  accent: "var(--color-accent)",
  trophy: "var(--color-trophy)",
};

/** Para la imagen que se comparte: siempre en claro. */
export const IMAGE_PALETTE: PosterPalette = {
  bg: "#f5f6f8",
  surface: "#ffffff",
  tile: "#eef0f3",
  line: "#e4e6eb",
  connector: "#c9cdd5",
  ink: "#16181d",
  muted: "#6b7080",
  accent: "#12a150",
  trophy: "#b7860b",
};

type Img = (e: EntryView) => string | null;
type Wrap = (m: MatchView, node: ReactNode) => ReactNode;

const flex = (s: CSSProperties = {}): CSSProperties => ({ display: "flex", ...s });

function EntryRow({
  entry,
  count,
  state,
  img,
  p,
}: {
  entry: EntryView | null;
  count: number | null;
  state: "win" | "lose" | "none";
  img: Img;
  p: PosterPalette;
}) {
  const src = entry ? img(entry) : null;
  return (
    <div
      style={flex({
        height: POSTER.rowH,
        alignItems: "center",
        gap: 6,
        padding: "0 7px",
        opacity: state === "lose" ? 0.45 : 1,
      })}
    >
      <div
        style={flex({
          width: 22,
          height: 22,
          borderRadius: 6,
          background: p.tile,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          flexShrink: 0,
        })}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} width={22} height={22} alt="" style={{ objectFit: "contain", width: 22, height: 22 }} />
        ) : null}
      </div>
      <div
        style={flex({
          flexGrow: 1,
          fontSize: 12,
          fontWeight: state === "win" ? 700 : 500,
          color: entry ? p.ink : p.muted,
          overflow: "hidden",
          whiteSpace: "nowrap",
          textOverflow: "ellipsis",
        })}
      >
        {entry ? entry.name : "A definir"}
      </div>
      {count !== null && (
        <div style={flex({ fontSize: 12, fontWeight: 700, color: state === "win" ? p.accent : p.muted })}>{count}</div>
      )}
    </div>
  );
}

function MatchBox({ m, img, wrap, p, width = POSTER.boxW }: { m: MatchView; img: Img; wrap?: Wrap; p: PosterPalette; width?: number }) {
  const winA = m.winnerId !== null && m.winnerId === m.a?.id;
  const winB = m.winnerId !== null && m.winnerId === m.b?.id;
  const decided = m.winnerId !== null;
  const open = m.status === "open";
  const box = (
    <div
      style={flex({
        flexDirection: "column",
        width,
        borderRadius: 10,
        background: p.surface,
        border: `1.5px solid ${open ? p.accent : p.line}`,
        overflow: "hidden",
      })}
    >
      {/* Sin fragmentos: next/og los aplana mal dentro de un flex en columna. */}
      <EntryRow
        entry={m.isBye ? (m.a ?? m.b) : m.a}
        count={m.isBye ? null : m.votesA}
        state={m.isBye ? "win" : decided ? (winA ? "win" : "lose") : "none"}
        img={img}
        p={p}
      />
      <div style={flex({ height: 1, background: p.line })} />
      {m.isBye ? (
        <div style={flex({ height: POSTER.rowH, alignItems: "center", padding: "0 10px", fontSize: 11, color: p.muted })}>Pasa directo</div>
      ) : (
        <EntryRow entry={m.b} count={m.votesB} state={decided ? (winB ? "win" : "lose") : "none"} img={img} p={p} />
      )}
    </div>
  );
  return wrap ? wrap(m, box) : box;
}

/** Columna de cruces repartidos en la altura total (los centros quedan alineados con el árbol). */
function Column({ items, height, img, wrap, label, p }: { items: MatchView[]; height: number; img: Img; wrap?: Wrap; label: string; p: PosterPalette }) {
  return (
    <div style={flex({ flexDirection: "column", alignItems: "center" })}>
      <div style={flex({ height: 22, fontSize: 12, fontWeight: 500, color: p.muted, alignItems: "center" })}>{label}</div>
      <div style={flex({ flexDirection: "column", height, width: POSTER.boxW })}>
        {items.map((m) => (
          <div key={m.id} style={flex({ height: height / items.length, alignItems: "center", justifyContent: "center" })}>
            <MatchBox m={m} img={img} wrap={wrap} p={p} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Conectores entre una columna de N cruces y la siguiente de N/2. */
function Connector({ pairs, height, mirror, p }: { pairs: number; height: number; mirror: boolean; p: PosterPalette }) {
  const side = mirror ? "borderLeft" : "borderRight";
  const stroke = `1.5px solid ${p.connector}`;
  return (
    <div style={flex({ flexDirection: "column", paddingTop: 22 })}>
      <div style={flex({ flexDirection: "column", height, width: POSTER.connW })}>
        {Array.from({ length: pairs }, (_, i) => (
          <div key={i} style={flex({ height: height / pairs, position: "relative" })}>
            <div
              style={{
                position: "absolute",
                top: "25%",
                bottom: "25%",
                [mirror ? "right" : "left"]: 0,
                width: POSTER.connW / 2,
                borderTop: stroke,
                borderBottom: stroke,
                [side]: stroke,
                display: "flex",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: "50%",
                [mirror ? "left" : "right"]: 0,
                width: POSTER.connW / 2,
                borderTop: stroke,
                display: "flex",
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function Stub({ height, p }: { height: number; p: PosterPalette }) {
  return (
    <div style={flex({ flexDirection: "column", paddingTop: 22 })}>
      <div style={flex({ height, width: POSTER.connW, alignItems: "center" })}>
        <div style={flex({ width: POSTER.connW, borderTop: `1.5px solid ${p.connector}` })} />
      </div>
    </div>
  );
}

export function posterSize(view: TournamentView) {
  const rounds = view.mainRounds;
  const first = rounds[0]?.matches.length ?? 1;
  const halfMatches = Math.max(1, first / 2);
  // El centro (campeón + final + 3.er puesto) necesita un mínimo de alto.
  const height = Math.max(halfMatches * POSTER.unitH, view.thirdPlace ? 470 : 380);
  const sideCols = Math.max(0, rounds.length - 1);
  const width = POSTER.pad * 2 + sideCols * 2 * (POSTER.boxW + POSTER.connW) + POSTER.finalW + 2 * POSTER.connW;
  return { width, height: height + POSTER.headerH + POSTER.footerH + 40, bodyH: height };
}

export function BracketPoster({
  view,
  img,
  wrap,
  championImg,
  palette = WEB_PALETTE,
}: {
  view: TournamentView;
  img: Img;
  wrap?: Wrap;
  championImg?: string | null;
  palette?: PosterPalette;
}) {
  const p = palette;
  const t = view.tournament;
  const rounds = view.mainRounds;
  const { width, bodyH } = posterSize(view);
  const finalRound: RoundView | undefined = rounds[rounds.length - 1];
  const sideRounds = rounds.slice(0, -1);
  const halves = sideRounds.map((r) => ({ round: r, ...splitHalves(r.matches) }));
  const final = finalRound?.matches[0];
  const third = view.thirdPlace?.matches[0];
  const champion = t.status === "finished" && final?.winnerId ? (final.winnerId === final.a?.id ? final.a : final.b) : null;
  const championSrc = champion ? (championImg ?? img(champion)) : null;

  return (
    <div
      style={flex({
        flexDirection: "column",
        width,
        padding: POSTER.pad,
        paddingTop: 20,
        background: p.bg,
        color: p.ink,
        fontFamily: "inherit",
      })}
    >
      {/* Encabezado */}
      <div style={flex({ flexDirection: "column", alignItems: "center", height: POSTER.headerH - 20, justifyContent: "center" })}>
        <div style={flex({ fontSize: 44, fontWeight: 700, lineHeight: 1.1 })}>{t.name}</div>
        <div style={flex({ marginTop: 8, fontSize: 16, color: p.muted })}>{`Edición ${t.year}`}</div>
      </div>

      {/* Cuerpo */}
      <div style={flex({ justifyContent: "center", alignItems: "flex-start" })}>
        {/* Mitad izquierda */}
        {halves.map((h, i) => (
          <div key={`l${h.round.id}`} style={flex({})}>
            <Column items={h.left} height={bodyH} img={img} wrap={wrap} label={shortRoundName(h.round.name)} p={p} />
            {i < halves.length - 1 ? <Connector pairs={h.left.length / 2} height={bodyH} mirror={false} p={p} /> : <Stub height={bodyH} p={p} />}
          </div>
        ))}

        {/* Centro: final, campeón y 3.er puesto */}
        <div style={flex({ flexDirection: "column", alignItems: "center", width: POSTER.finalW, paddingTop: 22 })}>
          <div style={flex({ flexDirection: "column", height: bodyH, alignItems: "center", justifyContent: "center", width: POSTER.finalW })}>
            <div style={flex({ flexDirection: "column", alignItems: "center", marginBottom: 14 })}>
              <div style={flex({ fontSize: 13, color: champion ? p.trophy : p.muted, fontWeight: 700 })}>Campeón</div>
              <div
                style={flex({
                  marginTop: 6,
                  width: 96,
                  height: 96,
                  borderRadius: 18,
                  border: `2px solid ${champion ? p.trophy : p.line}`,
                  background: p.surface,
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                })}
              >
                {championSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={championSrc} width={90} height={90} alt="" style={{ objectFit: "contain", width: 90, height: 90 }} />
                ) : (
                  <div style={flex({ fontSize: 32, color: p.connector })}>?</div>
                )}
              </div>
              <div style={flex({ marginTop: 6, fontSize: 14, fontWeight: 700, color: champion ? p.ink : p.muted })}>
                {champion ? champion.name : "A definir"}
              </div>
            </div>
            <div style={flex({ fontSize: 12, fontWeight: 500, color: p.muted, marginBottom: 4 })}>Final</div>
            {final && <MatchBox m={final} img={img} wrap={wrap} p={p} width={POSTER.finalW - 16} />}
            {third && (
              <div style={flex({ flexDirection: "column", alignItems: "center", marginTop: 18 })}>
                <div style={flex({ fontSize: 12, fontWeight: 500, color: p.muted, marginBottom: 4 })}>Tercer puesto</div>
                <MatchBox m={third} img={img} wrap={wrap} p={p} width={POSTER.finalW - 16} />
              </div>
            )}
          </div>
        </div>

        {/* Mitad derecha (espejada) */}
        {[...halves].reverse().map((h, i) => (
          <div key={`r${h.round.id}`} style={flex({})}>
            {i === 0 ? <Stub height={bodyH} p={p} /> : <Connector pairs={h.right.length / 2} height={bodyH} mirror p={p} />}
            <Column items={h.right} height={bodyH} img={img} wrap={wrap} label={shortRoundName(h.round.name)} p={p} />
          </div>
        ))}
      </div>

      <div style={flex({ height: POSTER.footerH, alignItems: "flex-end", justifyContent: "center", fontSize: 12, color: p.muted })}>
        Mundial de Stickers PDM
      </div>
    </div>
  );
}
