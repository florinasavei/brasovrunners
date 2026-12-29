import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import type { VisitsReport } from "@/modules/site-visits/domain/report";
import { STATISTICS_LEAST } from "@/modules/site-visits/domain/statistics";
import { withClientWords } from "../../helpers/client-words";

/**
 * BR-REQ-053-01, BR-REQ-060-01 §1134 — «Statistici»: on the site only while the notice in force names it, an Administrator published it and
 * the host can read the figures; what it says and what it never says; and its screen in the backoffice. The page, its figures and its
 * names are the real ones; the cache, the database and Azure answer from here.
 */
const state = vi.hoisted(() => ({
  locale: "ro" as "ro" | "en",
  described: true,
  status: "PUBLISHED" as "PUBLISHED" | "DRAFT",
  hosted: true,
  read: null as unknown,
  stretches: [] as unknown,
  names: null as Error | null,
  asked: 0,
  role: "ADMIN" as string,
  question: null as { title: string; body: string; confirmLabel: string; destructive?: boolean } | null,
}));

vi.mock("next-intl/server", async () => {
  const { intlServerMock } = await import("../../helpers/intl-server");
  return {
    ...intlServerMock,
    setRequestLocale: (locale: "ro" | "en") => {
      state.locale = locale;
    },
    getLocale: async () => state.locale,
    getTranslations: (arg: string | { locale?: string; namespace?: string }) => intlServerMock.getTranslations(typeof arg === "string" ? { locale: state.locale, namespace: arg } : arg),
    getFormatter: async ({ locale }: { locale: string }) => (await import("next-intl")).createFormatter({ locale, timeZone: "Europe/Bucharest" }),
  };
});
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/ro/admin/pages/statistics",
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/shared/config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/config/env")>();
  const set: Record<string, string> = {
    APP_BASE_URL: "https://club.example.org",
    APPLICATIONINSIGHTS_CONNECTION_STRING:
      "InstrumentationKey=11111111-2222-3333-4444-555555555555;IngestionEndpoint=https://region-1.in.example.test/;ApplicationId=66666666-7777-8888-9999-000000000000",
    AZURE_TENANT_ID: "aaaaaaaa-0000-0000-0000-000000000000",
    AZURE_VISITS_READER_CLIENT_ID: "bbbbbbbb-0000-0000-0000-000000000000",
  };
  return { ...actual, env: new Proxy(actual.env, { get: (target, key) => set[String(key)] ?? Reflect.get(target, key) }) };
});
vi.mock("@/modules/public-cache/reads", () => {
  const rows = (kind: "events" | "pages" | "albums") => async (locale: "ro" | "en") => {
    if (state.names) throw state.names;
    return { events: { ro: [{ id: "e1", slug: "alergare-de-marti", title: "Alergare de marți" }], en: [{ id: "e1", slug: "tuesday-run", title: "Tuesday run" }] }, pages: { ro: [], en: [] }, albums: { ro: [], en: [] } }[kind][locale];
  };
  return {
    cachedStatisticsPageStatus: async () => state.status,
    cachedSiteStatisticsDescribed: async () => state.described,
    cachedSiteVisits: async () => {
      state.asked += 1;
      return state.read;
    },
    cachedUnreachableStretches: async () => {
      if (state.stretches instanceof Error) throw state.stretches;
      return state.stretches;
    },
    cachedPublishedEventNames: rows("events"),
    cachedPublishedPages: rows("pages"),
    cachedPublishedAlbums: rows("albums"),
  };
});
vi.mock("@/modules/content/menu/on-site", () => ({
  menuSectionsOnSite: async () => ({ events: true, calendar: true, contact: true, gallery: true, team: true, faq: true, tools: true, about: true }),
  membersOnSite: async () => true,
}));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/modules/staff-identity/session", () => ({ requireStaff: async () => ({ id: "staff-1", role: state.role }) }));
vi.mock("@/modules/legal-documents/repository", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/legal-documents/repository")>()),
  noticeDescribesSiteStatistics: async () => state.described,
}));
vi.mock("@/modules/site-visits/statistics-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/site-visits/statistics-settings")>()),
  readStatisticsPageStatus: async () => state.status,
}));
vi.mock("@/app/[locale]/admin/pages/statistics/actions", () => ({ setStatisticsPagePublishedAction: async () => null }));
// The switch's form, with the question it asks first.
vi.mock("@/shared/forms/ActionForm", () => ({
  default: ({ children, confirm }: { children: ReactNode; confirm: NonNullable<typeof state.question> }) => {
    state.question = confirm;
    return createElement("form", null, children);
  },
}));
// The question's words read how emails leave, from the database.
vi.mock("@/shared/feedback/confirm-words", () => ({ confirmWords: async () => ({ cancel: "Renunță" }) }));

