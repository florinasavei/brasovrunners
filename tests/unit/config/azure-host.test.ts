import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as switchLanguage } from "@/app/api/locale/route";
import { callerIp } from "@/modules/legal-documents/domain/signature-trace";
import { cachedLocaleSwitch } from "@/modules/public-cache/reads";
import proxy from "@/proxy";

vi.mock("@/modules/public-cache/reads", () => ({ cachedLocaleSwitch: vi.fn() }));

/**
 * §1127 — the copy of the site on Azure App Service (`docs/AZURE.md` Part 3) answers as Vercel's does. Each case is something Vercel's
 * front does by itself and Azure's does not, seen on the copy the day it was made (2026-12-22).
 */
describe("§1127 what the copy's own build adds, and Vercel's never", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllEnvs());
  const config = async () => (await import("../../../next.config")).default;

  it("changes nothing in a build that did not ask for it", async () => {
    vi.stubEnv("BUILD_STANDALONE", "");
    const built = await config();
    expect(built.output).toBeUndefined();
    expect((await built.headers?.())?.map((entry) => entry.source)).toEqual(["/sitemap.xml"]);
    expect(built.redirects).toBeUndefined();
  });

  it("packs the server, promises HTTPS for two years as Vercel does, and keeps every address but the club's out of search", async () => {
    vi.stubEnv("BUILD_STANDALONE", "1");
    vi.stubEnv("APP_BASE_URL", "https://qa.club.example");
    const built = await config();
    expect(built.output).toBe("standalone");
    expect((await built.headers?.())?.slice(1)).toEqual([
      { source: "/:path*", headers: [{ key: "Strict-Transport-Security", value: "max-age=63072000" }] },
      { source: "/:path*", missing: [{ type: "host", value: "(?:www\\.)?qa\\.club\\.example" }], headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ]);
  });

  it("never keeps the club's own address out of search, however it is written, and always every other (asked of Next's own matching)", async () => {
    vi.stubEnv("BUILD_STANDALONE", "1");
    vi.stubEnv("APP_BASE_URL", "https://club.example");
    const { headers } = await config();
    const robots = async (host: string, url = "/ro/evenimente") => (await unstable_getResponseFromNextConfig({ url, nextConfig: { headers }, headers: { host } })).headers.get("x-robots-tag");
    for (const host of ["club.example", "CLUB.example", "club.example:443", "www.club.example"]) expect(await robots(host), host).toBeNull();
    for (const host of ["app-club.azurewebsites.net", "wwwxclub.example", "clubxexample", "club.example.evil.test"]) {
      for (const url of ["/", "/ro", "/en/events/crosul", "/_next/static/a.js"]) expect(await robots(host, url), `${host}${url}`).toBe("noindex, nofollow");
    }
  });

  it("sends «www.» to the club's own address for good, with the page and the question it carried, and no other name anywhere", async () => {
    vi.stubEnv("BUILD_STANDALONE", "1");
    vi.stubEnv("APP_BASE_URL", "https://club.example");
    const { redirects } = await config();
    const answer = (host: string, url: string) => unstable_getResponseFromNextConfig({ url, nextConfig: { redirects }, headers: { host } });
    for (const [host, url, to] of [
      ["www.club.example", "/", "https://club.example/"],
      ["WWW.club.example:443", "/ro/evenimente/crosul?lista=1", "https://club.example/ro/evenimente/crosul?lista=1"],
      ["www.club.example", "/ro/inscriere/confirma/abc.def", "https://club.example/ro/inscriere/confirma/abc.def"],
    ] as const) {
      const sent = await answer(host, url);
      expect([sent.status, sent.headers.get("location")], `${host}${url}`).toEqual([308, to]);
    }
    for (const host of ["club.example", "app-club.azurewebsites.net", "wwwxclub.example", "www.club.example.evil.test"]) {
      expect((await answer(host, "/ro")).headers.get("location"), host).toBeNull();
    }
  });

  it("refuses a build that does not know the address it answers for: robots.txt and llms.txt would keep the wrong one", async () => {
    vi.stubEnv("BUILD_STANDALONE", "1");
    vi.stubEnv("APP_BASE_URL", "");
    const built = await config();
    await expect(built.headers?.()).rejects.toThrow("APP_BASE_URL");
    await expect(built.redirects?.()).rejects.toThrow("APP_BASE_URL");
  });
});

describe("§1127 the visitor's address is the host's word, never the visitor's", () => {
  afterEach(() => vi.unstubAllEnvs());
  /** The address a page or an action reads from `x-forwarded-for` after the proxy. */
  const handedOn = (forwarded: string) =>
    proxy(new NextRequest("http://localhost:8080/ro/contact", { headers: { "x-forwarded-for": forwarded } })).headers.get("x-middleware-request-x-forwarded-for");

  it("on Azure takes the last entry, which Azure wrote, without its port", () => {
    vi.stubEnv("WEBSITE_SITE_NAME", "app-club-qa");
    expect(handedOn("203.0.113.7:51234")).toBe("203.0.113.7");
    expect(handedOn("198.51.100.1, 203.0.113.7:51234")).toBe("203.0.113.7");
    expect(handedOn("198.51.100.1, [2001:db8::7]:51234")).toBe("2001:db8::7");
    expect(handedOn("2001:db8::7")).toBe("2001:db8::7");
  });

  it("on Azure a signature keeps that same address, also where the proxy was never asked: at an address with a dot in it", () => {
    const signedFrom = (forwarded: string) => callerIp(new Headers({ "x-forwarded-for": forwarded }));
    vi.stubEnv("WEBSITE_SITE_NAME", "app-club-qa");
    expect(signedFrom("198.51.100.1, 203.0.113.7:51234")).toBe("203.0.113.7");
    expect(signedFrom("198.51.100.1, [2001:db8::7]:51234")).toBe("2001:db8::7");
    vi.stubEnv("WEBSITE_SITE_NAME", "");
    expect(signedFrom("203.0.113.9, 10.0.0.1")).toBe("203.0.113.9");
  });

  it("leaves the header alone everywhere else: Vercel writes it whole", () => {
    vi.stubEnv("WEBSITE_SITE_NAME", "");
    expect(handedOn("203.0.113.9")).toBe("203.0.113.9");
    expect(handedOn("203.0.113.9, 10.0.0.1")).toBe("203.0.113.9, 10.0.0.1");
  });
});

describe("§1127 the language switch names no host", () => {
  it("answers a path alone, so a server that knows itself as «0.0.0.0» sends nobody there", async () => {
    vi.mocked(cachedLocaleSwitch).mockImplementation(async (from, target) => `/${target}/events/${from.split("/").at(-1)}?q=ăt`);
    const answer = await switchLanguage(new NextRequest("https://0.0.0.0:8080/api/locale?to=en&from=/ro/evenimente/crosul"));
    expect(answer.status).toBe(307);
    expect(answer.headers.get("location")).toBe("/en/events/crosul?q=%C4%83t");
    expect(answer.headers.get("cache-control")).toBe("no-store");
  });

  it("stays on this site whatever it is asked: two slashes at a path's start are a host to a browser", async () => {
    for (const hostile of ["/.//evil.example/x", "//evil.example/x", "/\\\\evil.example/x", "https://evil.example//evil.example/x"]) {
      vi.mocked(cachedLocaleSwitch).mockResolvedValue(hostile);
      const answer = await switchLanguage(new NextRequest("https://club.example/api/locale?to=ro&from=/"));
      expect(new URL(answer.headers.get("location")!, "https://club.example").host, hostile).toBe("club.example");
    }
  });
});
