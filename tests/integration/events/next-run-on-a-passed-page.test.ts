import { createFormatter, createTranslator } from "next-intl";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eventTranslations, events } from "@/db/schema/events";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { withClientWords } from "../../helpers/client-words";
import { atTheClock } from "../../helpers/clock";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * §1140 (BR-REQ-020-01) — «Următoarea alergare» on a passed event's page: the owner, 2026-12-25, choosing it from a drawing. The address
 * people keep and search engines show for a weekly run is its first date's, months old: its page said that date and led nowhere. The
 * real page over a real database (PGlite): what it leads to, where the box stands on it, and the box as it is drawn.
 */
const messages = { ro, en };
let language: "ro" | "en" = "ro";
const state = vi.hoisted(() => ({ db: undefined as unknown, holds: [] as string[], away: false }));

vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, unstable_cache: (fn: unknown) => fn }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getLocale: async () => language,
  getFormatter: async () => createFormatter({ locale: language, timeZone: "Europe/Bucharest" }),
  getTranslations: async (arg?: string | { locale?: "ro" | "en"; namespace: string }) => {
    const locale = typeof arg === "object" && arg.locale ? arg.locale : language;
    const namespace = typeof arg === "string" ? arg : arg?.namespace;
    return createTranslator({ locale, messages: messages[locale] as never, namespace: namespace as never });
  },
}));
vi.mock("@/i18n/navigation", () => {
  const path = (href: string | { params?: { slug?: string } }) => (typeof href === "string" ? `/${language}${href}` : `/${language}/evenimente/${href.params?.slug ?? ""}`);
  return {
    getPathname: ({ href }: { href: string | { params?: { slug?: string } } }) => path(href),
    Link: ({ href, children, className }: { href: string | { params?: { slug?: string } }; children: ReactNode; className?: string }) => createElement("a", { href: path(href), className }, children),
  };
});
// A test asks no weather service: the dates here are within its seven days.
vi.mock("@/modules/weather/source", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/modules/weather/source")>()), forecastForEvent: async () => null }));
// The listing's cached list, which can be away while the page's own copy is not.
vi.mock("@/modules/public-cache/reads", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/modules/public-cache/reads")>();
  return {
    ...real,
    cachedUpcomingEvents: async (...args: Parameters<typeof real.cachedUpcomingEvents>) => {
      if (state.away) throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
      return real.cachedUpcomingEvents(...args);
    },
  };
});
// When the page asks to be made again: the start of the run it names is one of them.
vi.mock("@/modules/public-cache/page-lifetime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/public-cache/page-lifetime")>()),
  holdPageUntil: async (instants: readonly (Date | null | undefined)[]) => {
    state.holds.push(...instants.flatMap((instant) => (instant ? [instant.toISOString()] : [])));
  },
}));

const { default: EventDetailPage } = await import("@/app/[locale]/events/[slug]/page");
const { default: EventPageView } = await import("@/modules/events/ui/EventPageView");
const { findPublishedEventBySlug } = await import("@/modules/events/repository");
const { default: NextRunCallout } = await import("@/modules/events/ui/NextRunCallout");

/** Friday, the 25th of December 2026, 14:00 in Bucharest. */
const NOW = new Date("2026-12-25T12:00:00.000Z");
const HILL = { ro: "Alergare pe deal", en: "Hill run" };

let db: TestDatabase;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  state.db = db;
});
afterAll(async () => close());
beforeEach(async () => {
  await resetTables(db);
  language = "ro";
  state.holds.length = 0;
  state.away = false;
});

async function seed(slug: string, title: { ro: string; en: string }, startsAt: string, over: Partial<typeof events.$inferInsert> = {}) {
  const start = new Date(startsAt);
  const [event] = await db
    .insert(events)
    .values({ type: "GROUP_RUN", startsAt: start, endsAt: new Date(start.getTime() + 2 * 3_600_000), registrationMode: "NONE", editorialStatus: "PUBLISHED", publishedAt: new Date("2026-09-01T00:00:00.000Z"), locationName: "Parcul mare", ...over })
    .returning();
  await db.insert(eventTranslations).values([
    { eventId: event.id, locale: "ro", slug, title: title.ro },
    { eventId: event.id, locale: "en", slug: `${slug}-en`, title: title.en },
  ]);
}

