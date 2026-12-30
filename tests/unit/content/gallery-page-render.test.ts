import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicAlbum, PublicAlbumSummary } from "@/modules/content/gallery/repository";
import { CLUB_NAME } from "@/theme/brand";

/**
 * §1147 — the gallery as a reader with no script gets it, a search engine's crawler above all (BR-REQ-070-03 criterion 1): every
 * album is in the page's own words, where the kept page once said «Se încarcă…» and held them in a hidden block for a script to
 * move. And an album's page says in one sentence which album it is, for a search result (BR-REQ-070-02 criterion 1).
 *
 * The catalogue is the real Romanian one; the public cache answers late, as a database does, and Next's navigation is stubbed.
 */
let albums: PublicAlbumSummary[] = [];
let one: Partial<PublicAlbum> | undefined;
const late = <T,>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 10));
vi.mock("@/modules/public-cache/reads", () => ({
  cachedPublishedAlbums: () => late(albums),
  cachedPublishedAlbumBySlug: async () => one,
  cachedPublishedAlbumTranslations: async () => [
    { locale: "ro", slug: "crosul" },
    { locale: "en", slug: "the-cross" },
  ],
}));
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = (await import("../../../messages/ro.json")).default;
  return {
    getTranslations: async (arg: string | { namespace: string }) =>
      createTranslator({ locale: "ro", messages, namespace: (typeof arg === "string" ? arg : arg.namespace) as "Gallery" }),
    setRequestLocale: () => undefined,
    getLocale: async () => "ro",
  };
});
vi.mock("next/navigation", () => ({ notFound: () => undefined, redirect: () => undefined, unstable_rethrow: () => undefined }));
vi.mock("@/i18n/navigation", () => ({ Link: ({ children }: { children: ReactNode }) => createElement("a", null, children), getPathname: ({ locale }: { locale: string }) => `/${locale}` }));
vi.mock("@/shared/ui/CardLink", () => ({ default: ({ children }: { children: ReactNode }) => createElement("a", null, children) }));

const { default: GalleryPage } = await import("@/app/[locale]/gallery/page");
const { default: AlbumPage, generateMetadata: albumMetadata } = await import("@/app/[locale]/gallery/[slug]/page");
const { default: AlbumGrid } = await import("@/app/[locale]/gallery/AlbumGrid");

const album = (title: string, overrides: Partial<PublicAlbumSummary> = {}): PublicAlbumSummary => ({
  id: title,
  slug: "a",
  title,
  description: null,
  takenOn: new Date("2026-11-21T12:00:00.000Z"),
  updatedAt: new Date("2026-11-21T12:00:00.000Z"),
  externalUrl: null,
  photoCount: 3,
  coverThumbUrl: null,
  coverWebUrl: null,
  coverWidth: null,
  coverHeight: null,
  eventTitle: null,
  eventId: null,
  eventSeries: null,
  ...overrides,
});

describe("§1147 the gallery without a script", () => {
  beforeEach(() => {
    albums = [];
  });

  it("has every album inside the page's own content, with nothing left in a hidden block", async () => {
    albums = [album("Foto Ana", { eventId: "e", eventTitle: "Crosul Aniversar", eventSeries: "RACE\ncrosul", externalUrl: "https://photos.example.test/1" }), album("Poze de grup")];
    // Read as it is sent, not once it is whole: what is left for later is what a script would have to move.
    const stream = await renderToReadableStream((await GalleryPage({ params: Promise.resolve({ locale: "ro" }) })) as ReactElement);
    const html = await new Response(stream).text();
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    for (const words of ["Crosul Aniversar", "Foto Ana", "Vezi pozele pe Google Photos", "Poze de grup"]) expect(main, words).toContain(words);
    expect(html).not.toMatch(/<template|<div hidden|Se încarcă/);
  });

  it("says so when there is no album yet", async () => {
    const stream = await renderToReadableStream((await GalleryPage({ params: Promise.resolve({ locale: "ro" }) })) as ReactElement);
    expect(await new Response(stream).text()).toContain("Nu există încă albume publicate.");
  });
});

describe("§323 «Vrei să te scoatem din album?» beside the album", () => {
  const draw = async (page: unknown) => {
    const stream = await renderToReadableStream(page as ReactElement);
    await stream.allReady;
    return new Response(stream).text();
  };
  const NOTE = 'data-testid="photos-notice"';

  it("stands above the gallery's albums, once", async () => {
    albums = [album("Foto Ana"), album("Foto Dan")];
    const html = await draw(await GalleryPage({ params: Promise.resolve({ locale: "ro" }) }));
    expect(html.split(NOTE)).toHaveLength(2);
    expect(html.indexOf(NOTE)).toBeLessThan(html.indexOf("Foto Ana"));
    expect(html).toContain("Vrei să te scoatem din album?");
    expect(html).toContain("Trimite-ne un mesaj");
  });

  it("stands after an album's Google Photos button and before its photographs, and as the last cell of an event's albums", async () => {
    one = { ...album("Foto Ana", { externalUrl: "https://photos.example.test/1", photoCount: 1 }), photos: [{ id: "p", position: 1, webUrl: "/w.webp", thumbUrl: "/t.webp", width: 4, height: 3 }] } as unknown as PublicAlbum;
    const html = await draw(await AlbumPage({ params: Promise.resolve({ locale: "ro", slug: "a" }) }));
    const order = ["Vezi pozele pe Google Photos", NOTE, '<a href="/w.webp"'].map((words) => html.indexOf(words));
    expect(order.every((at) => at > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).not.toContain("1 fotografii");

    const tab = await draw(await AlbumGrid({ albums: Promise.resolve([album("Foto Ana")]), notice: true }));
    expect(tab.indexOf(NOTE)).toBeGreaterThan(tab.indexOf("Foto Ana"));
    expect(await draw(await AlbumGrid({ albums: Promise.resolve([album("Foto Ana")]) }))).not.toContain(NOTE);
  });
});

describe("§1147 an album's sentence for a search engine", () => {
  const head = () => albumMetadata({ params: Promise.resolve({ locale: "ro", slug: "crosul" }) });

  it("names the album, its day and the club when the club wrote no description", async () => {
    one = album("Crosul Aniversar 2026 – foto Ana");
    expect(await head()).toMatchObject({
      title: "Crosul Aniversar 2026 – foto Ana",
      description: `Crosul Aniversar 2026 – foto Ana. Sâmbătă, 21 nov. 2026. Album foto ${CLUB_NAME}, de la alergările, concursurile și întâlnirile clubului.`,
    });
  });

  it("is the club's own words when it wrote them", async () => {
    one = album("Crosul Aniversar 2026", { description: "Pozele de la start." });
    expect((await head()).description).toBe("Pozele de la start.");
  });
});
