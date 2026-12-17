/**
 * «PR Kit» → «Watermark» (§1115; the owner, 2026-12-17: «a tool to watermark stuff but in memory, later this will be done as an azure
 * function»): where the club's logo lands on a photo, as plain numbers. Nothing here touches a canvas, a file or a request, so
 * the same function serves the browser today (`ui/Watermarker.tsx`) and a server function later. Nothing is stored anywhere.
 */

/** Where the logo sits: a corner, or the middle. */
export const WATERMARK_PLACES = ["bottom-right", "bottom-left", "top-right", "top-left", "center"] as const;
export type WatermarkPlace = (typeof WATERMARK_PLACES)[number];

/** The logo's width as a share of the photo's shorter side, in percent: the slider's ends, step and start. */
export const WATERMARK_SIZE = { min: 5, max: 60, step: 1, start: 22 } as const;

/** How opaque the logo is, in percent. */
export const WATERMARK_OPACITY = { min: 10, max: 100, step: 5, start: 85 } as const;

/** The gap from the photo's edges, as a share of its shorter side, in percent. */
export const WATERMARK_MARGIN = 3;

export type WatermarkOptions = { place: WatermarkPlace; size: number; opacity: number };

/** A number held to a slider's ends; anything not finite falls back to its start. */
function held(value: number, range: { min: number; max: number; start: number }): number {
  return Number.isFinite(value) ? Math.min(range.max, Math.max(range.min, value)) : range.start;
}

/**
 * The logo's box on the photo and its alpha (0–1). The width is measured against the shorter side, so a portrait and a
 * landscape photo get a logo of the same visual weight; the height keeps the logo's own proportions.
 */
export function watermarkLayout(
  photo: { width: number; height: number },
  logo: { width: number; height: number },
  options: WatermarkOptions,
): { x: number; y: number; width: number; height: number; alpha: number } {
  const short = Math.min(photo.width, photo.height);
  const gap = (short * WATERMARK_MARGIN) / 100;
  const width = Math.min((short * held(options.size, WATERMARK_SIZE)) / 100, photo.width - 2 * gap);
  const height = logo.width > 0 && logo.height > 0 ? (width * logo.height) / logo.width : 0;
  const left = gap;
  const right = photo.width - gap - width;
  const top = gap;
  const bottom = photo.height - gap - height;
  const [x, y] = {
    "bottom-right": [right, bottom],
    "bottom-left": [left, bottom],
    "top-right": [right, top],
    "top-left": [left, top],
    center: [(photo.width - width) / 2, (photo.height - height) / 2],
  }[options.place] ?? [right, bottom];
  return { x, y, width, height, alpha: held(options.opacity, WATERMARK_OPACITY) / 100 };
}

/** The saved file's name: the photo's own, with «-watermark» before a `.jpg`. */
export function watermarkFileName(original: string): string {
  const base = original.replace(/\.[^./\\]+$/, "").trim() || "photo";
  return `${base}-watermark.jpg`;
}
