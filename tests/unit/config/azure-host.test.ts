import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as switchLanguage } from "@/app/api/locale/route";
import proxy from "@/proxy";

vi.mock("@/modules/public-cache/reads", () => ({ cachedLocaleSwitch: async (from: string, target: string) => `/${target}/events/${from.split("/").at(-1)}?q=ăt` }));

/**
 * §NNN — the copy of the site on Azure App Service (`docs/AZURE.md` Part 3) answers as Vercel's does. Each case is something Vercel's
 * front does by itself and Azure's does not, seen on the copy the day it was made (2026-12-22).
 */
describe("§NNN what the copy's own build adds, and Vercel's never", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllEnvs());
  const config = async () => (await import("../../../next.config")).default;

  it("changes nothing in a build that did not ask for it", async () => {
    vi.stubEnv("BUILD_STANDALONE", "");
    const built = await config();
    expect(built.output).toBeUndefined();
    expect((await built.headers?.())?.map((entry) => entry.source)).toEqual(["/sitemap.xml"]);
  });

  it("packs the server, promises HTTPS for two years as Vercel does, and keeps every address but the club's out of search", async () => {
    vi.stubEnv("BUILD_STANDALONE", "1");
    vi.stubEnv("APP_BASE_URL", "https://qa.club.example");
    const built = await config();
    expect(built.output).toBe("standalone");
    expect((await built.headers?.())?.slice(1)).toEqual([
      { source: "/:path*", headers: [{ key: "Strict-Transport-Security", value: "max-age=63072000" }] },
      { source: "/:path*", missing: [{ type: "host", value: "qa\\.club\\.example" }], headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ]);
  });

  it("refuses a build that does not know the address it answers for: robots.txt and llms.txt would keep the wrong one", async () => {
    vi.stubEnv("BUILD_STANDALONE", "1");
    vi.stubEnv("APP_BASE_URL", "");
    const built = await config();
    await expect(built.headers?.()).rejects.toThrow("APP_BASE_URL");
  });
});

describe("§NNN the visitor's address is the host's word, never the visitor's", () => {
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

  it("leaves the header alone everywhere else: Vercel writes it whole", () => {
    vi.stubEnv("WEBSITE_SITE_NAME", "");
    expect(handedOn("203.0.113.9")).toBe("203.0.113.9");
    expect(handedOn("203.0.113.9, 10.0.0.1")).toBe("203.0.113.9, 10.0.0.1");
  });
});

describe("§NNN the language switch names no host", () => {
  it("answers a path alone, so a server that knows itself as «0.0.0.0» sends nobody there", async () => {
    const answer = await switchLanguage(new NextRequest("https://0.0.0.0:8080/api/locale?to=en&from=/ro/evenimente/crosul"));
    expect(answer.status).toBe(307);
    expect(answer.headers.get("location")).toBe("/en/events/crosul?q=%C4%83t");
    expect(answer.headers.get("cache-control")).toBe("no-store");
  });
});
