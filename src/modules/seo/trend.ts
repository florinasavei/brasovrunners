/**
 * «SEO»'s two answers to «did it get better?» (the owner, 2026-12-22: «vreau să văd și grafic cum am îmbunătățit
 * site-ul și dacă a crescut sau scăzut», then, on «Site-ul în Google», «vreau și săgețile sus jos»): each total's
 * change against the period before, as better or worse, and the days of both periods as one line.
 */

const DAY_MS = 86_400_000;

/** Longer than this, in days, and the line is drawn by the week: a day's clicks are too few to read a trend in. */
export const SEO_TREND_DAILY_LIMIT = 120;

export type SeoTotalKey = "clicks" | "impressions" | "ctr" | "position";

/**
 * A total against the period before. `better` is the arrow: true up, false down, null level. `amount` is what the cell
 * says, signed the way the arrow points — a share of the period before for the counts and the click rate, places in the
 * page for the position, where a smaller number is the better one. Null when there is nothing to compare with: no
 * figure before, or no position on one side (Google says 0 for «never shown»).
 */
export type SeoChange = { better: boolean | null; amount: number; unit: "share" | "places" } | null;

export function seoChange(key: SeoTotalKey, now: number, before: number): SeoChange {
  if (key === "position") {
    if (now <= 0 || before <= 0) return null;
    // Rounded as the table shows it, so 4,6 and 4,6 never read as a change of 0,0.
    const gained = Math.round((before - now) * 10) / 10;
    if (gained === 0) return { better: null, amount: 0, unit: "places" };
    return { better: gained > 0, amount: gained, unit: "places" };
  }
  if (before <= 0) return null;
  const share = (now - before) / before;
  // Under half a percent is «the same» at the precision the cell has.
  if (Math.abs(share) < 0.005) return { better: null, amount: 0, unit: "share" };
  return { better: share > 0, amount: share, unit: "share" };
}

export type SeoTrendPoint = {
  /** The first and last day the point covers, `YYYY-MM-DD`: one day, or seven by the week. */
  from: string;
  to: string;
  clicks: number;
  impressions: number;
  /** Whether the point belongs to the period before the chosen one. */
  before: boolean;
};

function iso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function day(value: string): number {
  return Date.parse(`${value}T00:00:00Z`);
}

/**
 * The line: every day from the period before's first to the chosen period's last, a day Google has no row for counting
 * as nothing, never skipped — a gap drawn as a slope would invent the days between. It starts no earlier than
 * `earliest`, the oldest day Search Console still keeps: before it, «nothing» would be a lie about clicks rather than
 * the truth about the data. Past `SEO_TREND_DAILY_LIMIT` days it is summed by the week, counted back from the last day
 * so the newest week is whole; an oldest week left short is dropped rather than drawn as a dip.
 */
export function seoTrend(
  rows: readonly { key: string; clicks: number; impressions: number }[],
  window: { previousFrom: string; from: string; to: string },
  earliest: string,
): { points: SeoTrendPoint[]; weekly: boolean } {
  const start = Math.max(day(window.previousFrom), day(earliest));
  const end = day(window.to);
  const boundary = day(window.from);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return { points: [], weekly: false };
  const byDay = new Map(rows.map((row) => [row.key, row]));
  const count = Math.round((end - start) / DAY_MS) + 1;
  const weekly = count > SEO_TREND_DAILY_LIMIT;
  const span = weekly ? 7 : 1;
  const points: SeoTrendPoint[] = [];
  for (let last = end; last - (span - 1) * DAY_MS >= start; last -= span * DAY_MS) {
    const first = last - (span - 1) * DAY_MS;
    let clicks = 0;
    let impressions = 0;
    for (let ms = first; ms <= last; ms += DAY_MS) {
      const row = byDay.get(iso(ms));
      clicks += row?.clicks ?? 0;
      impressions += row?.impressions ?? 0;
    }
    points.push({ from: iso(first), to: iso(last), clicks, impressions, before: last < boundary });
  }
  return { points: points.reverse(), weekly };
}

/** The top of a chart's scale: the largest value rounded up to 1, 2 or 5 times a power of ten, never below 1. */
export function niceCeiling(value: number): number {
  if (!(value > 1)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((candidate) => candidate * power >= value) ?? 10;
  return step * power;
}
