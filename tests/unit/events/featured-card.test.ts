import { existsSync, readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicEvent } from "@/modules/events/repository";

/**
 * §470 — the featured event is the first card of the listing's grid, at the grid's one width.
 *
 * The owner, 2026-09-26, of the hero that stood across the page above the cards: "vreau doar sa
 * fie primul, nu neaparat mai lat pe desktop, e ok sa afisam 2 sau 3 carduri, dar toate cardurile
 * trebuie sa aiba aceeasi latime". So the lead is `EventCard` with `featured`: the card's own
 * structure, told apart by its frame and background — and, in the club's race week (§78), the countdown and the
 * desk's sentence once registration has closed. It had a «Alergarea principală» chip from 2026-10-10 to 2026-10-16;
 * the owner: «când am „alergarea principală” nu vreau și încă un cip, îmi e suficient acel border» — the frame says it
 * to the eye, and the same words are visually hidden in the title's heading for a screen reader.
 * The page draws it as the first `<li>` of the one grid the other cards are in.
 */
let currentLocale: "ro" | "en" = "ro";

vi.mock("next-intl/server", async () => {
  const { createFormatter, createTranslator } = await import("next-intl");
  const ro = (await import("../../../messages/ro.json")).default;
  const en = (await import("../../../messages/en.json")).default;
  return {
    getTranslations: async (namespace: string) =>
      createTranslator({ locale: currentLocale, messages: currentLocale === "ro" ? ro : en, namespace: namespace as "Event" }),
    getFormatter: async () => createFormatter({ locale: currentLocale, timeZone: "Europe/Bucharest" }),
    getLocale: async () => currentLocale,
  };
});

vi.mock("@/i18n/navigation", () => {
  type Href = { pathname?: string; params?: { slug?: string } };
  const path = (href: Href) => `/${currentLocale}/${href.pathname?.startsWith("/gallery") ? "galerie" : "evenimente"}/${href.params?.slug ?? ""}`;
  return {
    getPathname: ({ href }: { href: Href }) => path(href),
    Link: ({ href, children }: { href: Href; children: ReactNode }) => createElement("a", { href: path(href) }, children),
  };
});

const { default: EventCard } = await import("@/modules/events/ui/EventCard");

afterEach(() => {
  currentLocale = "ro";
});

const NOW = new Date("2026-09-24T09:00:00.000Z");

/**
 * The club's race three days out — Sunday 27 September, 10:00 in Brașov — its registration closed
 * a moment ago, so no availability is read (only an open internal event costs a read, §409).
 */
function race(overrides: Partial<PublicEvent> = {}): PublicEvent {
  return {
    id: "55555555-5555-5555-5555-555555555555",
    type: "RACE",
    surface: "TRAIL",
    eventStatus: "SCHEDULED",
    startsAt: new Date("2026-09-27T07:00:00Z"),
    endsAt: null,
    raceStartsAt: null,
    timezone: "Europe/Bucharest",
    mapUrl: null,
    routeUrl: null,
    stravaEventUrl: null,
    facebookEventUrl: null,
    coHosts: null,
    coHostName: null,
    coHostUrl: null,
    featured: true,
    isSpecial: false,
    distanceMeters: 10000,
    elevationGainMeters: 300,
    registrationMode: "INTERNAL",
    registrationOpensAt: null,
    registrationClosesAt: new Date(NOW.getTime() - 1),
    externalRegistrationUrl: null,
    externalProvider: null,
    minAge: 14,
    slug: "crosul-aniversar",
    title: "Crosul aniversar",
    excerpt: "Cursa aniversară a clubului.",
    excerptJson: null,
    locationName: "Poiana Brașov",
    locationAddress: null,
    locationToBeAnnounced: false,
    difficultyLevel: 5,
    costType: "FREE",
    costAmount: null,
    costUrl: null,
    publishedAt: new Date("2026-09-01T10:00:00Z"),
    ...overrides,
  } as PublicEvent;
}

async function markup(node: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}

