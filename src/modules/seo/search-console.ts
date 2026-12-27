import { unstable_cache } from "next/cache";
import type { Env } from "@/shared/config/env";
import { type SeoIdea, type SeoIdeaRow, seoIdeas } from "./ideas";
import { googleToday, parseSeoQuery, reachesFreshDays, type SeoQuery, type SeoRow, type SeoTotals, seoFilterGroups, sortSeoRows } from "./query";

/**
 * «SEO» (`/admin/seo`): what Google Search Console knows of the club's site, read as the club's Google account, read-only
 * (`webmasters.readonly`; the owner, 2026-12-11: «I wanna see page vizits and searches inside the <domain> backoffice», then
 * «I need more details on the SEO dashboard, so I can query»).
 *
 * The property is not configured: it is the one of the account's own sites that holds `APP_BASE_URL`'s host — the domain
 * property (`sc-domain:`) of the host or of a domain it is a subdomain of, else a URL-prefix property of the base — so QA,
 * on a subdomain, reads the club's domain and no hostname is written here (BR-REQ-101-02).
 *
 * Four readers, each kept by `unstable_cache` so the page costs Google a handful of requests per question and the club's
 * database nothing: the view (a question from `query.ts`: totals, the breakdown's rows, the countries), six hours; one
 * address's place in Google's index (URL Inspection), an hour; the sitemaps Google was given and the ideas (`ideas.ts`), six
 * hours. A view that reaches into the days Google has not settled asks for their figures so far, kept an hour (§1143). None throws: a
 * missing variable, an account that does not see the site or a refusal is an answer with its reason.
 */

/** How long a view and the sitemaps are kept: Search Console's figures change about once a day. */
export const SEO_CACHE_SECONDS = 6 * 60 * 60;
/** How long a view with days still being counted is kept: Google adds to them through the day. */
export const SEO_FRESH_CACHE_SECONDS = 60 * 60;
/** How long one address's index check is kept: Google's quota is 2 000 a day per property. */
export const SEO_INSPECT_CACHE_SECONDS = 60 * 60;
/** The most rows a breakdown asks for; the page shows the first `SEO_SHOWN_ROWS`, the CSV all of them. */
export const SEO_ROW_LIMIT = 1000;
export const SEO_SHOWN_ROWS = 250;

export type SeoView = {
  property: string;
  current: SeoTotals;
  previous: SeoTotals;
  /** The breakdown, in the asked order; a key that had clicks in the period before and none now is a row with zeros. */
  rows: SeoRow[];
  /** The countries the period's data has under the other filters, most clicks first: the country filter's choices. */
  countries: string[];
  /** Both periods by the day, under the same filters, keyed `YYYY-MM-DD`: the line «Evoluția» draws (`trend.ts`). */
  trend: SeoRow[];
  /** The first day Google is still counting, `YYYY-MM-DD`, or null when every day asked for is whole. */
  incompleteFrom: string | null;
};

export type SeoInspection = {
  verdict: string;
  coverageState: string;
  indexingState: string;
  robotsTxtState: string;
  pageFetchState: string;
  crawledAs: string;
  lastCrawlTime: string;
  googleCanonical: string;
  userCanonical: string;
  sitemaps: string[];
  referringUrls: string[];
  richResults: { verdict: string; items: string[] } | null;
  /** Search Console's own page for the address. */
  link: string;
};

export type SeoSitemap = {
  path: string;
  lastSubmitted: string;
  lastDownloaded: string;
  isPending: boolean;
  errors: number;
  warnings: number;
  submitted: number;
};

export type SeoAnswer<T> = { ok: true; value: T } | { ok: false; reason: "unconfigured" | "no-property" | "outside" | string };

type Credentials = Pick<Env, "APP_BASE_URL" | "GSC_OAUTH_CLIENT_ID" | "GSC_OAUTH_CLIENT_SECRET" | "GSC_OAUTH_REFRESH_TOKEN">;
type ApiRow = { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number };

class SeoNotRead extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

const API = "https://www.googleapis.com/webmasters/v3";
const INSPECT = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";
const EMPTY: SeoTotals = { clicks: 0, impressions: 0, ctr: 0, position: 0 };

