import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import ro from "../../../messages/ro.json";
import { phoneTables } from "../../helpers/phone-tables";

const state = vi.hoisted(() => ({ locale: "ro" as "ro" | "en", role: "ADMIN" as string, inspected: [] as string[], incompleteFrom: null as string | null, behind: [] as (() => unknown)[], visitsAsked: [] as number[] }));

vi.mock("next-intl/server", async () => {
  const { intlServerMock } = await import("../../helpers/intl-server");
  return {
    ...intlServerMock,
    setRequestLocale: (locale: "ro" | "en") => {
      state.locale = locale;
    },
    getTranslations: (arg: string | { locale?: string; namespace: string }) =>
      intlServerMock.getTranslations(typeof arg === "string" ? { locale: state.locale, namespace: arg } : arg),
    getFormatter: async () => (await import("next-intl")).createFormatter({ locale: state.locale, timeZone: "Europe/Bucharest" }),
  };
});
vi.mock("@/i18n/navigation", () => ({ getPathname: ({ locale, href }: { locale: string; href: string }) => `/${locale}${href}` }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/ro/admin/seo",
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/modules/staff-identity/session", () => ({ requireStaff: async () => ({ id: "staff-1", role: state.role }) }));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), after: (task: () => unknown) => void state.behind.push(task) }));
vi.mock("@/modules/site-visits/reader", () => ({ readVisitsKept: async (_env: unknown, days: number) => void state.visitsAsked.push(days) }));
vi.mock("@/shared/config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/config/env")>();
  return { ...actual, env: new Proxy(actual.env, { get: (target, key) => (key === "APP_BASE_URL" ? "https://club.example.org" : Reflect.get(target, key)) }) };
});
vi.mock("@/modules/seo/search-console", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/seo/search-console")>()),
  readSeoView: async () => ({
    ok: true,
    value: {
      property: "sc-domain:club.example.org",
      current: { clicks: 30, impressions: 900, ctr: 0.033, position: 8.2 },
      previous: { clicks: 20, impressions: 700, ctr: 0.029, position: 9.1 },
      countries: ["rou", "deu"],
      incompleteFrom: state.incompleteFrom,
      rows: [
        { key: "https://club.example.org/ro/evenimente", clicks: 20, impressions: 500, ctr: 0.04, position: 6, previousClicks: 10 },
        { key: "https://club.example.org/ro/galerie", clicks: 0, impressions: 0, ctr: 0, position: 0, previousClicks: 9 },
      ],
    },
  }),
  inspectSeoUrl: async (_env: unknown, url: string) => {
    state.inspected.push(url);
    const forwards = url === "https://club.example.org/";
    return {
      ok: true,
      value: {
        verdict: forwards ? "NEUTRAL" : "PASS",
        coverageState: forwards ? "Pagină cu redirecționare" : "Trimisă și indexată",
        indexingState: "INDEXING_ALLOWED",
        robotsTxtState: "ALLOWED",
        pageFetchState: "SUCCESSFUL",
        crawledAs: "MOBILE",
        lastCrawlTime: "2026-12-01T10:00:00Z",
        googleCanonical: forwards ? "https://club.example.org/ro/evenimente" : url,
        userCanonical: forwards ? "" : url,
        sitemaps: [],
        referringUrls: [],
        richResults: null,
        link: "",
      },
    };
  },
  readSeoIdeas: async () => ({
    ok: true,
    value: [{ query: "alergare", page: "https://club.example.org/ro/evenimente", clicks: 1, impressions: 60, ctr: 0.016, position: 12, kind: "near" }],
  }),
  readSeoSitemaps: async () => ({
    ok: true,
    value: [{ path: "https://club.example.org/sitemap.xml", lastSubmitted: "2026-12-01T08:00:00Z", lastDownloaded: "2026-12-02T08:00:00Z", isPending: false, errors: 0, warnings: 0, submitted: 74 }],
  }),
}));

const { default: SeoPage } = await import("@/app/[locale]/admin/seo/page");

async function drawn(search: Record<string, string>): Promise<string> {
  // The two days' boxes read their own words from the provider, as the backoffice's layout gives them (`DateField`).
  const props = { locale: "ro", messages: { Admin: { pickers: ro.Admin.pickers } } } as unknown as ComponentProps<typeof NextIntlClientProvider>;
  return renderToStaticMarkup(createElement(NextIntlClientProvider, props, await SeoPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve(search) })));
}
async function html(search: Record<string, string>): Promise<string> {
  return (await drawn(search)).replace(/<style\b[\s\S]*?<\/style>/g, "");
}

