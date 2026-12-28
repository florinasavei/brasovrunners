import { type ComponentProps, createElement, type ReactElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { staffUsers } from "@/db/schema/staff-users";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * §1149 — «Setări» → «Costuri» and «Configurație» as the server draws them, from a real database, for the Superadministrator. Where the
 * site runs on Azure the hosting and the database are the credit's, and neither page names Vercel or Neon. A server anywhere else — the
 * spare on Vercel, a laptop, CI — keeps their cards.
 */
const state = vi.hoisted(() => ({ db: undefined as unknown, actor: undefined as unknown, locale: "ro" as "ro" | "en" }));
const catalogues = { ro, en } as unknown as Record<"ro" | "en", Record<string, unknown>>;

vi.mock("next-intl/server", () => ({
  getTranslations: async (arg?: string | { locale?: "ro" | "en"; namespace?: string }) => {
    const { locale = state.locale, namespace } = typeof arg === "string" ? { namespace: arg } : (arg ?? {});
    return createTranslator({ locale, messages: catalogues[locale] as never, namespace: namespace as never, timeZone: "Europe/Bucharest" });
  },
  getFormatter: async () => createFormatter({ locale: state.locale, timeZone: "Europe/Bucharest" }),
  getLocale: async () => state.locale,
  setRequestLocale: () => undefined,
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers() }));
vi.mock("next/cache", async () => (await import("../../helpers/next-cache")).fakeNextCache.module);
vi.mock("@/auth", () => ({ auth: async () => null, signIn: async () => {}, signOut: async () => {} }));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("@/i18n/navigation", () => {
  type Href = string | { pathname: string; query?: Record<string, string> };
  const hrefOf = (locale: string, href: Href) => {
    if (typeof href === "string") return `/${locale}${href}`;
    return `/${locale}${href.pathname}${href.query ? `?${new URLSearchParams(href.query).toString()}` : ""}`;
  };
  return {
    getPathname: ({ locale, href }: { locale: string; href: Href }) => hrefOf(locale, href),
    Link: ({ href, children, ...rest }: { href: Href; children?: ReactNode } & Record<string, unknown>) => createElement("a", { href: hrefOf(state.locale, href), ...rest }, children),
    useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
    usePathname: () => "/admin/settings/costs",
  };
});
vi.mock("@/modules/staff-identity/session", () => ({
  DEV_STAFF_COOKIE: "dev-staff",
  requireStaff: async () => state.actor,
  requireStaffCapability: async () => state.actor,
}));

const { fakeNextCache } = await import("../../helpers/next-cache");
const { default: CostsPage } = await import("@/app/[locale]/admin/settings/costs/page");
const { default: ConfigurationPage } = await import("@/app/[locale]/devs/page");

let db: TestDatabase;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  state.db = db;
});
afterAll(async () => close());
beforeEach(async () => {
  await resetTables(db);
  fakeNextCache.reset();
  state.locale = "ro";
  vi.stubGlobal("fetch", async () => {
    throw new Error("nothing leaves this test");
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  [state.actor] = await db.insert(staffUsers).values({ email: "super@example.test", displayName: "Super", role: "SUPERADMIN" }).returning();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type PageOf = (props: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) => Promise<ReactElement>;

/** The page as the server streams it, Suspense settled; Emotion's styles and React's separators out of the way. */
async function draw(page: PageOf, locale: "ro" | "en", query: Record<string, string> = {}): Promise<string> {
  state.locale = locale;
  const node = await page({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(query) });
  const intl = { locale, timeZone: "Europe/Bucharest", messages: catalogues[locale] } as unknown as ComponentProps<typeof NextIntlClientProvider>;
  const stream = await renderToReadableStream(createElement(NextIntlClientProvider, intl, node), { onError: () => {} });
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<style[\s\S]*?<\/style>/g, "").replace(/<!-- -->/g, "");
}

const PAGES: [string, PageOf, Record<string, string>][] = [
  ["«Costuri»", CostsPage as unknown as PageOf, {}],
  ["«Configurație»", ConfigurationPage as unknown as PageOf, {}],
  ["«Configurație · General»", ConfigurationPage as unknown as PageOf, { panel: "general" }],
  ["«Configurație · Emailuri»", ConfigurationPage as unknown as PageOf, { panel: "email" }],
];

describe("BR-REQ-090-07 §1149 the money and the configuration of a site on Azure", () => {
  beforeEach(() => {
    vi.stubEnv("WEBSITE_SITE_NAME", "app-club-production");
    vi.stubEnv("REGION_NAME", "Poland Central");
  });

  it.each(PAGES)("%s names neither Neon nor Vercel, in either language", async (_, page, query) => {
    for (const locale of ["ro", "en"] as const) {
      const html = await draw(page, locale, query);
      expect(html.match(/.{0,60}(?:neon|vercel).{0,60}/gi) ?? [], locale).toEqual([]);
    }
  });

  it("«Costuri» keeps the jobs' interval, a setting of the site's own, as a card of its own, and says the credit pays the rest", async () => {
    const html = await draw(CostsPage as unknown as PageOf, "ro");
    expect(html).toContain('data-testid="job-cadence"');
    expect(html).not.toContain('id="database-config"');
    expect(html).toContain(ro.Admin.tasks.freeVerdict.azureCredit);
    expect(html).toContain(ro.Admin.tasks.servicesIntroAzure);
    // The month's total misses nothing on account of a provider the site left.
    expect(html).not.toContain('data-testid="month-costs-incomplete"');
  });

  it("«Configurație» says which server answers and where, links to «Costuri» and keeps the database's size", async () => {
    const html = await draw(ConfigurationPage as unknown as PageOf, "ro");
    const block = html.slice(html.indexOf('data-testid="azure-block"'));
    expect(block).toContain("app-club-production");
    expect(block).toContain("Poland Central");
    expect(block).toContain('href="/ro/admin/settings/costs"');
    expect(block).toContain('data-testid="db-size"');
    // What every host has stays: the site's colours and the documents.
    expect(html).toContain('href="/ro/devs/theme"');
  });
});

describe("BR-REQ-090-07 §1149 anywhere else the two providers keep their cards", () => {
  beforeEach(() => vi.stubEnv("WEBSITE_SITE_NAME", ""));

  it("«Costuri» has the database's card and Vercel's plan, and «Configurație» both months", async () => {
    const costs = await draw(CostsPage as unknown as PageOf, "ro");
    expect(costs).toContain('id="database-config"');
    expect(costs).toContain('data-testid="service-neon"');
    expect(costs).toContain('data-testid="service-vercel"');
    const configuration = await draw(ConfigurationPage as unknown as PageOf, "ro");
    expect(configuration).toContain('data-testid="neon-block"');
    expect(configuration).not.toContain('data-testid="azure-block"');
  });
});