/** The account's property that holds `baseUrl`, or null: the host's domain property first, then a URL prefix. */
export function pickProperty(sites: readonly string[], baseUrl: string): string | null {
  const base = new URL(baseUrl);
  const host = base.hostname.replace(/^www\./, "");
  const domain = sites
    .filter((site) => site.startsWith("sc-domain:"))
    .map((site) => ({ site, name: site.slice("sc-domain:".length) }))
    .filter(({ name }) => host === name || host.endsWith(`.${name}`))
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (domain) return domain.site;
  const prefix = `${base.origin}/`;
  return sites.find((site) => site === prefix) ?? null;
}

/** Whether `url` belongs to `property`: Google refuses to inspect an address outside it. */
export function underProperty(url: string, property: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  if (!property.startsWith("sc-domain:")) return url.startsWith(property);
  const name = property.slice("sc-domain:".length);
  return parsed.hostname === name || parsed.hostname.endsWith(`.${name}`);
}

function row(raw: ApiRow): SeoRow {
  return {
    key: raw.keys?.[0] ?? "",
    clicks: raw.clicks ?? 0,
    impressions: raw.impressions ?? 0,
    ctr: raw.ctr ?? 0,
    position: raw.position ?? 0,
    previousClicks: null,
  };
}

async function refusal(answer: Response): Promise<SeoNotRead> {
  const body = (await answer.json().catch(() => ({}))) as { error?: { message?: string } };
  return new SeoNotRead(`Search Console answered ${answer.status}${body.error?.message ? `: ${body.error.message}` : ""}`);
}

/** A token for the club's account and the property that holds the site. */
async function connect(env: Credentials, fetchImpl: typeof fetch) {
  const answer = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GSC_OAUTH_CLIENT_ID ?? "",
      client_secret: env.GSC_OAUTH_CLIENT_SECRET ?? "",
      refresh_token: env.GSC_OAUTH_REFRESH_TOKEN ?? "",
      grant_type: "refresh_token",
    }),
  });
  const body = (await answer.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!answer.ok || !body.access_token) throw new SeoNotRead(`Google refused the token (${body.error ?? answer.status})`);
  const headers = { authorization: `Bearer ${body.access_token}`, "content-type": "application/json" };
  const sitesAnswer = await fetchImpl(`${API}/sites`, { headers });
  if (!sitesAnswer.ok) throw await refusal(sitesAnswer);
  const sites = ((await sitesAnswer.json()) as { siteEntry?: { siteUrl: string }[] }).siteEntry?.map((s) => s.siteUrl) ?? [];
  const property = pickProperty(sites, env.APP_BASE_URL);
  if (!property) throw new SeoNotRead("no-property");
  return { headers, property };
}

