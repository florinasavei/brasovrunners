import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (load: () => unknown) => load }));

import { parseSeoQuery } from "@/modules/seo/query";
import { inspectSeoUrl, keptInstead, pickProperty, readSeoIdeas, readSeoSitemaps, readSeoView, underProperty } from "@/modules/seo/search-console";

const KEYS = { GSC_OAUTH_CLIENT_ID: "id", GSC_OAUTH_CLIENT_SECRET: "secret", GSC_OAUTH_REFRESH_TOKEN: "refresh" };
const ENV = { APP_BASE_URL: "https://club.example.org", ...KEYS };
const NOW = new Date("2026-12-11T09:00:00Z");
const page = (path: string) => `https://club.example.org${path}`;

type Body = { startDate: string; endDate?: string; dataState?: string; dimensions: string[]; dimensionFilterGroups?: { filters: { dimension: string; operator: string; expression: string }[] }[] };

/** A Google that answers the token, the account's sites, and each request by its address and body. */
function google(sites: string[], answer: (url: string, body: Body) => unknown, token = true) {
  const bodies: Body[] = [];
  const asked: string[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    asked.push(url);
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (url.startsWith("https://oauth2.googleapis.com/token")) return token ? json(200, { access_token: "t" }) : json(400, { error: "invalid_grant" });
    if (url.endsWith("/sites")) return json(200, { siteEntry: sites.map((siteUrl) => ({ siteUrl })) });
    const body = init?.body ? (JSON.parse(String(init.body)) as Body) : ({} as Body);
    bodies.push(body);
    return json(200, answer(url, body));
  }) as typeof fetch;
  return { fetchImpl, bodies, asked };
}

