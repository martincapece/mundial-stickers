import type { CSSProperties, ReactNode } from "react";
import { isPreliminaryRound, shortRoundName, splitHalves } from "@/domain/bracket";
import type { EntryView, MatchView, TournamentView } from "@/server/queries";

/*
 * Bracket "póster", como los de Canva: dos mitades que se juntan en el campeón.
 * - La primera columna es la presentación: el sticker y su nombre.
 * - De ahí en adelante sólo va la imagen del que pasa (el nombre ya se leyó al principio),
 *   cada vez un poco más grande, hasta el campeón en el centro.
 * - Los que quedan afuera se ven apagados; las líneas del cruce que se está votando, en verde.
 * - Si hay ronda previa (la mayoría pasa directo, por ejemplo 70 en un bracket de 128), el póster
 *   arranca en la ronda siguiente y los pocos cruces de la previa van chiquitos por afuera.
 * Usa sólo estilos en línea y flexbox para que el MISMO componente sirva en la web
 * y en la imagen exportable (next/og, que no entiende Tailwind ni CSS grid).
 */

export type PosterPalette = {
  bg: string;
  surface: string;
  line: string;
  connector: string;
  ink: string;
  muted: string;
  accent: string;
  onAccent: string;
  trophy: string;
  /** Borde blanco troquelado alrededor del sticker (sólo en la web). */
  stickerFilter?: string;
  /**
   * Imagen exportable (next/og): ahí cada <img> y cada overflow:hidden se recorta sobre el lienzo
   * entero (~200 ms cada uno), y con 90 stickers la foto tardaba minutos. Con esto los stickers van
   * como fondo (cuadrados, ver squarePng en la ruta) y los nombres largos se acortan como texto.
   */
  raster?: boolean;
};

/** Para la web: sigue el modo claro u oscuro. */
export const WEB_PALETTE: PosterPalette = {
  bg: "var(--color-bg)",
  surface: "var(--color-surface)",
  line: "var(--color-line)",
  connector: "color-mix(in srgb, var(--color-faint) 60%, transparent)",
  ink: "var(--color-ink)",
  muted: "var(--color-muted)",
  accent: "var(--color-accent)",
  onAccent: "var(--color-on-accent)",
  trophy: "var(--color-trophy)",
  stickerFilter:
    "drop-shadow(1.5px 0 0 #fff) drop-shadow(-1.5px 0 0 #fff) drop-shadow(0 1.5px 0 #fff) drop-shadow(0 -1.5px 0 #fff) drop-shadow(0 4px 6px rgb(19 32 59 / 0.2))",
};

/** Para la imagen que se comparte: siempre en claro. */
export const IMAGE_PALETTE: PosterPalette = {
  bg: "#eef2f7",
  surface: "#ffffff",
  line: "#dbe2ec",
  connector: "#a9b3c6",
  ink: "#13203b",
  muted: "#5f6b85",
  accent: "#10a35b",
  onAccent: "#ffffff",
  trophy: "#b7860b",
  raster: true,
};

/** Medidas fijas del póster. */
const G = {
  leafH: 70, // alto de cada sticker de la primera ronda
  leafImg: 58,
  labelW: 150,
  connW: 26,
  centerW: 250,
  championImg: 150,
  headerH: 120,
  footerH: 44,
  labelH: 26,
  pad: 32,
  minBodyH: 420,
  // Brackets grandes (más de 16 por lado): un poco más compactos.
  denseLeafH: 58,
  denseLeafImg: 48,
  // Columna de la ronda previa.
  preW: 150,
  preImg: 26,
};

/** `dim`: el sticker quedó afuera. En la imagen exportable ya viene apagado (la opacidad también es cara). */
type Img = (e: EntryView, dim?: boolean) => string | null;
type Wrap = (m: MatchView, node: ReactNode) => ReactNode;

type Slot = { entry: EntryView | null; votes: number | null; lost: boolean; won: boolean };
type Pair = { match: MatchView; a: Slot; b: Slot };
/** Una columna de una mitad: los que juegan esa ronda. */
type Col = {
  label: string;
  pairs: Pair[];
  final: boolean;
  /** Sólo en la primera columna, si hubo previa: el cruce de la previa que alimenta cada lugar (null = pasó directo). */
  feeders?: (Pair | null)[];
  /** Los lugares vacíos se van a llenar (fase de grupos sin terminar): "A definir", no "Pasa directo". */
  pending?: boolean;
  feedersLabel?: string;
};

