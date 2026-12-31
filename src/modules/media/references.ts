import { and, desc, eq, inArray, isNotNull, lt, ne, not, type SQL, sql } from "drizzle-orm";
import { events, eventTranslations } from "@/db/schema/events";
import { galleryAlbumTranslations, galleryAlbums, galleryItems, mediaAssets } from "@/db/schema/gallery";
import { memberRaces } from "@/db/schema/member-races";
import { pageTranslations } from "@/db/schema/pages";
import { platformSettings } from "@/db/schema/platform-settings";
import { staffUsers } from "@/db/schema/staff-users";
import { faqQuestions } from "@/db/schema/faq";
import { newsletterSends } from "@/db/schema/newsletter";
import { teamMembers, teamPageBoxes } from "@/db/schema/team";
import { eventVolunteerPlanPictures } from "@/db/schema/volunteer-plan";
import { shopProductPictures, shopProducts } from "@/db/schema/shop";
import type { Database } from "@/db/types";
import type { Locale } from "@/i18n/routing";
import { HOME_PAGE_SETTING_KEY } from "@/modules/appearance/domain/home-page";
import { ABOUT_PAGE_SETTING_KEY } from "@/modules/content/about/page-settings";
import { FAQ_PAGE_SETTING_KEY } from "@/modules/content/faq/page-settings";
import { MEMBERS_PAGE_SETTING_KEY } from "@/modules/content/members/page-settings";
import { TEAM_PAGE_SETTING_KEY } from "@/modules/content/team/page-settings";
import { isEditorial, type StaffRole } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import { bodyImageSrc, deleteAssetObjects, getStorage, objectKey } from "./storage";

/**
 * Where a stored picture is used, and what happens to one that is used nowhere
 * (AGENTS.md §17 "reference check before delete"; `DECISIONS.md` §73).
 *
 * A `media_assets` row is referenced by a gallery item, an album cover, or a body — a page's
 * `body_json`, an event translation's `body_json`, `excerpt_json`, `rules_json`, `schedule_json` or
 * `route_description` (§387: the map is a picture in that text) — where the image node
 * carries the variant's address and that address contains the asset's opaque `key_prefix` — and,
 * the same way, by an event's bib design (§560) — and, by id, by an event's cover (§709) and by the picture of its
 * «Planul voluntarilor» (§952). Drafts count: a picture in a draft is
 * a picture somebody is about to publish, and the sweep must never take it. The check is one
 * SQL predicate, used by the sweep, the media list and the delete, so the three cannot
 * disagree about what "in use" means.
 *
 * The body check is a text search for the prefix inside the JSON rather than a JSON path
 * query, deliberately: the prefix is a UUID, which cannot occur in a body by accident, and a
 * `LIKE` over a few hundred rows every fifteen minutes is nothing — while a JSON path would
 * have to know the node shape, which is the schema module's business and nobody else's.
 */

/** How long a picture may go unreferenced before the sweep takes it. */
export const ORPHAN_ASSET_DAYS = 7;

/** The sweep advances `last_referenced_at` at most this often, so it is not rewriting every referenced row every run. */
const TOUCH_INTERVAL_HOURS = 1;

/**
 * `key_prefix` as a `LIKE` needle, with `_` escaped so it is never read as a single-character
 * wildcard (found by re-review, `DECISIONS.md` §403). Every prefix used to be a UUID, which
 * cannot contain one — a poster's is `yt-<videoId>` (`modules/media/video-poster.ts`), and a
 * YouTube video id may carry an underscore, which without escaping matches any character there
 * and over-retains an orphan poster the sweep should have taken.
 */
const keyPrefixNeedle = sql`'%' || REPLACE(${mediaAssets.keyPrefix}, '_', '\\_') || '%'`;

/**
 * The address a picture had before the older pictures' button moved it (§430), as a needle: for
 * a version-8 prefix the same UUID with its version digit back at 4 (`formerKeyPrefixOf`), and
 * for any other prefix NULL, which matches nothing. A text saved with the old address after the
 * move — a new page's or a new event's form open since before the press, which has no version to
 * be refused on — still names the picture, whose old files are kept for exactly that; without
 * this the sweep or a delete would take the picture, and those files with it. A UUID cannot occur
 * in a body by accident, and for a picture uploaded with its ladder the former address was never
 * written anywhere.
 */
