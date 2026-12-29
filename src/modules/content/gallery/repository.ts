import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { eventTranslations, events } from "@/db/schema/events";
import {
  galleryAlbumTranslations,
  galleryAlbums,
  galleryItems,
  mediaAssets,
  type GalleryAlbum,
} from "@/db/schema/gallery";
import type { Database } from "@/db/types";
import type { Locale } from "@/i18n/routing";
import { seriesKey, type SeriesMember } from "@/modules/events/domain/series";
import { getStorage, objectKey } from "@/modules/media/storage";

/**
 * Reads for the gallery. Public queries name their columns (BR-REQ-070-01) and read only
 * PUBLISHED albums in the requested locale — no translation is a 404 (BR-REQ-040-02).
 */

export type PublicPhoto = {
  id: string;
  position: number;
  width: number;
  height: number;
  webUrl: string;
  thumbUrl: string;
};

export type PublicAlbumSummary = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  takenOn: Date;
  /** The sitemap's `lastModified` (§342). */
  updatedAt: Date;
  photoCount: number;
  coverThumbUrl: string | null;
  /** The cover's master and size, for its `srcset` (§414). */
  coverWebUrl: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
  /** The linked event's title in this locale while published there; null for a free album (§434). */
  eventTitle: string | null;
  /** That event's id under the same rule as `eventTitle` — null unless its title is shown — for the card's «Album foto» (§1039). */
  eventId: string | null;
  /**
   * That event's series as the listing tells one (`seriesKey`, §113), under the same rule: the album is every date's of it
   * (`albumsOfEvent`). Only the list carries it, and not a saved copy from before the field.
   */
  eventSeries?: string | null;
  /**
   * The ids of every date of that event's repetition (`repeat_of`), its own included, under the same rule: a Wednesday given another title
   * and another place is still one of the run's (§1158). Only the list carries it, and not a saved copy from before the field.
   */
  eventDates?: string[] | null;
  /** «Link Google Photos» (§1050): where the photos live, or null. */
  externalUrl: string | null;
};

/** An event as its page and its card know it: enough to tell its series. */
type AlbumsEvent = Pick<SeriesMember, "type" | "title"> & { id: string };

/**
 * The albums an event shows (§1144): its own first, then those of its series' other dates. A weekly run has one shared album: linked to
 * any one Monday, it is on the page of every Monday, the ones to come included. Last, those of its repetition's dates that go by another
 * title (§1158): the week the run moved to the Citadel. Newest first within each, as `listPublishedAlbums` gives them.
 */
export function albumsOfEvent<A extends Pick<PublicAlbumSummary, "eventId" | "eventSeries" | "eventDates">>(albums: readonly A[], event: AlbumsEvent): A[] {
  const series = seriesKey(event);
  const own: A[] = [];
  const sameTitle: A[] = [];
  const sameRun: A[] = [];
  for (const album of albums) {
    if (album.eventId === event.id) own.push(album);
    else if (album.eventSeries === series) sameTitle.push(album);
    else if (album.eventDates?.includes(event.id)) sameRun.push(album);
  }
  return [...own, ...sameTitle, ...sameRun];
}

/**
 * The first album of each event that shows one (`albumsOfEvent`), by the event's id (§1039). What the listing hands its cards as «Album foto».
 */
export function albumSlugsByEvent(albums: readonly Pick<PublicAlbumSummary, "eventId" | "eventSeries" | "eventDates" | "slug">[], events: readonly AlbumsEvent[]): Map<string, string> {
  const slugs = new Map<string, string>();
  for (const event of events) {
    const [first] = albumsOfEvent(albums, event);
    if (first) slugs.set(event.id, first.slug);
  }
  return slugs;
}

/** A section of the public gallery: an event's albums under its title, or — untitled — the albums of no event. */
export type AlbumGroup<A> = { key: string; title: string | null; albums: A[] };

/**
 * The gallery by event (§1144; the owner, 2026-12-27: «vreau să organizez pe evenimente mai clar, sunt multe poze de la cros»): one
 * section per event, a series' dates together, in the order of each one's newest album; the free albums (§434) last.
 */
export function groupAlbumsByEvent<A extends Pick<PublicAlbumSummary, "eventId" | "eventTitle" | "eventSeries">>(albums: readonly A[]): AlbumGroup<A>[] {
  const byEvent = new Map<string, AlbumGroup<A>>();
  const free: A[] = [];
  for (const album of albums) {
    // `eventId` alone for a saved copy from before `eventSeries`.
    const key = album.eventSeries ?? album.eventId;
    if (!key || !album.eventTitle) {
      free.push(album);
      continue;
    }
    const group = byEvent.get(key);
    if (group) group.albums.push(album);
    else byEvent.set(key, { key, title: album.eventTitle, albums: [album] });
  }
  return [...byEvent.values(), ...(free.length > 0 ? [{ key: "free", title: null, albums: free }] : [])];
}