/** Every element of a tree the page returned, its body's own props among them. */
function find(node: unknown, type: unknown): ReactElement<{ visit: { nextRun?: { slug: string; title: string; startsAt: Date } | null } }> | null {
  if (Array.isArray(node)) return node.reduce<ReturnType<typeof find>>((found, child) => found ?? find(child, type), null);
  if (typeof node !== "object" || node === null || !("props" in node)) return null;
  const element = node as ReactElement<{ children?: unknown }>;
  return element.type === type ? (element as never) : find(element.props.children, type);
}
/** The page of `slug`, opened on 25 December; with `membersRead`, by a member, as the live twin hands it (§552). */
const open = (slug: string, membersRead?: Parameters<typeof EventDetailPage>[0]["membersRead"]) =>
  atTheClock(NOW, () => EventDetailPage({ params: Promise.resolve({ locale: language, slug }), membersRead }));
/** What a page leads to. */
function leadsTo(page: unknown) {
  const view = find(page, EventPageView);
  if (!view) throw new Error("the page draws no body");
  return view.props.visit.nextRun ?? null;
}
const nextOf = async (slug: string) => leadsTo(await open(slug));

async function markup(node: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
}

describe("§1140 the page of a run that has passed", () => {
  beforeEach(async () => {
    await seed("alergare-pe-deal", HILL, "2026-09-23T16:00:00.000Z");
    await seed("alergare-pe-deal-2026-12-23", HILL, "2026-12-23T17:00:00.000Z");
    await seed("alergare-pe-deal-2026-12-30", HILL, "2026-12-30T17:00:00.000Z");
    await seed("alergare-pe-deal-2027-01-06", HILL, "2027-01-06T17:00:00.000Z");
    await seed("alergare-de-luni", { ro: "Alergare de luni", en: "Monday run" }, "2026-12-28T16:30:00.000Z");
  });

  it("leads to the next date of its own series, from its first date and from last Wednesday's alike, and is made again when that one starts", async () => {
    expect(await nextOf("alergare-pe-deal")).toMatchObject({ slug: "alergare-pe-deal-2026-12-30", title: "Alergare pe deal" });
    expect(state.holds).toContain("2026-12-30T17:00:00.000Z");
    expect(await nextOf("alergare-pe-deal-2026-12-23")).toMatchObject({ slug: "alergare-pe-deal-2026-12-30" });
  });

  it("stands on the page before its title, once; the page of a date still ahead has none", async () => {
    const passed = await markup(withClientWords(await open("alergare-pe-deal"), "ro"));
    expect(passed.match(/data-testid="next-run"/g)).toHaveLength(1);
    expect(passed.indexOf('data-testid="next-run"')).toBeLessThan(passed.indexOf("<h1"));
    expect(passed).toContain('href="/ro/evenimente/alergare-pe-deal-2026-12-30"');
    const ahead = await markup(withClientWords(await open("alergare-pe-deal-2026-12-30"), "ro"));
    expect(ahead).toContain("<h1");
    expect(ahead).not.toContain('data-testid="next-run"');
  });

  it("in English names the English one, at its own address", async () => {
    language = "en";
    expect(await nextOf("alergare-pe-deal-en")).toMatchObject({ slug: "alergare-pe-deal-2026-12-30-en", title: "Hill run" });
  });

  it("says nothing on a date still ahead", async () => {
    expect(await nextOf("alergare-pe-deal-2026-12-30")).toBeNull();
  });

  it("passes over a cancelled date; its own page, once its day is behind, leads on as well", async () => {
    await seed("alta-alergare-anulata", { ro: "Altă alergare", en: "Another run" }, "2026-12-16T17:00:00.000Z", { eventStatus: "CANCELLED" });
    await seed("alta-alergare-anulata-2", { ro: "Altă alergare", en: "Another run" }, "2026-12-29T17:00:00.000Z", { eventStatus: "CANCELLED" });
    await seed("alta-alergare-buna", { ro: "Altă alergare", en: "Another run" }, "2027-01-05T17:00:00.000Z");
    expect(await nextOf("alta-alergare-anulata")).toMatchObject({ slug: "alta-alergare-buna" });
  });

  it("on a race held once, leads to the club's next run", async () => {
    await seed("cursa-de-toamna", { ro: "Cursa de toamnă", en: "The autumn race" }, "2026-11-21T08:00:00.000Z", { type: "RACE", eventStatus: "COMPLETED" });
    expect(await nextOf("cursa-de-toamna")).toMatchObject({ slug: "alergare-de-luni" });
  });

  it("says nothing on a members' own event, whose zone has its own next run, though it has passed", async () => {
    await seed("tura-membrilor", { ro: "Tura membrilor", en: "The members' run" }, "2026-12-09T17:00:00.000Z", { membersOnly: true });
    const page = await open("tura-membrilor", async () => findPublishedEventBySlug(db as never, "ro", "tura-membrilor", "members"));
    expect(find(page, EventPageView)?.props).toMatchObject({ membersOnly: true });
    expect(leadsTo(page)).toBeNull();
  });

  it("is left out while the database is away, and never takes the page with it", async () => {
    state.away = true;
    expect(await nextOf("alergare-pe-deal")).toBeNull();
  });

  it("never names a run for the members alone, a draft or one whose date is to be announced", async () => {
    await resetTables(db);
    await seed("alergare-pe-deal", HILL, "2026-09-23T16:00:00.000Z");
    await seed("alergare-pe-deal-membri", HILL, "2026-12-30T17:00:00.000Z", { membersOnly: true });
    await seed("alergare-pe-deal-ciorna", HILL, "2026-12-31T17:00:00.000Z", { editorialStatus: "DRAFT", publishedAt: null });
    await seed("alergare-pe-deal-candva", HILL, "2027-01-02T17:00:00.000Z", { dateToBeAnnounced: true });
    expect(await nextOf("alergare-pe-deal")).toBeNull();
  });
});

