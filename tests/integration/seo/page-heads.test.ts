import { eq } from "drizzle-orm";
import { createTranslator } from "next-intl";
import type { Metadata } from "next";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { eventTranslations, events } from "@/db/schema/events";
import { galleryAlbums, galleryAlbumTranslations } from "@/db/schema/gallery";
import { findPublishedAlbumBySlug } from "@/modules/content/gallery/repository";
import { env } from "@/shared/config/env";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-070-02 criterion 1 (§1147) — a title and a description of its own on every page a search engine reads: a later date of a
 * run that repeats says which day it is, since its words are the run's. And the run's first date, its lasting address (§1122), has
 * a page that links it: the run's shared album. Against PGlite, through the event page's own `generateMetadata`.
 */
let db: TestDatabase;
let close: () => Promise<void>;
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("@/auth", () => ({ auth: async () => null, signIn: async () => {}, signOut: async () => {} }));
vi.mock("next-intl/server", () => {
  const translator = (locale: string, namespace: string) => createTranslator({ locale, messages: locale === "en" ? en : ro, namespace: namespace as "Gallery" });
  return {
    setRequestLocale: () => {},
    getLocale: async () => "ro",
    getMessages: async () => ro,
    getTranslations: async (arg: string | { locale: string; namespace: string }) => (typeof arg === "string" ? translator("ro", arg) : translator(arg.locale, arg.namespace)),
  };
});

const { generateMetadata: eventMetadata } = await import("@/app/[locale]/events/[slug]/page");
const { generateMetadata: aboutMetadata } = await import("@/app/[locale]/about/page");
const { generateMetadata: toolsMetadata } = await import("@/app/[locale]/tools/page");
const { generateMetadata: faqMetadata } = await import("@/app/[locale]/faq/page");
const { generateMetadata: statisticsMetadata } = await import("@/app/[locale]/statistics/page");

const NOW = new Date("2026-12-27T10:00:00.000Z");
const PUBLISHED = { type: "GROUP_RUN" as const, editorialStatus: "PUBLISHED" as const, publishedAt: NOW };

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
});
afterAll(async () => close());

/** The Monday run: its first date, two later ones, the last of them held under a name of its own. */
async function mondays() {
  const [first] = await db
    .insert(events)
    .values({ ...PUBLISHED, startsAt: new Date("2026-09-21T15:30:00.000Z"), repeatRule: { cadence: "WEEKLY", weekdays: [1], until: null } })
    .returning();
  const [later, renamed] = await db
    .insert(events)
    .values([
      { ...PUBLISHED, startsAt: new Date("2026-12-28T16:30:00.000Z"), repeatOf: first.id },
      { ...PUBLISHED, startsAt: new Date("2027-01-04T16:30:00.000Z"), repeatOf: first.id },
    ])
    .returning();
  const words = { seoTitle: "Alergare de luni", seoDescription: "Alergare de grup gratuită." };
  await db.insert(eventTranslations).values([
    { eventId: first.id, locale: "ro", slug: "luni", title: "Luni", ...words },
    { eventId: later.id, locale: "ro", slug: "luni-2026-12-28", title: "Luni", ...words },
    { eventId: renamed.id, locale: "ro", slug: "luni-2027-01-04", title: "Lunea colindelor" },
    { eventId: first.id, locale: "en", slug: "monday", title: "Monday", seoTitle: "Monday run" },
    { eventId: later.id, locale: "en", slug: "monday-2026-12-28", title: "Monday", seoTitle: "Monday run" },
  ]);
  return { first, later, renamed };
}

const head = (locale: string, slug: string) => eventMetadata({ params: Promise.resolve({ locale, slug }) });

