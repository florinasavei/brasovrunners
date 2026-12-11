import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (load: () => unknown) => load }));

import { pickProperty, readSearchConsole, seoWindows } from "@/modules/seo/search-console";

const KEYS = { GSC_OAUTH_CLIENT_ID: "id", GSC_OAUTH_CLIENT_SECRET: "secret", GSC_OAUTH_REFRESH_TOKEN: "refresh" };
const NOW = new Date("2026-12-11T09:00:00Z");

/** A Google that answers the token, the account's sites, and each Search Analytics query by its dimension and window. */
function google(sites: string[], rows: (body: { startDate: string; dimensions: string[] }) => unknown[], token = true) {
  const asked: string[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    asked.push(url);
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (url.startsWith("https://oauth2.googleapis.com/token")) return token ? json(200, { access_token: "t" }) : json(400, { error: "invalid_grant" });
    if (url.endsWith("/sites")) return json(200, { siteEntry: sites.map((siteUrl) => ({ siteUrl })) });
    return json(200, { rows: rows(JSON.parse(String(init?.body))) });
  }) as typeof fetch;
  return { fetchImpl, asked };
}

describe("«SEO»: the Search Console reader", () => {
  it("reads the last 28 settled days, three days back, against the 28 before", () => {
    expect(seoWindows(NOW)).toEqual({ from: "2026-11-11", to: "2026-12-08", previousFrom: "2026-10-14", previousTo: "2026-11-10" });
  });

  it("finds the property from APP_BASE_URL: the domain of a subdomain, else the URL prefix, else none", () => {
    const sites = ["sc-domain:club.example.org", "https://other.example.net/"];
    expect(pickProperty(sites, "https://club.example.org")).toBe("sc-domain:club.example.org");
    expect(pickProperty(sites, "https://qa.club.example.org")).toBe("sc-domain:club.example.org");
    expect(pickProperty(sites, "https://other.example.net")).toBe("https://other.example.net/");
    expect(pickProperty(sites, "https://notclub.example.org")).toBeNull();
  });

  it("asks Google nothing until the three variables are set", async () => {
    const { fetchImpl, asked } = google([], () => []);
    const answer = await readSearchConsole({ APP_BASE_URL: "https://club.example.org", GSC_OAUTH_CLIENT_ID: "id" }, NOW, fetchImpl);
    expect(answer).toEqual({ ok: false, reason: "unconfigured" });
    expect(asked).toEqual([]);
  });

  it("says why when Google refuses the token or the account does not see the site", async () => {
    const refused = google(["sc-domain:club.example.org"], () => [], false);
    expect(await readSearchConsole({ APP_BASE_URL: "https://club.example.org", ...KEYS }, NOW, refused.fetchImpl)).toEqual({
      ok: false,
      reason: "Google refused the token (invalid_grant)",
    });
    const elsewhere = google(["sc-domain:other.example.net"], () => []);
    expect(await readSearchConsole({ APP_BASE_URL: "https://club.example.org", ...KEYS }, NOW, elsewhere.fetchImpl)).toEqual({ ok: false, reason: "no-property" });
  });

  it("puts each page beside its clicks before, and lists the pages that lost clicks, the biggest loss first", async () => {
    const page = (path: string) => `https://club.example.org${path}`;
    const { fetchImpl } = google(["sc-domain:club.example.org"], ({ startDate, dimensions }) => {
      const current = startDate === "2026-11-11";
      if (dimensions.length === 0) return [current ? { clicks: 30, impressions: 900, ctr: 0.033, position: 8.2 } : { clicks: 20, impressions: 700, ctr: 0.029, position: 9.1 }];
      if (dimensions[0] === "query") return [{ keys: ["alergare brasov"], clicks: 12, impressions: 300, ctr: 0.04, position: 5.5 }];
      return current
        ? [
            { keys: [page("/ro/evenimente")], clicks: 20, impressions: 500, ctr: 0.04, position: 6 },
            { keys: [page("/ro/despre")], clicks: 2, impressions: 100, ctr: 0.02, position: 12 },
          ]
        : [
            { keys: [page("/ro/evenimente")], clicks: 10, impressions: 400, ctr: 0.025, position: 7 },
            { keys: [page("/ro/despre")], clicks: 5, impressions: 150, ctr: 0.033, position: 10 },
            { keys: [page("/ro/galerie")], clicks: 9, impressions: 200, ctr: 0.045, position: 4 },
          ];
    });
    const answer = await readSearchConsole({ APP_BASE_URL: "https://club.example.org", ...KEYS }, NOW, fetchImpl);
    if (!answer.ok) throw new Error(answer.reason);
    const { report } = answer;
    expect(report.property).toBe("sc-domain:club.example.org");
    expect(report.current.clicks).toBe(30);
    expect(report.previous.clicks).toBe(20);
    expect(report.queries.map((row) => row.key)).toEqual(["alergare brasov"]);
    expect(report.pages.map((row) => [row.key, row.clicks, row.previousClicks])).toEqual([
      [page("/ro/evenimente"), 20, 10],
      [page("/ro/despre"), 2, 5],
    ]);
    expect(report.dropped.map((row) => [row.key, row.previousClicks, row.clicks])).toEqual([
      [page("/ro/galerie"), 9, 0],
      [page("/ro/despre"), 5, 2],
    ]);
  });
});
