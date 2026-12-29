import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ro from "../../../messages/ro.json";
import type { VisitDays, VisitsReport } from "@/modules/site-visits/domain/report";
import type { VisitsAnswer } from "@/modules/site-visits/reader";
import { phoneTables } from "../../helpers/phone-tables";

const state = vi.hoisted(() => ({ locale: "ro" as "ro" | "en", role: "ADMIN" as string, described: true, placesDescribed: true, hostToken: "host-statement" as string | null, asked: [] as { days: VisitDays; hostToken: string | null }[], answer: null as unknown }));

vi.mock("next-intl/server", async () => {
  const { intlServerMock } = await import("../../helpers/intl-server");
  return {
    ...intlServerMock,
    setRequestLocale: (locale: "ro" | "en") => {
      state.locale = locale;
    },
    getTranslations: (arg: string | { locale?: string; namespace: string }) => intlServerMock.getTranslations(typeof arg === "string" ? { locale: state.locale, namespace: arg } : arg),
    getFormatter: async () => (await import("next-intl")).createFormatter({ locale: state.locale, timeZone: "Europe/Bucharest" }),
  };
});
vi.mock("@/i18n/navigation", () => ({ getPathname: ({ locale, href }: { locale: string; href: string }) => `/${locale}${href}` }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(state.hostToken ? { "x-vercel-oidc-token": state.hostToken } : {}) }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/ro/admin/seo/visits",
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/staff-identity/session", () => ({ requireStaff: async () => ({ id: "staff-1", role: state.role }) }));
vi.mock("@/modules/legal-documents/repository", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/legal-documents/repository")>()),
  noticeDescribesSiteVisits: async () => state.described,
  noticeDescribesVisitPlaces: async () => state.placesDescribed,
}));
vi.mock("@/modules/site-visits/reader", () => ({
  readVisitsKept: async (_env: unknown, days: VisitDays, hostToken: string | null) => {
    state.asked.push({ days, hostToken });
    return state.answer;
  },
}));

const { default: VisitsPage } = await import("@/app/[locale]/admin/seo/visits/page");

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
  sources: [
    { source: "google", site: "", visits: 150, before: 60 },
    { source: "site", site: "alergotura.ro", visits: 50, before: 0 },
    { source: "facebook", site: "", visits: 0, before: 40 },
  ],
  pages: [
    { page: "/ro/evenimente", views: 400, visits: 120 },
    { page: "/en", views: 20, visits: 3 },
  ],
  places: {
    since: "2026-11-05",
    compared: true,
    countries: [
      { country: "Romania", visits: 150, before: 80 },
      { country: "Germany", visits: 10, before: 0 },
      { country: "Hungary", visits: 0, before: 5 },
    ],
    counties: [
      { county: "Brasov", visits: 138 },
      { county: "Constanta", visits: 9 },
    ],
    towns: [
      { town: "Brasov", county: "Brasov", country: "Romania", visits: 120, before: 60 },
      { town: "Fagaras", county: "Brasov", country: "Romania", visits: 30, before: 20 },
      { town: "", county: "Bayern", country: "Germany", visits: 10, before: 0 },
      { town: "Budapest", county: "Budapest", country: "Hungary", visits: 0, before: 5 },
    ],
  },
};
const read = (change: Partial<VisitsReport> = {}): VisitsAnswer => ({ ok: true, value: { ...REPORT, ...change } });

async function drawn(search: { period?: string } = {}): Promise<string> {
  return renderToStaticMarkup(await VisitsPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve(search) }));
}
async function html(search: { period?: string } = {}): Promise<string> {
  return (await drawn(search)).replace(/<style\b[\s\S]*?<\/style>/g, "");
}
const words = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&nbsp;| /g, " ").replace(/\s+/g, " ");

beforeEach(() => {
  Object.assign(state, { role: "ADMIN", described: true, placesDescribed: true, hostToken: "host-statement", asked: [], answer: read() });
});