const flex = (s: CSSProperties = {}): CSSProperties => ({ display: "flex", ...s });

function slot(m: MatchView, side: "a" | "b"): Slot {
  const entry = m[side];
  const decided = m.winnerId !== null;
  return {
    entry,
    votes: m.isBye ? null : side === "a" ? m.votesA : m.votesB,
    won: !!entry && decided && m.winnerId === entry.id,
    lost: !!entry && decided && m.winnerId !== entry.id,
  };
}

/** Arma las columnas de cada mitad (de afuera hacia el centro). */
function sides(view: TournamentView) {
  const all = view.knockoutRounds;
  // Ronda previa: el póster arranca en la siguiente y la previa va aparte, por afuera.
  const pre = all.length > 2 && isPreliminaryRound(all[0].matches) ? all[0] : null;
  const rounds = pre ? all.slice(1) : all;
  const left: Col[] = [];
  const right: Col[] = [];
  rounds.forEach((r, i) => {
    const label = shortRoundName(r.name);
    if (i === rounds.length - 1) {
      const m = r.matches[0];
      if (!m) return;
      // La final: cada finalista queda en su mitad, pegado al campeón.
      left.push({ label, pairs: [{ match: m, a: slot(m, "a"), b: slot(m, "a") }], final: true });
      right.push({ label, pairs: [{ match: m, a: slot(m, "b"), b: slot(m, "b") }], final: true });
      return;
    }
    const h = splitHalves(r.matches);
    const toPairs = (ms: MatchView[]) => ms.map((m) => ({ match: m, a: slot(m, "a"), b: slot(m, "b") }));
    left.push({ label, pairs: toPairs(h.left), final: false });
    right.push({ label, pairs: toPairs(h.right), final: false });
  });
  if (view.tournament.format === "groups" && left[0] && right[0]) left[0].pending = right[0].pending = true;
  if (pre && left[0] && right[0]) {
    // El cruce k de cada mitad de la previa alimenta el lugar k de la primera columna.
    const h = splitHalves(pre.matches);
    const feed = (ms: MatchView[]) => ms.map((m) => (m.isBye ? null : { match: m, a: slot(m, "a"), b: slot(m, "b") }));
    left[0].feeders = feed(h.left);
    right[0].feeders = feed(h.right);
    left[0].feedersLabel = right[0].feedersLabel = shortRoundName(pre.name);
  }
  return { left, right };
}

/** Cuántos lugares tiene cada columna de una mitad (la final tiene uno solo). */
const slotsIn = (c: Col) => (c.final ? 1 : c.pairs.length * 2);

function geometry(view: TournamentView) {
  const { left } = sides(view);
  const leaves = left[0] ? slotsIn(left[0]) : 1;
  const dense = leaves > 16;
  const leafH = dense ? G.denseLeafH : G.leafH;
  const leafImg = dense ? G.denseLeafImg : G.leafImg;
  const bodyH = Math.max(leaves * leafH, G.minBodyH);
  // Cada ronda tiene la mitad de lugares, así que el sticker puede crecer un poco.
  const imgs = left.map((c, j) => {
    if (j === 0) return leafImg;
    const space = bodyH / slotsIn(c);
    return Math.round(Math.min(space * 0.72, (c.final ? 118 : 72 + 12 * j))); // tope por ronda
  });
  const colW = imgs.map((s, j) => (j === 0 ? s + 6 + G.labelW : s + 10));
  const preW = left[0]?.feeders ? G.preW + G.connW : 0;
  const side = colW.reduce((a, w) => a + w, 0) + left.length * G.connW + preW;
  const width = G.pad * 2 + side * 2 + G.centerW;
  const height = G.headerH + G.labelH + bodyH + G.footerH + G.pad;
  return { bodyH, imgs, colW, width, height };
}

export function posterSize(view: TournamentView) {
  const { width, height } = geometry(view);
  return { width, height };
}

/** Acorta un nombre para la imagen exportable (en la web lo recorta el CSS). */
export function shortName(name: string, max: number) {
  const chars = [...name];
  return chars.length <= max ? name : `${chars.slice(0, max - 1).join("").trimEnd()}…`;
}

