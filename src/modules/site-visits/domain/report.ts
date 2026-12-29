import { MAPPED_COUNTRY, PLACE_EVENT } from "./places";
import { VISIT_SOURCES, type VisitSource } from "./source";

/**
 * What «Vizitatori» asks and what it is told (§1126): how many visits, from where, to which pages, and whether that is more than
 * before (the owner, 2026-12-22: «vreau să văd și grafic … dacă a crescut sau scăzut»). One question to Application Insights and
 * one table back, so every figure on the page is of the same moment.
 */
export const VISIT_PERIODS = ["today", "yesterday", "7d", "28d", "90d"] as const;
export type VisitPeriod = (typeof VISIT_PERIODS)[number];

/** So many days up to now, today among them; or yesterday alone, from midnight to midnight (§1152). */
export type VisitDays = number | "yesterday";

/** Each period in days. Ninety is as far back as Azure keeps for free. */
export const VISIT_PERIOD_DAYS: Record<VisitPeriod, VisitDays> = { today: 1, yesterday: "yesterday", "7d": 7, "28d": 28, "90d": 90 };

export function visitPeriod(asked: string | string[] | undefined): VisitPeriod {
  return VISIT_PERIODS.find((period) => period === asked) ?? "7d";
}

/** The pages opened and, among them, those a visit began on. */
export type Counted = { views: number; visits: number };

/** Visits begun in the chosen period, and in the days before it. */
type Begun = { visits: number; before: number };

/** Where visits came from, as Azure names it (§1138): most visits first, each list of its own, since one of towns stops at `VISIT_ROWS`. */
export type VisitPlaces = {
  /** The first day a town was looked up on, among the days Azure still keeps. */
  since: string;
  /**
   * Whether the days before the period had their towns looked up too, all of them: only then is there something to compare with. Never for
   * today, which is compared up to the same minute: these messages carry their hour alone (`placeEnvelopeOf`).
   */
  compared: boolean;
  countries: ({ country: string } & Begun)[];
  /** The chosen period's visits from each county of the country that has a map (§1155), counted whole: the towns' list stops. */
  counties: { county: string; visits: number }[];
  /** `town` is "" where Azure knew the county or the country alone. */
  towns: ({ town: string; county: string; country: string } & Begun)[];
};

export type VisitsReport = {
  /** The first day a page was counted on, among the days Azure still keeps; null when none was. */
  since: string | null;
  /** The day of the reading, in the club's time. */
  readOn: string;
  /** The chosen period's first and last day, `YYYY-MM-DD` in the club's time. */
  from: string;
  to: string;
  /** The same number of days before it. */
  beforeFrom: string;
  /** The last thirty minutes. */
  now: Counted;
  today: Counted;
  yesterday: Counted;
  period: Counted;
  /**
   * The days before, up to the same hour, so a period that is not over is compared with as much of the last one. Null while they
   * reach back past the first day counted: «three times more» than a week nobody counted says nothing.
   */
  before: Counted | null;
  /** The whole days of both periods that had a view: today is left out, an unfinished day being always a dip. */
  days: ({ key: string } & Counted)[];
  /** Most visits first. `site` is the other site's name, for a source this platform has no name for. */
  sources: { source: VisitSource; site: string; visits: number; before: number }[];
  /** Most opened first, at most `VISIT_ROWS`. */
  pages: ({ page: string } & Counted)[];
  /** Null while no town was ever looked up. */
  places: VisitPlaces | null;
};

/** The most pages and sources one answer brings: anybody may post a page's address, so the list is held short where it is made. */
export const VISIT_ROWS = 100;

const DAY_MS = 86_400_000;

