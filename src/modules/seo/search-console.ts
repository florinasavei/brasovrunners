import { unstable_cache } from "next/cache";
import type { Env } from "@/shared/config/env";

/**
 * «SEO» (`/admin/seo`): what Google Search Console knows of the club's site — the searches it was shown for, the clicks,
 * the position, the pages — read as the club's Google account, read-only (the owner, 2026-12-11: «I wanna see page vizits
 * and searches inside the <domain> backoffice»).
 *
 * The property is not configured: it is the one of the account's own sites that holds `APP_BASE_URL`'s host — the domain
 * property (`sc-domain:`) of the host or of a domain it is a subdomain of, else a URL-prefix property of the base — so QA,
 * on a subdomain, reads the club's domain and no hostname is written here (BR-REQ-101-02).
 *
 * Search Console's figures settle about three days late, so the window ends three days ago: the last 28 days of settled
 * data, against the 28 before them. Read at most every six hours per window (`unstable_cache`): the page costs Google a
 * handful of requests a day and the club's database nothing.
 */

export const SEO_WINDOW_DAYS = 28;
/** Days Search Console takes to settle a day's figures; the window ends this many days before today (UTC). */
export const SEO_SETTLE_DAYS = 3;
/** How long one window's answer is kept: Search Console's figures change about once a day. */
export const SEO_CACHE_SECONDS = 6 * 60 * 60;
/** How many searches and pages the page lists. */
export const SEO_TOP_ROWS = 25;

export type SeoTotals = { clicks: number; impressions: number; ctr: number; position: number };
export type SeoRow = SeoTotals & { key: string };
export type SeoPageRow = SeoRow & { previousClicks: number };

export type SeoReport = {
  property: string;
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  current: SeoTotals;
  previous: SeoTotals;
  queries: SeoRow[];
  pages: SeoPageRow[];
  /** Pages that had clicks in the 28 days before and fewer now, the biggest loss first. */
  dropped: SeoPageRow[];
};

export type SeoAnswer = { ok: true; report: SeoReport } | { ok: false; reason: "unconfigured" | "no-property" | string };

type Credentials = Pick<Env, "APP_BASE_URL" | "GSC_OAUTH_CLIENT_ID" | "GSC_OAUTH_CLIENT_SECRET" | "GSC_OAUTH_REFRESH_TOKEN">;
type ApiRow = { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number };

class SeoNotRead extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

const API = "https://www.googleapis.com/webmasters/v3";
const EMPTY: SeoTotals = { clicks: 0, impressions: 0, ctr: 0, position: 0 };

/** `YYYY-MM-DD`, `days` before `now`'s UTC day. */
export function dayBefore(now: Date, days: number): string {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days));
  return day.toISOString().slice(0, 10);
}

/** The settled window and the one before it. */
export function seoWindows(now: Date) {
  const end = SEO_SETTLE_DAYS;
  return {
    from: dayBefore(now, end + SEO_WINDOW_DAYS - 1),
    to: dayBefore(now, end),
    previousFrom: dayBefore(now, end + 2 * SEO_WINDOW_DAYS - 1),
    previousTo: dayBefore(now, end + SEO_WINDOW_DAYS),
  };
}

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

function row(raw: ApiRow): SeoRow {
  return {
    key: raw.keys?.[0] ?? "",
    clicks: raw.clicks ?? 0,
    impressions: raw.impressions ?? 0,
    ctr: raw.ctr ?? 0,
    position: raw.position ?? 0,
  };
}

async function accessToken(env: Credentials, fetchImpl: typeof fetch): Promise<string> {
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
  return body.access_token;
}

async function load(env: Credentials, now: Date, fetchImpl: typeof fetch): Promise<SeoReport> {
  const token = await accessToken(env, fetchImpl);
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  const sitesAnswer = await fetchImpl(`${API}/sites`, { headers });
  if (!sitesAnswer.ok) throw new SeoNotRead(`Search Console answered ${sitesAnswer.status}`);
  const sites = ((await sitesAnswer.json()) as { siteEntry?: { siteUrl: string }[] }).siteEntry?.map((s) => s.siteUrl) ?? [];
  const property = pickProperty(sites, env.APP_BASE_URL);
  if (!property) throw new SeoNotRead("no-property");

  const query = async (startDate: string, endDate: string, dimensions: string[], rowLimit: number) => {
    const answer = await fetchImpl(`${API}/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
      method: "POST",
      headers,
      body: JSON.stringify({ startDate, endDate, dimensions, rowLimit }),
    });
    if (!answer.ok) throw new SeoNotRead(`Search Console answered ${answer.status}`);
    return (((await answer.json()) as { rows?: ApiRow[] }).rows ?? []).map(row);
  };

  const w = seoWindows(now);
  const [current, previous, queries, pages, previousPages] = await Promise.all([
    query(w.from, w.to, [], 1),
    query(w.previousFrom, w.previousTo, [], 1),
    query(w.from, w.to, ["query"], SEO_TOP_ROWS),
    query(w.from, w.to, ["page"], 500),
    query(w.previousFrom, w.previousTo, ["page"], 500),
  ]);
  const before = new Map(previousPages.map((p) => [p.key, p.clicks]));
  const withBefore = pages.map((p) => ({ ...p, previousClicks: before.get(p.key) ?? 0 }));
  const currentByPage = new Map(pages.map((p) => [p.key, p]));
  const dropped = previousPages
    .map((p) => ({ ...(currentByPage.get(p.key) ?? { ...EMPTY, key: p.key }), previousClicks: p.clicks }))
    .filter((p) => p.clicks < p.previousClicks)
    .sort((a, b) => b.previousClicks - b.clicks - (a.previousClicks - a.clicks))
    .slice(0, 10);

  return {
    property,
    ...w,
    current: current[0] ?? EMPTY,
    previous: previous[0] ?? EMPTY,
    queries,
    pages: withBefore.slice(0, SEO_TOP_ROWS),
    dropped,
  };
}

/** The report for the settled window ending three days before `now`, kept six hours; never throws. */
export async function readSearchConsole(env: Credentials, now: Date, fetchImpl: typeof fetch = fetch): Promise<SeoAnswer> {
  if (!env.GSC_OAUTH_CLIENT_ID || !env.GSC_OAUTH_CLIENT_SECRET || !env.GSC_OAUTH_REFRESH_TOKEN) return { ok: false, reason: "unconfigured" };
  const reasonOf = (error: unknown) => (error instanceof SeoNotRead ? error.reason : "unexpected answer");
  try {
    const report = await unstable_cache(() => load(env, now, fetchImpl), ["br-seo-report", env.APP_BASE_URL, seoWindows(now).to], {
      revalidate: SEO_CACHE_SECONDS,
    })();
    return { ok: true, report };
  } catch (error) {
    if (error instanceof SeoNotRead) return { ok: false, reason: error.reason };
    // No data cache here (outside a request): ask once, directly.
    try {
      return { ok: true, report: await load(env, now, fetchImpl) };
    } catch (again) {
      return { ok: false, reason: reasonOf(again) };
    }
  }
}