async function loadView(env: Credentials, query: SeoQuery, fetchImpl: typeof fetch, now: Date): Promise<SeoView> {
  const { headers, property } = await connect(env, fetchImpl);
  const fresh = reachesFreshDays(query, now);
  // Google says from which day its figures are partial on the question asked by the day.
  let incompleteFrom: string | null = null;
  const ask = async (startDate: string, endDate: string, dimensions: string[], rowLimit: number, groups = seoFilterGroups(query)) => {
    const answer = await fetchImpl(`${API}/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
      method: "POST",
      headers,
      body: JSON.stringify({ startDate, endDate, dimensions, rowLimit, dimensionFilterGroups: groups, ...(fresh && { dataState: "all" }) }),
    });
    if (!answer.ok) throw await refusal(answer);
    const body = (await answer.json()) as { rows?: ApiRow[]; metadata?: { first_incomplete_date?: string; firstIncompleteDate?: string } };
    incompleteFrom ??= body.metadata?.first_incomplete_date ?? body.metadata?.firstIncompleteDate ?? null;
    return (body.rows ?? []).map(row);
  };

  const compared = query.by !== "date";
  const [current, previous, rows, previousRows, countries, trend] = await Promise.all([
    ask(query.from, query.to, [], 1),
    ask(query.previousFrom, query.previousTo, [], 1),
    ask(query.from, query.to, [query.by], SEO_ROW_LIMIT),
    compared ? ask(query.previousFrom, query.previousTo, [query.by], SEO_ROW_LIMIT) : Promise.resolve([]),
    ask(query.from, query.to, ["country"], 250, seoFilterGroups(query, "country")),
    // A day a row: two periods of at most sixteen months each are under a thousand.
    ask(query.previousFrom, query.to, ["date"], 1000),
  ]);

  let merged = rows;
  if (compared) {
    const before = new Map(previousRows.map((r) => [r.key, r.clicks]));
    const seen = new Set(rows.map((r) => r.key));
    merged = [
      ...rows.map((r) => ({ ...r, previousClicks: before.get(r.key) ?? 0 })),
      // Lost entirely: clicks before, not one impression now.
      ...previousRows.filter((r) => r.clicks > 0 && !seen.has(r.key)).map((r) => ({ ...EMPTY, key: r.key, previousClicks: r.clicks })),
    ];
  }
  return {
    property,
    current: current[0] ?? EMPTY,
    previous: previous[0] ?? EMPTY,
    rows: sortSeoRows(merged, query.sort, query.dir),
    countries: countries.map((c) => c.key),
    trend,
    // Google's current day is partial whether or not the answer says so.
    incompleteFrom: incompleteFrom ?? (query.to >= googleToday(now) ? googleToday(now) : null),
  };
}

async function loadInspection(env: Credentials, url: string, language: string, fetchImpl: typeof fetch): Promise<SeoInspection> {
  const { headers, property } = await connect(env, fetchImpl);
  if (!underProperty(url, property)) throw new SeoNotRead("outside");
  const answer = await fetchImpl(INSPECT, { method: "POST", headers, body: JSON.stringify({ inspectionUrl: url, siteUrl: property, languageCode: language }) });
  if (!answer.ok) throw await refusal(answer);
  const body = (await answer.json().catch(() => ({}))) as {
    inspectionResult?: {
      inspectionResultLink?: string;
      indexStatusResult?: Record<string, unknown>;
      richResultsResult?: { verdict?: string; detectedItems?: { richResultType?: string }[] };
    };
  };
  const result = body.inspectionResult ?? {};
  const index = result.indexStatusResult ?? {};
  const text = (name: string) => (typeof index[name] === "string" ? (index[name] as string) : "");
  const list = (name: string) => (Array.isArray(index[name]) ? (index[name] as unknown[]).filter((item): item is string => typeof item === "string") : []);
  const rich = result.richResultsResult;
  return {
    verdict: text("verdict"),
    coverageState: text("coverageState"),
    indexingState: text("indexingState"),
    robotsTxtState: text("robotsTxtState"),
    pageFetchState: text("pageFetchState"),
    crawledAs: text("crawledAs"),
    lastCrawlTime: text("lastCrawlTime"),
    googleCanonical: text("googleCanonical"),
    userCanonical: text("userCanonical"),
    sitemaps: list("sitemap"),
    referringUrls: list("referringUrls"),
    richResults: rich ? { verdict: rich.verdict ?? "", items: (rich.detectedItems ?? []).map((item) => item.richResultType ?? "").filter(Boolean) } : null,
    link: result.inspectionResultLink ?? "",
  };
}

async function loadSitemaps(env: Credentials, fetchImpl: typeof fetch): Promise<SeoSitemap[]> {
  const { headers, property } = await connect(env, fetchImpl);
  const answer = await fetchImpl(`${API}/sites/${encodeURIComponent(property)}/sitemaps`, { headers });
  if (!answer.ok) throw await refusal(answer);
  const body = (await answer.json()) as {
    sitemap?: { path?: string; lastSubmitted?: string; lastDownloaded?: string; isPending?: boolean; errors?: string; warnings?: string; contents?: { submitted?: string }[] }[];
  };
  return (body.sitemap ?? []).map((s) => ({
    path: s.path ?? "",
    lastSubmitted: s.lastSubmitted ?? "",
    lastDownloaded: s.lastDownloaded ?? "",
    isPending: s.isPending ?? false,
    errors: Number(s.errors ?? 0),
    warnings: Number(s.warnings ?? 0),
    submitted: (s.contents ?? []).reduce((sum, c) => sum + Number(c.submitted ?? 0), 0),
  }));
}

/** One reader's answer, kept `seconds` per key; outside a request (no data cache) it asks once, directly. Never throws. */
async function kept<T>(env: Credentials, key: string[], seconds: number, load: () => Promise<T>): Promise<SeoAnswer<T>> {
  if (!env.GSC_OAUTH_CLIENT_ID || !env.GSC_OAUTH_CLIENT_SECRET || !env.GSC_OAUTH_REFRESH_TOKEN) return { ok: false, reason: "unconfigured" };
  try {
    return { ok: true, value: await unstable_cache(load, [...key, env.APP_BASE_URL], { revalidate: seconds })() };
  } catch (error) {
    if (error instanceof SeoNotRead) return { ok: false, reason: error.reason };
    try {
      return { ok: true, value: await load() };
    } catch (again) {
      return { ok: false, reason: again instanceof SeoNotRead ? again.reason : "unexpected answer" };
    }
  }
}

/** The view a question asks for; the address to inspect is not part of it. */
export function readSeoView(env: Credentials, query: SeoQuery, fetchImpl: typeof fetch = fetch, now: Date = new Date()): Promise<SeoAnswer<SeoView>> {
  const asked = { ...query, inspect: "" };
  const fresh = reachesFreshDays(asked, now);
  return kept(env, [fresh ? "br-seo-view-fresh" : "br-seo-view-2", JSON.stringify(asked)], fresh ? SEO_FRESH_CACHE_SECONDS : SEO_CACHE_SECONDS, () => loadView(env, asked, fetchImpl, now));
}

async function loadIdeas(env: Credentials, window: { from: string; to: string }, fetchImpl: typeof fetch): Promise<SeoIdea[]> {
  const { headers, property } = await connect(env, fetchImpl);
  const answer = await fetchImpl(`${API}/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
    method: "POST",
    headers,
    body: JSON.stringify({ startDate: window.from, endDate: window.to, dimensions: ["query", "page"], rowLimit: SEO_ROW_LIMIT }),
  });
  if (!answer.ok) throw await refusal(answer);
  const rows = ((await answer.json()) as { rows?: ApiRow[] }).rows ?? [];
  return seoIdeas(rows.map((raw): SeoIdeaRow => ({ query: raw.keys?.[0] ?? "", page: raw.keys?.[1] ?? "", clicks: raw.clicks ?? 0, impressions: raw.impressions ?? 0, ctr: raw.ctr ?? 0, position: raw.position ?? 0 })));
}