const formerKeyPrefixNeedle = sql`CASE WHEN ${mediaAssets.keyPrefix} ~ '^[0-9a-f]{8}-[0-9a-f]{4}-8' THEN '%' || overlay(${mediaAssets.keyPrefix} placing '4' from 15 for 1) || '%' END`;

/** Whether a text names the asset, at its address or at its former one (§430). */
const names = (text: SQL): SQL =>
  sql`(${text} LIKE ${keyPrefixNeedle} ESCAPE '\\' OR ${text} LIKE ${formerKeyPrefixNeedle})`;

/**
 * Whether one event translation carries the asset in any of its rich texts. Every text the editor
 * lets a picture into is here — the summary, the description, the rules, the programme's notes and
 * the route description (§387) — because a text left out is a picture the sweep deletes from a
 * page that shows it. The rules and the programme's notes were missing until §387.
 */
const inEventTranslation = sql`(${names(sql`${eventTranslations.bodyJson}::text`)}
    OR ${names(sql`${eventTranslations.excerptJson}::text`)}
    OR ${names(sql`${eventTranslations.rulesJson}::text`)}
    OR ${names(sql`${eventTranslations.scheduleJson}::text`)}
    OR ${names(sql`${eventTranslations.routeDescriptionJson}::text`)})`;

/**
 * Whether an event's bib design names the asset (§560): the header strip's picture or the sponsors'
 * band, by address like a text — so a picture printed on the race numbers is never swept, and a
 * delete from the pictures page is refused while a design uses it. Drafts, series dates and past
 * events count: a sheet is reprinted.
 */
const inBibDesign = sql`(${names(sql`${events.bibDesign}::text`)} OR ${names(sql`${events.badgeDesign}::text`)})`;
// …and its volunteer badges' header (§764), the bib design's twin: read in the same test, so a badge's
// picture is never swept, a delete is refused while a badge prints it, and the list names the event.

/** Whether a card of «Echipa» carries the asset in the words about the person, either language (§474). */
const inTeamBio = sql`(${names(sql`${teamMembers.bioRoJson}::text`)} OR ${names(sql`${teamMembers.bioEnJson}::text`)})`;

/**
 * Whether the team page's introduction carries the asset (§474): the one `platform_settings` row
 * of the page, whose value holds both languages' documents. Read as its text, like a body.
 */
const inTeamIntro = sql`(${platformSettings.key} = ${TEAM_PAGE_SETTING_KEY} AND ${names(sql`${platformSettings.value}::text`)})`;

/**
 * Whether a box under the chart of «Echipa» carries the asset in its text, either language (§691):
 * the partners' logos are pictures in that text, hidden boxes included — a box being prepared is
 * a box somebody is about to show.
 */
const inTeamBox = sql`(${names(sql`${teamPageBoxes.bodyRoJson}::text`)} OR ${names(sql`${teamPageBoxes.bodyEnJson}::text`)})`;

/** Whether a question of «Întrebări frecvente» carries the asset in its answer, either language (§525). */
const inFaqAnswer = sql`(${names(sql`${faqQuestions.answerRoJson}::text`)} OR ${names(sql`${faqQuestions.answerEnJson}::text`)})`;

/** Whether the FAQ page's introduction carries the asset (§525), kept in its platform setting like «Echipa»'s. */
const inFaqIntro = sql`(${platformSettings.key} = ${FAQ_PAGE_SETTING_KEY} AND ${names(sql`${platformSettings.value}::text`)})`;

/**
 * Whether the members' pages carry the asset (§524): «Beneficiile membrilor» and the members' zone,
 * both languages of both in their one `platform_settings` row — read as its text, like the team's.
 */
const inMembersPage = sql`(${platformSettings.key} = ${MEMBERS_PAGE_SETTING_KEY} AND ${names(sql`${platformSettings.value}::text`)})`;

/**
 * Whether the home page carries the asset (§714) — its hero or a picture of its photo strip: its one
 * `platform_settings` row keeps each picture's key prefix beside its id (copied at the save, so the
 * public read asks the store nothing), read as its text like the team's introduction, the page on or
 * off and the strip shown or not: a page being prepared is a page.
 */
const inHomePage = sql`(${platformSettings.key} = ${HOME_PAGE_SETTING_KEY} AND ${names(sql`${platformSettings.value}::text`)})`;