function urlsFor(keyPrefix: string) {
  const storage = getStorage();
  return { webUrl: storage.publicUrl(objectKey(keyPrefix, "web")), thumbUrl: storage.publicUrl(objectKey(keyPrefix, "thumb")) };
}

/** The cover's two addresses and its size, or nulls for an album without one. */
function coverOf(row: { coverKeyPrefix: string | null; coverWidth: number | null; coverHeight: number | null }) {
  const urls = row.coverKeyPrefix ? urlsFor(row.coverKeyPrefix) : null;
  return {
    coverThumbUrl: urls?.thumbUrl ?? null,
    coverWebUrl: urls?.webUrl ?? null,
    coverWidth: urls ? row.coverWidth : null,
    coverHeight: urls ? row.coverHeight : null,
  };
}

const cover = { keyPrefix: mediaAssets.keyPrefix, width: mediaAssets.width, height: mediaAssets.height };

export async function listPublishedAlbums<T extends Record<string, unknown>>(
  db: Database<T>,
  locale: Locale,
): Promise<PublicAlbumSummary[]> {
  const rows = await db
    .select({
      id: galleryAlbums.id,
      slug: galleryAlbumTranslations.slug,
      title: galleryAlbumTranslations.title,
      description: galleryAlbumTranslations.description,
      takenOn: galleryAlbums.takenOn,
      updatedAt: galleryAlbums.updatedAt,
      coverKeyPrefix: cover.keyPrefix,
      coverWidth: cover.width,
      coverHeight: cover.height,
      photoCount: sql<number>`(select count(*) from ${galleryItems} where ${galleryItems.albumId} = ${galleryAlbums.id})`,
      eventTitle: publishedEventTitle(locale),
      eventType: sql<string | null>`(select ${events.type} from ${events} where ${events.id} = ${galleryAlbums.eventId})`,
      eventDates: sql<string[] | null>`(
        select json_agg(dated.id) from ${events} as linked
        inner join ${events} as dated on coalesce(dated.repeat_of, dated.id) = coalesce(linked.repeat_of, linked.id)
        where linked.id = ${galleryAlbums.eventId})`,
      eventId: galleryAlbums.eventId,
      externalUrl: galleryAlbums.externalUrl,
    })
    .from(galleryAlbums)
    .innerJoin(
      galleryAlbumTranslations,
      and(eq(galleryAlbumTranslations.albumId, galleryAlbums.id), eq(galleryAlbumTranslations.locale, locale)),
    )
    .leftJoin(mediaAssets, eq(mediaAssets.id, galleryAlbums.coverMediaAssetId))
    .where(eq(galleryAlbums.editorialStatus, "PUBLISHED"))
    // Newest first, both kinds in one list (§434); the id makes the order stable.
    .orderBy(desc(galleryAlbums.takenOn), desc(galleryAlbums.publishedAt), asc(galleryAlbums.id));

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    takenOn: row.takenOn,
    updatedAt: row.updatedAt,
    photoCount: Number(row.photoCount),
    ...coverOf(row),
    eventTitle: row.eventTitle ?? null,
    eventId: row.eventTitle ? row.eventId : null,
    eventSeries: row.eventTitle && row.eventType ? seriesKey({ type: row.eventType, title: row.eventTitle }) : null,
    eventDates: row.eventTitle ? row.eventDates : null,
    externalUrl: row.externalUrl,
  }));
}

/** The linked event's title in `locale`, only while published there (BR-REQ-040-02); null for a free album (§434). */
function publishedEventTitle(locale: Locale) {
  return sql<string | null>`(
    select ${eventTranslations.title} from ${eventTranslations}
    inner join ${events} on ${events.id} = ${eventTranslations.eventId}
    where ${events.id} = ${galleryAlbums.eventId}
      and ${eventTranslations.locale} = ${locale}
      and ${events.editorialStatus} = 'PUBLISHED'
      and ${events.membersOnly} = false
    limit 1)`;
}

export type PublicAlbum = PublicAlbumSummary & {
  photos: PublicPhoto[];
  /** The event the photos are from, when it is published in this locale; for a date of a run that repeats, the run's first date. */
  event: { slug: string; title: string } | null;
};