/** La imagen de un sticker, entera dentro de un cuadrado de `size`. */
function Picture({ src, size, alt, p }: { src: string; size: number; alt: string; p: PosterPalette }) {
  if (p.raster) {
    return <div style={flex({ width: size, height: size, backgroundImage: `url(${src})`, backgroundSize: `${size}px ${size}px`, backgroundRepeat: "no-repeat" })} />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      width={size}
      height={size}
      alt={alt}
      style={{ objectFit: "contain", width: size, height: size, ...(p.stickerFilter ? { filter: p.stickerFilter } : {}) }}
    />
  );
}

function Sticker({ entry, size, img, p, dim }: { entry: EntryView | null; size: number; img: Img; p: PosterPalette; dim?: boolean }) {
  const src = entry ? img(entry, dim) : null;
  if (!src) {
    // Lugar a definir: un círculo punteado, chico, para que se entienda que falta.
    const d = Math.round(size * 0.55);
    return (
      <div style={flex({ width: size, height: size, alignItems: "center", justifyContent: "center", flexShrink: 0 })}>
        <div style={flex({ width: d, height: d, borderRadius: d, border: `1.5px dashed ${p.connector}` })} />
      </div>
    );
  }
  return (
    <div style={flex({ width: size, height: size, alignItems: "center", justifyContent: "center", flexShrink: 0, ...(dim && !p.raster ? { opacity: 0.32 } : {}) })}>
      <Picture src={src} size={size} alt={entry?.name ?? ""} p={p} />
    </div>
  );
}

/** Votos de ese sticker en su cruce (sólo cuando se pueden ver). */
function Votes({ s, p, style }: { s: Slot; p: PosterPalette; style?: CSSProperties }) {
  if (s.votes === null || !s.entry) return null;
  return (
    <div
      style={flex({
        minWidth: 22,
        height: 22,
        padding: "0 6px",
        borderRadius: 11,
        alignItems: "center",
        justifyContent: "center",
        fontSize: 12,
        fontWeight: 800,
        background: s.won ? p.accent : p.surface,
        color: s.won ? p.onAccent : p.muted,
        border: s.won ? "none" : `1px solid ${p.line}`,
        ...style,
      })}
    >
      {String(s.votes)}
    </div>
  );
}

/** Primera ronda: el sticker y su nombre. */
function Leaf({
  s,
  h,
  size,
  waiting,
  mirror,
  img,
  p,
}: {
  s: Slot;
  h: number;
  size: number;
  /** El lugar espera al ganador de la previa (si no, vacío = pasa directo). */
  waiting: boolean;
  mirror: boolean;
  img: Img;
  p: PosterPalette;
}) {
  const name = s.entry ? s.entry.name : waiting ? "A definir" : "Pasa directo";
  return (
    <div style={flex({ height: h, alignItems: "center", flexDirection: mirror ? "row-reverse" : "row", gap: 6, ...(s.lost && !p.raster ? { opacity: 0.42 } : {}) })}>
      {s.entry || waiting ? <Sticker entry={s.entry} size={size} img={img} p={p} dim={s.lost && p.raster} /> : <div style={flex({ width: size })} />}
      <div
        style={flex({
          width: G.labelW,
          minHeight: 34,
          padding: "6px 10px",
          borderRadius: 10,
          alignItems: "center",
          gap: 6,
          flexDirection: mirror ? "row-reverse" : "row",
          background: s.entry ? p.surface : "transparent",
          border: s.entry ? `1px solid ${p.line}` : `1px dashed ${p.line}`,
        })}
      >
        <div
          style={flex({
            flexGrow: 1,
            flexShrink: 1,
            fontSize: 13,
            lineHeight: 1.15,
            fontWeight: 700,
            color: s.lost && p.raster ? p.connector : s.entry ? p.ink : p.muted,
            justifyContent: mirror ? "flex-end" : "flex-start",
            textAlign: mirror ? "right" : "left",
            ...(p.raster ? { wordBreak: "break-word" } : { overflow: "hidden", maxHeight: 31 }),
          })}
        >
          {p.raster ? shortName(name, 30) : name}
        </div>
        <Votes s={s} p={p} style={{ flexShrink: 0 }} />
      </div>
    </div>
  );
}