const RACE_WEEK = { raceWeekDays: 7 };
const card = (event: PublicEvent, featured?: { raceWeekDays: number }) => markup(createElement(EventCard, { event, index: 0, now: NOW, featured }));

// `[\s\S]` rather than the `s` flag: `next build` type-checks the tests against an older target.
const withoutStyles = (html: string) => html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
const chipLabels = (html: string) => [...withoutStyles(html).matchAll(/class="MuiChip-label[^"]*"[^>]*>(?:<span aria-hidden="true">)?([^<]*)</g)].map((match) => match[1]);
/** The `<li>`'s own Emotion class, and every rule Emotion emitted for it. */
function cardRules(html: string): string {
  const cls = /<li\b[^>]*class="[^"]*\b(css-[\w-]+)"/.exec(html)?.[1] ?? "";
  expect(cls).not.toBe("");
  return [...html.matchAll(new RegExp(`\\.${cls}([^{]*)\\{([^}]*)\\}`, "g"))].map(([, selector, body]) => `${selector}{${body}}`).join("\n");
}

describe("§470 the featured event is a card like the others", () => {
  it("draws no «Alergarea principală» chip, keeps the frame, and says the words to a screen reader in the title's heading (§470 amended)", async () => {
    const html = withoutStyles(await card(race(), RACE_WEEK));
    // No chip carries the words: the first chip is what the event is («Concurs»), as on any card.
    expect(chipLabels(html)).not.toContain("Alergarea principală");
    expect(chipLabels(html)[0]).toBe("Concurs");
    expect(html).toMatch(/<li\b[^>]*data-featured="true"/);
    expect(html).toMatch(/<section\b[^>]*aria-labelledby="featured-event-title"/);
    // The words are in the heading, before the link, in a visually hidden span; the section is named by that heading
    // and the link's own name is exactly its visible title.
    expect(html).toMatch(
      /<h2\b[^>]*id="featured-event-title"[^>]*>\s*<span class="[^"]*">Alergarea principală: <\/span><a href="\/ro\/evenimente\/crosul-aniversar">Crosul aniversar<\/a>/,
    );
    // The frame stays: the featured card's own class, the one that says it to the eye.
    expect(cardRules(await card(race(), RACE_WEEK))).toContain("box-shadow:0 0 0 1px var(--mui-palette-primary-main)");
    currentLocale = "en";
    const english = withoutStyles(await card(race(), RACE_WEEK));
    expect(chipLabels(english)).not.toContain("Featured event");
    expect(english).toMatch(/<span class="[^"]*">Featured event: <\/span><a href="\/en\/evenimente\/crosul-aniversar">Crosul aniversar<\/a>/);
  });

  it("hides those words with the one visually hidden rule, never display:none, so a screen reader still reads them", async () => {
    const raw = await card(race(), RACE_WEEK);
    const cls = /<span class="([^"]*)">Alergarea principală: <\/span>/.exec(raw)?.[1] ?? "";
    expect(cls).not.toBe("");
    const rule = [...raw.matchAll(new RegExp(`\\.${cls.split(" ").pop()}\\{([^}]*)\\}`, "g"))].map((match) => match[1]).join(";");
    expect(rule).toContain("clip:rect(0 0 0 0)");
    expect(rule).toContain("position:absolute");
    expect(rule).not.toMatch(/display:\s*none|visibility:\s*hidden/);
  });

  it("a card that is not the lead has neither the chip, the hidden words nor the frame", async () => {
    const html = withoutStyles(await card(race({ featured: false })));
    expect(html).not.toContain("Alergarea principală");
    expect(html).not.toMatch(/data-featured/);
    expect(html).toMatch(/<h2\b[^>]*>\s*<a href="\/ro\/evenimente\/crosul-aniversar">Crosul aniversar<\/a>/);
  });

  it("is the card's own structure: the same facts, door and markup as the same event unfeatured, save the frame, the hidden words and race week", async () => {
    // Out of race week (three weeks out), the one difference is the frame and the words only a screen reader hears.
    const later = race({ startsAt: new Date("2026-10-18T07:00:00Z") });
    const plain = withoutStyles(await card(later));
    const lead = withoutStyles(await card(later, RACE_WEEK));
    const strip = (html: string) =>
      html
        .replace(/ class="[^"]*"/g, "")
        .replace(/ data-featured="true"/, "")
        .replace(/<section aria-labelledby="featured-event-title"/, "<div")
        .replace(/<\/section>/, "</div>")
        .replace(/ id="featured-event-title"/, "")
        .replace(/<span>Alergarea principală: <\/span>/, "");
    const fromTitle = (html: string) => strip(html).slice(strip(html).indexOf("<h2"));
    expect(lead).not.toContain('data-testid="race-week-countdown"');
    expect(chipLabels(lead)).toEqual(chipLabels(plain));
    expect(fromTitle(lead)).toBe(fromTitle(plain));
  });

  it("counts down in race week and sends the registered to the desk once registration has closed (§78)", async () => {
    const html = withoutStyles(await card(race(), RACE_WEEK));
    const countdown = /data-testid="race-week-countdown"[^>]*>([^<]*)</.exec(html)?.[1] ?? "";
    expect(countdown).toMatch(/^În 3 zile, duminică, 27 sept\. 2026/);
    expect(html).toContain("Înscrierile s-au închis — vino la masă cu QR-ul din email.");
    // The same race, not the lead: no countdown, and the plain closed sentence.
    const plain = withoutStyles(await card(race()));
    expect(plain).not.toContain("race-week-countdown");
    expect(plain).not.toContain("vino la masă");
    expect(plain).toContain("Înscrierile s-au închis");
  });

  it("frames the lead in the club's blue with the hero's gradient, and one frame per card — special says so by its chip", async () => {
    const rules = cardRules(await card(race({ isSpecial: true }), RACE_WEEK));
    // Two pixels of blue without a pixel of the card's width: the border recoloured, and a ring
    // outside it that takes no room — the lead is exactly as wide as every other card, inside too.
    expect(rules).not.toMatch(/border-width/);
    expect(rules).toContain("box-shadow:0 0 0 1px var(--mui-palette-primary-main)");
    expect(rules).toMatch(/border-color:var\(--mui-palette-primary-main\)|border-color:#1976d2/);
    expect(rules).toContain("linear-gradient");
    expect(rules).not.toContain("--mui-palette-secondary-main");
    expect(chipLabels(withoutStyles(await card(race({ isSpecial: true }), RACE_WEEK)))).toContain("Ediție specială");
  });
});

