import { formatCalendarDay } from "@/i18n/dates";

/**
 * The dates under a trend line (§1133; the owner, 2026-12-24, on fourteen days with three dates under them: «here on the chart I should
 * see all days»): every point says its own day, by the week the week's first. How much of a date there is room for depends on the
 * width, which the server does not know. So every way of writing them that a screen may need is made here, each with the width it
 * begins at, and the page's CSS shows the one that fits (`ui/SeoTrendChart.tsx`), with no script.
 *
 * Widths are in the dates' own letter size (1 is 12 pixels), so a reader's larger letters choose a shorter way of writing.
 */
export type AxisRow = {
  /** The narrowest the line may be, from its first point to its last, for this row to have room; 0 for the narrowest row. */
  from: number;
  /** What the last label needs beside the line: half of its own width. */
  edge: number;
  labels: AxisLabel[];
};

export type AxisLabel = {
  /** The point it stands under. */
  at: number;
  /** The day, and under it the month and the year where they are new. */
  lines: string[];
  /** The chosen period's first day, where the grey line ends: written bold. */
  first: boolean;
};

/** What a label takes, with the space beside it: «mie., 30 sept.», «30 sept.», «30», and a month or a year alone. */
const FULL = 7;
const SHORT = 4.3;
const NUMBER = 1.4;
const NAME = 2 * NUMBER;

/** The line on a small phone with letters half as large again, and on the widest screen: a row for less or for more would never be seen. */
const NARROWEST = 10;
const WIDEST = 320;

const DAY_MS = 86_400_000;

type Day = { full: string; short: string; number: string; month: string; year: string };

/** The rows, from the narrowest to the widest. */
export function trendAxis(points: readonly { from: string; before: boolean }[], locale: string): AxisRow[] {
  const days = points.map(({ from }): Day => {
    // «mar., 8 dec.» / «Tue, 8 Dec», as the project writes a day, and the parts of it.
    const full = formatCalendarDay(from, { locale, style: "short", year: false, position: "inline" });
    const short = full.split(", ")[1];
    const [number, month] = short.split(" ");
    return { full, short, number, month, year: from.slice(0, 4) };
  });
  const gaps = points.length - 1;
  const daysApart = gaps > 0 ? Math.round((Date.parse(points[1].from) - Date.parse(points[0].from)) / DAY_MS) : 1;
  const spansYears = days[0].year !== days[gaps].year;
  const boundary = Math.max(points.findIndex((point) => !point.before), 0);

  /** One in so many points, counted from the chosen period's first day, so that day always has its label. */
  const row = (words: "full" | "short" | "number", width: number, every = 1): AxisRow => {
    const all = points.map((_, at) => at).filter((at) => (at - boundary) % every === 0);
    const named = words === "number" ? namedAmong(all, days, boundary, width < NAME) : all;
    return {
      from: (width * gaps) / every,
      edge: (words === "number" ? NAME : width) / 2,
      labels: all.map((at) => ({
        at,
        lines: [
          days[at][words],
          ...(words === "number" && named.includes(at) ? [days[at].month] : []),
          ...(spansYears && named.find((other) => days[other].year === days[at].year) === at ? [days[at].year] : []),
        ],
        first: boundary > 0 && at === boundary,
      })),
    };
  };

  const rows: AxisRow[] = [];
  const add = (next: AxisRow) => {
    if (next.from <= WIDEST && next.from < (rows[0]?.from ?? Infinity)) rows.unshift(next);
    return rows.length > 0 && rows[0].from <= NARROWEST;
  };
  let done = add(row("full", FULL)) || add(row("short", SHORT));
  for (let every = 1; !done; every += 1) {
    // With more than two weeks from one label to the next, each has a month of its own to say.
    done = add(row("number", every * daysApart > 14 ? NAME : NUMBER, every));
  }
  rows[0].from = 0;
  return rows;
}

/**
 * Which of these days say their month under them: the chosen period's first, the first of each month and the very first. Where labels
 * are `tight`, never two side by side, or the names would touch: the month is then said under the next day of it that has room.
 */
function namedAmong(all: readonly number[], days: readonly Day[], boundary: number, tight: boolean): number[] {
  const named = new Set(boundary > 0 ? [boundary] : []);
  const sayMonthFrom = (first: number) => {
    for (let place = first; days[all[place]]?.month === days[all[first]].month; place += 1) {
      if (named.has(all[place])) return;
      if (tight && (named.has(all[place - 1]) || named.has(all[place + 1]))) continue;
      named.add(all[place]);
      return;
    }
  };
  all.forEach((at, place) => {
    if (place > 0 && days[at].month !== days[all[place - 1]].month) sayMonthFrom(place);
  });
  sayMonthFrom(0);
  return [...named].sort((a, b) => a - b);
}
