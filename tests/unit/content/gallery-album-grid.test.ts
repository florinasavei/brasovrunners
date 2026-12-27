import { createTranslator } from "next-intl";
import { createElement, type ReactNode } from "react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ro from "../../../messages/ro.json";
import type { PublicAlbumSummary } from "@/modules/content/gallery/repository";

/**
 * BR-REQ-054-01, §434, §1144: the public gallery lists event albums and free albums, one section per
 * event: the event's title once, above its albums; the free albums last. A card keeps its title, its
 * date and its photo count, and never names the event.
 */
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: "ro", messages: (ro as Record<string, object>)[namespace] as Record<string, string>, namespace: undefined }),
  getLocale: async () => "ro",
}));
// The card's link needs the router's locale context; the words are what is under test.
vi.mock("@/shared/ui/CardLink", () => ({ default: ({ children }: { children: ReactNode }) => createElement("a", null, children) }));

const { default: AlbumGrid } = await import("@/app/[locale]/gallery/AlbumGrid");
const { default: AlbumsByEvent } = await import("@/app/[locale]/gallery/AlbumsByEvent");

function album(overrides: Partial<PublicAlbumSummary>): PublicAlbumSummary {
  return {
    id: "a",
    slug: "a",
    title: "Album",
    description: null,
    takenOn: new Date("2026-09-12T12:00:00.000Z"),
    updatedAt: new Date("2026-09-12T12:00:00.000Z"),
    externalUrl: null,
    photoCount: 3,
    coverThumbUrl: null,
    coverWebUrl: null,
    coverWidth: null,
    coverHeight: null,
    eventTitle: null,
    eventId: null,
    ...overrides,
  };
}

describe("the gallery's album cards (§434)", () => {
  it("dates and counts an event's album and a free one alike, and names the event on neither (§1144)", async () => {
    const html = renderToStaticMarkup(
      await AlbumGrid({
        albums: Promise.resolve([
          album({ id: "e", slug: "e", title: "Poze de la concurs", eventTitle: "Crosul Tâmpei", photoCount: 12 }),
          album({ id: "f", slug: "f", title: "Alergare de grup", takenOn: new Date("2026-09-05T12:00:00.000Z"), photoCount: 5 }),
        ]),
      }),
    );

    const cards = html.split("<li").slice(1);
    expect(cards).toHaveLength(2);
    const [eventCard, freeCard] = cards;

    expect(eventCard).not.toContain("Crosul Tâmpei");
    expect(eventCard).toContain("Poze de la concurs");
    expect(eventCard).toContain("12 fotografii");
    expect(eventCard).toContain("12 sept. 2026");
    expect(freeCard).toContain("Alergare de grup");
    expect(freeCard).toContain("5 fotografii");
    expect(freeCard).toContain("5 sept. 2026");
    // The title, then one line.
    for (const card of cards) expect(card.match(/<p /g)).toHaveLength(1);
  });

  it("§1041 says the photos are coming on an album published before its first one, never «0 fotografii»", async () => {
    const html = renderToStaticMarkup(await AlbumGrid({ albums: Promise.resolve([album({ photoCount: 0 })]) }));
    expect(html).toContain("Pozele vin în curând");
    expect(html).not.toContain("0 fotografii");
    expect(html).not.toContain("<img");
  });
});

describe("§1144 the gallery by event", () => {
  /** The page's words, a line per element: the sections hold async grids, which only the streaming renderer waits for. */
  const lines = async (albums: PublicAlbumSummary[]) => {
    const stream = await renderToReadableStream(createElement(AlbumsByEvent, { albums: Promise.resolve(albums) }));
    await stream.allReady;
    const html = (await new Response(stream).text()).replace(/<style[^>]*>[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, "");
    return { html, lines: [...html.matchAll(/<(h2|h3|p)\b[^>]*>([^<]*)</g)].map(([, tag, words]) => `${tag} ${words}`) };
  };
  const day = (iso: string) => new Date(`${iso}T12:00:00.000Z`);
  const cross = { eventId: "e1", eventSeries: "RACE\ncrosul", eventTitle: "Crosul Aniversar", takenOn: day("2026-11-21"), photoCount: 0, externalUrl: "https://photos.example.test/1" };
  const monday = { eventSeries: "GROUP_RUN\nhappy monday", eventTitle: "Happy Monday", photoCount: 4 };

  it("says each event once over its albums, newest event first, a series' dates together, and the free albums last", async () => {
    const page = await lines([
      album({ id: "0", title: "Poze de grup", takenOn: day("2026-12-20") }),
      album({ id: "1", title: "Luni, 14", ...monday, eventId: "m2", takenOn: day("2026-12-14") }),
      album({ id: "2", title: "Foto Ana", ...cross }),
      album({ id: "3", title: "Foto Dan", ...cross }),
      album({ id: "4", title: "Luni, 9", ...monday, eventId: "m1", takenOn: day("2026-11-09") }),
    ]);
    expect(page.lines).toEqual([
      "h2 Happy Monday",
      "p 2 albume",
      "h3 Luni, 14",
      "p Luni, 14 dec. 2026 · 4 fotografii",
      "h3 Luni, 9",
      "p Luni, 9 nov. 2026 · 4 fotografii",
      // Several albums of one day: the day is said once, over them.
      "h2 Crosul Aniversar",
      "p Sâmbătă, 21 nov. 2026 · 2 albume",
      "h3 Foto Ana",
      "p pe Google Photos",
      "h3 Foto Dan",
      "p pe Google Photos",
      "h2 Alte albume",
      "p 1 album",
      "h3 Poze de grup",
      "p Duminică, 20 dec. 2026 · 3 fotografii",
    ]);
    expect(page.html.match(/<section[^>]*aria-labelledby="album-group-\d"/g)).toHaveLength(3);
  });

  it("draws only the page's first covers at once, whatever their section", async () => {
    const cover = { coverThumbUrl: "https://media.example.test/thumb.webp" };
    const page = await lines(["1", "2", "3", "4"].map((id) => album({ id, ...cover, eventId: id, eventSeries: id, eventTitle: `Evenimentul ${id}` })));
    expect([...page.html.matchAll(/loading="(\w+)"/g)].map((match) => match[1])).toEqual(["eager", "eager", "eager", "lazy"]);
  });

  it("is the grid alone while no album is of an event, and says so when there is none", async () => {
    expect((await lines([album({ title: "Poze de grup" })])).lines).toEqual(["h2 Poze de grup", "p Sâmbătă, 12 sept. 2026 · 3 fotografii"]);
    expect((await lines([])).lines).toEqual(["p Nu există încă albume publicate."]);
  });
});