describe("BR-REQ-060-01 «SEO»: query, sort, drill down, check the index", () => {
  it("is a 404 for a role without it", async () => {
    state.role = "DEV";
    await expect(SeoPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve({}) })).rejects.toThrow("NOT_FOUND");
    expect(state.behind).toHaveLength(0);
    state.role = "ADMIN";
  });

  it("§1151 asks for the other tab's figures behind itself, the period that tab opens on, and does not wait for them", async () => {
    state.behind = [];
    await html({ by: "page" });
    expect(state.visitsAsked).toEqual([]);
    for (const task of state.behind) await task();
    expect(state.visitsAsked).toEqual([7]);
  });

  it("draws the pages breakdown: sortable columns, each page a link into its searches and to its index check, the CSV of the same question", async () => {
    const page = await html({ by: "page", q: "cros", period: "3m" });
    expect(page).toContain(ro.Admin.seo.filters.title);
    expect(page).toContain(ro.Admin.seo.tabs.page);
    // A page drills into its searches, keeping the filters; a sort header flips the order.
    expect(page).toContain("/ro/admin/seo?period=3m&amp;q=cros&amp;p=https%3A%2F%2Fclub.example.org%2Fro%2Fevenimente&amp;pop=equals");
    expect(page).toContain("/ro/admin/seo?period=3m&amp;by=page&amp;q=cros&amp;sort=clicks&amp;dir=asc");
    expect(page).toContain("inspect=https%3A%2F%2Fclub.example.org%2Fro%2Fevenimente#index");
    expect(page).toContain("/api/admin/seo/export?period=3m&amp;by=page&amp;q=cros&amp;lang=ro");
    // The lost page is listed with what it had before.
    expect(page).toContain("/ro/galerie");
    expect(page).toContain(">ROU<");
  });

  it("says which days every figure is from (the owner, 2026-12-11: «nu e clar la ce perioadă ne referim»)", async () => {
    const page = await html({});
    expect(page).toMatch(/Perioada aleasă, 28 de zile: [^<]+ – [^<]+\. Comparată cu perioada dinainte, la fel de lungă: [^<]+ – [^<]+\./);
    // The totals' two columns and the clicks before carry their own dates under their names.
    expect(page.match(/<span class="[^"]*MuiTypography-caption[^"]*"[^>]*>[^<]+ – [^<]+<\/span>/g)).toHaveLength(3);
  });

  it("§1143 starts the periods with «Azi» and «Ieri», and compares nothing while Google is still counting", async () => {
    const whole = await html({});
    const chips = whole.slice(whole.indexOf('data-testid="seo-periods"'));
    expect(chips.indexOf(ro.Admin.seo.period.today)).toBeGreaterThan(0);
    expect(chips.indexOf(ro.Admin.seo.period.yesterday)).toBeLessThan(chips.indexOf(ro.Admin.seo.period["7d"]));
    expect(whole).toContain('data-verdict="better"');
    expect(whole).not.toContain("seo-counting");
    state.incompleteFrom = "2000-01-01";
    const partial = await html({});
    state.incompleteFrom = null;
    expect(partial).toContain('data-testid="seo-counting"');
    expect(partial).not.toContain("data-verdict");
  });

  it("§1143 lists what can be improved: the search, its page and what helps", async () => {
    const page = await html({ q: "altceva" });
    const ideas = page.slice(page.indexOf('data-testid="seo-ideas"')).split("</table>")[0];
    expect(ideas).toContain("/ro/admin/seo?by=page&amp;q=alergare&amp;qop=equals");
    expect(ideas).toContain('href="https://club.example.org/ro/evenimente"');
    expect(ideas).toContain(ro.Admin.seo.ideas.kinds.near);
  });

  it("checks the address the link asks for and shows Google's verdict in words", async () => {
    state.inspected = [];
    const page = await html({ by: "page", inspect: "https://club.example.org/ro/evenimente" });
    expect(state.inspected).toEqual(["https://club.example.org/ro/evenimente"]);
    expect(page).toContain(ro.Admin.seo.index.verdicts.PASS);
    expect(page).toContain("Trimisă și indexată");
    expect(page).toContain(ro.Admin.seo.index.crawledAsValues.MOBILE);
    expect(page).not.toContain("seo-inspect-elsewhere");
  });

  it("§1126 offers a page to check, not the root that only forwards to it", async () => {
    const page = await html({});
    const field = page.slice(page.indexOf('data-testid="seo-index-form"')).match(/<input[^>]*name="inspect"[^>]*>/)?.[0];
    expect(field).toContain('value="https://club.example.org/ro/events"');
  });

  it("§1126 says that an address which only forwards is no fault, and links the page Google keeps (the owner, 2026-12-22: “Why is my page excluded??”)", async () => {
    const page = await html({ inspect: "https://club.example.org/" });
    const said = page.slice(page.indexOf('data-testid="seo-inspect-elsewhere"')).split("<table")[0];
    expect(said).toContain(ro.Admin.seo.index.elsewhere.replace("{page}", "/ro/evenimente"));
    expect(said).toContain("inspect=https%3A%2F%2Fclub.example.org%2Fro%2Fevenimente#index");
    // Google's own verdict stays under it.
    expect(page).toContain(ro.Admin.seo.index.verdicts.NEUTRAL);
  });

  it("§1126 cuts no table on a phone: past three columns a row is a block, every figure with its word where they take two lines", async () => {
    // The totals, the ideas, the results, the index check's facts and the sitemaps.
    const tables = phoneTables(await drawn({ by: "page", inspect: "https://club.example.org/ro/evenimente" }));
    expect(tables.map((table) => table.columns).sort()).toEqual([2, 4, 5, 5, 7]);
    for (const table of tables) expect({ ...table, stacked: table.columns > 3, wordless: 0 }).toEqual(table);
  });
});
