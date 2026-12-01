import { describe, expect, it } from "vitest";
import { nextDelay, shouldRefresh } from "@/components/live-refresher";
import { clampScale, clampView, fitView, MAX_SCALE, scaleLimits, stepZoom, zoomAt } from "./zoom";

// Un bracket de 32 (como el de PDM III) en un celular vertical y apaisado.
const content = { width: 1870, height: 870 };
const portrait = { width: 375, height: 700 };
const landscape = { width: 812, height: 330 };

describe("visor del bracket", () => {
  it("al abrir muestra el bracket entero y centrado, en vertical y en horizontal", () => {
    for (const vp of [portrait, landscape]) {
      const v = fitView(content, vp);
      expect(content.width * v.scale).toBeLessThanOrEqual(vp.width);
      expect(content.height * v.scale).toBeLessThanOrEqual(vp.height);
      expect(v.x).toBeGreaterThanOrEqual(0);
      expect(v.y).toBeGreaterThanOrEqual(0);
    }
    // En horizontal entra más grande que en vertical.
    expect(fitView(content, landscape).scale).toBeGreaterThan(fitView(content, portrait).scale);
  });

  it("al pellizcar, el punto entre los dedos queda quieto", () => {
    const v = fitView(content, portrait);
    const px = 200;
    const py = 300;
    const before = { x: (px - v.x) / v.scale, y: (py - v.y) / v.scale };
    const z = zoomAt(v, v.scale * 3, px, py);
    const after = { x: (px - z.x) / z.scale, y: (py - z.y) / z.scale };
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it("el zoom tiene límites: no se achica de más ni se agranda sin fin", () => {
    const fit = fitView(content, portrait);
    const { min, max } = scaleLimits(fit);
    expect(clampScale(0.0001, fit)).toBe(min);
    expect(clampScale(99, fit)).toBe(max);
    expect(max).toBeGreaterThanOrEqual(MAX_SCALE);
  });

  it("no deja perder el bracket fuera de la pantalla", () => {
    const fit = fitView(content, portrait);
    const zoomed = { scale: 1, x: 5000, y: -5000 };
    const c = clampView(zoomed, content, portrait);
    // Siempre queda contenido a la vista.
    expect(c.x).toBeLessThanOrEqual(48);
    expect(c.x + content.width).toBeGreaterThanOrEqual(portrait.width - 48);
    expect(c.y + content.height).toBeGreaterThanOrEqual(portrait.height - 48);
    // Si entra entero, queda centrado.
    const small = clampView({ ...fit, x: 999, y: 999 }, content, portrait);
    expect(small.x).toBeCloseTo((portrait.width - content.width * fit.scale) / 2, 6);
  });

  it("los botones + y − acercan y alejan desde el centro, dentro de los límites", () => {
    const fit = fitView(content, portrait);
    let v = fit;
    for (let i = 0; i < 20; i++) v = stepZoom(v, 1.4, fit, content, portrait);
    expect(v.scale).toBe(scaleLimits(fit).max);
    for (let i = 0; i < 40; i++) v = stepZoom(v, 1 / 1.4, fit, content, portrait);
    expect(v.scale).toBe(scaleLimits(fit).min);
  });
});

describe("bracket en vivo", () => {
  it("pregunta cada 2,5 s en vivo, cada 30 s apagado, y espera más si falla", () => {
    expect(nextDelay(true, 0)).toBe(2500);
    expect(nextDelay(false, 0)).toBe(30000);
    expect(nextDelay(true, 1)).toBe(5000);
    expect(nextDelay(true, 10)).toBe(60000);
  });

  it("recarga sólo si cambió algo, y también con el último cambio al apagarse (el campeón)", () => {
    expect(shouldRefresh(true, true, "v2", "v1")).toBe(true);
    expect(shouldRefresh(true, true, "v1", "v1")).toBe(false);
    // Se publicó la final: la edición terminó y el modo en vivo se apaga solo, pero hay que mostrar al campeón.
    expect(shouldRefresh(true, false, "v3", "v2")).toBe(true);
    // Apagado desde antes: no recarga aunque cambie algo.
    expect(shouldRefresh(false, false, "v4", "v3")).toBe(false);
  });
});
