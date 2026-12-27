/**
 * «SEO»'s question, as the page's address holds it (the owner, 2026-12-11: «I need more details on the SEO dashboard, so I can
 * query» — «I should also be able to sort and filter»): the period, the breakdown, the filters, the order and the page to
 * check in Google's index. Pure: the page, the CSV route and the reader all parse the same address the same way, and a link
 * to a view is the view.
 *
 * Every value is checked and an unknown one falls back to its default, never an error: the address is typed by people.
 */

export const SEO_DIMENSIONS = ["query", "page", "country", "device", "date"] as const;
export type SeoDimension = (typeof SEO_DIMENSIONS)[number];

/** The presets, then the reader's own dates. The 16 months are all Search Console keeps. */
export const SEO_PERIODS = ["7d", "28d", "3m", "12m", "16m", "custom"] as const;
export type SeoPeriod = (typeof SEO_PERIODS)[number];
const PRESETS: Record<Exclude<SeoPeriod, "custom">, { days: number } | { months: number }> = {
  "7d": { days: 7 },
  "28d": { days: 28 },
  "3m": { months: 3 },
  "12m": { months: 12 },
  "16m": { months: 16 },
};

/** Search Console's own operators, the ones a text filter offers (RE2 syntax for the regex). */
export const SEO_OPERATORS = ["contains", "notContains", "equals", "includingRegex"] as const;
export type SeoOperator = (typeof SEO_OPERATORS)[number];

export const SEO_DEVICES = ["MOBILE", "DESKTOP", "TABLET"] as const;
export type SeoDevice = (typeof SEO_DEVICES)[number];

/** `key` is the row's own name — the search, the page, the day; `change` is the clicks gained or lost against the period before. */
export const SEO_SORTS = ["clicks", "impressions", "ctr", "position", "change", "key"] as const;
export type SeoSort = (typeof SEO_SORTS)[number];
export type SeoDirection = "asc" | "desc";

/** Days Search Console takes to settle a day's figures: a preset ends this many days before today (UTC). */
export const SEO_SETTLE_DAYS = 3;
/** The longest a text filter or a checked address may be. */
export const SEO_MAX_TEXT = 300;

export type SeoTextFilter = { op: SeoOperator; text: string };

export type SeoQuery = {
  period: SeoPeriod;
  from: string;
  to: string;
  /** The same number of days just before `from`, for the comparison. */
  previousFrom: string;
  previousTo: string;
  by: SeoDimension;
  query: SeoTextFilter;
  page: SeoTextFilter;
  /** Search Console's ISO 3166-1 alpha-3 code, lower case («rou»), or "" for every country. */
  country: string;
  device: SeoDevice | "";
  sort: SeoSort;
  dir: SeoDirection;
  /** An address to check in Google's index, or "". */
  inspect: string;
};