describe("BR-REQ-060-01 §1126 «Vizitatori»: how many visits, where from, to which pages", () => {
  it("is the Organizer's and the Administrators' and a 404 for every other role, with nothing asked of Azure", async () => {
    for (const role of ["MEMBER", "CONTRIBUTOR", "COPYWRITER", "DEV"]) {
      state.role = role;
      await expect(html(), role).rejects.toThrow("NOT_FOUND");
    }
    expect(state.asked).toEqual([]);
    for (const role of ["MODERATOR", "ADMIN", "SUPERADMIN"]) {
      state.role = role;
      expect(await html(), role).toContain(ro.Admin.visits.title);
    }
  });

  it("is «SEO»'s second tab and asks for the chosen period with the host's own statement", async () => {
    const page = await html({ period: "28d" });
    expect(state.asked).toEqual([{ days: 28, hostToken: "host-statement" }]);
    expect(page).toMatch(/<a[^>]*href="\/ro\/admin\/seo"/);
    expect(page).toMatch(/<a[^>]*href="\/ro\/admin\/seo\/visits"[^>]*aria-current="page"/);
    expect(page).toContain("/ro/admin/seo/visits?period=90d");
  });

  it("says what is happening now, today and yesterday, each figure under its name", async () => {
    const page = await html();
    const row = (id: string) => words(page.slice(page.indexOf(`data-testid="visits-${id}"`)).split("</tr>")[0].replace(/^[^>]*>/, "")).trim();
    expect(row("last30")).toBe("Ultima jumătate de oră 3 4");
    expect(row("today")).toBe("Azi, până acum 17 41");
    expect(row("yesterday")).toBe("Ieri, toată ziua 31 90");
  });

  it("says nothing of a day it did not count whole, and dates the period from the first day it counted", async () => {
    const yesterday = (page: string) => words(page.slice(page.indexOf('data-testid="visits-yesterday"')).split("</tr>")[0].replace(/^[^>]*>/, "")).trim();
    const heading = (page: string) => words(page.slice(page.indexOf('data-testid="visits-totals"')).split("</thead>")[0]);
    for (const since of ["2026-12-22", "2026-12-21"]) {
      state.answer = read({ since, before: null });
      const page = await html();
      expect(yesterday(page), since).toBe("Ieri, toată ziua – –");
      expect(heading(page), since).not.toContain("16 dec. 2026");
      expect(heading(page), since).toContain(since === "2026-12-22" ? "22 dec. 2026" : "21 dec. 2026 – mar., 22 dec. 2026");
    }
    state.answer = read({ since: "2026-12-20", before: null });
    expect(yesterday(await html())).toBe("Ieri, toată ziua 31 90");
    state.answer = read();
    expect(heading(await html())).toContain("16 dec. 2026 – mar., 22 dec. 2026");
  });

  it("§1152 offers yesterday right after today: asked for alone, dated as one day against the day before it", async () => {
    state.answer = read({ from: "2026-12-21", to: "2026-12-21", beforeFrom: "2026-12-20" });
    const page = await html({ period: "yesterday" });
    expect(state.asked).toEqual([{ days: "yesterday", hostToken: "host-statement" }]);
    const chips = page.slice(page.indexOf('data-testid="visits-periods"')).split("</a>").slice(0, 5);
    expect(chips.map((chip) => words(chip.replace(/^[^>]*>/, "")).trim())).toEqual(["Azi", "Ieri", "7 zile", "28 de zile", "90 de zile"]);
    expect(chips.filter((chip) => chip.includes('aria-current="page"'))).toEqual([expect.stringContaining("?period=yesterday")]);

    const heading = (drawnPage: string) => words(drawnPage.slice(drawnPage.indexOf('data-testid="visits-totals"')).split("</thead>")[0]);
    expect(heading(page)).toMatch(/Perioada aleasă Lun\., 21 dec\. 2026 Perioada dinainte Dum\., 20 dec\. 2026 Schimbare/);
    // «Acum» above the choice says its own three moments whatever is chosen.
    expect(words(page.slice(page.indexOf('data-testid="visits-yesterday"')).split("</tr>")[0])).toContain("Ieri, toată ziua 31 90");
    // Counted from today on: yesterday had nothing, and its one day is still named as itself.
    state.answer = read({ since: "2026-12-22", from: "2026-12-21", to: "2026-12-21", beforeFrom: "2026-12-20", before: null });
    expect(heading(await html({ period: "yesterday" }))).toMatch(/Perioada aleasă Lun\., 21 dec\. 2026 *$/);
  });

  it("draws no line over a single day, today or yesterday", async () => {
    expect(await html()).toContain('data-testid="visits-trend"');
    for (const [period, day] of [["today", "2026-12-22"], ["yesterday", "2026-12-21"]]) {
      state.answer = read({ from: day, to: day });
      expect(await html({ period }), period).not.toContain('data-testid="visits-trend"');
    }
  });

  it("points an arrow up for more and down for fewer, with the change and its word", async () => {
    const page = await html();
    const cell = (measure: string) => page.slice(page.indexOf(`data-testid="visits-change-${measure}"`)).split("</td>")[0];
    expect(cell("visits")).toContain('data-verdict="better"');
    expect(words(cell("visits"))).toMatch(/\+100\s?%\s+mai mult/);
    expect(cell("views")).toContain('data-verdict="worse"');
    expect(words(cell("views"))).toMatch(/[-−]20\s?%\s+mai puțin/);
    expect(page).toContain('data-testid="visits-trend-visits"');
    expect(page).toContain('data-testid="visits-trend-views"');
  });

  it("draws the line over finished days only: today is never its last point", async () => {
    const page = await html();
    const chart = page.slice(page.indexOf('data-testid="visits-trend-visits"')).split("</svg>")[0];
    expect(chart.match(/<title>/g)).toHaveLength(13);
    expect(chart).toContain("22 de vizite");
    expect(chart).not.toMatch(/22 dec/);
  });

  it("§1133 writes under the line every day it is drawn over, and none after", async () => {
    const page = await html();
    const dates = page.slice(page.indexOf('data-testid="visits-trend-visits"')).split("</svg>")[1].split("<h3")[0];
    expect(dates.match(/>[a-zâ]+\.?, \d+ dec\.</g)?.map((date) => Number(/\d+/.exec(date)))).toEqual(Array.from({ length: 13 }, (_, at) => at + 9));
    expect(dates).not.toMatch(/\b22\b/);
  });

  it("gives every day of the line its figures in a table too, newest first, in a closed fold", async () => {
    const page = await html();
    const fold = page.slice(page.indexOf('data-testid="visits-days"')).split("</details>")[0];
    expect(page).toMatch(/<details[^>]*data-testid="visits-days"/);
    expect(page).not.toMatch(/<details[^>]*data-testid="visits-days"[^>]*\sopen/);
    const rows = fold.split("<tr").filter((row) => row.includes('data-testid="visits-day-row"')).map((row) => words(row.replace(/^[^>]*>/, "")).trim());
    expect(rows).toHaveLength(13);
    expect(rows[0]).toMatch(/21 dec\. 2026 0 0$/);
    expect(rows.find((row) => /\b18 dec/.test(row))).toMatch(/2026 22 60$/);
    expect(rows.at(-1)).toMatch(/ 9 dec\. 2026 0 0$/);
  });

  it("names every source, another site by its own name and never as a link, a lost source with what it had before", async () => {
    const page = await html();
    const sources = page.slice(page.indexOf('data-testid="visits-sources"'), page.indexOf('data-testid="visits-places"'));
    expect(sources).toContain(ro.Admin.visits.sources.names.google);
    expect(sources).toContain("alergotura.ro");
    expect(sources).not.toMatch(/href="[^"]*alergotura/);
    expect(words(sources)).toMatch(/75\s?%/);
    expect(words(sources)).toMatch(/Facebook 0 0\s?% 40/);
  });

  it("lists the pages, each a link to itself", async () => {
    const page = await html();
    expect(page).toMatch(/<a[^>]*href="\/ro\/evenimente"[^>]*>\/ro\/evenimente<\/a>/);
  });

  it("compares with nothing while the days before were not all counted, and says so", async () => {
    state.answer = read({ before: null, places: null });
    const page = await html();
    expect(page).toContain(ro.Admin.visits.totals.notCompared);
    expect(page).not.toContain("data-verdict");
    // A source seen only in the days before says nothing without them.
    expect(page).not.toContain(`>${ro.Admin.visits.sources.names.facebook}<`);
    expect(await html({ period: "90d" })).toContain(ro.Admin.visits.totals.notKept);
  });

  const places = (page: string) => page.slice(page.indexOf('data-testid="visits-places"'), page.indexOf('data-testid="visits-pages"'));
  const rows = (markup: string, id: string) => markup.split("<tr").filter((row) => row.includes(`data-testid="${id}"`)).map((row) => words(row.replace(/^[^>]*>/, "").split("</tr>")[0]).trim());

  it("§1138 names the towns with their county and country, their share of the visits whose place is known, and the days before", async () => {
    const card = places(await html());
    expect(rows(card, "visits-town-row")).toEqual([
      expect.stringMatching(/^Brașov România 120 75\s?% 60 \+100\s?% mai mult$/),
      expect.stringMatching(/^Făgăraș Brașov, România 30 19\s?% 20 \+50\s?% mai mult$/),
      expect.stringMatching(new RegExp(`^${ro.Admin.visits.places.unknownTown} Bayern, Germania 10 6\\s?% 0 `)),
      expect.stringMatching(/^Budapest Ungaria 0 0\s?% 5 [-−]100\s?% mai puțin$/),
    ]);
    // How many of the period's visits those are, and since when towns are looked up at all.
    expect(words(card)).toContain("160 din 200");
    expect(words(card)).toMatch(/5 nov\. 2026/);
    expect(card).not.toContain('data-testid="visits-places-silent"');
  });

  it("§1138 has the countries under the towns, in a closed fold", async () => {
    const page = await html();
    expect(page).toMatch(/<details[^>]*data-testid="visits-countries"/);
    expect(page).not.toMatch(/<details[^>]*data-testid="visits-countries"[^>]*\sopen/);
    expect(rows(places(page), "visits-country-row").map((row) => row.split(/\s\d/)[0])).toEqual(["România", "Germania", "Ungaria"]);
  });

  const drawing = (page: string, id: string) => page.slice(page.indexOf(`data-testid="${id}"`)).split("</svg>")[0];
  const tips = (svg: string) => [...svg.matchAll(/<title>([^<]*)<\/title>/g)].map(([, tip]) => tip.replace(/ /g, " "));

  it("§1155 draws the counties the visits came from, each with its number, over the towns, and says how many are not on the map", async () => {
    const page = await html();
    const card = places(page);
    expect(card.indexOf('data-testid="visits-map-counties"')).toBeLessThan(card.indexOf('data-testid="visits-town-row"'));
    const map = drawing(card, "visits-map-counties");
    expect(tips(map)).toEqual(["Brașov: 138 de vizite", "Constanța: 9 vizite"]);
    // All a screen reader is told: what the map is of, and every place on it.
    expect(map.replace(/ /g, " ")).toContain('aria-label="România, pe județe: Brașov: 138 de vizite; Constanța: 9 vizite"');
    // The most visits in the full colour, the next ones paler; the numbers over the drawing, each in the ink its colour asks for, and the key under it.
    expect([...map.matchAll(/fill-opacity:([\d.]+)/g)].map(([, share]) => Number(share))).toEqual([1, 0.58]);
    const numbers = [...card.matchAll(/color:var\(--mui-palette-([\w-]+)\);text-shadow:0 0 1px var\(--mui-palette-([\w-]+)\)[^"]*">(\d+)</g)];
    expect(numbers.map(([, ink, around, visits]) => [visits, ink, around])).toEqual([["138", "primary-contrastText", "primary-main"], ["9", "text-primary", "background-paper"]]);
    const under = words(card.split(map)[1].split('data-testid="visits-map-rest"')[0]);
    expect(under).toMatch(/^ 138 9 Vizite: 1–2 3–7 8–19 20–51 52–138 Nicio vizită/);
    expect(words(card)).toContain("Pe hartă sunt 147 din 160.");
  });

  it("§1155 draws the countries in their own fold, and no county when nobody came from one", async () => {
    const map = drawing(places(await html()), "visits-map-countries");
    expect(tips(map)).toEqual(["România: 150 de vizite", "Germania: 10 vizite"]);
    state.answer = read({ places: { ...REPORT.places!, counties: [] } });
    const card = places(await html());
    expect(card).not.toContain("visits-map-counties");
    expect(card).not.toContain("visits-map-rest");
    expect(card).toContain("visits-map-countries");
  });

  it("§1138 compares nothing until the days before had their towns looked up, and leaves out a town only they had", async () => {
    state.answer = read({ places: { ...REPORT.places!, compared: false } });
    const card = places(await html());
    expect(card).not.toContain("data-verdict");
    expect(rows(card, "visits-town-row")).toHaveLength(3);
    expect(rows(card, "visits-country-row").at(-1)).toMatch(/^Germania 10 6\s?%$/);
  });

  it("§1138 says which approval it waits for, that the first town is on its way, or that the period has none", async () => {
    const said = async (change: Partial<VisitsReport>) => {
      state.answer = read(change);
      return places(await html());
    };
    state.placesDescribed = false;
    const waiting = await said({ places: null });
    expect(words(waiting)).toContain(ro.Admin.visits.places.silent);
    expect(waiting).toContain('href="/ro/admin/legal"');
    expect(waiting).not.toContain(ro.Admin.visits.places.soon);
    // Towns looked up under an older notice are still there to read.
    expect(rows(await said({}), "visits-town-row")).toHaveLength(4);
    state.placesDescribed = true;
    expect(await said({ places: null })).toContain(ro.Admin.visits.places.soon);
    expect(await said({ places: { since: "2026-11-05", compared: false, countries: [], counties: [], towns: [] } })).toContain(ro.Admin.visits.places.none);
  });

  it("cuts no table on a phone: past three columns a row is a block there", async () => {
    for (const [before, compared, columns] of [
      [REPORT.before, true, [3, 3, 3, 4, 5, 5, 5]],
      [REPORT.before, false, [3, 3, 3, 3, 3, 4, 5]],
      [null, false, [2, 3, 3, 3, 3, 3, 3]],
    ] as const) {
      state.answer = read({ before, places: { ...REPORT.places!, compared } });
      const tables = phoneTables(await drawn());
      expect(tables.map((table) => table.columns).sort()).toEqual(columns);
      for (const table of tables) expect({ ...table, stacked: table.columns > 3 }).toEqual(table);
    }
  });

  it("says that nothing is counted yet, and which approval starts it", async () => {
    state.described = false;
    state.answer = read({ since: null });
    const page = await html();
    expect(page).toContain('data-testid="visits-silent"');
    expect(page).toContain('href="/ro/admin/legal"');
    expect(page).not.toContain('data-testid="visits-empty"');
    state.described = true;
    expect(await html()).toContain(ro.Admin.visits.empty);
  });

  it("says why when the visits cannot be read", async () => {
    for (const [reason, said] of [
      ["unconfigured", ro.Admin.visits.unread.unconfigured],
      ["no-identity", ro.Admin.visits.unread.noIdentity],
      ["not-allowed", ro.Admin.visits.unread.notAllowed],
      ["AADSTS700213", "AADSTS700213"],
    ]) {
      state.answer = { ok: false, reason };
      const page = (await html()).replace(/&gt;/g, ">");
      expect(page, reason).toContain('data-testid="visits-unread"');
      expect(page, reason).toContain(said);
    }
  });
});
