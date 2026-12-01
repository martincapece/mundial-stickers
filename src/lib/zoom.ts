/**
 * Cuentas del visor del bracket (pellizcar para hacer zoom, arrastrar para moverse).
 * Funciones puras: se testean sin navegador.
 *
 * Una vista es { scale, x, y }: el contenido se dibuja escalado por `scale` y corrido
 * (x, y) píxeles desde la esquina del visor.
 */
export type ZoomView = { scale: number; x: number; y: number };
export type Size = { width: number; height: number };

/** El zoom máximo: suficiente para leer los nombres cómodos con el dedo. */
export const MAX_SCALE = 2.5;

/** Vista que muestra el bracket entero y centrado. */
export function fitView(content: Size, viewport: Size, pad = 12): ZoomView {
  const scale = Math.min((viewport.width - pad * 2) / content.width, (viewport.height - pad * 2) / content.height);
  const s = Math.max(scale, 0.01);
  return { scale: s, x: (viewport.width - content.width * s) / 2, y: (viewport.height - content.height * s) / 2 };
}

/** Límites del zoom: un poco más chico que "entero" y hasta MAX_SCALE (o el doble del ajuste si es mayor). */
export function scaleLimits(fit: ZoomView) {
  return { min: fit.scale * 0.85, max: Math.max(MAX_SCALE, fit.scale * 2) };
}

export function clampScale(scale: number, fit: ZoomView) {
  const { min, max } = scaleLimits(fit);
  return Math.min(max, Math.max(min, scale));
}

/** Cambia el zoom dejando quieto el punto (px, py) del visor (el centro del pellizco o el dedo). */
export function zoomAt(view: ZoomView, scale: number, px: number, py: number): ZoomView {
  const k = scale / view.scale;
  return { scale, x: px - (px - view.x) * k, y: py - (py - view.y) * k };
}

/**
 * Evita perder el bracket fuera de la pantalla: si entra, queda centrado; si es más grande,
 * siempre queda al menos `margin` píxeles de contenido a la vista.
 */
export function clampView(view: ZoomView, content: Size, viewport: Size, margin = 48): ZoomView {
  const w = content.width * view.scale;
  const h = content.height * view.scale;
  const axis = (pos: number, size: number, vp: number) =>
    size <= vp ? (vp - size) / 2 : Math.min(margin, Math.max(vp - size - margin, pos));
  return { scale: view.scale, x: axis(view.x, w, viewport.width), y: axis(view.y, h, viewport.height) };
}

/** Un paso de los botones +/− (multiplicativo, desde el centro del visor). */
export function stepZoom(view: ZoomView, factor: number, fit: ZoomView, content: Size, viewport: Size): ZoomView {
  const next = zoomAt(view, clampScale(view.scale * factor, fit), viewport.width / 2, viewport.height / 2);
  return clampView(next, content, viewport);
}