const { default: StatisticsPage, generateMetadata } = await import("@/app/[locale]/statistics/page");
const { default: AdminStatisticsPage } = await import("@/app/[locale]/admin/pages/statistics/page");

const REPORT: VisitsReport = {
  since: "2026-11-20",
  readOn: "2026-12-22",
  from: "2026-11-25",
  to: "2026-12-22",
  beforeFrom: "2026-10-28",
  now: { views: 4, visits: 3 },
  today: { views: 41, visits: 17 },
  yesterday: { views: 90, visits: 31 },
  period: { views: 1640, visits: 512 },
  before: null,
  days: [
    { key: "2026-11-22", views: 700, visits: 333 },
    { key: "2026-12-18", views: 60, visits: 22 },
    { key: "2026-12-21", views: 90, visits: 31 },
  ],
  sources: [
    { source: "google", site: "", visits: 300, before: 0 },
    { source: "site", site: "alergotura.ro", visits: 90, before: 0 },
    { source: "site", site: "buy-this.example", visits: 60, before: 0 },
    { source: "direct", site: "", visits: 62, before: 0 },
  ],
  pages: [
    { page: "/ro/evenimente/cumpara-ceva-aici", views: 900, visits: 0 },
    { page: "/ro/evenimente", views: 400, visits: 120 },
    { page: "/en/events", views: 40, visits: 12 },
    { page: "/ro/evenimente/alergare-de-marti", views: 120, visits: 20 },
  ],
  // «Statistici» is anybody's to read, and no visit's town is on it (§1138).
  places: { since: "2026-11-01", compared: true, countries: [{ country: "Romania", visits: 122, before: 0 }], counties: [{ county: "Brasov", visits: 122 }], towns: [{ town: "Fagaras", county: "Brasov", country: "Romania", visits: 122, before: 0 }] },
};
const AT = new Date("2026-12-22T15:05:00Z");
const read = (change: Partial<VisitsReport> = {}) => ({ report: { ...REPORT, ...change }, at: AT });
const away = () => Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });

async function drawn(node: ReactNode, locale: "ro" | "en"): Promise<string> {
  const stream = await renderToReadableStream(withClientWords(node, locale));
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<style\b[\s\S]*?<\/style>/g, "").replace(/<!--[\s\S]*?-->/g, "").replaceAll("&#x27;", "'");
}
const page = async (locale: "ro" | "en" = "ro") => drawn(await StatisticsPage({ params: Promise.resolve({ locale }) }), locale);
const screen = async (search: { saved?: string; error?: string } = {}) => drawn(await AdminStatisticsPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve(search) }), "ro");
const words = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0|\u202f/g, " ").replace(/\s+/g, " ").trim();
/** What stands between one test id and the next element that closes its block. */
const block = (markup: string, id: string, close: string) => words(markup.slice(markup.indexOf(`data-testid="${id}"`)).split(close)[0].replace(/^[^>]*>/, ""));