/**
 * Whether «Despre noi» carries the asset (§1063): its text and its «Rădăcini», both languages, in its one `platform_settings`
 * row — read as its text, like the team's introduction, the page on the site or off it. The text it took over from the club's
 * custom page «Despre Noi» (migration 0233) keeps that page's pictures, so they stay referenced after the old page is deleted.
 */
const inAboutPage = sql`(${platformSettings.key} = ${ABOUT_PAGE_SETTING_KEY} AND ${names(sql`${platformSettings.value}::text`)})`;

/** Whether a shop product's description carries the asset in its text, either language (§697), hidden and archived products included. */
const inShopDescription = sql`(${names(sql`${shopProducts.descriptionRoJson}::text`)} OR ${names(sql`${shopProducts.descriptionEnJson}::text`)})`;

const referencedSomewhere = sql`(
  EXISTS (SELECT 1 FROM ${galleryItems} WHERE ${galleryItems.mediaAssetId} = ${mediaAssets.id})
  OR EXISTS (SELECT 1 FROM ${galleryAlbums} WHERE ${galleryAlbums.coverMediaAssetId} = ${mediaAssets.id})
  OR EXISTS (SELECT 1 FROM ${pageTranslations} WHERE ${names(sql`${pageTranslations.bodyJson}::text`)})
  OR EXISTS (SELECT 1 FROM ${eventTranslations} WHERE ${inEventTranslation})
  -- A race number's header strip or sponsors' band (§560), by address in the event's bib design.
  OR EXISTS (SELECT 1 FROM ${events} WHERE ${inBibDesign})
  -- An event's cover (the facelift's phase 2, §709), by id, drafts, series dates and past events
  -- included: the column has no foreign key (events.ts says why), so this is what keeps the picture.
  OR EXISTS (SELECT 1 FROM ${events} WHERE ${events.coverMediaAssetId} = ${mediaAssets.id})
  -- The picture of an event's «Planul voluntarilor» (§952), by id, like the cover and for its reason:
  -- the column has no foreign key, so this is what keeps the organizers' map from the sweep and from
  -- a delete on the pictures page. Drafts and past events included: a plan is reprinted.
  OR EXISTS (SELECT 1 FROM ${events} WHERE ${events.volunteerPlanMediaAssetId} = ${mediaAssets.id})
  -- A picture of «Poze și hărți» (§978, amending §952): a plan holds several since, by id in their own table. The column
  -- above is written by nobody now and still counted until the contract that drops it, so nothing it names is swept first.
  OR EXISTS (SELECT 1 FROM ${eventVolunteerPlanPictures} WHERE ${eventVolunteerPlanPictures.mediaAssetId} = ${mediaAssets.id})
  -- No events.video_poster_url any more (§485): a film is a figure in the description, whose
  -- poster the event translation's own body names above (migration 0092 carried every stored
  -- poster there). The column is unread and leaves the database in BR-V2.11 (§491).
  -- A card of «Echipa» (§459): its photo, by id, hidden cards included — a card being prepared
  -- is a card somebody is about to show.
  OR EXISTS (SELECT 1 FROM ${teamMembers} WHERE ${teamMembers.photoMediaAssetId} = ${mediaAssets.id})
  -- A picture in the words about a person (§474), by address, as every other text is read.
  OR EXISTS (SELECT 1 FROM ${teamMembers} WHERE ${inTeamBio})
  -- A picture in the team page's introduction (§474), kept in its platform setting.
  OR EXISTS (SELECT 1 FROM ${platformSettings} WHERE ${inTeamIntro})
  -- A picture in a box under the team page's chart (§691), by address, hidden boxes included.
  OR EXISTS (SELECT 1 FROM ${teamPageBoxes} WHERE ${inTeamBox})
  -- A picture in an answer of «Întrebări frecvente» (§525), hidden questions included, and in
  -- the page's introduction.
  OR EXISTS (SELECT 1 FROM ${faqQuestions} WHERE ${inFaqAnswer})
  OR EXISTS (SELECT 1 FROM ${platformSettings} WHERE ${inFaqIntro})
  -- A picture in the members' pages (§524), kept in their platform setting.
  OR EXISTS (SELECT 1 FROM ${platformSettings} WHERE ${inMembersPage})
  -- The home page's hero and photo strip (§714), kept in its platform setting.
  OR EXISTS (SELECT 1 FROM ${platformSettings} WHERE ${inHomePage})
  -- A picture in «Despre noi»'s two texts (§1063), kept in its platform setting.
  OR EXISTS (SELECT 1 FROM ${platformSettings} WHERE ${inAboutPage})
  -- A product's photo in the members' shop (§683), by id, hidden and archived products included:
  -- an archived product's row stays for its orders, and a hidden one is being prepared.
  OR EXISTS (SELECT 1 FROM ${shopProducts} WHERE ${shopProducts.photoMediaAssetId} = ${mediaAssets.id})
  -- A picture of a product's strip (§697), by id, and a picture in a product's description, by address.
  OR EXISTS (SELECT 1 FROM ${shopProductPictures} WHERE ${shopProductPictures.mediaAssetId} = ${mediaAssets.id})
  OR EXISTS (SELECT 1 FROM ${shopProducts} WHERE ${inShopDescription})
  -- A product's size-guide picture (amends §700), by id.
  OR EXISTS (SELECT 1 FROM ${shopProducts} WHERE ${shopProducts.sizeGuideMediaAssetId} = ${mediaAssets.id})
  -- A picture in a newsletter sent (§550): the letter is in the subscribers' inboxes, which load
  -- it from this address for as long as they keep the message, so a send keeps its pictures.
  OR EXISTS (SELECT 1 FROM ${newsletterSends} WHERE ${names(sql`${newsletterSends.body}::text`)})
  -- A picture a member put on a race of theirs (§1176), by id, shown to others or not.
  OR EXISTS (SELECT 1 FROM ${memberRaces} WHERE ${memberRaces.pictureAssetId} = ${mediaAssets.id})
)`;

