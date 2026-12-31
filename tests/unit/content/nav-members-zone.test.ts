import { NextRequest } from "next/server";
import { type ComponentProps, createElement, type ReactElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import proxy from "@/proxy";
import { SESSION_TOLD_HEADER, sessionHeard, sessionTold } from "@/shared/http/session-told";

/**
 * BR-REQ-060-01 (§1177) — «Zona membrilor» in the header, for a reader who has a session. The public pages are one copy for everybody, so
 * the copy never holds the link and the proxy says beside each answer whether its asker has a session; the browser's half, and signing
 * out, are `tests/e2e/members-zone.spec.ts`.
 */
const reader = vi.hoisted(() => ({ segments: [] as string[] }));
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useSelectedLayoutSegments: () => reader.segments, usePathname: () => "/ro" }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, prefetch, ...rest }: { href: string | { pathname: string }; children: ReactNode; prefetch?: boolean }) =>
    createElement("a", { href: `/ro${typeof href === "string" ? href : href.pathname}`, "data-prefetch": String(prefetch), ...rest }, children),
  getPathname: ({ href }: { href: string }) => `/ro${href}`,
}));
vi.mock("@/shared/ui/ContactLink", () => ({ default: ({ children }: { children: ReactNode }) => createElement("a", { href: "/ro/contact" }, children) }));

const { NextIntlClientProvider } = await import("next-intl");
const messages = (await import("../../../messages/ro.json")).default;

async function header(): Promise<string> {
  const { default: SiteNav } = await import("@/shared/ui/SiteNav");
  const element: ReactElement = createElement(SiteNav, { showContact: true });
  const stream = await renderToReadableStream(createElement(NextIntlClientProvider, { locale: "ro", messages } as unknown as ComponentProps<typeof NextIntlClientProvider>, element));
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<style[\s\S]*?<\/style>/g, "");
}

describe("the proxy tells a page whether its reader has a session", () => {
  const ask = (path: string, cookie?: string, more: Record<string, string> = {}) => proxy(new NextRequest(`http://localhost:4000${path}`, { headers: { ...(cookie ? { cookie: `${cookie}=abc` } : {}), ...more } })).headers;

  it.each([["the listing, one copy for everybody", "/ro/evenimente"], ["an event's page, its own for whoever is signed in", "/ro/evenimente/crosul"], ["the zone itself", "/ro/zona-membri"], ["the backoffice", "/ro/admin/events"]])("%s: both ways, since a page kept by the browser keeps its old headers", (_, path) => {
    expect(ask(path).get(SESSION_TOLD_HEADER)).toBe("session;desc=out");
    expect(ask(path, "__Secure-authjs.session-token.0").get(SESSION_TOLD_HEADER)).toBe("session;desc=in");
    // A press inside the site asks the router's way and hears it too: this is how signing out reaches the row.
    expect(ask(path, undefined, { rsc: "1" }).get(SESSION_TOLD_HEADER)).toBe("session;desc=out");
  });

  it("by the cookie's name alone, and says nothing else of it", () => {
    expect(ask("/ro/evenimente", "authjs.csrf-token").get(SESSION_TOLD_HEADER)).toBe("session;desc=out");
    expect(ask("/ro/evenimente", "authjs.session-token").get(SESSION_TOLD_HEADER)).not.toContain("abc");
  });

  it("the page reads back what was said, and nothing out of an answer that said nothing", () => {
    const as = (told: string) => [{ name: told.split(";")[0], description: told.split("desc=")[1] }];
    expect([sessionHeard(as(sessionTold(true))), sessionHeard(as(sessionTold(false)))]).toEqual([true, false]);
    expect([sessionHeard(undefined), sessionHeard([]), sessionHeard([{ name: "cdn-cache", description: "in" }])]).toEqual([null, null, null]);
  });
});

describe("«Zona membrilor» on the header's row", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doUnmock("@/shared/ui/use-signed-in");
    reader.segments = ["events"];
  });

  it("is never in the copy made on the server, whoever asked for it first", async () => {
    expect(await header()).not.toMatch(/nav-members-area|Zona membrilor/);
  });

  it.each([["a public page", "events"], ["the backoffice, whoever works there being a member first", "admin"]])("stands before the ☰ for a signed-in reader on %s, a link never fetched ahead", async (_, segment) => {
    vi.doMock("@/shared/ui/use-signed-in", () => ({ useSignedIn: () => true }));
    reader.segments = [segment];
    const row = await header();
    expect(row).toMatch(/<a href="\/ro\/members-area" data-prefetch="false" aria-label="Zona membrilor" data-testid="nav-members-area"/);
    expect(row.indexOf("nav-members-area")).toBeLessThan(row.indexOf('id="site-nav-more"'));
  });

  it("says it is the page they are on, on the zone's own pages", async () => {
    vi.doMock("@/shared/ui/use-signed-in", () => ({ useSignedIn: () => true }));
    reader.segments = ["members-area", "training"];
    expect(await header()).toMatch(/nav-members-area"[^>]*><span[^>]*aria-current="page"/);
  });
});
