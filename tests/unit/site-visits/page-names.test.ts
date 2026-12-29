import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Locale, routing } from "@/i18n/routing";
import { publicPageOf } from "@/modules/site-visits/domain/pages";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

/** §1134 — «Statistici» calls every counted page by the name the site gives it, and one it has no name for by none. */
type Row = { id: string; slug: string; title: string };
const lists = vi.hoisted(() => ({ events: {} as Record<string, unknown[]>, pages: {} as Record<string, unknown[]>, albums: {} as Record<string, unknown[]> }));
const off = vi.hoisted(() => new Set<string>());
vi.mock("next-intl/server", async () => (await import("../../helpers/intl-server")).intlServerMock);
vi.mock("@/modules/public-cache/reads", () => ({
  cachedPublishedEventNames: async (locale: string) => lists.events[locale] ?? [],
  cachedPublishedPages: async (locale: string) => lists.pages[locale] ?? [],
  cachedPublishedAlbums: async (locale: string) => lists.albums[locale] ?? [],
}));
// The menu's and the footer's own answers: everything is on the site but what a test takes off.
vi.mock("@/modules/content/menu/on-site", async () => {
  const { MENU_SECTION_KEYS } = await import("@/modules/content/menu/order");
  return {
    menuSectionsOnSite: async () => Object.fromEntries(MENU_SECTION_KEYS.map((key) => [key, !off.has(key)])),
    membersOnSite: async () => !off.has("members"),
  };
});

const { PAGE_NAMES, pageNames } = await import("@/modules/site-visits/page-names");

/** Every public page's address in each language, as the routing table writes it, a slug standing for any. */
const COUNTED = Object.entries(routing.pathnames as Record<string, string | Record<string, string>>).flatMap(([route, shown]) =>
  routing.locales.flatMap((locale) => {
    const page = publicPageOf(`/${locale}${typeof shown === "string" ? shown : shown[locale]}`.replace("[slug]", "some-slug"));
    return page ? [{ ...page, asked: route }] : [];
  }),
);

beforeEach(() => {
  off.clear();
  const rows = (...given: Row[]) => given;
  lists.events = {
    ro: rows({ id: "e1", slug: "alergare-de-marti", title: "Alergare de marți" }, { id: "e2", slug: "cros-aniversar", title: "Cros aniversar" }),
    en: rows({ id: "e1", slug: "tuesday-run", title: "Tuesday run" }, { id: "e2", slug: "anniversary-race", title: "Anniversary race" }),
  };
  lists.pages = { ro: rows({ id: "p1", slug: "cum-ajungi", title: "Cum ajungi" }), en: rows({ id: "p1", slug: "getting-here", title: "Getting here" }) };
  lists.albums = { ro: rows({ id: "a1", slug: "cros-aniversar", title: "Cros aniversar" }), en: rows({ id: "a1", slug: "anniversary-race", title: "Anniversary race" }) };
});

const named = async (locale: Locale, address: string) => (await pageNames(locale))(address);

describe("§1134 the names of the counted pages", () => {
  it("has one for every counted page with an address of its own but the anonymous form, and none for a page that is not counted", () => {
    const own = new Set(COUNTED.filter(({ slug }) => slug === null).map(({ route }) => route));
    expect(own.size).toBeGreaterThan(10);
    // «Spune-ne ceva» (§676): how often it is opened is for the club, on «Vizitatori».
    expect([...own].filter((route) => !(route in PAGE_NAMES)), "a counted page without a name: add it to PAGE_NAMES").toEqual(["/contact/feedback"]);
    expect(Object.keys(PAGE_NAMES).filter((route) => !own.has(route)), "a name for a page that is not counted").toEqual([]);
  });

  it("knows whose slug it is on every other: an event's, an album's or a club page's", () => {
    const kinds = new Set(COUNTED.filter(({ slug }) => slug !== null).map(({ route }) => (route.startsWith("/events/") ? "event" : route.startsWith("/gallery/") ? "album" : route)));
    expect([...kinds].sort()).toEqual(["/pages/[slug]", "album", "event"]);
  });

  it("answers in the reader's language whichever language the page was opened in, with that language's address", async () => {
    expect(await named("ro", "/en/calendar")).toEqual({ title: ro.Site.nav.calendar, href: "/ro/calendar" });
    expect(await named("en", "/ro/evenimente")).toEqual({ title: en.Site.nav.events, href: "/en/events" });
    expect(await named("en", "/ro/evenimente/alergare-de-marti")).toEqual({ title: "Tuesday run", href: "/en/events/tuesday-run" });
    expect(await named("ro", "/en/pages/getting-here")).toEqual({ title: "Cum ajungi", href: "/ro/pagini/cum-ajungi" });
    expect(await named("ro", "/ro")).toEqual({ title: ro.Statistics.home, href: "/ro" });
  });

  it("calls an event's form by the event, and an album apart from the event it is of", async () => {
    const event = { title: "Cros aniversar", href: "/ro/evenimente/cros-aniversar" };
    expect(await named("ro", "/ro/evenimente/cros-aniversar")).toEqual(event);
    expect(await named("ro", "/en/events/anniversary-race/register")).toEqual(event);
    expect(await named("ro", "/ro/galerie/cros-aniversar")).toEqual({ title: "Galerie: Cros aniversar", href: "/ro/galerie/cros-aniversar" });
  });

  it("has none for a page the club took off the site, whatever it was opened before, and one again once it is back", async () => {
    const pages = { "/ro/galerie": "gallery", "/ro/contact": "contact", "/ro/echipa": "team", "/ro/intrebari": "faq", "/ro/unelte": "tools", "/ro/despre-noi": "about", "/ro/membri": "members" };
    for (const [address, key] of Object.entries(pages)) {
      const name = await named("ro", address);
      expect(name, address).toEqual({ title: expect.any(String), href: address });
      off.add(key);
      expect(await named("ro", address), address).toBeNull();
      expect(await named("ro", "/ro/calendar"), address).not.toBeNull();
      off.clear();
    }
  });

  it("has none for an address nobody published, one that is no page of the site, or a slug of the other language", async () => {
    for (const address of ["/ro/evenimente/cumpara-ceva-aici", "/ro/pagini/nu-exista", "/ro/galerie/nu-exista", "/ro/evenimente/tuesday-run", "/ro/contact/spune-ne", "/ro/admin", "/ro/nu-exista", "", "https://example.test/"]) {
      expect(await named("ro", address), address).toBeNull();
    }
    // An event off the site: published in neither list.
    lists.events = {};
    expect(await named("ro", "/ro/evenimente/cros-aniversar")).toBeNull();
  });
});