describe("BR-REQ-070-02 criterion 1 a later date of a run that repeats (§1147)", () => {
  beforeEach(async () => {
    await resetTables(db);
  });

  it("says its day after the club's title and before the club's description, in the page's language", async () => {
    await mondays();
    expect(await head("ro", "luni-2026-12-28")).toMatchObject({
      title: { absolute: "Alergare de luni · 28 decembrie 2026" },
      description: "Luni, 28 dec. 2026, 18:30. Alergare de grup gratuită.",
      // The shared card keeps the club's words: its picture says the day.
      openGraph: { title: "Alergare de luni", description: "Alergare de grup gratuită." },
      alternates: { canonical: `${env.APP_BASE_URL}/ro/evenimente/luni-2026-12-28` },
    });
    // No description typed: the day alone, never an empty one.
    expect(await head("en", "monday-2026-12-28")).toMatchObject({ title: { absolute: "Monday run · 28 December 2026" }, description: "Monday, 28 Dec 2026, 18:30." });
  });

  it("leaves the run's first date, its lasting address, exactly as the club typed it", async () => {
    await mondays();
    expect(await head("ro", "luni")).toMatchObject({ title: "Alergare de luni", description: "Alergare de grup gratuită." });
  });

  it("leaves an event that repeats nothing as it was", async () => {
    const [race] = await db.insert(events).values({ ...PUBLISHED, type: "RACE", startsAt: new Date("2026-11-21T07:00:00.000Z") }).returning();
    await db.insert(eventTranslations).values({ eventId: race.id, locale: "ro", slug: "crosul", title: "Crosul" });
    expect((await head("ro", "crosul")).title).toBe("Crosul");
  });
});

describe("BR-REQ-054-01 the album of a run that repeats (§1147)", () => {
  beforeEach(async () => {
    await resetTables(db);
  });

  async function albumOf(eventId: string) {
    const [album] = await db.insert(galleryAlbums).values({ eventId, takenOn: NOW, editorialStatus: "PUBLISHED", publishedAt: NOW }).returning();
    await db.insert(galleryAlbumTranslations).values([
      { albumId: album.id, locale: "ro", slug: "poze-de-luni", title: "Poze de luni" },
      { albumId: album.id, locale: "en", slug: "monday-photos", title: "Monday photos" },
    ]);
  }

  it("leads to the run's first date, whichever date it hangs on, and in each language to that language's page", async () => {
    const { later } = await mondays();
    await albumOf(later.id);
    expect((await findPublishedAlbumBySlug(db, "ro", "poze-de-luni"))?.event).toEqual({ slug: "luni", title: "Luni" });
    expect((await findPublishedAlbumBySlug(db, "en", "monday-photos"))?.event).toEqual({ slug: "monday", title: "Monday" });
  });

  it("stays on its own date when that one goes by a name of its own, or when the first is not on the site", async () => {
    const { first, renamed, later } = await mondays();
    await albumOf(renamed.id);
    expect((await findPublishedAlbumBySlug(db, "ro", "poze-de-luni"))?.event).toEqual({ slug: "luni-2027-01-04", title: "Lunea colindelor" });

    await db.update(galleryAlbums).set({ eventId: later.id });
    for (const away of [{ editorialStatus: "ARCHIVED" as const }, { editorialStatus: "PUBLISHED" as const, membersOnly: true }]) {
      await db.update(events).set(away).where(eq(events.id, first.id));
      expect((await findPublishedAlbumBySlug(db, "ro", "poze-de-luni"))?.event, JSON.stringify(away)).toEqual({ slug: "luni-2026-12-28", title: "Luni" });
    }
  });

  it("names no event when its own date is off the site, though the first is on it", async () => {
    const { later } = await mondays();
    await albumOf(later.id);
    await db.update(events).set({ editorialStatus: "DRAFT" }).where(eq(events.id, later.id));
    expect((await findPublishedAlbumBySlug(db, "ro", "poze-de-luni"))?.event).toBeNull();
  });
});

describe("BR-REQ-052-02 criterion 8 the site's card on a page that writes its own (§1147)", () => {
  it.each([
    ["«Despre noi»", aboutMetadata],
    ["«Unelte»", toolsMetadata],
    ["«Întrebări frecvente»", faqMetadata],
    ["«Statistici»", statisticsMetadata],
  ] as [string, (props: { params: Promise<{ locale: string }> }) => Promise<Metadata>][])("%s is shared with the club's picture, in the page's language", async (_, metadata) => {
    for (const locale of ["ro", "en"]) {
      const { openGraph } = await metadata({ params: Promise.resolve({ locale }) });
      expect(openGraph?.images).toEqual([{ url: `${env.APP_BASE_URL}/${locale}/opengraph-image`, width: 1200, height: 630, type: "image/png" }]);
    }
  });
});
