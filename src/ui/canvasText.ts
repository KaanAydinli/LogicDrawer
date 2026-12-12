/**
 * Fonts and text helpers for everything drawn on the circuit canvas.
 *
 * Canvas text must not depend on a webfont's vertical metrics: "middle" baselines differ between
 * fonts, which made digits sit off-center. drawCenteredText measures the real glyph box of a
 * reference digit for the current font and centers on that, so every number and capital sits in
 * the optical middle of its box regardless of the font.
 */
export const FONT_SANS = '"IBM Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_MONO =
  '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export function sansFont(size: number, weight: number | "normal" | "bold" = 400): string {
  return `${weight} ${size}px ${FONT_SANS}`;
}

export function monoFont(size: number, weight: number | "normal" | "bold" = 500): string {
  return `${weight} ${size}px ${FONT_MONO}`;
}

const referenceCache = new Map<string, number>();

/** Offset from the visual center to the alphabetic baseline for the context's current font. */
function baselineOffset(ctx: CanvasRenderingContext2D): number {
  const key = ctx.font;
  let offset = referenceCache.get(key);
  if (offset === undefined) {
    const metrics = ctx.measureText("0");
    const ascent = metrics.actualBoundingBoxAscent;
    const descent = metrics.actualBoundingBoxDescent;
    offset = Number.isFinite(ascent) && ascent > 0 ? (ascent - descent) / 2 : 0;
    // Only cache once the webfont is in use, otherwise a fallback font's metrics would stick.
    if (document.fonts?.status === "loaded") referenceCache.set(key, offset);
  }
  return offset;
}

/**
 * Draw text vertically centered on y, using the digit height of the font, so numbers and capitals
 * sit in the optical middle. `align` sets the horizontal anchor at x. Restores the context's
 * alignment state afterwards.
 */
export function drawCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth?: number,
  align: CanvasTextAlign = "center"
): void {
  const previousAlign = ctx.textAlign;
  const previousBaseline = ctx.textBaseline;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  const baselineY = y + baselineOffset(ctx);
  if (maxWidth !== undefined) ctx.fillText(text, x, baselineY, maxWidth);
  else ctx.fillText(text, x, baselineY);
  ctx.textAlign = previousAlign;
  ctx.textBaseline = previousBaseline;
}

/** Resolve once the canvas fonts are available; call a redraw after it. */
export function whenCanvasFontsReady(): Promise<void> {
  if (!document.fonts) return Promise.resolve();
  return Promise.all([
    document.fonts.load(sansFont(12)),
    document.fonts.load(sansFont(12, 600)),
    document.fonts.load(monoFont(12)),
    document.fonts.load(monoFont(12, 600)),
  ])
    .then(() => {
      referenceCache.clear();
    })
    .catch(() => undefined);
}

/**
 * The context's current view transform in CSS pixels (the backing store is scaled by the device
 * pixel ratio). Use it to place DOM elements over canvas content.
 */
export function viewTransform(canvas: HTMLCanvasElement): {
  scale: number;
  offsetX: number;
  offsetY: number;
} {
  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const ratio = rect.width > 0 ? canvas.width / rect.width : 1;
  const transform = ctx ? ctx.getTransform() : new DOMMatrix();
  return {
    scale: transform.a / ratio,
    offsetX: transform.e / ratio,
    offsetY: transform.f / ratio,
  };
}