/** «Ce poți îmbunătăți» (§1143): always the last 28 settled days, whatever the page's filters — a day or two has too few searches to judge by. */
export function readSeoIdeas(env: Credentials, now: Date, fetchImpl: typeof fetch = fetch): Promise<SeoAnswer<SeoIdea[]>> {
  const { from, to } = parseSeoQuery({}, now);
  return kept(env, ["br-seo-ideas", from, to], SEO_CACHE_SECONDS, () => loadIdeas(env, { from, to }, fetchImpl));
}

/** One address's place in Google's index, its messages in `language` (BCP-47). */
export function inspectSeoUrl(env: Credentials, url: string, language: string, fetchImpl: typeof fetch = fetch): Promise<SeoAnswer<SeoInspection>> {
  return kept(env, ["br-seo-inspect", url, language], SEO_INSPECT_CACHE_SECONDS, () => loadInspection(env, url, language, fetchImpl));
}

/**
 * The address Google keeps in place of the one checked, where that is what the site asks for: the checked one only forwards
 * there, or its page names that one as its own. "" for a page Google keeps, one it does not know, and one it replaced
 * against what the page declares — that last is worth a look. Google's own words are «Pagină cu redirecționare» under
 * «Exclusă», which reads as a fault (§1126; the owner, 2026-12-22, of the site's root: "Why is my page excluded??").
 */
export function keptInstead(address: string, found: Pick<SeoInspection, "verdict" | "googleCanonical" | "userCanonical">): string {
  const kept = found.googleCanonical;
  if (found.verdict !== "NEUTRAL" || !URL.canParse(kept) || !URL.canParse(address)) return "";
  if (new URL(kept).href === new URL(address).href) return "";
  return found.userCanonical === "" || found.userCanonical === kept ? kept : "";
}

/** The sitemaps Google was given for the property. */
export function readSeoSitemaps(env: Credentials, fetchImpl: typeof fetch = fetch): Promise<SeoAnswer<SeoSitemap[]>> {
  return kept(env, ["br-seo-sitemaps"], SEO_CACHE_SECONDS, () => loadSitemaps(env, fetchImpl));
}