beforeEach(() => {
  Object.assign(state, { locale: "ro", described: true, status: "PUBLISHED", read: read(), stretches: [], names: null, asked: 0, role: "ADMIN" });
  vi.stubEnv("IDENTITY_ENDPOINT", "http://169.254.129.5:8081/msi/token");
  vi.stubEnv("IDENTITY_HEADER", "the-hosts-key");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("BR-REQ-053-01 §1134 whether «Statistici» is on the site", () => {
  it("is a 404 in both languages, with nothing asked of Azure, until the notice, the switch and the host all say yes", async () => {
    for (const refuse of [() => (state.described = false), () => (state.status = "DRAFT"), () => vi.stubEnv("IDENTITY_ENDPOINT", "")]) {
      refuse();
      for (const locale of ["ro", "en"] as const) await expect(page(locale)).rejects.toThrow("NOT_FOUND");
      Object.assign(state, { described: true, status: "PUBLISHED" });
      vi.stubEnv("IDENTITY_ENDPOINT", "http://169.254.129.5:8081/msi/token");
    }
    expect(state.asked).toBe(0);
    for (const [locale, title] of [["ro", ro.Statistics.title], ["en", en.Statistics.title]] as const) expect(await page(locale)).toMatch(new RegExp(`<h1[^>]*>${title}</h1>`));
  });

  it("tells search engines to leave it out of their results, and names its other language", async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: "en" }) });
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.alternates?.canonical).toBe("https://club.example.org/en/statistics");
    expect(metadata.alternates?.languages).toMatchObject({ ro: "https://club.example.org/ro/statistici", en: "https://club.example.org/en/statistics" });
  });
});

