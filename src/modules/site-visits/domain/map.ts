/**
 * The two maps of «Orașe și țări» (§1155; the owner, 2026-12-27: «ar fi fain să am o hartă gen heatmap, să văd de unde vin oamenii pe site»):
 * which outline a place's visits fall on, and how strong its colour is. Pure.
 */

/** A place visits came from, under the key its outline has: a county's name with no diacritics, a country's code. */
export type PlacedVisits = { key: string; name: string; visits: number };

/**
 * An outline of `site-visits/maps/`: the places it stands for, its path, and the point its number stands on. One too small to be drawn has
 * the point alone and is a dot.
 */
export type Outline = { is: string[]; at?: number[]; d?: string };
export type Outlines = { width: number; height: number; places: Outline[] };

export type Drawn = Outline & { name: string; visits: number };

/** The outlines visits came from, each with those of all its places together, and the ones nobody came from. */
export function drawnOn({ places }: Outlines, placed: readonly PlacedVisits[]): { drawn: Drawn[]; empty: Outline[] } {
  const drawn: Drawn[] = [];
  const empty: Outline[] = [];
  for (const outline of places) {
    const here = placed.filter(({ key, visits }) => visits > 0 && outline.is.includes(key));
    if (here.length === 0) empty.push(outline);
    else drawn.push({ ...outline, name: here.map(({ name }) => name).join(", "), visits: here.reduce((sum, { visits }) => sum + visits, 0) });
  }
  return { drawn: drawn.sort((a, b) => b.visits - a.visits), empty };
}

/** How many visits one colour stands for, and which of the shades it is. */
export type HeatStep = { from: number; to: number; shade: number };

/**
 * How much of the site's blue each shade has, the palest first. A number is read on every one of them, by day and after dark: in the page's
 * ink on the first three, in the colour of a button's words on the others (`site-visits/map.test.ts`).
 */
export const HEAT_SHADES = [0.22, 0.4, 0.58, 0.78, 1] as const;
export const inkOn = (shade: number): "text-primary" | "primary-contrastText" => (shade < 3 ? "text-primary" : "primary-contrastText");

/** The shades of one step, of two, of three…: the most visits always have the full colour, and fewer steps stand further apart. */
const SHADES_OF = [[4], [1, 4], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4]];

/**
 * The steps up to the most visits a place has, at most five, each reaching as many times further as the one before it. A club has most of its
 * visits from its own town, and even steps would leave every other place as pale as the ones nobody came from.
 */
export function heatSteps(most: number): HeatStep[] {
  if (most < 1) return [];
  const count = HEAT_SHADES.length;
  const ends = [...new Set(HEAT_SHADES.map((_, at) => Math.floor(most ** ((at + 1) / count) + 1e-9)))];
  return ends.map((to, at) => ({ from: at === 0 ? 1 : ends[at - 1] + 1, to, shade: SHADES_OF[ends.length - 1][at] }));
}
