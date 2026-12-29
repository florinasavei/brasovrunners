import { describe, expect, it } from "vitest";
import type { VisitsReport } from "@/modules/site-visits/domain/report";
import { closuresWithin, type NamedPage, siteStatistics, STATISTICS_DAYS, STATISTICS_LEAST, STATISTICS_ROWS } from "@/modules/site-visits/domain/statistics";
import { parseStatisticsPageStatus } from "@/modules/site-visits/statistics-settings";

/** §1134 — «Statistici»: what the public page says out of the backoffice's report, and what it leaves out. */
const REPORT: VisitsReport = {
  since: "2026-11-01",
  readOn: "2026-12-22",
  from: "2026-12-16",
  to: "2026-12-22",
  beforeFrom: "2026-12-09",
  now: { views: 4, visits: 3 },
  today: { views: 41, visits: 17 },
  yesterday: { views: 90, visits: 31 },
  period: { views: 640, visits: 200 },
  before: { views: 800, visits: 100 },
  days: [
    { key: "2026-12-10", views: 12, visits: 5 },
    { key: "2026-12-18", views: 60, visits: 22 },
  ],
  sources: [],
  pages: [],
  places: null,
};

const NAMES: Record<string, NamedPage> = {
  "/ro/evenimente": { title: "Alergări", href: "/ro/evenimente" },
  "/en/events": { title: "Alergări", href: "/ro/evenimente" },
  "/ro/evenimente/marti-3-nov": { title: "Alergare de marți", href: "/ro/evenimente/marti-3-nov" },
  "/ro/evenimente/marti-10-nov": { title: "Alergare de marți", href: "/ro/evenimente/marti-10-nov" },
  "/ro/contact": { title: "Contact", href: "/ro/contact" },
};
const nameOf = (address: string) => NAMES[address] ?? null;
const said = (change: Partial<VisitsReport>) => siteStatistics({ ...REPORT, ...change }, nameOf)!;

describe("§1134 what «Statistici» says of the visits", () => {
  it("is nothing while no page was ever counted", () => {
    expect(siteStatistics({ ...REPORT, since: null }, nameOf)).toBeNull();
  });

  it("gives the period's totals from its first day, today's part of them included", () => {
    expect(said({})).toMatchObject({ from: "2026-12-16", visits: 200, views: 640 });
  });

  it("begins with the first day counted while the counting is younger than the period", () => {
    expect(said({ since: "2026-12-20" }).from).toBe("2026-12-20");
    expect(said({ since: "2026-12-16" }).from).toBe("2026-12-16");
  });

  it("draws the days that are over and nothing before the counting: the day it began was counted in part", () => {
    expect(said({}).days.map((point) => [point.from, point.visits, point.views])).toEqual([
      ["2026-12-16", 0, 0],
      ["2026-12-17", 0, 0],
      ["2026-12-18", 22, 60],
      ["2026-12-19", 0, 0],
      ["2026-12-20", 0, 0],
      ["2026-12-21", 0, 0],
    ]);
    expect(said({ since: "2026-12-19" }).days.map((point) => point.from)).toEqual(["2026-12-20", "2026-12-21"]);
    // On the day the counting begins, and on the next, there is no day to draw yet.
    expect(said({ since: "2026-12-21" }).days).toEqual([]);
    expect(said({ since: "2026-12-22" }).days).toEqual([]);
  });

  it("calls each page by the site's own name, both languages and every date of a run together, the most opened address kept", () => {
    const pages = [
      { page: "/ro/evenimente/marti-10-nov", views: 30, visits: 9 },
      { page: "/en/events", views: 20, visits: 9 },
      { page: "/ro/evenimente", views: 15, visits: 9 },
      { page: "/ro/evenimente/marti-3-nov", views: 6, visits: 9 },
      { page: "/ro/contact", views: 5, visits: 9 },
    ];
    expect(said({ pages }).pages).toEqual([
      { title: "Alergare de marți", href: "/ro/evenimente/marti-10-nov", views: 36 },
      { title: "Alergări", href: "/ro/evenimente", views: 35 },
      { title: "Contact", href: "/ro/contact", views: 5 },
    ]);
  });

  it("never says an address it has no name for: anybody may send one", () => {
    const pages = [
      { page: "/ro/evenimente/cumpara-ceva-aici", views: 9_999, visits: 0 },
      { page: "/ro/contact", views: 5, visits: 1 },
    ];
    const figures = said({ pages });
    expect(figures.pages).toEqual([{ title: "Contact", href: "/ro/contact", views: 5 }]);
    expect(JSON.stringify(figures)).not.toContain("cumpara");
  });

  it("puts every site with no name of its own in one row, and says none of their names", () => {
    const sources: VisitsReport["sources"] = [
      { source: "google", site: "", visits: 150, before: 60 },
      { source: "site", site: "alergotura.ro", visits: 50, before: 0 },
      { source: "site", site: "buy-this.example", visits: 40, before: 0 },
      { source: "direct", site: "", visits: 60, before: 0 },
      { source: "facebook", site: "", visits: 0, before: 40 },
    ];
    const figures = said({ sources });
    expect(figures.sources).toEqual([
      { source: "google", visits: 150 },
      { source: "site", visits: 90 },
      { source: "direct", visits: 60 },
    ]);
    expect(JSON.stringify(figures)).not.toMatch(/alergotura|buy-this/);
  });

  it("lists no page and no source a handful of readers would know themselves in: a row has at least five", () => {
    expect(STATISTICS_LEAST).toBe(5);
    const pages = [
      { page: "/ro/evenimente", views: 3, visits: 1 },
      { page: "/en/events", views: 2, visits: 1 },
      { page: "/ro/contact", views: 4, visits: 1 },
    ];
    // Counted together first: the two languages of one page make five.
    expect(said({ pages }).pages).toEqual([{ title: "Alergări", href: "/ro/evenimente", views: 5 }]);
    const sources: VisitsReport["sources"] = [
      { source: "site", site: "alergotura.ro", visits: 4, before: 0 },
      { source: "site", site: "alt.example", visits: 1, before: 0 },
      { source: "youtube", site: "", visits: 4, before: 90 },
    ];
    expect(said({ sources }).sources).toEqual([{ source: "site", visits: 5 }]);
  });

  it("stops each list at its rows, and looks back four weeks", () => {
    const many = Array.from({ length: 25 }, (_, at) => ({ page: `/ro/pagini/p${at}`, views: 25 - at, visits: 0 }));
    const figures = siteStatistics({ ...REPORT, pages: many }, (address) => ({ title: address, href: address }))!;
    expect(figures.pages).toHaveLength(STATISTICS_ROWS);
    expect(figures.pages[0]).toEqual({ title: "/ro/pagini/p0", href: "/ro/pagini/p0", views: 25 });
    expect(STATISTICS_DAYS).toBe(28);
  });

  it("carries no figure of the report it does not show: neither «now» nor the period before", () => {
    expect(Object.keys(said({})).sort()).toEqual(["days", "from", "pages", "sources", "views", "visits"]);
  });
});

