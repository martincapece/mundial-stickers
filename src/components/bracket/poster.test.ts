import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { EntryView, MatchView, TournamentView } from "@/server/queries";
import { BracketPoster, IMAGE_PALETTE, shortName, WEB_PALETTE } from "./poster";

const entry = (id: number) => ({ id, stickerId: id, name: `Sticker con un nombre larguísimo ${id}` }) as unknown as EntryView;
const match = (id: number, a: number, b: number) =>
  ({ id, position: id, groupIndex: null, status: "published", isBye: false, a: entry(a), b: entry(b), votesA: 9, votesB: 5, winnerId: a }) as unknown as MatchView;
const round = (name: string, matches: MatchView[]) => ({ name, isThirdPlace: false, stage: "knockout", matches });
const view = {
  tournament: { name: "Test", year: 2026, status: "finished", format: "knockout" },
  knockoutRounds: [round("Semifinal", [match(0, 1, 2), match(1, 3, 4)]), round("Final", [match(2, 1, 3)])],
  thirdPlace: null,
} as unknown as TournamentView;
const html = (palette: typeof IMAGE_PALETTE) => renderToStaticMarkup(createElement(BracketPoster, { view, img: () => "data:image/png;base64,AA", palette }));

describe("póster del bracket", () => {
  it("la imagen exportable no usa <img>, recortes ni opacidad (con muchos stickers tardaba minutos)", () => {
    const out = html(IMAGE_PALETTE);
    expect(out).not.toMatch(/<img|overflow|opacity/);
    expect(out.match(/background-image/g)).toHaveLength(7); // 4 semifinalistas, 2 finalistas y el campeón
  });

  it("en la web sigue usando <img> con su texto alternativo", () => {
    expect(html(WEB_PALETTE)).toMatch(/<img[^>]+alt="Sticker con un nombre/);
  });

  it("acorta sólo los nombres largos", () => {
    expect(shortName("PUCHO", 10)).toBe("PUCHO");
    expect(shortName("Stefa LENGUETAZO-VACA", 10)).toBe("Stefa LEN…");
  });
});