describe("«SEO»: the Search Console reader", () => {
  it("finds the property from APP_BASE_URL: the domain of a subdomain, else the URL prefix, else none", () => {
    const sites = ["sc-domain:club.example.org", "https://other.example.net/"];
    expect(pickProperty(sites, "https://club.example.org")).toBe("sc-domain:club.example.org");
    expect(pickProperty(sites, "https://qa.club.example.org")).toBe("sc-domain:club.example.org");
    expect(pickProperty(sites, "https://other.example.net")).toBe("https://other.example.net/");
    expect(pickProperty(sites, "https://notclub.example.org")).toBeNull();
  });

  it("inspects only an address under the property", () => {
    expect(underProperty(page("/ro"), "sc-domain:club.example.org")).toBe(true);
    expect(underProperty("https://qa.club.example.org/ro", "sc-domain:club.example.org")).toBe(true);
    expect(underProperty("https://evil.example.com/?club.example.org", "sc-domain:club.example.org")).toBe(false);
    expect(underProperty("javascript:alert(1)", "sc-domain:club.example.org")).toBe(false);
    expect(underProperty("https://other.example.net/a", "https://other.example.net/")).toBe(true);
  });

  it("asks Google nothing until the three variables are set", async () => {
    const { fetchImpl, asked } = google([], () => ({}));
    const query = parseSeoQuery({}, NOW);
    expect(await readSeoView({ APP_BASE_URL: ENV.APP_BASE_URL, GSC_OAUTH_CLIENT_ID: "id" }, query, fetchImpl)).toEqual({ ok: false, reason: "unconfigured" });
    expect(asked).toEqual([]);
  });

  it("says why when Google refuses the token or the account does not see the site", async () => {
    const query = parseSeoQuery({}, NOW);
    const refused = google(["sc-domain:club.example.org"], () => ({}), false);
    expect(await readSeoView(ENV, query, refused.fetchImpl)).toEqual({ ok: false, reason: "Google refused the token (invalid_grant)" });
    const elsewhere = google(["sc-domain:other.example.net"], () => ({}));
    expect(await readSeoView(ENV, query, elsewhere.fetchImpl)).toEqual({ ok: false, reason: "no-property" });
  });

  it("sends every filter, compares each row with the period before, keeps what was lost and sorts as asked", async () => {
    const query = parseSeoQuery({ by: "page", q: "cros", qop: "notContains", country: "ROU", device: "mobile", sort: "change", dir: "asc" }, NOW);
    const { fetchImpl, bodies } = google(["sc-domain:club.example.org"], (_url, { startDate, dimensions }) => {
      const current = startDate === query.from;
      if (dimensions.length === 0) return { rows: [current ? { clicks: 30, impressions: 900, ctr: 0.033, position: 8.2 } : { clicks: 20, impressions: 700, ctr: 0.029, position: 9.1 }] };
      if (dimensions[0] === "country") return { rows: [{ keys: ["rou"], clicks: 25 }, { keys: ["deu"], clicks: 2 }] };
      return {
        rows: current
          ? [
              { keys: [page("/ro/evenimente")], clicks: 20, impressions: 500, ctr: 0.04, position: 6 },
              { keys: [page("/ro/despre")], clicks: 2, impressions: 100, ctr: 0.02, position: 12 },
            ]
          : [
              { keys: [page("/ro/evenimente")], clicks: 10, impressions: 400, ctr: 0.025, position: 7 },
              { keys: [page("/ro/despre")], clicks: 5, impressions: 150, ctr: 0.033, position: 10 },
              { keys: [page("/ro/galerie")], clicks: 9, impressions: 200, ctr: 0.045, position: 4 },
            ],
      };
    });
    const answer = await readSeoView(ENV, query, fetchImpl);
    if (!answer.ok) throw new Error(answer.reason);
    const view = answer.value;
    expect(view.property).toBe("sc-domain:club.example.org");
    expect([view.current.clicks, view.previous.clicks]).toEqual([30, 20]);
    expect(view.countries).toEqual(["rou", "deu"]);
    // Biggest loss first: the gallery lost all nine, «despre» three, the events gained ten.
    expect(view.rows.map((row) => [row.key, row.clicks, row.previousClicks])).toEqual([
      [page("/ro/galerie"), 0, 9],
      [page("/ro/despre"), 2, 5],
      [page("/ro/evenimente"), 20, 10],
    ]);
    const filters = bodies.find((body) => body.dimensions[0] === "page")?.dimensionFilterGroups?.[0]?.filters;
    expect(filters).toEqual([
      { dimension: "query", operator: "notContains", expression: "cros" },
      { dimension: "country", operator: "equals", expression: "rou" },
      { dimension: "device", operator: "equals", expression: "MOBILE" },
    ]);
    // The country list ignores the country filter, so another country can be chosen.
    const countryFilters = bodies.find((body) => body.dimensions[0] === "country")?.dimensionFilterGroups?.[0]?.filters ?? [];
    expect(countryFilters.map((filter) => filter.dimension)).toEqual(["query", "device"]);
  });

  it("§1143 asks for today's figures so far and says from which day they are partial; settled days are asked for as before", async () => {
    const answered = google(["sc-domain:club.example.org"], (_url, { dimensions }) => (dimensions[0] === "date" ? { rows: [], metadata: { first_incomplete_date: "2026-12-10" } } : {}));
    const today = await readSeoView(ENV, parseSeoQuery({ from: "2026-12-11", to: "2026-12-11" }, NOW), answered.fetchImpl, NOW);
    if (!today.ok) throw new Error(today.reason);
    expect(today.value.incompleteFrom).toBe("2026-12-10");
    expect(answered.bodies.every((body) => body.dataState === "all")).toBe(true);
    // Google naming no day: its current one is partial all the same, yesterday is not.
    const silent = google(["sc-domain:club.example.org"], () => ({}));
    const partial = async (day: string) => {
      const answer = await readSeoView(ENV, parseSeoQuery({ from: day, to: day }, NOW), silent.fetchImpl, NOW);
      return answer.ok ? answer.value.incompleteFrom : answer.reason;
    };
    expect([await partial("2026-12-11"), await partial("2026-12-10")]).toEqual(["2026-12-11", null]);
    const settled = google(["sc-domain:club.example.org"], () => ({}));
    await readSeoView(ENV, parseSeoQuery({}, NOW), settled.fetchImpl, NOW);
    expect(settled.bodies.some((body) => "dataState" in body)).toBe(false);
  });

  it("§1143 reads the ideas from the last 28 settled days, each search with its page", async () => {
    const { fetchImpl, bodies } = google(["sc-domain:club.example.org"], () => ({ rows: [{ keys: ["alergare", page("/ro/evenimente")], clicks: 1, impressions: 60, ctr: 0.016, position: 12 }] }));
    const answer = await readSeoIdeas(ENV, NOW, fetchImpl);
    expect(answer).toMatchObject({ ok: true, value: [{ query: "alergare", page: page("/ro/evenimente"), kind: "near" }] });
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ startDate: "2026-11-11", endDate: "2026-12-08", dimensions: ["query", "page"] });
  });

  it("checks an address in Google's index, and refuses one outside the property without asking", async () => {
    const { fetchImpl, asked } = google(["sc-domain:club.example.org"], (url) =>
      url.includes("urlInspection")
        ? {
            inspectionResult: {
              inspectionResultLink: "https://search.google.com/search-console/inspect?x",
              indexStatusResult: { verdict: "PASS", coverageState: "Trimisă și indexată", lastCrawlTime: "2026-12-01T10:00:00Z", sitemap: [page("/sitemap.xml")], crawledAs: "MOBILE" },
              richResultsResult: { verdict: "PASS", detectedItems: [{ richResultType: "Event" }] },
            },
          }
        : {},
    );
    const answer = await inspectSeoUrl(ENV, page("/ro/evenimente"), "ro", fetchImpl);
    if (!answer.ok) throw new Error(answer.reason);
    expect(answer.value).toMatchObject({ verdict: "PASS", coverageState: "Trimisă și indexată", crawledAs: "MOBILE", sitemaps: [page("/sitemap.xml")], richResults: { verdict: "PASS", items: ["Event"] } });
    const outside = await inspectSeoUrl(ENV, "https://elsewhere.example.com/", "ro", fetchImpl);
    expect(outside).toEqual({ ok: false, reason: "outside" });
    expect(asked.filter((url) => url.includes("urlInspection"))).toHaveLength(1);
  });

  it("§1126 names the page Google keeps instead of an address that only forwards to it, and nothing else", () => {
    const listing = "https://club.example.org/ro/evenimente";
    const answered = (verdict: string, googleCanonical: string, userCanonical = "") => ({ verdict, googleCanonical, userCanonical });
    // The root forwards to the listing; a page with a query says the listing is its own address.
    expect(keptInstead("https://club.example.org/", answered("NEUTRAL", listing))).toBe(listing);
    expect(keptInstead(`${listing}?from=mail`, answered("NEUTRAL", listing, listing))).toBe(listing);
    // In Google itself; excluded for another reason; not known to Google; the same address written otherwise.
    expect(keptInstead(listing, answered("PASS", listing, listing))).toBe("");
    expect(keptInstead(listing, answered("NEUTRAL", listing, listing))).toBe("");
    expect(keptInstead(listing, answered("NEUTRAL", ""))).toBe("");
    expect(keptInstead("https://club.example.org", answered("NEUTRAL", "https://club.example.org/"))).toBe("");
    // Replaced against what the page declares: worth a look, so not called fine.
    expect(keptInstead(`${listing}/cros`, answered("NEUTRAL", listing, `${listing}/cros`))).toBe("");
  });

  it("lists the sitemaps Google was given", async () => {
    const { fetchImpl } = google(["sc-domain:club.example.org"], () => ({
      sitemap: [{ path: page("/sitemap.xml"), lastSubmitted: "2026-11-01T00:00:00Z", isPending: false, errors: "0", warnings: "1", contents: [{ submitted: "40" }, { submitted: "2" }] }],
    }));
    const answer = await readSeoSitemaps(ENV, fetchImpl);
    if (!answer.ok) throw new Error(answer.reason);
    expect(answer.value).toEqual([{ path: page("/sitemap.xml"), lastSubmitted: "2026-11-01T00:00:00Z", lastDownloaded: "", isPending: false, errors: 0, warnings: 1, submitted: 42 }]);
  });
});