export type SeoParams = Record<string, string | string[] | undefined>;

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDay(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

function iso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * The day it is for Google, at midnight UTC as every day here: Search Console's days are California's, so a new one starts
 * at about ten in the morning in Romania (§1143). Counted in UTC, «Azi» would ask in the morning for a day Google has not begun.
 */
function googleDay(now: Date): number {
  return Date.parse(`${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now)}T00:00:00Z`);
}

/** Google's current day, `YYYY-MM-DD`: the last one that can be asked for. */
export function googleToday(now: Date): string {
  return iso(googleDay(now));
}

/** Whether the period reaches into days Google has not settled: they are asked for with their figures so far (§1143). */
export function reachesFreshDays(query: Pick<SeoQuery, "to">, now: Date): boolean {
  return query.to > dayBefore(now, SEO_SETTLE_DAYS);
}

/** `YYYY-MM-DD`, `days` before `now`'s UTC day. */
export function dayBefore(now: Date, days: number): string {
  return iso(utcDay(now) - days * DAY_MS);
}

/** The calendar chips, in their order: Google's current day and the one before, the Monday-to-Sunday week before this one, last month, this month. */
export const SEO_CALENDAR = ["today", "yesterday", "lastWeek", "lastMonth", "thisMonth"] as const;
export type SeoCalendarPeriod = (typeof SEO_CALENDAR)[number];

/**
 * The calendar periods (the owner, 2026-12-14: «vreau să pot pre-selecta gen ultima săptămână»), each as the reader's own two
 * dates, so a chip is a link to them and the date boxes show what it chose. Whole calendar units, UTC days as every period
 * here: last week's last days and last month's may not have settled yet (`SEO_SETTLE_DAYS`) and are read as Google has them;
 * «Luna aceasta» ends on the last settled day and is left out while this month has none. «Azi» and «Ieri» (§1143) are Google's days.
 */
export function seoCalendarPeriods(now: Date): { name: SeoCalendarPeriod; from: string; to: string }[] {
  const today = utcDay(now);
  const date = new Date(today);
  const monday = today - ((date.getUTCDay() + 6) % 7) * DAY_MS;
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const current = googleDay(now);
  const periods: { name: SeoCalendarPeriod; from: number; to: number }[] = [
    { name: "today", from: current, to: current },
    { name: "yesterday", from: current - DAY_MS, to: current - DAY_MS },
    { name: "lastWeek", from: monday - 7 * DAY_MS, to: monday - DAY_MS },
    { name: "lastMonth", from: Date.UTC(year, month - 1, 1), to: Date.UTC(year, month, 0) },
    { name: "thisMonth", from: Date.UTC(year, month, 1), to: today - SEO_SETTLE_DAYS * DAY_MS },
  ];
  return periods.filter((period) => period.from <= period.to).map((period) => ({ name: period.name, from: iso(period.from), to: iso(period.to) }));
}

function parseDay(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(ms) || iso(ms) !== value ? null : ms;
}

function first(params: SeoParams, name: string): string {
  const value = params[name];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function oneOf<T extends string>(values: readonly T[], value: string, fallback: T): T {
  return (values as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** The period's two windows: `from`–`to`, and the same number of days just before. */
export function seoWindows(now: Date, period: SeoPeriod, custom?: { from: string; to: string }) {
  let fromMs: number;
  let toMs: number;
  if (period === "custom" && custom) {
    fromMs = parseDay(custom.from) ?? 0;
    toMs = parseDay(custom.to) ?? 0;
  } else {
    const preset = PRESETS[period === "custom" ? "28d" : period];
    toMs = utcDay(now) - SEO_SETTLE_DAYS * DAY_MS;
    if ("days" in preset) fromMs = toMs - (preset.days - 1) * DAY_MS;
    else {
      const to = new Date(toMs);
      fromMs = Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - preset.months, to.getUTCDate() + 1);
    }
  }
  const length = Math.round((toMs - fromMs) / DAY_MS) + 1;
  const previousToMs = fromMs - DAY_MS;
  return { from: iso(fromMs), to: iso(toMs), previousFrom: iso(previousToMs - (length - 1) * DAY_MS), previousTo: iso(previousToMs) };
}

/** The default order of a breakdown: the days in order, everything else by clicks, most first. */
export function defaultSort(by: SeoDimension): { sort: SeoSort; dir: SeoDirection } {
  return by === "date" ? { sort: "key", dir: "asc" } : { sort: "clicks", dir: "desc" };
}

/** A column's first direction when its header is pressed: a position and a name read upwards, everything else downwards. */
export function firstDirection(sort: SeoSort): SeoDirection {
  return sort === "position" || sort === "key" || sort === "change" ? "asc" : "desc";
}

function textFilter(params: SeoParams, text: string, op: string): SeoTextFilter {
  return { text: first(params, text).slice(0, SEO_MAX_TEXT), op: oneOf(SEO_OPERATORS, first(params, op), "contains") };
}

/** The question an address asks, every unknown value its default; custom dates outside what Search Console keeps fall back to 28 days. */
export function parseSeoQuery(params: SeoParams, now: Date): SeoQuery {
  const by = oneOf(SEO_DIMENSIONS, first(params, "by"), "query");
  const from = first(params, "from");
  const to = first(params, "to");
  // Two good dates are the reader's own period, whatever preset the form carried; a preset otherwise, 28 days by default.
  const fromMs = parseDay(from);
  const toMs = parseDay(to);
  const latest = googleDay(now);
  const earliest = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 16, now.getUTCDate());
  const own = fromMs !== null && toMs !== null && fromMs <= toMs && toMs <= latest && fromMs >= earliest;
  const preset = oneOf(SEO_PERIODS, first(params, "period"), "28d");
  const period: SeoPeriod = own ? "custom" : preset === "custom" ? "28d" : preset;
  const windows = seoWindows(now, period, { from, to });
  const fallback = defaultSort(by);
  const sort = oneOf(SEO_SORTS, first(params, "sort"), fallback.sort);
  const dir = first(params, "dir") === "asc" || first(params, "dir") === "desc" ? (first(params, "dir") as SeoDirection) : sort === fallback.sort ? fallback.dir : firstDirection(sort);
  const country = first(params, "country").toLowerCase();
  const inspect = first(params, "inspect").slice(0, SEO_MAX_TEXT);
  return {
    period,
    ...windows,
    by,
    query: textFilter(params, "q", "qop"),
    page: textFilter(params, "p", "pop"),
    country: /^[a-z]{3}$/.test(country) ? country : "",
    device: oneOf<SeoDevice | "">([...SEO_DEVICES, ""], first(params, "device").toUpperCase(), ""),
    sort,
    dir,
    inspect: /^https?:\/\/\S+$/.test(inspect) ? inspect : "",
  };
}

/** Whether any filter narrows the data (the period aside). */
export function filtered(query: SeoQuery): boolean {
  return query.query.text !== "" || query.page.text !== "" || query.country !== "" || query.device !== "";
}

/**
 * The address's query string for `query` changed by `change`, only what differs from the defaults: a view's link stays short. A
 * change of breakdown without its own order takes that breakdown's default order.
 */
export function seoSearch(query: SeoQuery, change: Partial<Omit<SeoQuery, "query" | "page">> & { query?: SeoTextFilter; page?: SeoTextFilter } = {}): string {
  const next = { ...query, ...change };
  if (change.by && change.by !== query.by && !change.sort) Object.assign(next, defaultSort(change.by));
  if (change.period && change.period !== "custom") Object.assign(next, { from: "", to: "" });
  const params = new URLSearchParams();
  if (next.period === "custom") {
    params.set("from", next.from);
    params.set("to", next.to);
  } else if (next.period !== "28d") params.set("period", next.period);
  if (next.by !== "query") params.set("by", next.by);
  for (const [name, op, filter] of [["q", "qop", next.query], ["p", "pop", next.page]] as const) {
    if (!filter.text) continue;
    params.set(name, filter.text);
    if (filter.op !== "contains") params.set(op, filter.op);
  }
  if (next.country) params.set("country", next.country);
  if (next.device) params.set("device", next.device);
  const fallback = defaultSort(next.by);
  if (next.sort !== fallback.sort || next.dir !== fallback.dir) {
    params.set("sort", next.sort);
    params.set("dir", next.dir);
  }
  if (next.inspect) params.set("inspect", next.inspect);
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Search Console's `dimensionFilterGroups` for the filters, `without` one of them (the country list ignores its own filter). */
export function seoFilterGroups(query: SeoQuery, without?: "country") {
  const filters: { dimension: string; operator: string; expression: string }[] = [];
  if (query.query.text) filters.push({ dimension: "query", operator: query.query.op, expression: query.query.text });
  if (query.page.text) filters.push({ dimension: "page", operator: query.page.op, expression: query.page.text });
  if (query.country && without !== "country") filters.push({ dimension: "country", operator: "equals", expression: query.country });
  if (query.device) filters.push({ dimension: "device", operator: "equals", expression: query.device });
  return filters.length ? [{ groupType: "and", filters }] : [];
}

export type SeoTotals = { clicks: number; impressions: number; ctr: number; position: number };
export type SeoRow = SeoTotals & { key: string; previousClicks: number | null };

/** The rows in the asked order; equal values keep the clicks' order, then the name's. */
export function sortSeoRows(rows: readonly SeoRow[], sort: SeoSort, dir: SeoDirection): SeoRow[] {
  const value = (row: SeoRow): number | string => {
    if (sort === "key") return row.key;
    if (sort === "change") return row.clicks - (row.previousClicks ?? 0);
    // A row without impressions has no position: last whichever way.
    if (sort === "position") return row.impressions > 0 ? row.position : dir === "asc" ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
    return row[sort];
  };
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    const order = typeof left === "string" ? left.localeCompare(String(right)) : left - (right as number);
    return order !== 0 ? sign * order : b.clicks - a.clicks || a.key.localeCompare(b.key);
  });
}