describe("§1134 what «Statistici» says", () => {
  it("gives the four weeks' totals under their dates and the moment they were read, never «now» or «today»", async () => {
    for (const locale of ["ro", "en"] as const) {
      const markup = await page(locale);
      expect(block(markup, "statistics-visits", "</dd>")).toBe("512");
      expect(block(markup, "statistics-views", "</dd>")).toMatch(/^1[.,]640$/);
      expect(words(markup)).not.toMatch(/\b(acum|azi|astăzi|now|today)\b/i);
    }
    const period = block(await page(), "statistics-period", "</p>");
    expect(period).toMatch(/^Perioada: mie\., 25 nov\. 2026 – mar\., 22 dec\. 2026, 17:05$/);
  });

  it("draws the days that are over, each with its figures in a closed fold, newest first, none from before the period", async () => {
    const markup = await page();
    const chart = markup.slice(markup.indexOf('data-testid="statistics-chart"')).split("</svg>")[0];
    expect(chart.match(/<title>/g)).toHaveLength(27);
    expect(chart).toContain("22 de vizite");
    expect(chart).not.toContain("333");
    expect(markup).not.toMatch(/<details[^>]*data-testid="statistics-table"[^>]*\sopen/);
    const rows = markup.split("<tr").filter((row) => row.includes('data-testid="statistics-day"')).map((row) => words(row.replace(/^[^>]*>/, "").split("</tr>")[0]));
    expect(rows).toHaveLength(27);
    expect(rows[0]).toMatch(/21 dec\. 2026 31 90$/);
    expect(rows.at(-1)).toMatch(/25 nov\. 2026 0 0$/);
    // Three columns, for which a phone has room; the day is each row's header, so its figures are read out with it.
    const cells = markup.split('data-testid="statistics-day"')[1].split("</tr>")[0];
    expect(cells.match(/<th scope="row"/g)).toHaveLength(1);
    expect(cells.match(/<td/g)).toHaveLength(2);
  });

  it("has no line until two days are over, and says so", async () => {
    for (const since of ["2026-12-20", "2026-12-21", "2026-12-22"]) {
      state.read = read({ since });
      const markup = await page();
      expect(markup, since).not.toContain('data-testid="statistics-chart"');
      expect(markup, since).toContain(ro.Statistics.days.soon);
      expect(block(markup, "statistics-visits", "</dd>"), since).toBe("512");
    }
    state.read = read({ since: "2026-12-19" });
    expect(await page()).toContain('data-testid="statistics-chart"');
  });

  it("names the pages as the site does, both languages of one together, each a link in the reader's language", async () => {
    const list = (markup: string) => markup.split('data-testid="statistics-page"').slice(1).map((row) => words(row.replace(/^[^>]*>/, "").split("</li>")[0]));
    const romanian = await page();
    expect(list(romanian)).toEqual([`${ro.Site.nav.events} 440`, "Alergare de marți 120"]);
    expect(romanian).toMatch(/<a[^>]*href="\/ro\/evenimente\/alergare-de-marti"/);
    // Said again, because Safari drops a list's role with its markers (§169).
    expect(romanian.match(/<ol[^>]*role="list"/g)).toHaveLength(2);
    const english = await page("en");
    expect(list(english)).toEqual([`${en.Site.nav.events} 440`, "Tuesday run 120"]);
    expect(english).toMatch(/<a[^>]*href="\/en\/events\/tuesday-run"/);
  });

  it("never says a stranger's words: neither a made-up address nor another site's name", async () => {
    for (const locale of ["ro", "en"] as const) {
      const markup = await page(locale);
      expect(markup).not.toMatch(/cumpara|alergotura|buy-this/);
      expect(markup).not.toMatch(/F[aă]g[aă]ra[sș]/);
      const sources = markup.split('data-testid="statistics-source"').slice(1).map((row) => words(row.replace(/^[^>]*>/, "").split("</li>")[0]));
      const catalogue = locale === "ro" ? ro : en;
      expect(sources).toEqual([`${catalogue.Admin.visits.sources.names.google} 300`, `${catalogue.Statistics.sources.other} 150`, `${catalogue.Admin.visits.sources.names.direct} 62`]);
    }
  });

  it("says how the site itself held: no long interruption, or how many stretches no check got through and the last", async () => {
    expect(block(await page(), "statistics-site", "</dd>")).toBe(`Fără întreruperi lungi ${ro.Statistics.watched}`);
    state.stretches = [
      { startedAt: new Date("2026-12-05T12:00:00Z"), endedAt: new Date("2026-12-05T17:00:00Z") },
      { startedAt: new Date("2026-11-06T12:00:00Z"), endedAt: new Date("2026-11-06T17:00:00Z") },
    ];
    expect(block(await page(), "statistics-site", "</dd>")).toBe("1 perioadă lungă fără verificări reușite Ultima: sâm., 5 dec. 2026, 14:00 – 19:00");
    state.stretches = [{ startedAt: new Date("2026-12-05T20:00:00Z"), endedAt: new Date("2026-12-06T01:00:00Z") }];
    expect(block(await page("en"), "statistics-site", "</dd>")).toBe("1 long stretch without a successful check The last one: Sat, 5 Dec 2026, 22:00 – Sun, 6 Dec 2026, 03:00");
  });

  it("keeps the figures while the database is away, without the names and the interruptions it cannot tell", async () => {
    state.names = away();
    state.stretches = away();
    const markup = await page();
    expect(block(markup, "statistics-visits", "</dd>")).toBe("512");
    expect(markup).toContain('data-testid="statistics-source"');
    for (const missing of ["statistics-page", "statistics-pages", "statistics-site"]) expect(markup, missing).not.toContain(`data-testid="${missing}"`);
  });

  it("says when the figures cannot be read and when there are none, with how they are counted all the same", async () => {
    for (const [answer, id, said] of [
      [null, "statistics-unread", ro.Statistics.unread],
      [read({ since: null }), "statistics-empty", ro.Statistics.empty],
    ] as const) {
      state.read = answer;
      const markup = await page();
      expect(block(markup, id, "</p>")).toBe(said);
      expect(markup).toContain('data-testid="statistics-how"');
      expect(markup).not.toContain('data-testid="statistics-totals"');
    }
  });

  it("says how a visit is counted and leads to the privacy notice", async () => {
    const how = (await page()).split('data-testid="statistics-how"')[1];
    expect(words(how)).toContain(ro.Statistics.how.body.replaceAll("{least}", String(STATISTICS_LEAST)));
    expect(words(how)).toContain("cel puțin 5 ori");
    expect(how).toMatch(/<a[^>]*href="\/ro\/confidentialitate"/);
  });
});