export async function findPublishedAlbumBySlug<T extends Record<string, unknown>>(
  db: Database<T>,
  locale: Locale,
  slug: string,
): Promise<PublicAlbum | undefined> {
  const [row] = await db
    .select({
      id: galleryAlbums.id,
      slug: galleryAlbumTranslations.slug,
      title: galleryAlbumTranslations.title,
      description: galleryAlbumTranslations.description,
      takenOn: galleryAlbums.takenOn,
      updatedAt: galleryAlbums.updatedAt,
      eventId: galleryAlbums.eventId,
      externalUrl: galleryAlbums.externalUrl,
      coverKeyPrefix: cover.keyPrefix,
      coverWidth: cover.width,
      coverHeight: cover.height,
    })
    .from(galleryAlbums)
    .innerJoin(
      galleryAlbumTranslations,
      and(eq(galleryAlbumTranslations.albumId, galleryAlbums.id), eq(galleryAlbumTranslations.locale, locale)),
    )
    .leftJoin(mediaAssets, eq(mediaAssets.id, galleryAlbums.coverMediaAssetId))
    .where(and(eq(galleryAlbums.editorialStatus, "PUBLISHED"), eq(galleryAlbumTranslations.slug, slug)))
    .limit(1);
  if (!row) return undefined;

  const photos = await listPhotos(db, row.id);

  let event: PublicAlbum["event"] = null;
  if (row.eventId) {
    const linked = await db
      .select({ id: events.id, type: events.type, slug: eventTranslations.slug, title: eventTranslations.title })
      .from(events)
      .innerJoin(eventTranslations, and(eq(eventTranslations.eventId, events.id), eq(eventTranslations.locale, locale)))
      .where(
        and(
          or(eq(events.id, row.eventId), sql`${events.id} = (SELECT dated.repeat_of FROM ${events} AS dated WHERE dated.id = ${row.eventId})`),
          eq(events.editorialStatus, "PUBLISHED"),
          // Nor a members' event (§552): the public gallery never names or links one.
          eq(events.membersOnly, false),
        ),
      );
    const own = linked.find((candidate) => candidate.id === row.eventId);
    /*
      A repeating run's shared album (§1144) hangs on one of its dates, which passes; the link leads to the run's first date, its
      lasting address (§1122, §1147), which no other page linked. Not when the date goes by a name of its own: that is another event.
    */
    const first = own && linked.find((candidate) => candidate.id !== own.id && seriesKey(candidate) === seriesKey(own));
    const shown = first ?? own;
    event = shown ? { slug: shown.slug, title: shown.title } : null;
  }

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    takenOn: row.takenOn,
    updatedAt: row.updatedAt,
    photoCount: photos.length,
    ...coverOf(row),
    eventTitle: event?.title ?? null,
    eventId: event ? row.eventId : null,
    externalUrl: row.externalUrl,
    photos,
    event,
  };
}

/** Every photo of an album in upload order, with the addresses to load it from. */
export async function listPhotos<T extends Record<string, unknown>>(
  db: Database<T>,
  albumId: string,
): Promise<PublicPhoto[]> {
  const rows = await db
    .select({
      id: galleryItems.id,
      position: galleryItems.position,
      width: mediaAssets.width,
      height: mediaAssets.height,
      keyPrefix: mediaAssets.keyPrefix,
    })
    .from(galleryItems)
    .innerJoin(mediaAssets, eq(mediaAssets.id, galleryItems.mediaAssetId))
    .where(eq(galleryItems.albumId, albumId))
    .orderBy(asc(galleryItems.position));
  return rows.map((row) => ({ id: row.id, position: row.position, width: row.width, height: row.height, ...urlsFor(row.keyPrefix) }));
}

export type AlbumListRow = {
  id: string;
  editorialStatus: GalleryAlbum["editorialStatus"];
  /** For publish/unpublish from the list (§256). */
  version: number;
  takenOn: Date;
  title: string;
  photoCount: number;
  /** Null for a free album (§434). */
  eventId: string | null;
  /** That event's title in the backoffice's locale, whatever its status; null when it has none there. */
  eventTitle: string | null;
};

/** The backoffice list's two groups (§434). */
export type AlbumKind = "event" | "free";

export function albumKind(row: { eventId: string | null }): AlbumKind {
  return row.eventId === null ? "free" : "event";
}

/** The backoffice list: every album, titled in the backoffice's locale, newest first. */
export async function listAlbumsForAdmin<T extends Record<string, unknown>>(
  db: Database<T>,
  locale: Locale,
): Promise<AlbumListRow[]> {
  const rows = await db
    .select({
      id: galleryAlbums.id,
      editorialStatus: galleryAlbums.editorialStatus,
      version: galleryAlbums.version,
      takenOn: galleryAlbums.takenOn,
      title: galleryAlbumTranslations.title,
      photoCount: sql<number>`(select count(*) from ${galleryItems} where ${galleryItems.albumId} = ${galleryAlbums.id})`,
      eventId: galleryAlbums.eventId,
      eventTitle: eventTranslations.title,
    })
    .from(galleryAlbums)
    .innerJoin(
      galleryAlbumTranslations,
      and(eq(galleryAlbumTranslations.albumId, galleryAlbums.id), eq(galleryAlbumTranslations.locale, locale)),
    )
    .leftJoin(
      eventTranslations,
      and(eq(eventTranslations.eventId, galleryAlbums.eventId), eq(eventTranslations.locale, locale)),
    )
    .orderBy(desc(galleryAlbums.takenOn), asc(galleryAlbums.id));
  return rows.map((row) => ({ ...row, eventTitle: row.eventTitle ?? null, photoCount: Number(row.photoCount) }));
}

