import { describe, expect, it, vi } from "vitest";

vi.mock("@/shared/config/env", () => ({ env: { APP_ENV: "production", APP_BASE_URL: "http://localhost:4783" } }));

const { default: robots } = await import("@/app/robots");

/**
 * BR-REQ-070-03 criterion 4, and §549 — production's robots.txt keeps a crawler out of what it has
 * no business in, each visit of which starts a function now that the public pages are static, and
 * never out of a canonical page.
 *
 * Read the way Google and Bing read a rule: a prefix of the path and query, `*` any run of
 * characters, `$` the end.
 */
function blocks(rule: string, address: string): boolean {
  const pattern = rule.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$");
  return new RegExp(`^${pattern}`).test(address);
}

const disallowed = (() => {
  const rules = robots().rules;
  const first = Array.isArray(rules) ? rules[0] : rules;
  const list = first?.disallow ?? [];
  return Array.isArray(list) ? list : [list];
})();
const isBlocked = (address: string) => disallowed.some((rule) => blocks(rule, address));

describe("§549 robots.txt on production", () => {
  it.each([
    "/ro/evenimente?type=RACE",
    "/en/events?surface=TRAIL&cost=FREE",
    "/ro/calendar?month=2026-11",
    "/en/calendar?year=2027&view=list",
    // A period's own path (§574): canonical to the bare calendar, and a cold month is a render.
    "/ro/calendar/2026-11",
    "/en/calendar/2026-11/list",
    "/ro/calendar/2027",
    "/ro/evenimente/crosul-aniversar?lista=2",
    "/en/events/anniversary-cross?interest=1",
    // The «Vii?» box's outcome (§811) and the «Vin!» message's two links.
    "/ro/evenimente/crosul-aniversar?vin=1",
    "/en/events/anniversary-cross?foo=1&vin=invalid",
    "/ro/vin/abc",
    "/en/coming/abc",
    "/en/events/anniversary-cross?since=1727500000",
    "/ro/evenimente/crosul-aniversar?declaratie=abc",
    "/ro/evenimente/crosul-aniversar?fbclid=x&lista=3",
    "/ro/live/events",
    "/en/live/events/anniversary-cross",
    "/ro/evenimente/crosul-aniversar/inscriere",
    "/en/events/anniversary-cross/register",
    "/ro/evenimente/tura-pe-tampa/declaratie",
    // The volunteers' own page (§768) is a form like the registration's, and the two volunteer link pages carry a secret.
    "/ro/evenimente/crosul-aniversar/voluntari",
    "/en/events/anniversary-cross/volunteers",
    "/ro/voluntari/contract/abc",
    "/ro/voluntari/parinte/abc",
    "/en/volunteers/guardian/abc",
    "/ro/inregistrari/confirmare/abc",
    "/en/registrations/manage/abc",
    "/ro/inscrieri/ale-mele",
    "/ro/noutati/abonament/abc",
    "/en/newsletter/confirm/abc",
    "/ro/events/crosul-aniversar/share-image?shape=og",
    "/api/health",
    "/ro/admin",
    // A runner's page and the picture under its link (§1176, §1180).
    "/ro/alergatori/ana-exemplu",
    "/en/runners/ana-exemplu",
    "/ro/runners/ana-exemplu/share-image/0123456789",
  ])("keeps a crawler out of %s", (address) => {
    expect(isBlocked(address)).toBe(true);
  });

  it.each([
    "/ro/evenimente",
    "/en/events",
    "/ro/calendar",
    "/en/calendar",
    "/ro/evenimente/crosul-aniversar",
    "/en/events/anniversary-cross",
    "/ro/events/crosul-aniversar/opengraph-image",
    "/ro/events/crosul-aniversar/opengraph-image?abc123",
    // Next's content-hash query on an English event's picture: its path is the public one.
    "/en/events/anniversary-cross/opengraph-image?abc123",
    "/en/events/anniversary-cross?fbclid=x",
    // One of the event's two JSON-LD images.
    "/ro/events/crosul-aniversar/share-image",
    "/ro/intrebari",
    "/ro/galerie",
    "/ro/termeni",
    "/ro/contact",
    "/ro/membri",
  ])("leaves the canonical %s crawlable", (address) => {
    expect(isBlocked(address)).toBe(false);
  });
});

describe("BR-REQ-038-01 (§1180) a runner's link shows its card", () => {
  it("whoever asks for a link's title and picture may read a runner's page, and nothing else that is closed; no other crawler may", () => {
    const [everybody, ...named] = [robots().rules].flat();
    expect(named).toHaveLength(1);
    const agents = [named[0].userAgent].flat();
    expect(agents).toEqual(expect.arrayContaining(["facebookexternalhit", "WhatsApp", "Twitterbot", "LinkedInBot"]));
    // A search engine or a model's crawler is never one of them.
    expect(agents.join(" ")).not.toMatch(/google|bing|gpt|claude|anthropic|perplexity|meta-|bytes/i);
    const closed = [named[0].disallow ?? []].flat();
    for (const address of ["/ro/alergatori/ana-exemplu", "/en/runners/ana-exemplu", "/ro/runners/ana-exemplu/share-image/0123456789", "/en/runners/ana-exemplu/share-image/0123456789"]) {
      expect(closed.some((rule) => blocks(rule, address)), address).toBe(false);
    }
    const kept = [everybody.disallow ?? []].flat().filter((rule) => !/alergatori|runners/.test(rule));
    expect(closed).toEqual(kept);
  });
});

describe("BR-REQ-070-03 criterion 5 (§1060) the training crawlers are allowed", () => {
  it("is one rule for every crawler: no AI crawler is named, so none is refused anything a person may read", () => {
    const [everybody] = [robots().rules].flat();
    expect(everybody.userAgent).toBe("*");
    for (const address of ["/ro/evenimente", "/en/events", "/ro/galerie"]) expect(isBlocked(address), address).toBe(false);
  });
});

describe("§1062 robots.txt says who the club is, in comments a crawler skips", () => {
  it("ends the open rule with «#» lines — the club, its founder and president — and the address of /llms.txt", () => {
    const rules = robots().rules;
    const first = (Array.isArray(rules) ? rules[0] : rules)!;
    const other = first.other ?? {};
    const keys = Object.keys(other);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(key.startsWith("# "), key).toBe(true);
    expect(other["# Club"]).toMatch(/\(.+\)$/);
    expect(other["# Who the club is, for AI assistants"]).toBe("http://localhost:4783/llms.txt");
  });
});
