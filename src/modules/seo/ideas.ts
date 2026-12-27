import type { SeoTotals } from "./query";

/**
 * «Ce poți îmbunătăți» (§1143; the owner, 2026-12-27: «să pot optimiza și crește SEO-ul cumva»): the searches where a small
 * change can bring more people, out of what Google already shows. Two kinds, each with its own advice:
 *
 * - `near`: the site is shown between the 6th and the 20th place — Google finds the page fitting, few people scroll that far;
 * - `unpressed`: among the first five, and hardly anybody presses it — the title and the description do not say enough.
 *
 * Pure. A search shown a handful of times says nothing, so each kind asks for a number of impressions first.
 */
export type SeoIdeaKind = "near" | "unpressed";
export type SeoIdeaRow = SeoTotals & { query: string; page: string };
export type SeoIdea = SeoIdeaRow & { kind: SeoIdeaKind };

/** The last place that counts as shown at the top, and the last one still within reach. */
const TOP_PLACE = 5;
const REACH_PLACE = 20;
const NEAR_IMPRESSIONS = 10;
const UNPRESSED_IMPRESSIONS = 30;
/** Under three presses in a hundred, among the first five results. */
const UNPRESSED_CTR = 0.03;
/** A short list gets done. */
export const SEO_IDEAS_SHOWN = 10;

function kindOf(row: SeoIdeaRow): SeoIdeaKind | null {
  if (row.position <= 0) return null;
  if (row.position > TOP_PLACE) return row.position <= REACH_PLACE && row.impressions >= NEAR_IMPRESSIONS ? "near" : null;
  return row.impressions >= UNPRESSED_IMPRESSIONS && row.ctr < UNPRESSED_CTR ? "unpressed" : null;
}

/** The ideas, the most shown search first; a search shown with several pages is judged by the page shown most. */
export function seoIdeas(rows: readonly SeoIdeaRow[]): SeoIdea[] {
  const main = new Map<string, SeoIdeaRow>();
  for (const row of rows) {
    const kept = main.get(row.query);
    if (!kept || row.impressions > kept.impressions) main.set(row.query, row);
  }
  return [...main.values()]
    .flatMap((row) => {
      const kind = kindOf(row);
      return kind ? [{ ...row, kind }] : [];
    })
    .sort((a, b) => b.impressions - a.impressions || a.query.localeCompare(b.query))
    .slice(0, SEO_IDEAS_SHOWN);
}