export type EditableAlbum = {
  album: GalleryAlbum;
  translations: Array<{ locale: string; slug: string; title: string; description: string | null }>;
  photos: PublicPhoto[];
};

export async function findAlbumForEditor<T extends Record<string, unknown>>(
  db: Database<T>,
  id: string,
): Promise<EditableAlbum | undefined> {
  const [album] = await db.select().from(galleryAlbums).where(eq(galleryAlbums.id, id)).limit(1);
  if (!album) return undefined;
  const translations = await db
    .select({
      locale: galleryAlbumTranslations.locale,
      slug: galleryAlbumTranslations.slug,
      title: galleryAlbumTranslations.title,
      description: galleryAlbumTranslations.description,
    })
    .from(galleryAlbumTranslations)
    .where(eq(galleryAlbumTranslations.albumId, id))
    .orderBy(asc(galleryAlbumTranslations.locale));
  return { album, translations, photos: await listPhotos(db, id) };
}

/** A published album's locales and slugs, for `hreflang` (§342); nothing for an unpublished one. */
export async function findPublishedAlbumTranslations<T extends Record<string, unknown>>(
  db: Database<T>,
  albumId: string,
): Promise<Array<{ locale: Locale; slug: string }>> {
  return db
    .select({ locale: galleryAlbumTranslations.locale, slug: galleryAlbumTranslations.slug })
    .from(galleryAlbumTranslations)
    .innerJoin(galleryAlbums, eq(galleryAlbums.id, galleryAlbumTranslations.albumId))
    .where(and(eq(galleryAlbumTranslations.albumId, albumId), eq(galleryAlbums.editorialStatus, "PUBLISHED")));
}

/** The same for many albums in one query — the sitemap's (§342). */
export async function findPublishedAlbumTranslationsForAlbums<T extends Record<string, unknown>>(
  db: Database<T>,
  albumIds: readonly string[],
): Promise<Array<{ albumId: string; locale: Locale; slug: string }>> {
  if (albumIds.length === 0) return [];
  return db
    .select({ albumId: galleryAlbumTranslations.albumId, locale: galleryAlbumTranslations.locale, slug: galleryAlbumTranslations.slug })
    .from(galleryAlbumTranslations)
    .innerJoin(galleryAlbums, eq(galleryAlbums.id, galleryAlbumTranslations.albumId))
    .where(and(inArray(galleryAlbumTranslations.albumId, albumIds as string[]), eq(galleryAlbums.editorialStatus, "PUBLISHED")));
}

/** The other locale's slug of a published album, for the language switcher (BR-REQ-040-01). */
export async function findPublishedAlbumSiblingSlug<T extends Record<string, unknown>>(
  db: Database<T>,
  fromLocale: Locale,
  slug: string,
  toLocale: Locale,
): Promise<string | undefined> {
  const [row] = await db
    .select({ id: galleryAlbums.id })
    .from(galleryAlbums)
    .innerJoin(
      galleryAlbumTranslations,
      and(eq(galleryAlbumTranslations.albumId, galleryAlbums.id), eq(galleryAlbumTranslations.locale, fromLocale)),
    )
    .where(and(eq(galleryAlbums.editorialStatus, "PUBLISHED"), eq(galleryAlbumTranslations.slug, slug)))
    .limit(1);
  if (!row) return undefined;
  const [sibling] = await db
    .select({ slug: galleryAlbumTranslations.slug })
    .from(galleryAlbumTranslations)
    .where(and(eq(galleryAlbumTranslations.albumId, row.id), eq(galleryAlbumTranslations.locale, toLocale)))
    .limit(1);
  return sibling?.slug;
}

/** Published events, titled in the backoffice locale, for the "from the event" select. */
export async function listEventsForAlbumSelect<T extends Record<string, unknown>>(
  db: Database<T>,
  locale: Locale,
): Promise<Array<{ id: string; title: string; startsAt: Date; timezone: string }>> {
  return db
    .select({ id: events.id, title: eventTranslations.title, startsAt: events.startsAt, timezone: events.timezone })
    .from(events)
    .innerJoin(eventTranslations, and(eq(eventTranslations.eventId, events.id), eq(eventTranslations.locale, locale)))
    .orderBy(desc(events.startsAt))
    .limit(200);
}