/**
 * The file name kept for a picture a member put on a race (§1176): the same for every one, so nothing of their phone's own name is
 * stored, and the one mark that keeps their pictures, saved on a race or not yet, out of the club's list of pictures and out of every
 * «Din galerie».
 */
export const MEMBER_PICTURE_NAME = "member-race";
/** How many of theirs may wait for a save: what a race holds is bounded by the races, the rest by this and the sweep. */
export const MEMBER_PICTURES_WAITING_MAX = 20;

export async function memberPicturesWaiting<T extends Record<string, unknown>>(db: Database<T>, personId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)`.mapWith(Number) })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.createdByStaffUserId, personId), eq(mediaAssets.originalFilename, MEMBER_PICTURE_NAME), not(referencedSomewhere)));
  return row?.total ?? 0;
}

const daysBefore = (now: Date, days: number) => new Date(now.getTime() - days * 24 * 60 * 60_000);

/**
 * The orphan sweep: rides on the registration-maintenance job, last and in its own try/catch.
 *
 * Two statements and a loop. The sweep runs with the job's real runs — on a quiet site only the
 * daily window at 04:00 (§577). First, every referenced asset is marked as seen (a row at most
 * once an hour, so a run soon after another writes nothing). Then every asset nothing has referenced for
 * `ORPHAN_ASSET_DAYS` — and that is at least that old, so a picture uploaded into an editor
 * and not yet saved keeps its grace — is deleted: the row first, in a statement that re-checks
 * the reference so a body saved a moment ago wins, then the two objects, best effort, exactly
 * as the gallery deletes a photo. A failed object delete is a stray object in the bucket and
 * not a reason to keep a row that says the picture exists.
 */
export async function sweepOrphanAssets<T extends Record<string, unknown>>(
  db: Database<T>,
  now: Date,
): Promise<number> {
  await db
    .update(mediaAssets)
    .set({ lastReferencedAt: now })
    .where(
      and(
        referencedSomewhere,
        lt(mediaAssets.lastReferencedAt, new Date(now.getTime() - TOUCH_INTERVAL_HOURS * 60 * 60_000)),
      ),
    );

  const cutoff = daysBefore(now, ORPHAN_ASSET_DAYS);
  const candidates = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(not(referencedSomewhere), lt(mediaAssets.lastReferencedAt, cutoff), lt(mediaAssets.createdAt, cutoff)));
  if (candidates.length === 0) return 0;

  const storage = getStorage();
  let deleted = 0;
  for (const candidate of candidates) {
    const [row] = await db
      .delete(mediaAssets)
      .where(and(eq(mediaAssets.id, candidate.id), not(referencedSomewhere)))
      .returning({ keyPrefix: mediaAssets.keyPrefix });
    if (!row) continue;
    await deleteAssetObjects(storage, row.keyPrefix);
    deleted += 1;
  }
  return deleted;
}

/**
 * The pictures among `assetIds` that nothing references any more, deleted — rows only, in the
 * caller's transaction, each re-checked by the one predicate in the statement that deletes it.
 * Answers their key prefixes, whose objects the caller removes once its transaction commits.
 *
 * For a removal that takes away one place a picture was used — an album's photo, a whole album —
 * now that a picture can be in an album and in a text, on a card of «Echipa» or in another album
 * at once (§485, «Din galerie»). Before, taking a photo out of an album deleted the picture
 * outright, and a page that had chosen it from the gallery was left with a broken image.
 */
export async function deleteAssetsNoLongerReferenced<T extends Record<string, unknown>>(
  db: Database<T>,
  assetIds: readonly string[],
): Promise<string[]> {
  if (assetIds.length === 0) return [];
  const rows = await db
    .delete(mediaAssets)
    .where(and(inArray(mediaAssets.id, [...assetIds]), not(referencedSomewhere)))
    .returning({ keyPrefix: mediaAssets.keyPrefix });
  return rows.map((row) => row.keyPrefix);
}

/** The figures `/devs` shows: how many pictures, how many used nowhere, how many the next sweep takes. */
export async function countMediaAssets<T extends Record<string, unknown>>(
  db: Database<T>,
  now: Date,
): Promise<{ total: number; unreferenced: number; sweepable: number }> {
  const cutoff = daysBefore(now, ORPHAN_ASSET_DAYS);
  const [row] = await db
    .select({
      total: sql<number>`count(*)`.mapWith(Number),
      unreferenced: sql<number>`count(*) FILTER (WHERE NOT ${referencedSomewhere})`.mapWith(Number),
      sweepable: sql<number>`count(*) FILTER (WHERE NOT ${referencedSomewhere} AND ${mediaAssets.lastReferencedAt} < ${cutoff} AND ${mediaAssets.createdAt} < ${cutoff})`.mapWith(Number),
    })
    .from(mediaAssets);
  return row ?? { total: 0, unreferenced: 0, sweepable: 0 };
}

/**
 * `teamBox` (§691): a box under the team page's chart, by its id, titled in the reader's language.
 * `volunteerPlan` (§952): the picture of an event's «Planul voluntarilor», by the event's id and titled as the event — a kind
 * of its own and not `event`, because the picture is on the plan's page and nowhere in the event's editor: the pictures page
 * sends the reader to the plan, and no «Din galerie» counts it among an event's pictures.
 */
export type MediaReference = {
  kind: "album" | "page" | "event" | "team" | "teamIntro" | "teamBox" | "faq" | "membersPage" | "homePage" | "aboutPage" | "newsletter" | "volunteerPlan";
  id: string;
  title: string | null;
};

export type MediaAssetRow = {
  id: string;
  keyPrefix: string;
  originalFilename: string;
  width: number;
  height: number;
  byteSize: number;
  createdAt: Date;
  uploadedByName: string | null;
  /** The variant addresses, for the list and the picker — `webUrl` in the shape a body carries. */
  webUrl: string;
  thumbUrl: string;
  /**
   * The same picture's *absolute* address, which `webUrl` is not: a body stores a path when
   * the bucket is this app (local and test storage), because a body outlives a hostname
   * (§8, BR-REQ-101-02). Somebody pasting a picture into a newsletter or a Facebook post needs
   * the whole address, so the list carries both rather than making the page rebuild one.
   */
  publicWebUrl: string;
  references: MediaReference[];
};

/**
 * What the bucket holds, in bytes: summed from the rows the list already read rather than
 * asked of the database again, so the figure at the top of the page and the rows under it
 * cannot disagree. `byte_size` is the web variant — the thumbnail beside it is a few
 * kilobytes, and the page says so instead of pretending this is the object count.
 */
export function totalMediaBytes(rows: readonly Pick<MediaAssetRow, "byteSize">[]): number {
  return rows.reduce((sum, row) => sum + row.byteSize, 0);
}

/**
 * The same sum, asked of the database in one aggregate, for a page that does not list the rows —
 * Costuri's R2 line (§479). A lower bound for the same reason as above: the recorded size is one
 * variant per picture, not every object the bucket holds for it.
 */
export async function storedMediaBytes<T extends Record<string, unknown>>(db: Database<T>): Promise<number> {
  const [row] = await db.select({ total: sql<string | null>`coalesce(sum(${mediaAssets.byteSize}), 0)` }).from(mediaAssets);
  return Number(row?.total ?? 0);
}

/**
 * Every stored picture, newest first, with everywhere it is used — so an organizer can see
 * what a picture is and where before deciding anything about it. Four queries and a merge:
 * the assets, then each kind of reference joined to its title in the reader's locale.
 */
export async function listMediaAssetsForAdmin<T extends Record<string, unknown>>(
  db: Database<T>,
  locale: Locale,
): Promise<MediaAssetRow[]> {
  const storage = getStorage();

  const assets = await db
    .select({
      id: mediaAssets.id,
      keyPrefix: mediaAssets.keyPrefix,
      originalFilename: mediaAssets.originalFilename,
      width: mediaAssets.width,
      height: mediaAssets.height,
      byteSize: mediaAssets.byteSize,
      createdAt: mediaAssets.createdAt,
      uploadedByName: staffUsers.displayName,
    })
    .from(mediaAssets)
    .leftJoin(staffUsers, eq(staffUsers.id, mediaAssets.createdByStaffUserId))
    // A member's own pictures are theirs, not the club's to browse or to put somewhere (§1176).
    .where(ne(mediaAssets.originalFilename, MEMBER_PICTURE_NAME))
    .orderBy(desc(mediaAssets.createdAt), desc(mediaAssets.id));

  const inAlbums = await db
    .select({ assetId: galleryItems.mediaAssetId, id: galleryItems.albumId, title: galleryAlbumTranslations.title })
    .from(galleryItems)
    .leftJoin(
      galleryAlbumTranslations,
      and(eq(galleryAlbumTranslations.albumId, galleryItems.albumId), eq(galleryAlbumTranslations.locale, locale)),
    );

  const inPages = await db
    .select({ assetId: mediaAssets.id, id: pageTranslations.pageId, title: pageTranslations.title, locale: pageTranslations.locale })
    .from(mediaAssets)
    // At the address or the former one (§430), as the check that refuses a delete reads it: a
    // picture the list shows as used nowhere must not be one the delete then refuses.
    .innerJoin(pageTranslations, names(sql`${pageTranslations.bodyJson}::text`));

  const inEvents = await db
    .select({ assetId: mediaAssets.id, id: eventTranslations.eventId, title: eventTranslations.title, locale: eventTranslations.locale })
    .from(mediaAssets)
    .innerJoin(eventTranslations, inEventTranslation);

  // A picture on an event's race numbers (§560): the event, named in the reader's language.
  const inBibDesigns = await db
    .select({ assetId: mediaAssets.id, id: events.id, title: eventTranslations.title, locale: eventTranslations.locale })
    .from(mediaAssets)
    .innerJoin(events, inBibDesign)
    .leftJoin(eventTranslations, eq(eventTranslations.eventId, events.id));

  // An event's cover (§709): the event, named in the reader's language — every date of a series that
  // wears it, so the list says which dates a delete would take it from.
  const inCovers = await db
    .select({ assetId: mediaAssets.id, id: events.id, title: eventTranslations.title, locale: eventTranslations.locale })
    .from(mediaAssets)
    .innerJoin(events, eq(events.coverMediaAssetId, mediaAssets.id))
    .leftJoin(eventTranslations, eq(eventTranslations.eventId, events.id));

  // The picture of an event's «Planul voluntarilor» (§952): the event, named in the reader's language.
  const inVolunteerPlans = await db
    .select({ assetId: mediaAssets.id, id: events.id, title: eventTranslations.title, locale: eventTranslations.locale })
    .from(mediaAssets)
    .innerJoin(events, eq(events.volunteerPlanMediaAssetId, mediaAssets.id))
    .leftJoin(eventTranslations, eq(eventTranslations.eventId, events.id));
  // A picture of a plan's «Poze și hărți» (§978): the same line, «Planul voluntarilor: {title}» — one a plan, however it is held.
  const inVolunteerPlanPictures = await db
    .select({ assetId: eventVolunteerPlanPictures.mediaAssetId, id: eventVolunteerPlanPictures.eventId, title: eventTranslations.title, locale: eventTranslations.locale })
    .from(eventVolunteerPlanPictures)
    .leftJoin(eventTranslations, eq(eventTranslations.eventId, eventVolunteerPlanPictures.eventId));

  const inTeam = await db
    .select({ assetId: teamMembers.photoMediaAssetId, id: teamMembers.id, title: teamMembers.name })
    .from(teamMembers)
    .where(isNotNull(teamMembers.photoMediaAssetId));

  // A picture in the words about a person, and in the page's introduction (§474).
  const inTeamBios = await db
    .select({ assetId: mediaAssets.id, id: teamMembers.id, title: teamMembers.name })
    .from(mediaAssets)
    .innerJoin(teamMembers, inTeamBio);
  const inTeamIntros = await db
    .select({ assetId: mediaAssets.id })
    .from(mediaAssets)
    .innerJoin(platformSettings, inTeamIntro);
  // A picture in a box under the team page's chart (§691): the box, titled in the reader's language.
  const inTeamBoxes = await db
    .select({ assetId: mediaAssets.id, id: teamPageBoxes.id, title: locale === "en" ? teamPageBoxes.titleEn : teamPageBoxes.titleRo })
    .from(mediaAssets)
    .innerJoin(teamPageBoxes, inTeamBox);
  // A picture in an answer of «Întrebări frecvente», or in its introduction (§525): one reference, the page.
  const inFaq = await db
    .select({ assetId: mediaAssets.id })
    .from(mediaAssets)
    .where(sql`EXISTS (SELECT 1 FROM ${faqQuestions} WHERE ${inFaqAnswer}) OR EXISTS (SELECT 1 FROM ${platformSettings} WHERE ${inFaqIntro})`);
  // A picture in the members' pages (§524).
  const inMembersPages = await db
    .select({ assetId: mediaAssets.id })
    .from(mediaAssets)
    .innerJoin(platformSettings, inMembersPage);
  // The home page's hero or strip (§714): one reference, «Setări» → «Aspect» → «Pagina principală».
  const inHomePages = await db
    .select({ assetId: mediaAssets.id })
    .from(mediaAssets)
    .innerJoin(platformSettings, inHomePage);
  // «Despre noi» (§1063): its text or its «Rădăcini» — one reference, the page's screen.
  const inAboutPages = await db
    .select({ assetId: mediaAssets.id })
    .from(mediaAssets)
    .innerJoin(platformSettings, inAboutPage);
  // A product's photo in the members' shop (§683): the members' page holds the shop, so it reads as that page.
  const inShop = await db
    .select({ assetId: shopProducts.photoMediaAssetId })
    .from(shopProducts)
    .where(isNotNull(shopProducts.photoMediaAssetId));
  // A product's strip and its description (§697): the same page.
  const inShopPictures = await db
    .select({ assetId: shopProductPictures.mediaAssetId })
    .from(shopProductPictures)
    .where(isNotNull(shopProductPictures.mediaAssetId));
  // A product's size-guide picture (amends §700): the same page.
  const inShopGuides = await db
    .select({ assetId: shopProducts.sizeGuideMediaAssetId })
    .from(shopProducts)
    .where(isNotNull(shopProducts.sizeGuideMediaAssetId));
  const inShopDescriptions = await db
    .select({ assetId: mediaAssets.id })
    .from(mediaAssets)
    .where(sql`EXISTS (SELECT 1 FROM ${shopProducts} WHERE ${inShopDescription})`);
  // A picture in a newsletter sent (§550): one reference, the newsletter's page.
  const inNewsletters = await db
    .select({ assetId: mediaAssets.id })
    .from(mediaAssets)
    .where(sql`EXISTS (SELECT 1 FROM ${newsletterSends} WHERE ${names(sql`${newsletterSends.body}::text`)})`);

  const references = new Map<string, MediaReference[]>();
  const add = (assetId: string, reference: MediaReference) => {
    const list = references.get(assetId) ?? [];
    // A picture in both languages of one page is one reference, named in the reader's locale
    // when that translation carries it and in the other otherwise.
    const existing = list.find((r) => r.kind === reference.kind && r.id === reference.id);
    if (existing) {
      if (reference.title && !existing.title) existing.title = reference.title;
      return;
    }
    list.push(reference);
    references.set(assetId, list);
  };
  for (const row of inAlbums) add(row.assetId, { kind: "album", id: row.id, title: row.title });
  for (const row of [...inPages].sort((a) => (a.locale === locale ? -1 : 1))) {
    add(row.assetId, { kind: "page", id: row.id, title: row.title });
  }
  for (const row of [...inEvents, ...inBibDesigns, ...inCovers].sort((a) => (a.locale === locale ? -1 : 1))) {
    add(row.assetId, { kind: "event", id: row.id, title: row.title });
  }
  for (const row of [...inVolunteerPlans, ...inVolunteerPlanPictures].sort((a) => (a.locale === locale ? -1 : 1))) {
    add(row.assetId, { kind: "volunteerPlan", id: row.id, title: row.title });
  }
  for (const row of inTeam) if (row.assetId) add(row.assetId, { kind: "team", id: row.id, title: row.title });
  for (const row of inTeamBios) add(row.assetId, { kind: "team", id: row.id, title: row.title });
  for (const row of inTeamIntros) add(row.assetId, { kind: "teamIntro", id: TEAM_PAGE_SETTING_KEY, title: null });
  for (const row of inTeamBoxes) add(row.assetId, { kind: "teamBox", id: row.id, title: row.title });
  for (const row of inFaq) add(row.assetId, { kind: "faq", id: FAQ_PAGE_SETTING_KEY, title: null });
  for (const row of inMembersPages) add(row.assetId, { kind: "membersPage", id: MEMBERS_PAGE_SETTING_KEY, title: null });
  for (const row of inShop) if (row.assetId) add(row.assetId, { kind: "membersPage", id: MEMBERS_PAGE_SETTING_KEY, title: null });
  for (const row of inShopPictures) if (row.assetId) add(row.assetId, { kind: "membersPage", id: MEMBERS_PAGE_SETTING_KEY, title: null });
  for (const row of inShopGuides) if (row.assetId) add(row.assetId, { kind: "membersPage", id: MEMBERS_PAGE_SETTING_KEY, title: null });
  for (const row of inShopDescriptions) add(row.assetId, { kind: "membersPage", id: MEMBERS_PAGE_SETTING_KEY, title: null });
  for (const row of inHomePages) add(row.assetId, { kind: "homePage", id: HOME_PAGE_SETTING_KEY, title: null });
  for (const row of inAboutPages) add(row.assetId, { kind: "aboutPage", id: ABOUT_PAGE_SETTING_KEY, title: null });
  for (const row of inNewsletters) add(row.assetId, { kind: "newsletter", id: "newsletter", title: null });

  return assets.map((asset) => ({
    ...asset,
    webUrl: bodyImageSrc(objectKey(asset.keyPrefix, "web")),
    publicWebUrl: storage.publicUrl(objectKey(asset.keyPrefix, "web")),
    thumbUrl: storage.publicUrl(objectKey(asset.keyPrefix, "thumb")),
    references: references.get(asset.id) ?? [],
  }));
}

/**
 * Delete a picture by hand — the same roles that remove a gallery photo — and only when it
 * is used nowhere: a picture in a body is that page's, and taking it away would leave a broken
 * image on a published page. The list says where it is used; remove it there first.
 */
export async function deleteMediaAsset<T extends Record<string, unknown>>(
  db: Database<T>,
  input: { actor: { id: string; role: StaffRole }; assetId: string },
): Promise<void> {
  if (!isEditorial(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not delete a picture`);
  }
  const [asset] = await db
    .select({ id: mediaAssets.id, referenced: sql<boolean>`${referencedSomewhere}` })
    .from(mediaAssets)
    .where(eq(mediaAssets.id, input.assetId))
    .limit(1);
  if (!asset) throw new DomainError("NOT_FOUND", "no such picture");
  if (asset.referenced) throw new DomainError("VALIDATION_ERROR", "the picture is used on a page, an event or in an album");

  const [row] = await db
    .delete(mediaAssets)
    .where(and(eq(mediaAssets.id, input.assetId), not(referencedSomewhere)))
    .returning({ keyPrefix: mediaAssets.keyPrefix });
  if (!row) throw new DomainError("VALIDATION_ERROR", "the picture is used on a page, an event or in an album");

  const storage = getStorage();
  await deleteAssetObjects(storage, row.keyPrefix);
}