describe("BR-REQ-060-01 §1134 «Statistici» in the backoffice", () => {
  it("opens for whoever reads the club's content; the switch is drawn for the Administrators alone", async () => {
    for (const role of ["MEMBER", "CONTRIBUTOR"]) {
      state.role = role;
      await expect(screen(), role).rejects.toThrow("NOT_FOUND");
    }
    for (const [role, mayPublish] of [["COPYWRITER", false], ["MODERATOR", false], ["ADMIN", true], ["SUPERADMIN", true]] as const) {
      state.role = role;
      const markup = await screen();
      expect(markup.includes(ro.Admin.statisticsPage.unpublish), role).toBe(mayPublish);
      expect(markup.includes(ro.Admin.statisticsPage.readOnly), role).toBe(!mayPublish);
      expect(markup).toContain('data-testid="statistics-preview"');
    }
  });

  it("draws the figures only for who reads «Vizitatori» until the page is on the site: the notice says who sees them", async () => {
    for (const refuse of [{ described: false }, { status: "DRAFT" }]) {
      Object.assign(state, { described: true, status: "PUBLISHED", ...refuse });
      for (const [role, sees] of [["COPYWRITER", false], ["DEV", false], ["MODERATOR", true], ["ADMIN", true]] as const) {
        Object.assign(state, { role, asked: 0 });
        const markup = await screen();
        expect(markup.includes('data-testid="statistics-preview"'), role).toBe(sees);
        expect(state.asked, role).toBe(sees ? 1 : 0);
      }
    }
  });

  it("asks before publishing what is true then: anyone sees the figures, or nobody until the new notice, or nobody here", async () => {
    const asked = async () => {
      await screen();
      return state.question!;
    };
    Object.assign(state, { status: "DRAFT", described: true });
    expect(await asked()).toMatchObject({ title: ro.Admin.statisticsPage.publishTitle, confirmLabel: ro.Admin.statisticsPage.publish });
    expect(state.question!.body).toContain("Oricine vede cifrele la /ro/statistici și /en/statistics");
    state.described = false;
    expect((await asked()).body).toContain("abia după ce intră în vigoare nota de confidențialitate nouă");
    vi.stubEnv("IDENTITY_HEADER", "");
    expect((await asked()).body).toBe(ro.Admin.statisticsPage.unreadable);
    state.status = "PUBLISHED";
    expect(await asked()).toMatchObject({ title: ro.Admin.statisticsPage.unpublishTitle, destructive: true });
  });

  it("says which yes the page still waits for, and shows how it looks before it is on the site", async () => {
    Object.assign(state, { status: "DRAFT", described: false });
    const waiting = await screen();
    expect(waiting).toContain('data-testid="statistics-silent"');
    expect(waiting).toContain('href="/ro/admin/legal"');
    expect(waiting).toContain(ro.Admin.statisticsPage.pageDraftHelp);
    expect(waiting).toContain(ro.Admin.statisticsPage.publish);
    expect(waiting).toContain('data-testid="statistics-totals"');
    expect(waiting).not.toContain(ro.Admin.statisticsPage.viewPublic);
    // Published while the notice is silent: not said to be on the site.
    state.status = "PUBLISHED";
    const early = await screen();
    expect(early).toContain('data-testid="statistics-silent"');
    expect(early).not.toContain(ro.Admin.statisticsPage.viewPublic);
    expect(words(early)).not.toContain("E pe site, cu o legătură în subsol");
  });

  it("on the site, leads to the page and offers to take it off", async () => {
    const markup = await screen({ saved: "statisticsPagePublished" });
    expect(markup).not.toContain('data-testid="statistics-silent"');
    expect(markup).toMatch(/<a[^>]*href="\/ro\/statistici"/);
    expect(words(markup)).toContain("E pe site, cu o legătură în subsol: /ro/statistici și /en/statistics.");
    expect(markup).toContain(ro.Admin.statisticsPage.unpublish);
  });

  it("where the host cannot read the visits, says so and asks nobody", async () => {
    vi.stubEnv("IDENTITY_HEADER", "");
    const markup = await screen();
    expect(markup).toContain('data-testid="statistics-unreadable"');
    expect(markup).not.toContain('data-testid="statistics-preview"');
    expect(state.asked).toBe(0);
  });
});
