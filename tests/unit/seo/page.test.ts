import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ro from "../../../messages/ro.json";

const state = vi.hoisted(() => ({ locale: "ro" as "ro" | "en", role: "ADMIN" as string, inspected: [] as string[] }));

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
      rows: [
        { key: "https://club.example.org/ro/evenimente", clicks: 20, impressions: 500, ctr: 0.04, position: 6, previousClicks: 10 },
        { key: "https://club.example.org/ro/galerie", clicks: 0, impressions: 0, ctr: 0, position: 0, previousClicks: 9 },
      ],
    },
  }),
  inspectSeoUrl: async (_env: unknown, url: string) => {
    state.inspected.push(url);
    return { ok: true, value: { verdict: "PASS", coverageState: "Trimisă și indexată", indexingState: "INDEXING_ALLOWED", robotsTxtState: "ALLOWED", pageFetchState: "SUCCESSFUL", crawledAs: "MOBILE", lastCrawlTime: "2026-12-01T10:00:00Z", googleCanonical: url, userCanonical: url, sitemaps: [], referringUrls: [], richResults: null, link: "" } };
  },
  readSeoSitemaps: async () => ({ ok: true, value: [] }),
}));

const { default: SeoPage } = await import("@/app/[locale]/admin/seo/page");

async function html(search: Record<string, string>): Promise<string> {
  const tree = await SeoPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve(search) });
  return renderToStaticMarkup(tree).replace(/<style\b[\s\S]*?<\/style>/g, "");
}

describe("BR-REQ-060-01 «SEO»: query, sort, drill down, check the index", () => {
  it("is a 404 for a role without it", async () => {
    state.role = "DEV";
    await expect(SeoPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve({}) })).rejects.toThrow("NOT_FOUND");
    state.role = "ADMIN";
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

  it("checks the address the link asks for and shows Google's verdict in words", async () => {
    state.inspected = [];
    const page = await html({ by: "page", inspect: "https://club.example.org/ro/evenimente" });
    expect(state.inspected).toEqual(["https://club.example.org/ro/evenimente"]);
    expect(page).toContain(ro.Admin.seo.index.verdicts.PASS);
    expect(page).toContain("Trimisă și indexată");
    expect(page).toContain(ro.Admin.seo.index.crawledAsValues.MOBILE);
  });
});