/** A day some days from another, `YYYY-MM-DD`. */
export function dayFrom(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The question, in Azure's query language, over the page views `application-insights.ts` sends. Its only variables are the number of
 * days and the midnight they end at, tonight's or the last one; every day in it is the club's, and the last half hour the world's, which
 * has no hour twice in autumn. The days before are asked for as far as the period itself has got.
 *
 * One row per figure, in the same columns whatever it counts, told apart by `part`: `opened` the pages, `begun` the visits. (`views` is a
 * word of the language and cannot be a column.) The towns are in messages of their own, which say no page (`placeEnvelopeOf`), so
 * nothing here can put one beside the other.
 */
export function visitsQuery(asked: VisitDays): string {
  const days = asked === "yesterday" ? 1 : asked;
  return `
let clubNow = datetime_utc_to_local(now(), "Europe/Bucharest");
let clubToday = startofday(clubNow);
let periodEnd = clubToday + ${asked === "yesterday" ? 0 : 1}d;
let periodStart = periodEnd - ${days}d;
let beforeStart = periodStart - ${days}d;
let beforeEnd = min_of(clubNow, periodEnd) - ${days}d;
let counted = pageViews
  | extend page = tostring(customDimensions.page), source = tostring(customDimensions.source), site = tostring(customDimensions.site)
  | where isnotempty(page)
  | project timestamp, at = datetime_utc_to_local(timestamp, "Europe/Bucharest"), page, source, site, opened = tolong(itemCount), begun = iff(isnotempty(source), tolong(itemCount), tolong(0));
let placed = customEvents
  | where name == "${PLACE_EVENT}" and isnotempty(client_CountryOrRegion)
  | project at = datetime_utc_to_local(timestamp, "Europe/Bucharest"), town = client_City, county = client_StateOrProvince, country = client_CountryOrRegion, begun = tolong(itemCount);
let placedAsked = placed | where (at >= periodStart and at < periodEnd) or (at >= beforeStart and at < beforeEnd);
union
  (counted | summarize since = min(at) | project part = "clock", name = format_datetime(clubNow, "yyyy-MM-dd"), more = iff(isnull(since), "", format_datetime(since, "yyyy-MM-dd"))),
  (counted | where timestamp > now() - 30m | summarize opened = sum(opened), begun = sum(begun) | extend part = "now"),
  (counted | where at >= clubToday | summarize opened = sum(opened), begun = sum(begun) | extend part = "today"),
  (counted | where at >= clubToday - 1d and at < clubToday | summarize opened = sum(opened), begun = sum(begun) | extend part = "yesterday"),
  (counted | where at >= periodStart and at < periodEnd | summarize opened = sum(opened), begun = sum(begun) | extend part = "period"),
  (counted | where at >= beforeStart and at < beforeEnd | summarize opened = sum(opened), begun = sum(begun) | extend part = "before"),
  (counted | where at >= beforeStart and at < clubToday | summarize opened = sum(opened), begun = sum(begun) by name = format_datetime(at, "yyyy-MM-dd") | extend part = "day"),
  (counted | where isnotempty(source) and ((at >= periodStart and at < periodEnd) or (at >= beforeStart and at < beforeEnd))
    | summarize begun = sumif(begun, at >= periodStart), begunBefore = sumif(begun, at < periodStart) by name = source, more = site
    | order by begun desc, begunBefore desc | take ${VISIT_ROWS} | extend part = "source"),
  (counted | where at >= periodStart and at < periodEnd | summarize opened = sum(opened), begun = sum(begun) by name = page | order by opened desc, begun desc | take ${VISIT_ROWS} | extend part = "page"),
  (placed | summarize since = min(at) | project part = "placed", name = iff(isnull(since), "", format_datetime(since, "yyyy-MM-dd"))),
  (placedAsked | summarize begun = sumif(begun, at >= periodStart), begunBefore = sumif(begun, at < periodStart) by country
    | order by begun desc, begunBefore desc | take ${VISIT_ROWS} | extend part = "country"),
  (placed | where at >= periodStart and at < periodEnd and country == "${MAPPED_COUNTRY}" and isnotempty(county) | summarize begun = sum(begun) by name = county
    | order by begun desc | take ${VISIT_ROWS} | extend part = "county"),
  (placedAsked | summarize begun = sumif(begun, at >= periodStart), begunBefore = sumif(begun, at < periodStart) by name = town, more = county, country
    | order by begun desc, begunBefore desc | take ${VISIT_ROWS} | extend part = "town")
| project part, name, more, country, opened, begun, begunBefore`.trim();
}

/** The answer's table as Application Insights writes it: the columns' names, then the rows. */
export type AnswerTable = { columns: { name: string }[]; rows: unknown[][] };

type Row = { part: string; name: string; more: string; country: string; views: number; visits: number; visitsBefore: number };

function rowsOf({ columns, rows }: AnswerTable): Row[] {
  const at = new Map(columns.map((column, index) => [column.name, index]));
  const cell = (row: unknown[], name: string) => row[at.get(name) ?? -1];
  const text = (row: unknown[], name: string) => String(cell(row, name) ?? "");
  const figure = (row: unknown[], name: string) => Number(cell(row, name) ?? 0) || 0;
  return rows.map((row) => ({
    part: text(row, "part"),
    name: text(row, "name"),
    more: text(row, "more"),
    country: text(row, "country"),
    views: figure(row, "opened"),
    visits: figure(row, "begun"),
    visitsBefore: figure(row, "begunBefore"),
  }));
}

function isSource(name: string): name is VisitSource {
  return (VISIT_SOURCES as readonly string[]).includes(name);
}

const mostFirst = (a: Begun, b: Begun) => b.visits - a.visits || b.before - a.before;

/** The report a period's answer holds, or null when the answer is not one of ours. */
export function visitsReport(table: AnswerTable, asked: VisitDays): VisitsReport | null {
  const rows = rowsOf(table);
  const clock = rows.find((row) => row.part === "clock");
  if (!clock || !/^\d{4}-\d{2}-\d{2}$/.test(clock.name)) return null;
  const one = (part: string): Counted => {
    const row = rows.find((candidate) => candidate.part === part);
    return { views: row?.views ?? 0, visits: row?.visits ?? 0 };
  };
  const all = (part: string) => rows.filter((row) => row.part === part);
  const since = clock.more || null;
  const [days, to] = asked === "yesterday" ? [1, dayFrom(clock.name, -1)] : [asked, clock.name];
  const from = dayFrom(to, 1 - days);
  const beforeFrom = dayFrom(from, -days);
  const placedSince = all("placed")[0]?.name || null;
  return {
    since,
    readOn: clock.name,
    from,
    to,
    beforeFrom,
    now: one("now"),
    today: one("today"),
    yesterday: one("yesterday"),
    period: one("period"),
    before: since !== null && since < beforeFrom ? one("before") : null,
    days: all("day")
      .map(({ name, views, visits }) => ({ key: name, views, visits }))
      .sort((a, b) => a.key.localeCompare(b.key)),
    sources: all("source")
      .filter((row) => isSource(row.name))
      .map(({ name, more, visits, visitsBefore }) => ({ source: name as VisitSource, site: more, visits, before: visitsBefore }))
      .sort(mostFirst),
    pages: all("page")
      .map(({ name, views, visits }) => ({ page: name, views, visits }))
      .sort((a, b) => b.views - a.views || b.visits - a.visits),
    places: placedSince
      ? {
          since: placedSince,
          compared: asked !== 1 && placedSince < beforeFrom,
          countries: all("country")
            .map(({ country, visits, visitsBefore }) => ({ country, visits, before: visitsBefore }))
            .sort(mostFirst),
          counties: all("county")
            .map(({ name, visits }) => ({ county: name, visits }))
            .sort((a, b) => b.visits - a.visits),
          towns: all("town")
            .map(({ name, more, country, visits, visitsBefore }) => ({ town: name, county: more, country, visits, before: visitsBefore }))
            .sort(mostFirst),
        }
      : null,
  };
}
