import { calendarDayIn, CLUB_TIME_ZONE } from "@/i18n/dates";
import { seoTrend, type TrendPoint } from "@/modules/seo/trend";
import { dayFrom, type VisitsReport } from "./report";
import type { VisitSource } from "./source";

/**
 * What «Statistici», the site's own page of figures, says out of the backoffice's report (§1134; the owner, 2026-12-24: "can we create
 * a public dashboard?"): how much the site was read in the last four weeks, on which days, which pages and from where. Totals, and
 * fewer of them than «Vizitatori» shows. Pure.
 *
 * Two things in the report are a stranger's own words — a page's address and another site's name, since anybody may send either — and
 * neither reaches the page: a page is written by the title this site gives it, or not at all, and every site with no name of its own
 * here is one row, «Alte site-uri».
 */

/** How many days it looks back, today among them. */
export const STATISTICS_DAYS = 28;

/** The rows of each of its two lists. */
export const STATISTICS_ROWS = 10;

/** The least a row needs to be listed: one that said «1» would tell whoever sent that one link that it was opened. */
export const STATISTICS_LEAST = 5;

/** A page as the site itself calls it, and its address, both in the reader's language. */
export type NamedPage = { title: string; href: string };

export type SiteStatistics = {
  /** The first day counted, `YYYY-MM-DD`; the last is the day of the reading, not over yet. */
  from: string;
  visits: number;
  views: number;
  /** The days that are over, oldest first. */
  days: TrendPoint<"visits" | "views">[];
  /** Most opened first. */
  pages: (NamedPage & { views: number })[];
  /** Most visits first; `site` is every site this platform has no name for, together. */
  sources: { source: VisitSource; visits: number }[];
};

/**
 * The pages by their title: both languages of a page, an event's form with the event, and the dates of a weekly run are one row, which
 * leads to the most opened of them. An address with no title is left out, and so is a row under `STATISTICS_LEAST`.
 */
function pagesByTitle(pages: VisitsReport["pages"], nameOf: (address: string) => NamedPage | null): SiteStatistics["pages"] {
  const rows = new Map<string, NamedPage & { views: number }>();
  for (const { page, views } of pages) {
    const named = nameOf(page);
    if (!named) continue;
    const row = rows.get(named.title);
    if (row) row.views += views;
    else rows.set(named.title, { ...named, views });
  }
  return [...rows.values()]
    .filter(({ views }) => views >= STATISTICS_LEAST)
    .sort((a, b) => b.views - a.views)
    .slice(0, STATISTICS_ROWS);
}

function visitsBySource(sources: VisitsReport["sources"]): SiteStatistics["sources"] {
  const totals = new Map<VisitSource, number>();
  for (const { source, visits } of sources) totals.set(source, (totals.get(source) ?? 0) + visits);
  return [...totals]
    .map(([source, visits]) => ({ source, visits }))
    .filter(({ visits }) => visits >= STATISTICS_LEAST)
    .sort((a, b) => b.visits - a.visits)
    .slice(0, STATISTICS_ROWS);
}

/** A stretch the site could not be reached for; no end while it lasts. */
export type Stretch = { startedAt: Date; endedAt: Date | null };

/**
 * How many long stretches touched the page's days, and the newest of them. The rows are kept only for the long ones (§657: the monitors
 * silent past their hour's threshold), so none is «no long interruption», never «no interruption». And one is a stretch without a
 * successful check, not an interruption: the monitors' own silence looks the same from here as the site's.
 */
export function closuresWithin(stretches: readonly Stretch[], from: string): { count: number; last: Stretch | null } {
  const within = stretches
    .filter(({ endedAt }) => endedAt === null || calendarDayIn(endedAt, CLUB_TIME_ZONE) >= from)
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  return { count: within.length, last: within[0] ?? null };
}

/** The page's figures, or null while no page was ever counted. */
export function siteStatistics(report: VisitsReport, nameOf: (address: string) => NamedPage | null): SiteStatistics | null {
  if (!report.since) return null;
  const { points } = seoTrend(
    report.days,
    ["visits", "views"],
    { previousFrom: report.from, from: report.from, to: dayFrom(report.to, -1) },
    // The day the counting began was counted in part, so the line starts on the next.
    dayFrom(report.since, 1),
  );
  return {
    from: report.since > report.from ? report.since : report.from,
    ...report.period,
    days: points,
    pages: pagesByTitle(report.pages, nameOf),
    sources: visitsBySource(report.sources),
  };
}
