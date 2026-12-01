import type { CSSProperties, ReactNode } from "react";
import { shortRoundName, splitHalves } from "@/domain/bracket";
import type { EntryView, MatchView, RoundView, TournamentView } from "@/server/queries";

/*
 * Bracket "póster": dos mitades que se juntan en la final, como el de Canva.
 * Usa sólo estilos en línea y flexbox para que el MISMO componente sirva en la web
 * y en la imagen exportable (next/og, que no entiende Tailwind ni CSS grid).
 */

export const POSTER = {
  boxW: 178,
  rowH: 30,
  unitH: 80,
  connW: 18,
  finalW: 210,
  headerH: 150,
  footerH: 56,
  pad: 28,
};

const GOLD = "#f5b301";
const LINE = "#3a4155";
const INK = "#f3f4f7";
const MUTED = "#8a92a8";
const PITCH = "#22c55e";

type Img = (e: EntryView) => string | null;
type Wrap = (m: MatchView, node: ReactNode) => ReactNode;

const flex = (s: CSSProperties = {}): CSSProperties => ({ display: "flex", ...s });

function EntryRow({ entry, count, state, img }: { entry: EntryView | null; count: number | null; state: "win" | "lose" | "none"; img: Img }) {
  const src = entry ? img(entry) : null;
  return (
    <div
      style={flex({
        height: POSTER.rowH,
        alignItems: "center",
        gap: 6,
        padding: "0 6px",
        opacity: state === "lose" ? 0.45 : 1,
      })}
    >
      <div
        style={flex({
          width: 24,
          height: 24,
          borderRadius: 6,
          background: "#232838",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          flexShrink: 0,
        })}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} width={24} height={24} alt="" style={{ objectFit: "contain", width: 24, height: 24 }} />
        ) : null}
      </div>
      <div
        style={flex({
          flexGrow: 1,
          fontSize: 12,
          fontWeight: 700,
          color: state === "win" ? GOLD : entry ? INK : MUTED,
          overflow: "hidden",
          whiteSpace: "nowrap",
          textOverflow: "ellipsis",
          textTransform: "uppercase",
          letterSpacing: 0.2,
        })}
      >
        {entry ? entry.name : "—"}
      </div>
      {count !== null && (
        <div style={flex({ fontSize: 12, fontWeight: 800, color: state === "win" ? GOLD : MUTED })}>{count}</div>
      )}
    </div>
  );
}

function MatchBox({ m, img, wrap, width = POSTER.boxW }: { m: MatchView; img: Img; wrap?: Wrap; width?: number }) {
  const winA = m.winnerId !== null && m.winnerId === m.a?.id;
  const winB = m.winnerId !== null && m.winnerId === m.b?.id;
  const decided = m.winnerId !== null;
  const open = m.status === "open";
  const box = (
    <div
      style={flex({
        flexDirection: "column",
        width,
        borderRadius: 9,
        background: "#161a24",
        border: `1.5px solid ${open ? PITCH : decided ? "#4a4330" : LINE}`,
        overflow: "hidden",
      })}
    >
      {/* Sin fragmentos: next/og los aplana mal dentro de un flex en columna. */}
      <EntryRow
        entry={m.isBye ? (m.a ?? m.b) : m.a}
        count={m.isBye ? null : m.votesA}
        state={m.isBye ? "win" : decided ? (winA ? "win" : "lose") : "none"}
        img={img}
      />
      <div style={flex({ height: 1, background: LINE })} />
      {m.isBye ? (
        <div style={flex({ height: POSTER.rowH, alignItems: "center", padding: "0 10px", fontSize: 11, color: MUTED, fontWeight: 700 })}>
          PASA DIRECTO
        </div>
      ) : (
        <EntryRow entry={m.b} count={m.votesB} state={decided ? (winB ? "win" : "lose") : "none"} img={img} />
      )}
    </div>
  );
  return wrap ? wrap(m, box) : box;
}

