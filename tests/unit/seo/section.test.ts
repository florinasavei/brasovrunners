import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ro from "../../../messages/ro.json";

const state = vi.hoisted(() => ({ role: "ADMIN" as string, path: "/ro/admin/seo" as string | null }));

vi.mock("next-intl/server", async () => (await import("../../helpers/intl-server")).intlServerMock);
vi.mock("@/i18n/navigation", () => ({ getPathname: ({ locale, href }: { locale: string; href: string }) => `/${locale}${href}` }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(state.path ? { "x-br-path": state.path } : {}) }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/modules/staff-identity/session", () => ({ requireStaff: async () => ({ id: "staff-1", role: state.role }) }));

const { default: SeoSectionLayout } = await import("@/app/[locale]/admin/seo/layout");
const { default: Loading } = await import("@/app/[locale]/admin/seo/loading");

beforeEach(() => Object.assign(state, { role: "ADMIN", path: "/ro/admin/seo" }));

describe("BR-REQ-060-01 §1151 «SEO»'s two tabs open at once", () => {
  it("shows the pressed tab as the current one and says it is loading, before Google or Azure has answered", async () => {
    const current = async (path: string | null) => {
      state.path = path;
      const page = renderToStaticMarkup(await Loading());
      expect(page).toMatch(new RegExp(`role="status"[^>]*aria-label="${ro.Admin.loading}"`));
      const links = [...page.matchAll(/<a[^>]*href="([^"]+)"([^>]*)>/g)];
      expect(links.map(([, href]) => href)).toEqual(["/ro/admin/seo", "/ro/admin/seo/visits"]);
      return links.filter(([, , rest]) => rest.includes('aria-current="page"')).map(([, href]) => href);
    };
    expect(await current("/ro/admin/seo")).toEqual(["/ro/admin/seo"]);
    expect(await current("/ro/admin/seo?period=3m&p=%2Fvisits")).toEqual(["/ro/admin/seo"]);
    expect(await current("/ro/admin/seo/visits")).toEqual(["/ro/admin/seo/visits"]);
    expect(await current("/ro/admin/seo/visits?period=28d")).toEqual(["/ro/admin/seo/visits"]);
    expect(await current(null)).toEqual(["/ro/admin/seo"]);
  });

  it("refuses above that sign, where a 404 is still a 404", async () => {
    for (const role of ["MEMBER", "CONTRIBUTOR", "COPYWRITER", "DEV"]) {
      state.role = role;
      await expect(SeoSectionLayout({ children: "figures" }), role).rejects.toThrow("NOT_FOUND");
    }
    for (const role of ["MODERATOR", "ADMIN", "SUPERADMIN"]) {
      state.role = role;
      expect(renderToStaticMarkup(await SeoSectionLayout({ children: "figures" })), role).toBe("figures");
    }
  });
});