describe("§1039 the card's doors: «Vezi clasamentul» and «Album foto» beside the full description", () => {
  // A button's words sit in a box inside its link, and a phone's short ones beside them: the link's own name is its `aria-label` then (§1156).
  const doors = (html: string) =>
    [...withoutStyles(html).matchAll(/<a\b([^>]*)>(?:<span\b[^>]*>)?<svg\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>([\s\S]*?)<\/a>/g)].map(
      ([, attributes, words]) => `${/aria-label="([^"]*)"/.exec(attributes)?.[1] ?? words.replace(/<[^>]*>/g, "")} → ${/href="([^"]*)"/.exec(attributes)?.[1]}`,
    );
  const doorCard = (props: { resultsChip?: boolean; albumSlug?: string | null }) =>
    markup(createElement(EventCard, { event: race({ featured: false }), index: 0, now: NOW, ...props }));

  it("draws the full description alone when the results are not on show and no album is published", async () => {
    expect(doors(await doorCard({}))).toEqual(["Descrierea completă a evenimentului → /ro/evenimente/crosul-aniversar"]);
  });

  it("adds «Vezi clasamentul» to the page's #clasament under the chip's own rule, and «Album foto» to the event's album", async () => {
    expect(doors(await doorCard({ resultsChip: true, albumSlug: "crosul-2026" }))).toEqual([
      "Descrierea completă a evenimentului → /ro/evenimente/crosul-aniversar",
      "Vezi clasamentul → /ro/evenimente/crosul-aniversar#clasament",
      "Album foto — se deschide într-o filă nouă → /ro/evenimente/crosul-aniversar#galerie",
    ]);
    currentLocale = "en";
    expect(doors(await doorCard({ resultsChip: true, albumSlug: "crosul-2026" }))).toEqual([
      "Full event description → /en/evenimente/crosul-aniversar",
      "See the results → /en/evenimente/crosul-aniversar#clasament",
      "Photo album — opens in a new tab → /en/evenimente/crosul-aniversar#galerie",
    ]);
  });

  it("picks each event's newest published album, and none for an album the public cannot see linked", async () => {
    const { albumSlugsByEvent } = await import("@/modules/content/gallery/repository");
    const event = (id: string, title: string) => ({ id, type: "RACE", title });
    const slugs = albumSlugsByEvent(
      [
        { eventId: "e1", slug: "newest" },
        { eventId: null, slug: "free" },
        { eventId: "e1", slug: "older" },
        { eventId: "e2", slug: "other" },
      ],
      [event("e1", "Crosul"), event("e2", "Semimaratonul"), event("e3", "Fără poze")],
    );
    expect([...slugs]).toEqual([
      ["e1", "newest"],
      ["e2", "other"],
    ]);
  });

  it("§1144 shows an album linked to one date on every date of its series, a date's own first", async () => {
    const { albumsOfEvent, albumSlugsByEvent } = await import("@/modules/content/gallery/repository");
    const { seriesKey } = await import("@/modules/events/domain/series");
    const monday = (id: string, title = "Happy Monday") => ({ id, type: "GROUP_RUN", title });
    const series = seriesKey(monday("m1"));
    const albums = [
      { eventId: "m1", eventSeries: series, slug: "comun" },
      { eventId: "r1", eventSeries: seriesKey({ type: "RACE", title: "Crosul" }), slug: "cros" },
      { eventId: "m2", eventSeries: series, slug: "al-doilea" },
      { eventId: null, eventSeries: null, slug: "liber" },
    ];
    const slugsOf = (event: ReturnType<typeof monday>) => albumsOfEvent(albums, event).map((album) => album.slug);
    expect(slugsOf(monday("m1"))).toEqual(["comun", "al-doilea"]);
    expect(slugsOf(monday("m2"))).toEqual(["al-doilea", "comun"]);
    // A Monday still to come, with no album of its own; the title's case and spacing do not matter (§113).
    expect(slugsOf(monday("m3", "happy  Monday "))).toEqual(["comun", "al-doilea"]);
    // Another run, and a race with the same name, are not the series.
    expect(slugsOf(monday("w1", "Alergarea de miercuri"))).toEqual([]);
    expect(albumsOfEvent(albums, { id: "x", type: "RACE", title: "Happy Monday" })).toEqual([]);
    expect([...albumSlugsByEvent(albums, [monday("m2"), monday("m3"), monday("w1", "Alergarea de miercuri")])]).toEqual([
      ["m2", "al-doilea"],
      ["m3", "comun"],
    ]);
  });

  it("§1158 shows a run's album on a date of its repetition that goes by another title, after the albums of its own title", async () => {
    const { albumsOfEvent, albumSlugsByEvent } = await import("@/modules/content/gallery/repository");
    const { seriesKey } = await import("@/modules/events/domain/series");
    const wednesday = (id: string, title = "Running Up That Hilly Tâmpa") => ({ id, type: "GROUP_RUN", title });
    const dates = ["w1", "w2", "w3", "w4"];
    const albums = [
      { eventId: "w4", eventSeries: seriesKey(wednesday("w4", "Running Up That Hilly (Cetate)")), eventDates: dates, slug: "cetate" },
      { eventId: "w1", eventSeries: seriesKey(wednesday("w1")), eventDates: dates, slug: "tampa" },
      // A saved copy from before the field, and an album of no event.
      { eventId: "r1", eventSeries: "RACE\ncrosul", slug: "cros" },
      { eventId: null, eventSeries: null, eventDates: null, slug: "liber" },
    ];
    const slugsOf = (event: ReturnType<typeof wednesday>) => albumsOfEvent(albums, event).map((album) => album.slug);
    expect(slugsOf(wednesday("w3", "Ediția de iarnă"))).toEqual(["cetate", "tampa"]);
    expect(slugsOf(wednesday("w4", "Running Up That Hilly (Cetate)"))).toEqual(["cetate", "tampa"]);
    // Its own title's album stays first, and is the one the card's button stands for.
    expect(slugsOf(wednesday("w2"))).toEqual(["tampa", "cetate"]);
    expect(albumSlugsByEvent(albums, [wednesday("w2")]).get("w2")).toBe("tampa");
    // An event outside the repetition shows neither.
    expect(slugsOf(wednesday("x", "Alt eveniment"))).toEqual([]);
  });

  it("§1158 opens «Album foto» in a new tab and says so, and the card's other doors in the same one", async () => {
    const anchors = [...(await doorCard({ resultsChip: true, albumSlug: "crosul-2026" })).matchAll(/<a\b[^>]*>/g)].map(([tag]) => tag);
    const album = anchors.filter((tag) => tag.includes("#galerie"));
    expect(album).toHaveLength(1);
    expect(album[0]).toContain('target="_blank"');
    expect(album[0]).toContain('rel="noopener"');
    expect(album[0]).toContain('aria-label="Album foto — se deschide într-o filă nouă"');
    expect(anchors.filter((tag) => tag.includes("#clasament"))[0]).not.toContain("target=");
  });
});