/** Columna de cruces repartidos en la altura total (los centros quedan alineados con el árbol). */
function Column({ items, height, img, wrap, label }: { items: MatchView[]; height: number; img: Img; wrap?: Wrap; label: string }) {
  return (
    <div style={flex({ flexDirection: "column", alignItems: "center" })}>
      <div
        style={flex({
          height: 22,
          fontSize: 11,
          fontWeight: 800,
          color: MUTED,
          letterSpacing: 1.5,
          textTransform: "uppercase",
          alignItems: "center",
        })}
      >
        {label}
      </div>
      <div style={flex({ flexDirection: "column", height, width: POSTER.boxW })}>
        {items.map((m) => (
          <div key={m.id} style={flex({ height: height / items.length, alignItems: "center", justifyContent: "center" })}>
            <MatchBox m={m} img={img} wrap={wrap} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Conectores entre una columna de N cruces y la siguiente de N/2. */
function Connector({ pairs, height, mirror }: { pairs: number; height: number; mirror: boolean }) {
  const side = mirror ? "borderLeft" : "borderRight";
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
                borderTop: `1.5px solid ${LINE}`,
                borderBottom: `1.5px solid ${LINE}`,
                [side]: `1.5px solid ${LINE}`,
                display: "flex",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: "50%",
                [mirror ? "left" : "right"]: 0,
                width: POSTER.connW / 2,
                borderTop: `1.5px solid ${LINE}`,
                display: "flex",
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function Stub({ height }: { height: number }) {
  return (
    <div style={flex({ flexDirection: "column", paddingTop: 22 })}>
      <div style={flex({ height, width: POSTER.connW, alignItems: "center" })}>
        <div style={flex({ width: POSTER.connW, borderTop: `1.5px solid ${LINE}` })} />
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
}: {
  view: TournamentView;
  img: Img;
  wrap?: Wrap;
  championImg?: string | null;
}) {
  const t = view.tournament;
  const rounds = view.mainRounds;
  const { width, bodyH } = posterSize(view);
  const finalRound: RoundView | undefined = rounds[rounds.length - 1];
  const sideRounds = rounds.slice(0, -1);
  const halves = sideRounds.map((r) => ({ round: r, ...splitHalves(r.matches) }));
  const final = finalRound?.matches[0];
  const third = view.thirdPlace?.matches[0];
  const champion = t.status === "finished" && final?.winnerId ? (final.winnerId === final.a?.id ? final.a : final.b) : null;

  return (
    <div
      style={flex({
        flexDirection: "column",
        width,
        padding: POSTER.pad,
        paddingTop: 20,
        background: "linear-gradient(180deg, #0d1017 0%, #090b10 100%)",
        color: INK,
        fontFamily: "inherit",
      })}
    >
      {/* Encabezado */}
      <div style={flex({ flexDirection: "column", alignItems: "center", height: POSTER.headerH - 20, justifyContent: "center" })}>
        <div style={flex({ fontSize: 22, letterSpacing: 8, color: MUTED, fontWeight: 700 })}>PDM</div>
        <div style={flex({ fontSize: 48, fontWeight: 900, letterSpacing: 2, textTransform: "uppercase", lineHeight: 1 })}>
          {t.name}
        </div>
        <div style={flex({ marginTop: 8, fontSize: 14, color: GOLD, fontWeight: 700, letterSpacing: 3 })}>{String(t.year)}</div>
      </div>

      {/* Cuerpo */}
      <div style={flex({ justifyContent: "center", alignItems: "flex-start" })}>
        {/* Mitad izquierda */}
        {halves.map((h, i) => (
          <div key={`l${h.round.id}`} style={flex({})}>
            <Column items={h.left} height={bodyH} img={img} wrap={wrap} label={shortRoundName(h.round.name)} />
            {i < halves.length - 1 ? <Connector pairs={h.left.length / 2} height={bodyH} mirror={false} /> : <Stub height={bodyH} />}
          </div>
        ))}

        {/* Centro: final, campeón y 3.er puesto */}
        <div style={flex({ flexDirection: "column", alignItems: "center", width: POSTER.finalW, paddingTop: 22 })}>
          <div style={flex({ flexDirection: "column", height: bodyH, alignItems: "center", justifyContent: "center", width: POSTER.finalW })}>
            <div style={flex({ flexDirection: "column", alignItems: "center", marginBottom: 14 })}>
              <div style={flex({ fontSize: 13, letterSpacing: 3, color: GOLD, fontWeight: 900 })}>CAMPEÓN</div>
              <div
                style={flex({
                  marginTop: 6,
                  width: 96,
                  height: 96,
                  borderRadius: 16,
                  border: `2px solid ${champion ? GOLD : LINE}`,
                  background: "#161a24",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                })}
              >
                {champion && (championImg ?? img(champion)) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={(championImg ?? img(champion))!} width={92} height={92} alt="" style={{ objectFit: "contain", width: 92, height: 92 }} />
                ) : (
                  <div style={flex({ fontSize: 34, color: LINE })}>?</div>
                )}
              </div>
              <div style={flex({ marginTop: 6, fontSize: 14, fontWeight: 900, color: champion ? GOLD : MUTED, textTransform: "uppercase" })}>
                {champion ? champion.name : "A definir"}
              </div>
            </div>
            <div style={flex({ fontSize: 11, fontWeight: 800, color: MUTED, letterSpacing: 1.5, marginBottom: 4 })}>FINAL</div>
            {final && <MatchBox m={final} img={img} wrap={wrap} width={POSTER.finalW - 16} />}
            {third && (
              <div style={flex({ flexDirection: "column", alignItems: "center", marginTop: 18 })}>
                <div style={flex({ fontSize: 11, fontWeight: 800, color: MUTED, letterSpacing: 1.5, marginBottom: 4 })}>3.ER PUESTO</div>
                <MatchBox m={third} img={img} wrap={wrap} width={POSTER.finalW - 16} />
              </div>
            )}
          </div>
        </div>

        {/* Mitad derecha (espejada) */}
        {[...halves].reverse().map((h, i) => (
          <div key={`r${h.round.id}`} style={flex({})}>
            {i === 0 ? <Stub height={bodyH} /> : <Connector pairs={h.right.length / 2} height={bodyH} mirror />}
            <Column items={h.right} height={bodyH} img={img} wrap={wrap} label={shortRoundName(h.round.name)} />
          </div>
        ))}
      </div>

      <div style={flex({ height: POSTER.footerH, alignItems: "flex-end", justifyContent: "center", fontSize: 12, color: MUTED, letterSpacing: 2 })}>
        MUNDIAL DE STICKERS PDM
      </div>
    </div>
  );
}