describe("§1140 «Următoarea alergare», the box", () => {
  const next = { type: "GROUP_RUN" as const, title: "Alergare pe deal", slug: "alergare-pe-deal-2026-12-30", startsAt: new Date("2026-12-30T17:00:00.000Z"), timezone: "Europe/Bucharest" };

  it("says the day and the hour, the name, and has one button to its page", async () => {
    const html = await markup(createElement(NextRunCallout, { event: next, locale: "ro" }));
    expect(html).toMatch(/<section[^>]*aria-label="Următoarea alergare"/);
    expect(html).toMatch(/>Miercuri, 30 dec\. 2026(?:<!-- -->)? · (?:<!-- -->)?19:00</);
    expect(html).toContain(">Alergare pe deal<");
    expect(html).toMatch(/<a[^>]*href="\/ro\/evenimente\/alergare-pe-deal-2026-12-30"[^>]*>Vezi alergarea<svg/);
    expect(html.match(/<a /g)).toHaveLength(1);
    // Above the page's own h1, so it is no heading.
    expect(html).not.toMatch(/<h[1-6]/);
  });

  it("says it in English, and calls a coffee an event", async () => {
    language = "en";
    const run = await markup(createElement(NextRunCallout, { event: { ...next, title: "Hill run", slug: "hill-run" }, locale: "en" }));
    expect(run).toContain('aria-label="Next run"');
    expect(run).toMatch(/>Wednesday, 30 Dec 2026(?:<!-- -->)? · (?:<!-- -->)?19:00</);
    expect(run).toContain(">See the run<svg");
    const coffee = await markup(createElement(NextRunCallout, { event: { ...next, type: "COFFEE", title: "Coffee" }, locale: "en" }));
    expect(coffee).toContain('aria-label="Next event"');
    expect(coffee).toContain(">See the event<svg");
  });
});