describe("§470 the listing draws the lead as the first card of its one grid", () => {
  const page = readFileSync("src/app/[locale]/events/page.tsx", "utf8");
  const body = page.slice(page.indexOf("async function ListingBody"));

  it("puts the featured card first in the same `<ul>` as every other card, with no span of its own", () => {
    const grid = body.indexOf('<Box component="ul" sx={CARD_GRID_SX}');
    const lead = body.indexOf("featured={{ raceWeekDays }}");
    const rest = body.indexOf("{cards.map(");
    expect(grid).toBeGreaterThan(0);
    expect(lead).toBeGreaterThan(grid);
    expect(rest).toBeGreaterThan(lead);
    // Same width: nothing on the page or the card lets one card take more than its column.
    expect(page).not.toMatch(/gridColumn|span \d/);
    expect(readFileSync("src/modules/events/ui/EventCard.tsx", "utf8")).not.toMatch(/gridColumn|span \d/);
  });

  it("has no hero and no «Toate evenimentele» fold any more", () => {
    expect(existsSync("src/modules/events/ui/FeaturedEventHero.tsx")).toBe(false);
    expect(page).not.toContain("FeaturedEventHero");
    expect(page).not.toContain('data-testid="other-events"');
    expect(page).not.toContain("othersCount");
  });

  it("gives the upcoming grid, the «Data se anunță» section (§533) and the past fold one grid (`CARD_GRID_SX`): one to three equal columns", () => {
    // The past fold moved to a module of its own (§602), the same grid.
    const pastFold = readFileSync("src/modules/events/ui/PastEvents.tsx", "utf8");
    expect(page.match(/sx=\{CARD_GRID_SX\}/g)).toHaveLength(2); // §1045: a past race with results leads inside the upcoming grid, never a grid of its own
    expect(pastFold.match(/sx=\{CARD_GRID_SX\}/g)).toHaveLength(1);
    expect(page).toContain("<PastEvents");
    // The grid itself lives beside the card's shape since §579, where the editor's preview draws it too.
    expect(page).toContain('import { CARD_GRID_SX } from "@/modules/events/ui/card-layout";');
    expect(readFileSync("src/modules/events/ui/card-layout.ts", "utf8")).toContain('gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))", xl: "repeat(3, minmax(0, 1fr))" }');
  });
});