describe("§1134 the long interruptions of the page's days", () => {
  const stretch = (startedAt: string, endedAt: string | null) => ({ startedAt: new Date(startedAt), endedAt: endedAt ? new Date(endedAt) : null });

  it("counts those that ended on its first day or after, newest first, and none before", () => {
    const early = stretch("2026-11-06T12:00:00Z", "2026-11-06T17:00:00Z");
    const across = stretch("2026-11-24T20:00:00Z", "2026-11-25T01:00:00Z");
    const late = stretch("2026-12-02T09:00:00Z", "2026-12-02T10:00:00Z");
    expect(closuresWithin([early, across, late], "2026-11-25")).toEqual({ count: 2, last: late });
    expect(closuresWithin([early], "2026-11-25")).toEqual({ count: 0, last: null });
    expect(closuresWithin([], "2026-11-25")).toEqual({ count: 0, last: null });
  });

  it("reads the day in the club's time, not the world's", () => {
    // 22:30 UTC on the 24th is half past midnight on the 25th in Brașov.
    expect(closuresWithin([stretch("2026-11-24T21:00:00Z", "2026-11-24T22:30:00Z")], "2026-11-25").count).toBe(1);
    expect(closuresWithin([stretch("2026-11-24T20:00:00Z", "2026-11-24T21:30:00Z")], "2026-11-25").count).toBe(0);
  });

  it("counts one that is not over yet", () => {
    const open = stretch("2026-11-01T09:00:00Z", null);
    expect(closuresWithin([open], "2026-11-25")).toEqual({ count: 1, last: open });
  });
});

describe("§1134 «Statistici»'s one setting", () => {
  it("is a draft with no row and with one it cannot read: figures nobody chose to show are not shown", () => {
    for (const value of [undefined, null, "PUBLISHED", {}, { status: "yes" }, { status: "DRAFT" }]) expect(parseStatisticsPageStatus(value)).toBe("DRAFT");
    expect(parseStatisticsPageStatus({ status: "PUBLISHED" })).toBe("PUBLISHED");
  });
});