/** Rondas siguientes: sólo la imagen, con los votos chiquitos al costado. */
function Node({ s, h, size, mirror, img, p }: { s: Slot; h: number; size: number; mirror: boolean; img: Img; p: PosterPalette }) {
  return (
    <div style={flex({ height: h, alignItems: "center", justifyContent: "center", position: "relative" })}>
      <Sticker entry={s.entry} size={size} img={img} p={p} dim={s.lost} />
      {s.votes !== null && s.entry && (
        <div style={flex({ position: "absolute", bottom: Math.max(2, (h - size) / 2 - 4), [mirror ? "left" : "right"]: -6 })}>
          <Votes s={s} p={p} />
        </div>
      )}
    </div>
  );
}

function Column({
  col,
  j,
  geo,
  mirror,
  img,
  wrap,
  p,
}: {
  col: Col;
  j: number;
  geo: ReturnType<typeof geometry>;
  mirror: boolean;
  img: Img;
  wrap?: Wrap;
  p: PosterPalette;
}) {
  const { bodyH, imgs, colW } = geo;
  const pairH = col.final ? bodyH : bodyH / col.pairs.length;
  const slotH = col.final ? bodyH : pairH / 2;
  const align = j === 0 ? (mirror ? "flex-start" : "flex-end") : "center";
  const one = (s: Slot) =>
    j === 0 ? (
      <Leaf s={s} h={slotH} size={imgs[0]} waiting={!!col.feeders || !!col.pending} mirror={mirror} img={img} p={p} />
    ) : (
      <Node s={s} h={slotH} size={imgs[j]} mirror={mirror} img={img} p={p} />
    );
  return (
    <div style={flex({ flexDirection: "column", width: colW[j] })}>
      <div style={flex({ height: G.labelH, alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: p.muted })}>
        {col.label}
      </div>
      <div style={flex({ flexDirection: "column", height: bodyH })}>
        {col.pairs.map((pair) => {
          const node = (
            <div style={flex({ flexDirection: "column", height: pairH, width: colW[j], alignItems: align })}>
              {one(pair.a)}
              {!col.final && one(pair.b)}
            </div>
          );
          const linkable = wrap && !pair.match.isBye && (pair.match.a || pair.match.b);
          return (
            <div key={pair.match.id} style={flex({ height: pairH })}>
              {linkable ? wrap(pair.match, node) : node}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Líneas que juntan cada par de una columna con el que pasa en la siguiente. */
function Connector({ col, bodyH, mirror, p }: { col: Col; bodyH: number; mirror: boolean; p: PosterPalette }) {
  const n = col.pairs.length;
  return (
    <div style={flex({ flexDirection: "column", paddingTop: G.labelH })}>
      <div style={flex({ flexDirection: "column", height: bodyH, width: G.connW })}>
        {col.pairs.map((pair) => {
          const stroke = `${pair.match.status === "open" ? 2.5 : 1.5}px solid ${pair.match.status === "open" ? p.accent : p.connector}`;
          return (
            <div key={pair.match.id} style={flex({ height: bodyH / n, position: "relative" })}>
              <div
                style={{
                  display: "flex",
                  position: "absolute",
                  top: "25%",
                  bottom: "25%",
                  [mirror ? "right" : "left"]: 0,
                  width: G.connW / 2,
                  borderTop: stroke,
                  borderBottom: stroke,
                  [mirror ? "borderLeft" : "borderRight"]: stroke,
                }}
              />
              <div style={{ display: "flex", position: "absolute", top: "50%", [mirror ? "left" : "right"]: 0, width: G.connW / 2, borderTop: stroke }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Un sticker de la previa, chiquito: imagen, nombre y votos en una línea. */
function Mini({ s, h, mirror, img, p }: { s: Slot; h: number; mirror: boolean; img: Img; p: PosterPalette }) {
  return (
    <div
      style={flex({
        height: h,
        width: G.preW,
        alignItems: "center",
        flexDirection: mirror ? "row-reverse" : "row",
        gap: 4,
        ...(s.lost && !p.raster ? { opacity: 0.42 } : {}),
      })}
    >
      <Sticker entry={s.entry} size={G.preImg} img={img} p={p} dim={s.lost && p.raster} />
      <div
        style={flex({
          flexGrow: 1,
          flexShrink: 1,
          justifyContent: mirror ? "flex-end" : "flex-start",
          fontSize: 11,
          lineHeight: 1.1,
          fontWeight: s.won ? 800 : 600,
          color: s.lost && p.raster ? p.connector : s.entry ? p.ink : p.muted,
          whiteSpace: "nowrap",
          ...(p.raster ? {} : { overflow: "hidden" }),
        })}
      >
        {s.entry ? (p.raster ? shortName(s.entry.name, 17) : s.entry.name) : "A definir"}
      </div>
      {s.votes !== null && s.entry && (
        <div style={flex({ fontSize: 11, fontWeight: 800, color: s.won ? p.accent : p.muted, flexShrink: 0 })}>{String(s.votes)}</div>
      )}
    </div>
  );
}

/** Los cruces de la previa, por afuera de la primera columna, a la altura del lugar que alimentan. */
function PreColumn({ col, bodyH, mirror, img, wrap, p }: { col: Col; bodyH: number; mirror: boolean; img: Img; wrap?: Wrap; p: PosterPalette }) {
  const feeders = col.feeders ?? [];
  const h = bodyH / Math.max(1, feeders.length);
  return (
    <div style={flex({ flexDirection: "column", width: G.preW })}>
      <div style={flex({ height: G.labelH, alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: p.muted })}>
        {col.feedersLabel ?? ""}
      </div>
      <div style={flex({ flexDirection: "column", height: bodyH })}>
        {feeders.map((f, k) => {
          if (!f) return <div key={`v${k}`} style={flex({ height: h })} />;
          const node = (
            <div style={flex({ flexDirection: "column", height: h, width: G.preW })}>
              <Mini s={f.a} h={h / 2} mirror={mirror} img={img} p={p} />
              <Mini s={f.b} h={h / 2} mirror={mirror} img={img} p={p} />
            </div>
          );
          return (
            <div key={f.match.id} style={flex({ height: h })}>
              {wrap ? wrap(f.match, node) : node}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Líneas de la previa: sólo donde hubo cruce. */
function PreConnector({ col, bodyH, mirror, p }: { col: Col; bodyH: number; mirror: boolean; p: PosterPalette }) {
  const feeders = col.feeders ?? [];
  const h = bodyH / Math.max(1, feeders.length);
  return (
    <div style={flex({ flexDirection: "column", paddingTop: G.labelH })}>
      <div style={flex({ flexDirection: "column", height: bodyH, width: G.connW })}>
        {feeders.map((f, k) => {
          if (!f) return <div key={`v${k}`} style={flex({ height: h })} />;
          const open = f.match.status === "open";
          const stroke = `${open ? 2.5 : 1.5}px solid ${open ? p.accent : p.connector}`;
          return (
            <div key={f.match.id} style={flex({ height: h, position: "relative" })}>
              <div
                style={{
                  display: "flex",
                  position: "absolute",
                  top: "25%",
                  bottom: "25%",
                  [mirror ? "right" : "left"]: 0,
                  width: G.connW / 2,
                  borderTop: stroke,
                  borderBottom: stroke,
                  [mirror ? "borderLeft" : "borderRight"]: stroke,
                }}
              />
              <div style={{ display: "flex", position: "absolute", top: "50%", [mirror ? "left" : "right"]: 0, width: G.connW / 2, borderTop: stroke }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Del finalista al campeón: una línea recta. */
function Stub({ bodyH, open, p }: { bodyH: number; open: boolean; p: PosterPalette }) {
  return (
    <div style={flex({ flexDirection: "column", paddingTop: G.labelH })}>
      <div style={flex({ height: bodyH, width: G.connW, alignItems: "center" })}>
        <div style={flex({ width: G.connW, borderTop: `${open ? 2.5 : 1.5}px solid ${open ? p.accent : p.connector}` })} />
      </div>
    </div>
  );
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
  const geo = geometry(view);
  const { left, right } = sides(view);
  const final = view.knockoutRounds[view.knockoutRounds.length - 1]?.matches[0];
  const third = view.thirdPlace?.matches[0];
  const champion = t.status === "finished" && final?.winnerId ? (final.winnerId === final.a?.id ? final.a : final.b) : null;
  const championSrc = champion ? (championImg ?? img(champion)) : null;
  const finalOpen = final?.status === "open";

  const half = (cols: Col[], mirror: boolean) => {
    const parts = cols.map((c, j) => {
      const column = <Column key={`c${j}`} col={c} j={j} geo={geo} mirror={mirror} img={img} wrap={wrap} p={p} />;
      const link = c.final ? (
        <Stub key={`s${j}`} bodyH={geo.bodyH} open={finalOpen} p={p} />
      ) : (
        <Connector key={`k${j}`} col={c} bodyH={geo.bodyH} mirror={mirror} p={p} />
      );
      return mirror ? [link, column] : [column, link];
    });
    if (cols[0]?.feeders) {
      const preCol = <PreColumn key="pre" col={cols[0]} bodyH={geo.bodyH} mirror={mirror} img={img} wrap={wrap} p={p} />;
      const preLink = <PreConnector key="prek" col={cols[0]} bodyH={geo.bodyH} mirror={mirror} p={p} />;
      parts.unshift(mirror ? [preLink, preCol] : [preCol, preLink]);
    }
    const flat = (mirror ? [...parts].reverse() : parts).flat();
    return <div style={flex({})}>{flat}</div>;
  };

  return (
    <div style={flex({ flexDirection: "column", width: geo.width, padding: `0 ${G.pad}px ${G.pad}px`, background: p.bg, color: p.ink, fontFamily: "inherit" })}>
      {/* Encabezado */}
      <div style={flex({ flexDirection: "column", alignItems: "center", justifyContent: "center", height: G.headerH })}>
        <div style={flex({ fontSize: 42, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1 })}>{t.name}</div>
        <div style={flex({ marginTop: 8, fontSize: 15, color: p.muted })}>{`Edición ${t.year}`}</div>
      </div>

      <div style={flex({ justifyContent: "center", alignItems: "flex-start" })}>
        {half(left, false)}

        {/* Centro: el campeón y el tercer puesto */}
        <div style={flex({ flexDirection: "column", width: G.centerW, paddingTop: G.labelH })}>
          <div style={flex({ flexDirection: "column", height: geo.bodyH, alignItems: "center", justifyContent: "center", position: "relative" })}>
            <div style={flex({ fontSize: 15, fontWeight: 800, color: champion ? p.trophy : p.muted, marginBottom: 6 })}>Campeón</div>
            <div
              style={flex({
                width: G.championImg + 24,
                height: G.championImg + 24,
                borderRadius: G.championImg,
                alignItems: "center",
                justifyContent: "center",
                border: `3px solid ${champion ? p.trophy : p.line}`,
                background: p.surface,
              })}
            >
              {championSrc ? (
                <Picture src={championSrc} size={G.championImg} alt="" p={p} />
              ) : (
                <div style={flex({ fontSize: 48, fontWeight: 800, color: p.connector })}>?</div>
              )}
            </div>
            <div style={flex({ marginTop: 10, fontSize: 17, fontWeight: 800, color: champion ? p.ink : p.muted, textAlign: "center" })}>
              {champion ? champion.name : "A definir"}
            </div>

            {third && (third.a || third.b) && (
              <div style={flex({ flexDirection: "column", alignItems: "center", position: "absolute", bottom: 0, left: 0, right: 0 })}>
                <div style={flex({ fontSize: 12, fontWeight: 700, color: p.muted, marginBottom: 2 })}>Tercer puesto</div>
                {(() => {
                  const a = slot(third, "a");
                  const b = slot(third, "b");
                  const row = (
                    <div style={flex({ alignItems: "center", gap: 10 })}>
                      <Node s={a} h={70} size={60} mirror img={img} p={p} />
                      <div style={flex({ fontSize: 12, fontWeight: 700, color: p.muted })}>vs</div>
                      <Node s={b} h={70} size={60} mirror={false} img={img} p={p} />
                    </div>
                  );
                  return wrap ? wrap(third, row) : row;
                })()}
              </div>
            )}
          </div>
        </div>

        {half(right, true)}
      </div>

      <div style={flex({ height: G.footerH, alignItems: "flex-end", justifyContent: "center", fontSize: 12, color: p.muted })}>
        Mundial de Stickers PDM
      </div>
    </div>
  );
}
