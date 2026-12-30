import { getDb } from "@/db/client";
import { type PublicEventResults, readPublicEventResults } from "@/modules/results/results";
import type { PublicListClub } from "@/db/schema/events";
import type { LegalDocumentKey } from "@/db/schema/legal-documents";
import { parseLocalizedPath } from "@/i18n/alternate-path";
import { getPathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { contactFormReaches } from "@/modules/contact/delivery";
import { readContactRecipients } from "@/modules/contact/recipients";
import { resolveShownContactAddresses } from "@/modules/contact/domain/shown-address";
import { readShownContactAddress } from "@/modules/contact/shown-address";
import { readPublicPhone } from "@/modules/contact/public-phone";
import { readClubIdentityShown } from "@/modules/contact/club-identity";
import { type ClubIdentityShown, DEFAULT_CLUB_IDENTITY_SHOWN } from "@/modules/contact/domain/club-identity";
import { DEFAULT_SITE_TINT_SETTING, parseSiteTint, type SiteTintSetting } from "@/modules/appearance/domain/site-tint";
import { readSiteTint } from "@/modules/appearance/site-tint";
import { DEFAULT_SITE_FONT_SIZE_SETTING, parseSiteFontSize, type SiteFontSizeSetting } from "@/modules/appearance/domain/site-font-size";
import { readSiteFontSize } from "@/modules/appearance/site-font-size";
import { DEFAULT_SITE_LOOK_SETTING, parseSiteLook, type SiteLookSetting } from "@/modules/appearance/domain/site-look";
import { readSiteLook } from "@/modules/appearance/site-look";
import { DEFAULT_SITE_NOTICE_SETTING, parseSiteNotice, type SiteNoticeSetting } from "@/modules/appearance/domain/site-notice";
import { readSiteNotice } from "@/modules/appearance/site-notice";
import { DEFAULT_HOME_PAGE_SETTING, type HomePageSetting, parseHomePage } from "@/modules/appearance/domain/home-page";
import { readHomePage } from "@/modules/appearance/home-page";
import { readMenuOrder } from "@/modules/content/menu/menu-order";
import { parseStoredMenuOrder } from "@/modules/content/menu/order";
import {
  findPublishedAlbumBySlug,
  findPublishedAlbumTranslations,
  findPublishedAlbumTranslationsForAlbums,
  listPublishedAlbums,
} from "@/modules/content/gallery/repository";
import {
  findPublishedPageBySlug,
  findPublishedPageTranslations,
  findPublishedPageTranslationsForPages,
  listPublishedPages,
} from "@/modules/content/pages/repository";
import { readPublicFaqPage } from "@/modules/content/faq/repository";
import { readToolsPageSettings } from "@/modules/tools/page-settings";
import { STATISTICS_DAYS } from "@/modules/site-visits/domain/statistics";
import type { VisitsReport } from "@/modules/site-visits/domain/report";
import { readVisits } from "@/modules/site-visits/reader";
import { readStatisticsPageStatus } from "@/modules/site-visits/statistics-settings";
import { readUnreachableWindows } from "@/modules/jobs/unreachable-windows";
import { parseAboutPageSettings, readAboutPageSettings } from "@/modules/content/about/page-settings";
import { memberDefinitionFor, parseMemberDefinition, readMemberDefinition } from "@/modules/content/members/member-definition";
import { readPublicMembersPage } from "@/modules/content/members/page-settings";
import { readPublicTeamPage } from "@/modules/content/team/repository";
import { listCheckpoints } from "@/modules/event-checkpoints/checkpoints";
import type { ElevationProfileData } from "@/modules/routes/elevation/parse";
import { ElevationUnreadable, readRouteElevation } from "@/modules/routes/elevation/read";
import { resolveLocaleSwitch } from "@/modules/events/locale-switch";
import {
  findEventForRegistrationById,
  findLatestPastEvent,
  listPublishedEventAddresses,
  listUndatedPublishedEvents,
  findPublishedEventBySlug,
  findPublishedTranslations,
  findPublishedTranslationsForEvents,
  listPastEvents,
  listPublishedEventEndings,
  listPublishedEventsBetween,
  listUpcomingEvents,
} from "@/modules/events/repository";
import { readDeadlines } from "@/modules/deadlines/deadlines";
import { DEFAULT_FEEDBACK_SETTINGS, type FeedbackSettings } from "@/modules/feedback/domain/branches";
import { readFeedbackSettings } from "@/modules/feedback/settings";
import { DEFAULT_DEADLINES, type Deadlines } from "@/modules/deadlines/domain/deadlines";
import { governorEffects } from "@/modules/diagnostics/domain/neon-budget";
import { peekNeonBudgetLevel } from "@/modules/diagnostics/budget-level";
import { readJobCadence } from "@/modules/jobs/cadence";
import { pingerCadenceMinutes } from "@/modules/jobs/quiet-hours";
import { readDeliveryTiming } from "@/modules/notifications/delivery-timing";
import { type DeliveryTiming, defaultDeliveryTiming } from "@/modules/notifications/domain/delivery-timing";
import { emailLeavesAt, emailWaitMinutes } from "@/modules/notifications/domain/email-wait";
import { type EmailDelay, judgeEmailDelay } from "@/modules/notifications/domain/email-delay";
import { readEmailDelayFacts } from "@/modules/notifications/public-delay";
import {
  describesAdGroupRunDeclaration,
  describesAdRsvp,
  describesAdMeasurement,
  describesFeedbackForms,
  describesFeedbackFormsNamed,
  describesFeedbackSafetyGmail,
  describesListNumbers,
  describesListSocials,
  describesListStates,
  describesNewsletter,
  describesPromotionalMaterials,
  describesPromotionalMaterialsShared,
  describesRaffle,
  describesResults,
  describesResultsByNumber,
  describesResultsNameAsk,
  describesRsvp,
  describesRsvpAsk,
  describesRsvpMember,
  describesSiteStatistics,
  describesSiteVisits,
  describesVisitPlaces,
  describesVolunteerAgreement,
  describesVolunteerMinors,
  describesVolunteerProfile,
  describesVolunteers,
  describesVolunteersList,
  namesVolunteerGuardian,
} from "@/modules/legal-documents/domain/merge-fields";
import { readPublicVolunteerRoles } from "@/modules/volunteers/volunteers";
import { raffleSignUpClosedFor } from "@/modules/volunteers/domain/raffle";
import { readRaffleEvent, settingsMayOpen } from "@/modules/volunteers/raffle-roster";
import { readPublicVolunteersList } from "@/modules/volunteers/public-list";
import { describesRefusal } from "@/modules/legal-documents/domain/refusal-clause";
import { findCurrentApprovedDocument, findFirstResultsNameAskNoticeVersion, findFirstResultsNoticeVersion, findFirstRsvpMemberNoticeVersion, findFirstRsvpNoticeVersion, findFirstStatesNoticeVersion, findFirstVolunteersListNoticeVersion, listEffectiveDates } from "@/modules/legal-documents/repository";
import { countRsvpsForEvents } from "@/modules/rsvp/counts";
import { type PublicRsvps, readPublicRsvps } from "@/modules/rsvp/rsvp";
import { DEFAULT_BOT_CHECK, readBotCheck } from "@/modules/registrations/bot-check";
import { DEFAULT_PUBLIC_LIST_CLUB } from "@/modules/registrations/domain/public-list-club";
import { listPublicEliteEntries } from "@/modules/registrations/elite-list";
import {
  countAnonymousStartListEntries,
  countHiddenListWithPlace,
  countOutsideOnPublicStartList,
  countPublicStartList,
  countPublicStartListOthers,
  listPlaceCountInstants,
  listPublicStartList,
  listPublicStartListOthers,
} from "@/modules/registrations/repository";
import { readPublicPlaces } from "@/modules/registrations/service";
import { familyRegistrationOpen } from "@/modules/registrations/family-gate";
import { readAddressCap } from "@/modules/registrations/address-cap";
import { type AddressCap, DEFAULT_ADDRESS_CAP } from "@/modules/registrations/domain/address-cap";
import { EXPECTED_MIGRATION } from "@/db/schema-version";
import { turnstileSiteKey } from "@/modules/registrations/turnstile";
import { env } from "@/shared/config/env";
import { readWithLastGood } from "@/modules/resilience/last-good";
import { isDatabaseAwayError } from "@/modules/resilience/domain/database-away";
import { answeringFromCacheOnly, type PublicContent, publicRead } from "./cache";
import { type ChangesWhen, clockWindow } from "./clock";
import { DEGRADED_PAGE_SECONDS, holdPageFor, holdPageUntil, renderKind } from "./page-lifetime";

/**
 * Every read a public page makes, through the data cache (`DECISIONS.md` §333).
 *
 * One file on purpose. The cache tells two reads apart by their key alone, so the keys have to be
 * unique across the application, and the only way to keep them unique is to keep them together.
 * It is also the list to check when a public page starts showing something new: a read that is
 * not in here wakes the database for every visitor, which is what this whole module is for.
 *
 * Each function is the repository function of the same name, without the database handle. The
 * queries are unchanged — the cache is in front of them, not instead of them — so what a page
 * shows is exactly what it showed before.
 */

// --- The visitor's slug -----------------------------------------------------------------------

/**
 * What a slug has to look like before it may name a cache entry: the shape every slug the
 * backoffice saves already has — lowercase words joined by single hyphens (`fields.ts` for events,
 * pages and albums) — and a length no saved slug comes near (they stop at 120).
 */
const CACHEABLE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CACHEABLE_SLUG_MAX_LENGTH = 200;

/**
 * One read by the slug in the address — cached when the slug could be a real one, live otherwise.
 *
 * The slug is the visitor's own input, and a miss is an answer like any other: "no such event"
 * would stand for the day's ceiling under the key it was asked by. A crawler trying addresses at
 * random would leave one entry per address, which is the language switch's problem too
 * (`cachedLocaleSwitch` refuses a path over 300 characters). A slug of the wrong shape or length
 * can name no row, so it is answered by the database, exactly as before, and filed nowhere.
 *
 * While a red month answers from the cache alone (§447) it is not asked even that (§493): such a
 * slug names no row, so the answer is "no such page" without a query — a crawler walking odd
 * addresses at red would otherwise wake the database once per address, the one cost red exists to
 * stop. Below red the database still answers it, so nothing about a green month changes.
 */
function readBySlug<T>(
  slug: string,
  key: readonly (string | number)[],
  contents: readonly PublicContent[],
  load: () => Promise<T | undefined>,
): Promise<T | undefined> {
  if (!isCacheableSlug(slug)) return answeringFromCacheOnly() ? Promise.resolve(undefined) : load();
  return publicRead(key, contents, load);
}

function isCacheableSlug(slug: string): boolean {
  return slug.length <= CACHEABLE_SLUG_MAX_LENGTH && CACHEABLE_SLUG.test(slug);
}

// --- Events -----------------------------------------------------------------------------------

/**
 * The stretch of time `now` falls in for the listing's three queries, named by the next moment
 * an event stops being upcoming (`clock.ts`). The endings are cached on their own: they depend on
 * the rows, never on the clock.
 */
async function listingWindow(locale: Locale, now: Date): Promise<string> {
  const endings = await publicRead(["events.endings", locale], ["events"], () => listPublishedEventEndings(getDb(), locale));
  return heldClockWindow(endings, now, "passed");
}

/**
 * `clockWindow`, and the static page being rendered kept no longer than the window's end (§549,
 * amending §333): the key already says the answer changes then, so the page that shows it must
 * be made again then too — the CDN would otherwise serve an event that ended as upcoming until
 * midnight. A "passed" boundary changes a millisecond after its instant, so the page is held a
 * millisecond past it (rounded up to the next second by `holdPageUntil`).
 */
async function heldClockWindow(instants: readonly Date[], now: Date, changes: ChangesWhen): Promise<string> {
  const window = clockWindow(instants, now, changes);
  if (window !== "after-last") {
    const boundary = new Date(window).getTime();
    await holdPageUntil([new Date(changes === "passed" ? boundary + 1 : boundary)], now);
  }
  return window;
}

/** `listUpcomingEvents`: what the listing leads with. */
export async function cachedUpcomingEvents(locale: Locale, now: Date) {
  const window = await listingWindow(locale, now);
  return publicRead(["events.upcoming", locale, window], ["events"], () => listUpcomingEvents(getDb(), locale, now));
}

/**
 * `listUndatedPublishedEvents`: the listing's «Data se anunță» section (§533). No clock: an event
 * with no date is on it whatever the time, until the organizer announces the date.
 */
export async function cachedUndatedEvents(locale: Locale) {
  return publicRead(["events.undated", locale], ["events"], () => listUndatedPublishedEvents(getDb(), locale));
}

/** `findLatestPastEvent`: the listing's last resort between seasons (§167). */
export async function cachedLatestPastEvent(locale: Locale, now: Date) {
  const window = await listingWindow(locale, now);
  return publicRead(["events.latest-past", locale, window], ["events"], () => findLatestPastEvent(getDb(), locale, now));
}

/**
 * `listPastEvents`: the folded section at the foot of the listing (§267). Never narrowed by kind
 * here: the listing reads one window whatever the address ticks and filters it in memory (§413),
 * so there is one entry per language and clock window — the page's one `limit` — and no filter
 * combination can mint entries of its own.
 */
export async function cachedPastEvents(locale: Locale, now: Date, limit: number) {
  const window = await listingWindow(locale, now);
  return publicRead(["events.past", locale, window, limit], ["events"], () => listPastEvents(getDb(), locale, now, limit));
}

/** `listPublishedEventsBetween`: one month or one year of the calendar. No clock: the range is the key. */
export async function cachedPublishedEventsBetween(locale: Locale, from: Date, to: Date) {
  return publicRead(["events.between", locale, from.toISOString(), to.toISOString()], ["events"], () =>
    listPublishedEventsBetween(getDb(), locale, from, to),
  );
}

/**
 * `findPublishedEventBySlug`: the event page, its metadata, its pictures and its `.ics`.
 *
 * The key's last word changes when the row gains a field, so no entry written without it is read by code that asks:
 * `"series-date"` (§1147), whether the event is a later date of a run that repeats, which the page's head reads.
 */
export async function cachedPublishedEventBySlug(locale: Locale, slug: string) {
  return readBySlug(slug, ["events.by-slug", locale, slug, "series-date"], ["events"], () => findPublishedEventBySlug(getDb(), locale, slug));
}

/**
 * `listCheckpoints`: the table «Puncte pe traseu» under the event's route (§757). By the event's id,
 * under the `events` tag the editor's saves already expire, so a new cut-off is on the page at once.
 */
export async function cachedEventCheckpoints(eventId: string) {
  return publicRead(["events.checkpoints", eventId], ["events"], () => listCheckpoints(getDb(), eventId));
}

/**
 * The route's elevation profile (§802, amending §718): `readRouteGpx`'s file read from the store and parsed by
 * `routes/elevation/parse.ts`, kept by the event and **the file's own storage key** — a new upload gets a new key
 * (`events/domain/route-gpx.ts`), so an entry never goes stale and a visitor never reads the 4 MB file. Under the `events`
 * tag with the checkpoints beside it, so whatever expires the event page's reads expires this one too. It reads the store
 * and never the database, so a visitor costs no wake of Neon.
 *
 * A file that was read — with or without a profile in it — is kept; **a failed read is not**: the store's bad moment must
 * not leave the page without its chart for a day, so `ElevationUnreadable` passes through the cache (which never keeps a
 * throw) and is answered here with `null`, the chart left out of this view only — **and the static page made without it is
 * kept a minute, not a day** (`holdPageFor`, §549, as every other part left out of a page): the CDN would otherwise serve a
 * chartless page until the `events` tag expired. The read is `storeOnly`: it stays out of the database's breaker (§447), so
 * a resting database never hides a chart the store can give and a store read never resets the database's back-off.
 */
export async function cachedRouteElevation(eventId: string, gpxKey: string): Promise<ElevationProfileData | null> {
  try {
    return await publicRead(["events.elevation", eventId, gpxKey], ["events"], () => readRouteElevation(gpxKey), undefined, { storeOnly: true });
  } catch (error) {
    if (!(error instanceof ElevationUnreadable)) throw error;
    await holdPageFor(DEGRADED_PAGE_SECONDS);
    return null;
  }
}

/** `findPublishedTranslations`: the event page's `hreflang` alternates. */
export async function cachedPublishedTranslations(eventId: string) {
  return publicRead(["events.translations", eventId], ["events"], () => findPublishedTranslations(getDb(), eventId));
}

/**
 * The sitemap's events: the address, the publication date and every published locale's own slug
 * (the entry's `hreflang` alternates, §342 canonical and hreflang), and nothing else.
 *
 * Narrowed before it is cached, because every published event is a lot of rich text to keep for
 * three fields — and Vercel refuses to cache an entry over two megabytes, which a few seasons of
 * weekly runs with their descriptions would reach. The alternates come from one query for the
 * whole list, grouped here, never one query per event.
 */
export async function cachedSitemapEvents(locale: Locale) {
  return publicRead(["events.sitemap", locale], ["events"], async () => {
    const db = getDb();
    // The dated ones and those whose date is to be announced (§533): each has its page.
    const rows = await listPublishedEventAddresses(db, locale);
    const translations = groupById(
      await findPublishedTranslationsForEvents(db, rows.map((event) => event.id)),
      (row) => row.eventId,
    );
    return rows.map((event) => ({
      slug: event.slug,
      publishedAt: event.publishedAt,
      // A date of a weekly series and its start: the sitemap leaves it out once it has passed (§1122).
      startsAt: event.startsAt,
      isSeriesDate: event.repeatOf !== null,
      translations: translations.get(event.id) ?? [],
    }));
  });
}

/**
 * Every published event's title beside its slug and id, for «Statistici» (§1134), which calls a page by its name: `listPublishedEventAddresses`,
 * so never a members' event. Its own entry, narrowed like the sitemap's.
 */
export async function cachedPublishedEventNames(locale: Locale) {
  return publicRead(["events.names", locale], ["events"], async () =>
    (await listPublishedEventAddresses(getDb(), locale)).map(({ id, slug, title }) => ({ id, slug, title })),
  );
}

/**
 * Groups a flat "one row per (id, locale)" read into `id → its locales and slugs` — what turns
 * "one lookup per event/page/album" into one lookup for the whole sitemap (§342 canonical and
 * hreflang). The id is left off each row: the cache keeps only what the sitemap prints.
 */
function groupById<T extends { locale: Locale; slug: string }>(
  rows: readonly T[],
  idOf: (row: T) => string,
): Map<string, Array<{ locale: Locale; slug: string }>> {
  const groups = new Map<string, Array<{ locale: Locale; slug: string }>>();
  for (const row of rows) {
    const id = idOf(row);
    const group = groups.get(id) ?? [];
    group.push({ locale: row.locale, slug: row.slug });
    groups.set(id, group);
  }
  return groups;
}

// --- Places: what registrations change on a public page ---------------------------------------

/**
 * `readPublicAvailability` — the allocator's own formula (`AGENTS.md` §10.6), cached.
 *
 * Not a copy of the count and not a recent one: every registration that moves expires it
 * (`repository.ts#transitionRegistration` and the few writes beside it), an event save expires
 * it, and the inputs that change with the clock — a waiting-list offer lapsing, and on an event
 * whose line has a limit a declaration hold lapsing (`listPlaceCountInstants`) — are in the
 * key. So the number served is the number the formula gives for this instant. It is still a
 * page render and not a decision: the form and the allocator count again, under the lock.
 *
 * One entry carries everything the door says about places, so every line beside the button comes
 * from one internal read and one cache entry — never a second formula, and never a query per
 * visitor:
 * - `available`: the free places (`readPublicPlaces`, the allocator's formula);
 * - `capacity`: the event's own number of places, off the very row the formula counted, for
 *   "12 înscriși din 50 de locuri" (§346 public fill count) — the places the site announces, the capacity less
 *   «Locuri păstrate pentru club» (§914), which nothing public names;
 * - `waitlistRoom`: how many more the waiting list takes (§350 waiting-list length), `null` when
 *   it has no limit, counted from the same two counts as the places — an offer lapsing, the key's
 *   clock, frees a slot in the line exactly when it frees a place;
 * - `waitlistCapacity`: the limit itself, `null` for none and 0 for no waiting list at all;
 * - `waiting`, `offered`, `waitlisted`: the line's length and its two halves — the open offers and
 *   the people with no offer yet (§587, §612) — from the same two counts;
 * - `waitlistCountPublic`: «Arată public câți așteaptă» (§634), off the same row, so the line's count
 *   and the switch that withholds it come from one read and one moment — never a count from one entry
 *   beside a switch from another. The counts are still in the entry (the door decides from them who
 *   queues); the switch says only whether a sentence may print the people waiting;
 * - `participantCountPublic`: «Arată public numărătoarea» (§668), off the same row for the same reason:
 *   off, no sentence may print any of the numbers above.
 *
 * `null` for an uncapped event, which shows no number and never waitlists anybody, and for one
 * that no longer exists.
 */
export async function cachedPublicAvailability(eventId: string, now: Date): Promise<PublicAvailability | null> {
  const instants = await publicRead(["places.count-instants", eventId], ["places", "events"], () =>
    listPlaceCountInstants(getDb(), eventId),
  );
  const window = await heldClockWindow(instants, now, "reached");
  /*
    "count-switch" (§634): the entry's shape gained `waitlistCountPublic`, so its key changed with it, as
    the start list's keys did for §628 — no entry written without the switch is ever read by code that
    asks for it. "numbers-switch" (§668): the same again for `participantCountPublic`. "kept-places" (§914):
    `capacity` became the announced one, the capacity less «Locuri păstrate pentru club», so no entry that said the
    whole capacity is ever read by code that says the announced one.
  */
  return publicRead(["places.available", eventId, window, "count-switch", "numbers-switch", "kept-places"], ["places", "events"], async () => {
    const db = getDb();
    const event = await findEventForRegistrationById(db, eventId);
    if (!event || event.capacity === null) return null;
    const places = await readPublicPlaces(db, event, now);
    if (places.availablePlaces === null || places.announcedCapacity === null) return null;
    return {
      available: places.availablePlaces,
      // The places the site announces (§914): the whole capacity while nothing is kept for the club.
      capacity: places.announcedCapacity,
      waitlistRoom: places.waitlistRoom,
      waitlistCapacity: event.waitlistCapacity,
      waiting: places.waiting,
      offered: places.offered,
      waitlisted: places.waitlisted,
      confirmed: places.confirmed,
      occupied: places.occupied,
      waitlistCountPublic: event.waitlistCountPublic,
      participantCountPublic: event.participantCountPublic,
    };
  });
}

/**
 * What `cachedPublicAvailability` answers for a capped event: its free places, its size, and the
 * waiting list's room and limit (§346, §350 waiting-list length).
 */
export type PublicAvailability = {
  available: number;
  capacity: number;
  waitlistRoom: number | null;
  waitlistCapacity: number | null;
  /** How many are in the waiting list's line (§587); absent in an entry cached before it was counted. */
  waiting?: number;
  /**
   * The line's two halves (§612): the offers still open, and the people waiting with no offer yet —
   * `readPublicPlaces`'s own two counts. Absent in an entry cached before this release, which reads
   * them as nought until it next expires.
   */
  offered?: number;
  waitlisted?: number;
  /** The confirmed among the occupied places (§615); absent in an entry cached before it was counted. */
  confirmed?: number;
  /** The occupied places, `readPublicPlaces`'s (§615); absent in an entry cached before it was counted: the plain line. */
  occupied?: number;
  /**
   * «Arată public câți așteaptă» (§634), off the row the counts were taken against: false withholds the
   * people waiting from every public sentence (`registrationCta`, `publicFill`). Always written by
   * `cachedPublicAvailability` (its key changed with it); optional only for a test's stand-in, which
   * reads as on — today's sentences.
   */
  waitlistCountPublic?: boolean;
  /**
   * «Arată public numărătoarea» (§668, amending §648 point 8), off the same row: false withholds every
   * number the door, the places line and the register page's full state would say
   * (`registration-cta.ts#publicNumbersShown`). Written by `cachedPublicAvailability` under its
   * `"numbers-switch"` key; optional only for a test's stand-in, which reads as on.
   */
  participantCountPublic?: boolean;
};

/**
 * The two counts the public start list pages by (§250): named, and left off at their request — and,
 * of the named, those on «Lista ascunsă» (§643), whom the title and the summary line leave out while
 * the table keeps their rows; and everybody on the hidden list with a place (§647), for an event whose
 * «Numără și lista ascunsă» puts them back into those numbers. The key gained `"outside"` and then
 * `"hidden-list"` with the shape, so no entry written without a count is read by code that asks for it.
 */
export async function cachedStartListCounts(
  eventId: string,
  /** The event's «Arată invitații speciali pe lista publică» (§743), in the key: a count made without them is never served with them. */
  hiddenShown = false,
): Promise<{ named: number; anonymous: number; outsideNamed: number; hidden: { confirmed: number; held: number } }> {
  return publicRead(["places.start-list-counts", eventId, "outside", "hidden-list", hiddenShown ? "guests-shown" : "guests-off"], ["places", "events"], async () => {
    const db = getDb();
    const [named, anonymous, outsideNamed, hidden] = await Promise.all([
      countPublicStartList(db, eventId, hiddenShown),
      countAnonymousStartListEntries(db, eventId),
      countOutsideOnPublicStartList(db, eventId, hiddenShown),
      countHiddenListWithPlace(db, eventId),
    ]);
    return { named, anonymous, outsideNamed, hidden };
  });
}

/**
 * One page of `listPublicStartList` — names and clubs, and, only with `socials` (the notice in force
 * describes them, §500), each ticked runner's Strava and Instagram, and only with `numbers` (§613)
 * each confirmed runner's race number (every one, whichever notice they registered under: §613). Both flags are in the key, so a page read without a gate is never
 * served to a reader with it, or the other way round. A number is written by a confirmation, which
 * is a change of state and expires "places" (`transitionRegistration`), and by the hand-typed
 * change and «Alocă numerele» (`setBibNumberByStaff`, `assignBibNumbers`), which expire it too.
 */
export async function cachedStartListPage(
  eventId: string,
  offset: number,
  limit: number,
  socials = false,
  numbers = false,
  hiddenShown = false,
  /** «Clubul pe lista publică» (§753): in the key, so a page made for one mode is never served for another. The default is the safe one. */
  club: PublicListClub = DEFAULT_PUBLIC_LIST_CLUB,
) {
  return publicRead(
    ["places.start-list", eventId, offset, limit, socials ? "socials" : "names", numbers ? "numbered" : "unnumbered", hiddenShown ? "guests-shown" : "guests-off", `club-${club}`],
    ["places", "events"],
    () => listPublicStartList(getDb(), eventId, { offset, limit }, { socials, numbers, hiddenShown, club }),
  );
}

/**
 * How many of the ticked pending and waiting rows the list gains behind the notice's gate
 * (§396) — `countPublicStartListOthers`, expired by the same "places" tag every change of state
 * and every change of the tick expires. Only registrations made under the first notice that
 * described the states, or a later one (§421): the version is in the key, so the approval of a
 * notice can never serve a count computed against another line.
 */
export async function cachedStartListOthersCounts(
  eventId: string,
  firstStatesNoticeVersion: number,
  /** The event's «Lista de așteptare e publică» (§628): in the key, so a count with the waiting list is never served without it. */
  includeWaitlisted: boolean,
  /** «Arată invitații speciali pe lista publică» (§743), in the key like the rest. */
  hiddenShown = false,
): Promise<{ pending: number; waitlisted: number; outsidePending: number }> {
  return publicRead(
    // `"outside"`: the entry carries `outsidePending` (§643), so none written without it is read.
    ["places.start-list-others-counts", eventId, firstStatesNoticeVersion, includeWaitlisted ? "waitlist" : "no-waitlist", "outside", hiddenShown ? "guests-shown" : "guests-off"],
    ["places", "events"],
    () => countPublicStartListOthers(getDb(), eventId, firstStatesNoticeVersion, includeWaitlisted, hiddenShown),
  );
}

/**
 * One page of `listPublicStartListOthers` — a name, a club and a group, and the socials as above;
 * the waiting list only with `includeWaitlisted` (§628), which is in the key like the version.
 */
export async function cachedStartListOthersPage(
  eventId: string,
  firstStatesNoticeVersion: number,
  includeWaitlisted: boolean,
  offset: number,
  limit: number,
  socials = false,
  /** «Arată invitații speciali pe lista publică» (§743), in the key like the rest. */
  hiddenShown = false,
  /** «Clubul pe lista publică» (§753), in the key like the rest. */
  club: PublicListClub = DEFAULT_PUBLIC_LIST_CLUB,
) {
  return publicRead(
    [
      "places.start-list-others",
      eventId,
      firstStatesNoticeVersion,
      includeWaitlisted ? "waitlist" : "no-waitlist",
      offset,
      limit,
      socials ? "socials" : "names",
      hiddenShown ? "guests-shown" : "guests-off",
      `club-${club}`,
    ],
    ["places", "events"],
    () => listPublicStartListOthers(getDb(), eventId, firstStatesNoticeVersion, includeWaitlisted, { offset, limit }, { socials, hiddenShown, club }),
  );
}

/**
 * «Elitele cursei» under «Cine vine» (§910): the lines of the race's elite list the Administrator ticked «Apare pe site», a name and
 * a number each (`listPublicEliteEntries`). Filed under "places" and "events" — a tick, an add and a delete expire both — and so with
 * **no saved copy**: a name the club takes off the page, with the person's agreement withdrawn, must not outlive it (§281), as the start
 * list's rows.
 */
export async function cachedPublicEliteEntries(eventId: string) {
  return publicRead(["places.elite-list", eventId], ["places", "events"], () => listPublicEliteEntries(getDb(), eventId));
}

/**
 * The first approved privacy notice that described the list's states (`findFirstStatesNoticeVersion`,
 * §421), or null — the line below which a tick was given under a notice promising confirmed names
 * only. Expired with every legal text (an approval, a withdrawal, a deletion).
 */
export async function cachedFirstStatesNoticeVersion(): Promise<number | null> {
  return publicRead(["legal.first-states-notice"], ["legal"], () => findFirstStatesNoticeVersion(getDb()));
}

/**
 * The first approved privacy notice that described a race's results (`findFirstResultsNoticeVersion`, §808), or null — the line below
 * which a tick was given under a notice that said no named results were published yet: those runners appear in the published
 * results as «Participant #numărul». Expired with every legal text, like the states' twin above.
 */
export async function cachedFirstResultsNoticeVersion(): Promise<number | null> {
  return publicRead(["legal.first-results-notice"], ["legal"], () => findFirstResultsNoticeVersion(getDb()));
}

/**
 * The first approved privacy notice that described «Vreau să apar cu numele în clasament» (`findFirstResultsNameAskNoticeVersion`,
 * §879), or null — the line below which a yes recorded no notice that named the tick, and names nobody. Expired with every legal
 * text, like the results' twin above.
 */
export async function cachedFirstResultsNameAskNoticeVersion(): Promise<number | null> {
  return publicRead(["legal.first-results-name-ask-notice"], ["legal"], () => findFirstResultsNameAskNoticeVersion(getDb()));
}

/**
 * A race's published results, the rows the event page draws (§809, race results part 2): `readPublicEventResults` through the data
 * cache, filed under `places` and `events` — the tags the results' save, its publish switch, a confirmation, a cancellation, an erasure and
 * somebody leaving the list already expire, so a name is never shown after its owner withdrew it and a correction is on the page at
 * once. Like the start list's rows it has **no saved copy** (`places` is never kept): a stale ranking is a wrong place, so a month
 * that cannot be asked leaves the section out and the page stands (`ResultsSection`).
 *
 * The key carries every input that decides the answer — the event, the club's period, the two notices' verdicts, the version
 * below which nobody is named and the one below which a yes asked since names nobody (§879) — so an approval or a change of "Termene" reads a new entry, never an old one. The clock is **not**
 * in it: the entry is made at a request, and the page checks `closesAt` against its own `now` again (a date passing is no write),
 * holding itself until then (`resultsClockInstants`) and taking the names off an entry made before it (§1153).
 */
export async function cachedPublicEventResults(
  eventId: string,
  gates: {
    deadlines: Pick<Deadlines, "publicListDays">;
    noticeDescribes: boolean;
    termsDescribe: boolean;
    staysByNumber: boolean;
    firstResultsNoticeVersion: number | null;
    firstResultsNameAskNoticeVersion: number | null;
  },
): Promise<PublicEventResults | null> {
  return publicRead(
    [
      "places.results",
      eventId,
      gates.deadlines.publicListDays,
      gates.noticeDescribes ? "notice" : "no-notice",
      gates.termsDescribe ? "terms" : "no-terms",
      gates.staysByNumber ? "stays-by-number" : "closes",
      gates.firstResultsNoticeVersion ?? "none",
      gates.firstResultsNameAskNoticeVersion ?? "none",
    ],
    ["places", "events"],
    () => readPublicEventResults(getDb(), eventId, { now: new Date(), ...gates }),
  );
}

/**
 * Whether the public list may show the states, and the pending and waiting groups (§396): the
 * privacy notice in force describes them (`describesListStates`), in every language. Read
 * through `cachedCurrentApprovedDocument`, so an approval expires it and a version approved for
 * a later day takes over on that day — exactly when the notice itself changes on
 * `/confidentialitate`, never before. `noticeDescribesListStates` is the backoffice's uncached twin.
 */
export async function cachedListStatesDisclosed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesListStates(notice.body));
}

/**
 * Whether the public list may print a runner's Strava and Instagram, and the form offer the tick
 * that asks for it (§500): the privacy notice in force describes them (`describesListSocials`), in
 * every language — the same reading as the states above. `noticeDescribesListSocials` is the
 * backoffice's uncached twin; the service asks the notice each runner is given at submission.
 */
export async function cachedListSocialsDisclosed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesListSocials(notice.body));
}

/**
 * Whether the public list may show the race number beside a confirmed name (§613): the privacy
 * notice in force describes it (`describesListNumbers`), in every language — the same reading as
 * the states and the socials above. `noticeDescribesListNumbers` is the backoffice's uncached twin.
 */
export async function cachedListNumbersDisclosed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesListNumbers(notice.body));
}

/**
 * Whether the register form offers «Vreau să primesc oferte și beneficii» (§562): the privacy
 * notice in force describes it (`describesPromotionalMaterials`), in every language — the same
 * reading as the socials above. `noticeDescribesPromotionalMaterials` is the uncached twin; the
 * service asks the notice each person is given at submission.
 */
export async function cachedPromotionalMaterialsOffered(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesPromotionalMaterials(notice.body));
}

/**
 * Whether the box «oferte și beneficii» also says, where the yes is given, that the club may give
 * the partners the person's name and address (§570, review finding — art. 7(2) GDPR): the privacy
 * notice in force names `{{promotionalMaterialsShared}}` in every language, the same reading as
 * `noticeDescribesPromotionalMaterialsShared`, which gates the list for sponsors itself.
 */
export async function cachedPromotionalMaterialsShared(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesPromotionalMaterialsShared(notice.body));
}

/**
 * Whether the contact page offers the newsletter (§445): the privacy notice in force describes it
 * (`describesNewsletter`), in every language — the same reading as the list's states above, so an
 * approval opens the pop-up the moment the notice itself changes. `noticeDescribesNewsletter` is
 * the uncached twin the service asks again at every subscription.
 */
export async function cachedNewsletterOffered(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesNewsletter(notice.body));
}

/**
 * Whether the consent banner may be drawn and the Google Ads tag load behind its «Accept» (§1111): the privacy notice in force
 * describes the measurement (`describesAdMeasurement`), in every language — `cachedNewsletterOffered`'s reading, so an
 * approval opens the banner the moment the notice itself changes. `/admin/tasks` asks `noticeDescribesAdRsvp`, which needs it too.
 */
export async function cachedAdMeasurementDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesAdMeasurement(notice.body));
}

/**
 * Whether a group run's signing page may send «Înscriere trimisă» on its «done» screen (§1117): the privacy notice in force describes
 * the declaration as a conversion and the measurement itself (`describesAdGroupRunDeclaration`), in every language.
 */
export async function cachedAdGroupRunDeclarationDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesAdGroupRunDeclaration(notice.body));
}

/** Whether «Vin și eu!» on an event's page may send «Înscriere trimisă» (§1159, `describesAdRsvp`), in every language; `noticeDescribesAdRsvp` is the uncached twin. */
export async function cachedAdRsvpDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesAdRsvp(notice.body));
}

/**
 * Whether the public pages may count themselves as opened (§1126): the privacy notice in force describes it
 * (`describesSiteVisits`), in every language — `cachedNewsletterOffered`'s reading, so the counting starts and stops with the
 * notice itself. `noticeDescribesSiteVisits` is the uncached twin `/admin/tasks` asks.
 */
export async function cachedSiteVisitsDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesSiteVisits(notice.body));
}

/**
 * Whether «Statistici» may be on the site (§1134): the privacy notice in force names the page (`describesSiteStatistics`), in every
 * language, so an approval opens it. `noticeDescribesSiteStatistics` is the uncached twin its backoffice screen asks.
 */
export async function cachedSiteStatisticsDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesSiteStatistics(notice.body));
}

/**
 * Whether a counted visit's town may be looked up (§1138): the privacy notice in force says so (`describesVisitPlaces`), in every language,
 * so an approval starts it and a newer notice without it stops it. `noticeDescribesVisitPlaces` is the uncached twin «Vizitatori» asks.
 */
export async function cachedVisitPlacesDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesVisitPlaces(notice.body));
}

/** How long «Statistici»'s figures are kept (§1134): an hour. The page is made again as often, so Azure is asked at most once an hour. */
export const SITE_STATISTICS_SECONDS = 60 * 60;

/** How long that page waits for Azure, which answers in one or two seconds: whoever opens it first after a release waits with it. */
const SITE_STATISTICS_PATIENCE_MS = 6_000;

/** Azure's refusal as an error: the cache keeps what a read returns, and never what it throws. */
class VisitsUnread extends Error {}

/**
 * The visits of the last `STATISTICS_DAYS` days, for «Statistici» (§1134), with the moment they were read, which is the only time the
 * page may say its figures are of. One answer for both languages. It never asks the database (`storeOnly`, as the elevation profile,
 * §802): Azure's bad minute must not close the database's breaker for every page, nor its good one open it. Null when it could not
 * be read; then the page is kept a minute and not an hour. Once there is an answer Next goes on showing it while Azure is away.
 */
export async function cachedSiteVisits(): Promise<{ report: VisitsReport; at: Date } | null> {
  try {
    return await publicRead(
      ["site.visits", STATISTICS_DAYS],
      [],
      async () => {
        const answer = await readVisits(env, STATISTICS_DAYS, null, fetch, SITE_STATISTICS_PATIENCE_MS);
        if (!answer.ok) throw new VisitsUnread(answer.reason);
        return { report: answer.value, at: new Date() };
      },
      SITE_STATISTICS_SECONDS,
      { storeOnly: true },
    );
  } catch (error) {
    if (!(error instanceof VisitsUnread)) throw error;
    await holdPageFor(DEGRADED_PAGE_SECONDS);
    return null;
  }
}

/**
 * The last long stretches the site could not be reached (`readUnreachableWindows`, §657), newest first, for «Statistici» (§1134): their two
 * instants alone, as `/api/health` already says them, never the row's registrations. As old as the figures beside them at most:
 * no write announces one.
 */
export async function cachedUnreachableStretches() {
  return publicRead(
    ["site.unreachable"],
    [],
    async () => (await readUnreachableWindows(getDb(), 20)).map(({ startedAt, endedAt }) => ({ startedAt, endedAt })),
    SITE_STATISTICS_SECONDS,
  );
}

/**
 * Whether an event's page may offer «Vreau să fiu voluntar» (§754): the privacy notice in force describes
 * the event volunteers (`describesVolunteers`), in every language — `cachedNewsletterOffered`'s reading,
 * so an approval opens the form the moment the notice itself changes. `noticeDescribesVolunteers` is the
 * uncached twin the sign-up asks again at every post.
 */
export async function cachedVolunteersDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesVolunteers(notice.body));
}

/**
 * Whether an event's page may show its published results (§808): the privacy notice in force describes them
 * (`describesResults`), in every language — `cachedVolunteersDescribed`'s reading, so an approval opens the
 * section the moment the notice itself changes. `noticeDescribesResults` is the uncached twin
 * `setResultsPublished` asks again at every press.
 */
export async function cachedResultsDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesResults(notice.body));
}

/**
 * Whether a race's ranking stays on its page by race number once the names have left with the public list (§1153): the notice in force says
 * so (`describesResultsByNumber`), in every language, so an approval brings an older race's ranking back and a newer notice without it
 * closes it again. `noticeDescribesResultsByNumber` is the uncached twin «Clasament» asks.
 */
export async function cachedResultsByNumberDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesResultsByNumber(notice.body));
}

/**
 * Whether an older notice's runner's page may ask «Vreau să apar cu numele în clasament» (§879): the notice in force describes the
 * results and the tick (`describesResults`, `describesResultsNameAsk`), in every language — `noticeDescribesResultsNameAsk`'s cached
 * twin, which the server asks again at every yes.
 */
export async function cachedResultsNameAskDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesResults(notice.body) && describesResultsNameAsk(notice.body));
}

/**
 * Whether an event page may offer the answer «Vin!» and show who comes (§811): the privacy notice in force describes it
 * (`describesRsvp`), in every language — `cachedResultsDescribed`'s reading, so an approval opens the box the moment the
 * notice itself changes. `noticeDescribesRsvp` is the uncached twin the service asks again at every answer.
 */
export async function cachedRsvpDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesRsvp(notice.body));
}

/**
 * Whether the newsletter's pop-up may offer the topic «Întrebarea „Vii?” înaintea alergărilor» (§818): the notice in force describes
 * «Vin!» and the day-before question (`describesRsvp`, `describesRsvpAsk`), in every language — `noticeDescribesRsvpAsk`'s cached twin.
 */
export async function cachedRsvpAskDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesRsvp(notice.body) && describesRsvpAsk(notice.body));
}

/**
 * Whether an event page may offer the tick «Sunt membru» on «Vin!» (§831): the privacy notice in force describes the member mark
 * (`describesRsvpMember`) and «Vin!» (`describesRsvp`), in every language — `noticeDescribesRsvpMember`'s cached twin, which the service asks again
 * at every answer and every tick.
 */
export async function cachedRsvpMemberDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesRsvp(notice.body) && describesRsvpMember(notice.body));
}

/**
 * The first approved privacy notice that described the member mark (`findFirstRsvpMemberNoticeVersion`, §831), or null — the line below which an
 * answer is not marked and not counted among the members: it was given under a notice that said nothing about it. Expired with every legal text,
 * like the name's twin.
 */
export async function cachedFirstRsvpMemberNoticeVersion(): Promise<number | null> {
  return publicRead(["legal.first-rsvp-member-notice"], ["legal"], () => findFirstRsvpMemberNoticeVersion(getDb()));
}

/**
 * The first approved privacy notice that described «Vin!» (`findFirstRsvpNoticeVersion`, §811), or null — the line below which a
 * tick «Vreau să apar cu numele» was given under a notice that said nothing about it: those answers are counted and never named.
 * Expired with every legal text, like the results' twin.
 */
export async function cachedFirstRsvpNoticeVersion(): Promise<number | null> {
  return publicRead(["legal.first-rsvp-notice"], ["legal"], () => findFirstRsvpNoticeVersion(getDb()));
}

/**
 * How many come to an event and the names of those who ticked «Vreau să apar cu numele» (`readPublicRsvps`, §811). Filed under
 * "places" — a confirmation or a withdrawal expires it at once (`revalidatePublicContent("places")`), and never served from a
 * saved copy: a withdrawn name must not outlive its owner's answer (§281, as the start list). The notice's first version is in
 * the key, so a list made without the gate is never served with it.
 */
export async function cachedPublicRsvps(eventId: string, firstRsvpNoticeVersion: number | null, firstMemberNoticeVersion: number | null = null): Promise<PublicRsvps> {
  return publicRead(["places.rsvps", eventId, firstRsvpNoticeVersion ?? "none", firstMemberNoticeVersion ?? "none"], ["places"], () =>
    readPublicRsvps(getDb(), eventId, { firstRsvpNoticeVersion, firstMemberNoticeVersion }),
  );
}

/**
 * How many come to each of these events (`countRsvpsForEvents`, §815): the number the calendar's feed, the `.ics` files and the
 * listing's «N vin» chip say, for every offered event of the page at once. Filed under "places" like `cachedPublicRsvps` — the
 * tag a confirmation or a withdrawal expires (`revalidatePublicContent("places")`, §812) — so the static feed and the listing,
 * which are filed under the tags of what they read, are made again after a write to "places" and never at each poll (§549). No saved copy (a
 * count of people is not a thing to serve stale, §281), so a caller takes it through `readOrWhileAway`. The ids are sorted into
 * the key: the same events are the same entry whatever order a page asks in.
 */
export async function cachedRsvpCounts(eventIds: readonly string[]): Promise<Record<string, number>> {
  const ids = [...new Set(eventIds)].sort();
  return publicRead(["places.rsvp-counts", ...ids], ["places"], () => countRsvpsForEvents(getDb(), ids));
}

/**
 * Whether the privacy notice in force describes the volunteer agreement's acceptance (§758,
 * `describesVolunteerAgreement`), in every language — the event page's fifth condition for «Vreau să fiu
 * voluntar», `cachedVolunteersDescribed`'s twin. `noticeDescribesVolunteerAgreement` is the uncached read the
 * sign-up asks again.
 */
export async function cachedVolunteerAgreementDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesVolunteerAgreement(notice.body));
}

/**
 * Whether the privacy notice in force describes what a volunteer says about themselves (§765,
 * `describesVolunteerProfile`), in every language — which form the event page draws: the profile's boxes while it
 * does, §758's tick «Am cel puțin 18 ani» while it does not. `noticeDescribesVolunteerProfile` is the uncached read
 * the sign-up asks again.
 */
export async function cachedVolunteerProfileDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesVolunteerProfile(notice.body));
}

/**
 * Whether the club may take a volunteer under eighteen yet (§768, `volunteerMinorsOpen`): the privacy notice in force
 * names `{{volunteerMinors}}` and the volunteer agreement `{{volunteerGuardian}}`, each in every language — whether
 * the volunteers' own page draws the guardian's boxes. `volunteerMinorsOpen` is the uncached read the sign-up asks again.
 */
export async function cachedVolunteerMinorsOpen(now: Date): Promise<boolean> {
  const [notices, agreements] = await Promise.all([
    Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now))),
    Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("VOLUNTEER_AGREEMENT", locale, now))),
  ]);
  return (
    notices.every((notice) => notice !== undefined && describesVolunteerMinors(notice.body)) &&
    agreements.every((agreement) => agreement !== undefined && namesVolunteerGuardian(agreement.body))
  );
}

/**
 * Whether a volunteer agreement is in force in every language (§758) — the event page's fourth condition for
 * «Vreau să fiu voluntar», through the legal texts' own cached read, so an approval opens the form the moment
 * the text takes effect. `volunteerAgreementInForce` is the uncached read the action asks again.
 */
export async function cachedVolunteerAgreementInForce(now: Date): Promise<boolean> {
  const versions = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("VOLUNTEER_AGREEMENT", locale, now)));
  return versions.every((version) => version !== undefined);
}

/**
 * Whether «Regulamentul tombolei» is in force in every language (§984) — the raffle's sign-up page's and the event page's half of
 * the gate, through the legal texts' own cached read. `raffleRulesInForce` is the uncached twin every door asks again.
 */
export async function cachedRaffleRulesInForce(now: Date): Promise<boolean> {
  const versions = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("RAFFLE_RULES", locale, now)));
  return versions.every((version) => version !== undefined);
}

/**
 * Whether the privacy notice in force describes the raffle's sign-up (§984, `describesRaffle`), in every language — the cached
 * twin of `noticeDescribesRaffle`, which every door asks again at every press.
 */
export async function cachedRaffleDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesRaffle(notice.body));
}

/**
 * An event's raffle settings and the facts its gate reads (§984, `raffle-roster.ts#readRaffleEvent`), filed under the events' tag: the
 * editor's save — the only writer of the settings — expires it. The only public read of the settings: nothing else public reads them.
 */
export async function cachedRaffleEvent(eventId: string) {
  return publicRead(["events.raffle", eventId], ["events"], () => readRaffleEvent(getDb(), eventId));
}

/**
 * Whether the raffle's public form takes sign-ups (§984): the one gate (`raffleSignUpClosedFor`) over the cached settings and the two
 * cached legal halves, for any group the form serves — a registration's or a volunteer's. The legal texts are read only once the
 * settings would open it. A page render, never a decision: the action asks every condition again, uncached.
 */
export async function cachedRaffleSignUpOpen(eventId: string, now: Date): Promise<boolean> {
  const found = await cachedRaffleEvent(eventId);
  if (!found || !settingsMayOpen(found.settings)) return false;
  const [rulesInForce, noticeDescribesRaffle] = await Promise.all([cachedRaffleRulesInForce(now), cachedRaffleDescribed(now)]);
  return raffleSignUpClosedFor({ settings: found.settings, event: found.event, rulesInForce, noticeDescribesRaffle }, now) === null;
}

/**
 * An event's volunteer roles with how each stands (§754, `readPublicVolunteerRoles`): the tick, and for
 * each role its names, its description and how many people it still needs — names and counts only, nothing
 * of a person. Filed under the event's and the places' tags: every write to the roles or the people
 * (`volunteers.ts`) expires it, so a role that has just filled is not offered. It is a page render and not a
 * decision: the sign-up counts again under the role's lock.
 */
export async function cachedVolunteerRoles(eventId: string) {
  return publicRead(["volunteers.roles", eventId], ["places", "events"], () => readPublicVolunteerRoles(getDb(), eventId));
}

/**
 * Whether an event's page may draw the volunteers' public list (§821): the privacy notice in force describes the event volunteers and their
 * public list (`describesVolunteers`, `describesVolunteersList`), in every language — `cachedRsvpDescribed`'s reading, so an approval opens
 * the card the moment the notice itself changes. `noticeDescribesVolunteersList` is the uncached twin the sign-up and the organizers' record
 * of the tick ask again.
 */
export async function cachedVolunteersListDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesVolunteers(notice.body) && describesVolunteersList(notice.body));
}

/**
 * The first approved privacy notice that described the volunteers' public list (`findFirstVolunteersListNoticeVersion`, §821), or null —
 * the line below which a tick «Vreau să apar pe lista publică a voluntarilor» was given under a notice that said nothing about it: those
 * volunteers are counted and never named. Expired with every legal text, like the results' and «Vin!»'s twins.
 */
export async function cachedFirstVolunteersListNoticeVersion(): Promise<number | null> {
  return publicRead(["legal.first-volunteers-list-notice"], ["legal"], () => findFirstVolunteersListNoticeVersion(getDb()));
}

/**
 * The people the event page's card «Voluntarii» may show (`readPublicVolunteersList`, §821): the count of the confirmed volunteers and
 * the names, with the role given, of those who ticked under a notice that described the list. Names and roles only, never an address or a
 * telephone number. Filed under "places" and "events", the tags every write to the people expires (`revalidatePublicContent`), and with
 * **no saved copy** (a withdrawn name must not outlive its owner's request, §281, as the start list's and «Cine vine (N)»'s). The notice's first
 * version is in the key, so a list made without the gate is never served with it.
 */
export async function cachedPublicVolunteersList(eventId: string, firstListNoticeVersion: number | null) {
  return publicRead(["volunteers.list", eventId, firstListNoticeVersion ?? "none"], ["places", "events"], () =>
    readPublicVolunteersList(getDb(), eventId, { firstListNoticeVersion }),
  );
}

/**
 * Whether «Spune-ne ceva» may exist (§676): the privacy notice in force describes the forms
 * (`describesFeedbackForms`), in every language — `cachedNewsletterOffered`'s twin, so an approval
 * opens the door the moment the notice itself changes. `noticeDescribesFeedbackForms` is the
 * uncached read the action and the email ask.
 */
export async function cachedFeedbackFormsDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesFeedbackForms(notice.body));
}

/**
 * Whether «Spune-ne ceva» may offer «Cu nume și prenume» (§678): the privacy notice in force names
 * `{{feedbackFormsNamed}}` (`describesFeedbackFormsNamed`), in every language — the same reading as
 * `cachedFeedbackFormsDescribed`. Until it does, every form is anonymous only; the action asks the
 * uncached `noticeDescribesFeedbackFormsNamed` again.
 */
export async function cachedFeedbackFormsNamedDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesFeedbackFormsNamed(notice.body));
}

/**
 * Whether Girl Zone's messages may leave by the club's Gmail (§772): the notice in force names
 * `{{feedbackSafetyGmail}}` (`describesFeedbackSafetyGmail`), in every language — the same reading as
 * `cachedFeedbackFormsNamedDescribed`. The page words who sees her message by it; the action asks the
 * uncached `noticeDescribesFeedbackSafetyGmail` again.
 */
export async function cachedFeedbackSafetyGmailDescribed(now: Date): Promise<boolean> {
  const notices = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now)));
  return notices.every((notice) => notice !== undefined && describesFeedbackSafetyGmail(notice.body));
}

/**
 * The branches' switches and the safety branch's first name (§676), for the contact page's door and
 * the feedback page — never an address: who receives is nobody's business but the sender's, the
 * reasoning of `cachedContactFormReaches`. The page shows the first name anyway. When the database
 * cannot answer, every branch is off: a door that may lead nowhere is not drawn.
 */
export async function cachedFeedbackOffer(): Promise<FeedbackSettings> {
  try {
    return await publicRead(["settings.feedback-offer"], ["settings"], async () => withoutAddresses(await readFeedbackSettings(getDb())));
  } catch {
    return DEFAULT_FEEDBACK_SETTINGS;
  }
}

/** A recipient reduced to "somebody": the public cache keeps the yes, never the address. */
function withoutAddresses(settings: FeedbackSettings): FeedbackSettings {
  const someone = (to: string | null) => (to ? "set" : null);
  return {
    howItWent: { on: settings.howItWent.on, to: someone(settings.howItWent.to), via: settings.howItWent.via },
    suggestion: { on: settings.suggestion.on, to: someone(settings.suggestion.to), via: settings.suggestion.via },
    complaint: { on: settings.complaint.on, to: someone(settings.complaint.to), via: settings.complaint.via },
    safety: { on: settings.safety.on, to: someone(settings.safety.to), via: settings.safety.via, name: settings.safety.name, fallbackToGmail: settings.safety.fallbackToGmail },
  };
}

/**
 * Whether the form's express box names the club refusing or cancelling a registration, and the fold
 * «Cum funcționează înscrierea» says the club may refuse (§636, §618): the terms in force carry the
 * clause (`describesRefusal`), in every language — the same reading as the notice's fields above, so
 * an approval switches both on the moment the terms themselves change on `/termeni`, never before.
 * `termsDescribeRefusal` is the backoffice's uncached twin.
 */
export async function cachedRefusalDisclosed(now: Date): Promise<boolean> {
  const terms = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("TERMS", locale, now)));
  return terms.every((document) => document !== undefined && describesRefusal(document.body));
}

/**
 * Whether the terms in force describe a race's published results (§808, `termsDescribeResults`), in every language — the second
 * condition, beside the notice's (`cachedResultsDescribed`), for the event page to show them. Read through
 * `cachedCurrentApprovedDocument`, so an approval expires it on the day the terms change.
 */
export async function cachedResultsTermsDescribed(now: Date): Promise<boolean> {
  const terms = await Promise.all(routing.locales.map((locale) => cachedCurrentApprovedDocument("TERMS", locale, now)));
  return terms.every((document) => document !== undefined && describesResults(document.body));
}

// --- Legal texts ------------------------------------------------------------------------------

/**
 * `findCurrentApprovedDocument` for a public page: the terms, the privacy notice, and whether an
 * event page may offer the "tell me when it opens" box. Keyed by the stretch between effective
 * dates, so a version approved ahead of time takes over on its day.
 *
 * Only for display. Registration asks the database itself, because refusing a registration is a
 * decision (BR-REQ-053-01).
 */
export async function cachedCurrentApprovedDocument(key: LegalDocumentKey, locale: Locale, now: Date) {
  const dates = await publicRead(["legal.effective-dates", key], ["legal"], () => listEffectiveDates(getDb(), key));
  const window = await heldClockWindow(dates, now, "reached");
  return publicRead(["legal.current", key, locale, window], ["legal"], () => findCurrentApprovedDocument(getDb(), key, locale, now));
}

// --- Standing pages and the gallery -----------------------------------------------------------

/** `listPublishedPages`: the navigation on every page, and the sitemap. */
export async function cachedPublishedPages(locale: Locale) {
  return publicRead(["pages.published", locale], ["pages"], () => listPublishedPages(getDb(), locale));
}

/** `findPublishedPageBySlug`: one standing page. */
export async function cachedPublishedPageBySlug(locale: Locale, slug: string) {
  return readBySlug(slug, ["pages.by-slug", locale, slug], ["pages"], () => findPublishedPageBySlug(getDb(), locale, slug));
}

/** `findPublishedPageTranslations`: a standing page's `hreflang` alternates (§342 canonical and hreflang). */
export async function cachedPublishedPageTranslations(pageId: string) {
  return publicRead(["pages.translations", pageId], ["pages"], () => findPublishedPageTranslations(getDb(), pageId));
}

/**
 * `readPublicTeamPage`: «Echipa» (§459) — the page's state, its introduction and its shown cards,
 * for the page, the "Echipa" entry in the navigation and the sitemap. Filed under `pages`: it is a
 * standing page and sits in the navigation, and every write to a card or to the page's setting
 * expires that kind (`content/team/service.ts`, `page-settings.ts`).
 */
export async function cachedTeamPage(locale: Locale) {
  return publicRead(["team.page", locale], ["pages"], () => readPublicTeamPage(getDb(), locale));
}

/**
 * `readPublicFaqPage`: «Întrebări frecvente» (§525) — the page's state and its shown questions, for
 * the page, its entry in the navigation and the sitemap. Filed under `pages`, as «Echipa» is: every
 * write to a question or to the page's setting expires that kind (`content/faq/service.ts`).
 */
export async function cachedFaqPage(locale: Locale) {
  return publicRead(["faq.page", locale], ["pages"], () => readPublicFaqPage(getDb(), locale));
}

/**
 * `readToolsPageSettings`: «Unelte» (§926) — whether the page is on the site and which tools it shows, for the page, the
 * navigation's entry and the sitemap. One for both languages; filed under `pages`, as «Întrebări frecvente» is: the switch's
 * every write expires that kind (`tools/page-settings.ts`).
 */
export async function cachedToolsPage() {
  return publicRead(["tools.page"], ["pages"], () => readToolsPageSettings(getDb()));
}

/** `readStatisticsPageStatus`: whether the club published «Statistici» (§1134), for the page and the footer's link. Under `pages`, as «Unelte» is. */
export async function cachedStatisticsPageStatus() {
  return publicRead(["statistics.page"], ["pages"], () => readStatisticsPageStatus(getDb()));
}

/**
 * `readAboutPageSettings`: «Despre noi» (§1063) — whether the page is on the site, its sections (§1065) and the old custom page's
 * addresses that redirect to it, for the page, the navigation's entry, the sitemap and that redirect. One for both languages;
 * filed under `pages`, as «Unelte» is: every write of the row expires that kind (`content/about/page-settings.ts`). Read again
 * after the cache: the saved copy a red month answers from (§447) outlives a release, and one kept before the page had sections
 * then reads as the page it was, never as a shape the page cannot draw.
 */
export async function cachedAboutPage() {
  return parseAboutPageSettings(await publicRead(["about.page"], ["pages"], () => readAboutPageSettings(getDb())));
}

/**
 * `readPublicMembersPage`: «Beneficiile membrilor» (§524) — whether it is on the site and its
 * benefits, for the page, the navigation's entry and the sitemap. Never the members' zone, which is
 * read per request for a signed-in account alone. Filed under `pages`, like «Echipa».
 */
export async function cachedMembersPage(locale: Locale) {
  return publicRead(["members.page", locale], ["pages"], () => readPublicMembersPage(getDb(), locale));
}

/** The sitemap's standing pages: the address, the last change and the alternates — `cachedSitemapEvents`' shape. */
export async function cachedSitemapPages(locale: Locale) {
  return publicRead(["pages.sitemap", locale], ["pages"], async () => {
    const db = getDb();
    const rows = await listPublishedPages(db, locale);
    const translations = groupById(
      await findPublishedPageTranslationsForPages(db, rows.map((page) => page.id)),
      (row) => row.pageId,
    );
    return rows.map((page) => ({ slug: page.slug, updatedAt: page.updatedAt, translations: translations.get(page.id) ?? [] }));
  });
}

/**
 * `listPublishedAlbums`: the gallery, the "Galerie" entry in the navigation. An event album's
 * card names its event (§434), so an event's rename or unpublishing expires it too.
 */
export async function cachedPublishedAlbums(locale: Locale) {
  return publicRead(["gallery.published", locale], ["gallery", "events"], () => listPublishedAlbums(getDb(), locale));
}

/** `findPublishedAlbumBySlug`: one album, its photos, and the event it is from — hence `events` too. */
export async function cachedPublishedAlbumBySlug(locale: Locale, slug: string) {
  return readBySlug(slug, ["gallery.by-slug", locale, slug], ["gallery", "events"], () =>
    findPublishedAlbumBySlug(getDb(), locale, slug),
  );
}

/** `findPublishedAlbumTranslations`: an album's `hreflang` alternates (§342 canonical and hreflang). */
export async function cachedPublishedAlbumTranslations(albumId: string) {
  return publicRead(["gallery.translations", albumId], ["gallery"], () => findPublishedAlbumTranslations(getDb(), albumId));
}

/** The sitemap's albums: the address, the last change and the alternates — `cachedSitemapEvents`' shape. */
export async function cachedSitemapAlbums(locale: Locale) {
  return publicRead(["gallery.sitemap", locale], ["gallery"], async () => {
    const db = getDb();
    const rows = await listPublishedAlbums(db, locale);
    const translations = groupById(
      await findPublishedAlbumTranslationsForAlbums(db, rows.map((album) => album.id)),
      (row) => row.albumId,
    );
    return rows.map((album) => ({ slug: album.slug, updatedAt: album.updatedAt, translations: translations.get(album.id) ?? [] }));
  });
}

// --- Settings ---------------------------------------------------------------------------------

/**
 * Whether the contact form reaches anybody (`contactFormReaches`), for the header's "Contact"
 * entry and the contact page (§164).
 *
 * The answer is cached, not the list: the addresses the club named are nobody's business but the
 * sender's, and the two pages only ever needed the yes or no. When the database cannot say, the
 * setting counts as naming nobody and the deployment's own list answers — what
 * `readContactRecipientsOrNull` gives both pages. Sending a message reads the setting itself.
 */
export async function cachedContactFormReaches(): Promise<boolean> {
  try {
    // The yes/no answer only, never the addresses (§333), with its last good copy (§447).
    const read = await readWithLastGood("settings:contact-reaches", () =>
      publicRead(["settings.contact-reaches"], ["settings"], async () => contactFormReaches(env, await readContactRecipients(getDb()))),
    );
    return read.value;
  } catch {
    return contactFormReaches(env, null);
  }
}

/**
 * The club's address as readers are shown it (§442): the footer, the header's "Contact" entry and
 * the contact page. Addresses the site prints anyway, so the list itself is cached. When the
 * database cannot answer, the default: the configured Gmail, else the environment's mailbox.
 */
export async function cachedShownContactAddresses(): Promise<string[]> {
  try {
    return await publicRead(["settings.shown-contact-address"], ["settings"], async () =>
      resolveShownContactAddresses(await readShownContactAddress(getDb()), env.EMAIL_REPLY_TO, env.CONTACT_SMTP_USER),
    );
  } catch {
    return resolveShownContactAddresses(null, env.EMAIL_REPLY_TO, env.CONTACT_SMTP_USER);
  }
}

/**
 * «Telefon public» (§565): the number the footer's «Contact» column shows, or null — a number the
 * site prints anyway, so the value itself is cached. When the database cannot answer, no number:
 * the column still has the address and «Scrie-ne».
 */
export async function cachedPublicPhone(): Promise<string | null> {
  try {
    return await publicRead(["settings.public-phone"], ["settings"], async () => (await readPublicPhone(getDb())).phone);
  } catch {
    return null;
  }
}

/**
 * «Ce arată site-ul despre asociație» (§890): where the identity line shows the name and CIF, the
 * seat and the email, and the seat as typed — read by `ClubIdentity` on public pages, so cached like
 * the phone. When the database cannot answer, the default: the name and the CIF everywhere, no seat
 * and no email.
 */
export async function cachedClubIdentityShown(): Promise<ClubIdentityShown> {
  try {
    return await publicRead(["settings.club-identity"], ["settings"], async () => {
      const { name, president, seat, email, seatAddress, presidentName } = await readClubIdentityShown(getDb());
      return { name, president, seat, email, seatAddress, presidentName };
    });
  } catch {
    return DEFAULT_CLUB_IDENTITY_SHOWN;
  }
}

/**
 * «Aspectul site-ului» (§488): the tint every public page is drawn in, read by the locale layout —
 * so it is cached, or every page view of the site would wake the database for a colour. A save
 * expires it (`updateSiteTint`). When the database cannot answer, the last good copy (§447), then
 * the platform's own paper: never a page that fails over its background.
 */
export async function cachedSiteTint(): Promise<SiteTintSetting> {
  try {
    const read = await readWithLastGood("settings:site-tint", () =>
      publicRead(["settings.site-tint"], ["settings"], async () => (await readSiteTint(getDb())).setting),
    );
    // Parsed again: a copy kept by an older release (a preset name that is gone) reads as the default.
    return parseSiteTint(read.value);
  } catch {
    return DEFAULT_SITE_TINT_SETTING;
  }
}

/**
 * «Mărimea textului» (§530): the text size every public page is drawn at, read by the locale layout
 * beside the tint and cached for the same reason — a save expires it (`updateSiteFontSize`). When
 * the database cannot answer, the last good copy (§447), then the platform's own size.
 */
export async function cachedSiteFontSize(): Promise<SiteFontSizeSetting> {
  try {
    const read = await readWithLastGood("settings:site-font-size", () =>
      publicRead(["settings.site-font-size"], ["settings"], async () => (await readSiteFontSize(getDb())).setting),
    );
    return parseSiteFontSize(read.value);
  } catch {
    return DEFAULT_SITE_FONT_SIZE_SETTING;
  }
}

/**
 * «Aspectul nou» (§708): whether the public pages wear the facelift's look, read by the locale layout
 * (the scope and the accent as the primary) and the header (the socials) beside the tint, and
 * cached for the same reason — a save expires it (`updateSiteLook`). When the database cannot answer,
 * the last good copy (§447), then off: today's look, never a page that fails over its look.
 */
export async function cachedSiteLook(): Promise<SiteLookSetting> {
  try {
    const read = await readWithLastGood("settings:site-look", () =>
      publicRead(["settings.site-look"], ["settings"], async () => (await readSiteLook(getDb())).setting),
    );
    return parseSiteLook(read.value);
  } catch {
    return DEFAULT_SITE_LOOK_SETTING;
  }
}

/**
 * «Anunț fixat» (§1057): the notice at the top of the «Alergări» page, read by that page beside its
 * rows and cached like the settings above, so no view of it wakes the database for a notice — a save
 * expires it (`updateSiteNotice`). When the database cannot answer, the last good copy (§447), then
 * off: never a page that fails over its notice.
 */
export async function cachedSiteNotice(): Promise<SiteNoticeSetting> {
  try {
    const read = await readWithLastGood("settings:site-notice", () =>
      publicRead(["settings.site-notice"], ["settings"], async () => (await readSiteNotice(getDb())).setting),
    );
    return parseSiteNotice(read.value);
  } catch {
    return DEFAULT_SITE_NOTICE_SETTING;
  }
}

/**
 * «Pagina principală» (§714): whether the site's root is the home page, its hero picture and its two
 * lines — read by the root and by the header (the logo leads to the home page while it is on), so it
 * is cached like the look beside it, and a save expires it (`updateHomePage`). When the database
 * cannot answer, the last good copy (§447), then off: the root goes to the listing, as it always did.
 */
export async function cachedHomePage(): Promise<HomePageSetting> {
  try {
    const read = await readWithLastGood("settings:home-page", () =>
      publicRead(["settings.home-page"], ["settings"], async () => (await readHomePage(getDb())).setting),
    );
    return parseHomePage(read.value);
  } catch {
    return DEFAULT_HOME_PAGE_SETTING;
  }
}

/**
 * «Cine e membru al grupului» (§789): the club's sentence behind the «?» after the member tick, in
 * this language — read by the registration page, the invitation page and the volunteers' page, so
 * it is cached beside the settings, and a save expires it (`saveMemberDefinition`). Null where the
 * club wrote none, and when the database cannot answer (after the last good copy, §447): the forms
 * then say the platform's own words, never a page that fails over a tooltip.
 */
export async function cachedMemberDefinition(locale: Locale): Promise<string | null> {
  try {
    const read = await readWithLastGood("settings:member-definition", () =>
      publicRead(["settings.member-definition"], ["settings"], async () => {
        const { ro, en } = await readMemberDefinition(getDb());
        return { ro, en };
      }),
    );
    return memberDefinitionFor(locale, parseMemberDefinition(read.value));
  } catch {
    return null;
  }
}

/**
 * «Ordinea meniului» (§571): the site menu's stored order, a list of keys, for the header and the
 * footer on every public page — so it is cached, filed under `settings`, which a save expires
 * (`saveMenuOrder`). When the database cannot answer, the last good copy (§447), then no list at
 * all, which is today's default order: never a page that fails over its menu.
 */
export async function cachedMenuOrder(): Promise<string[]> {
  try {
    const read = await readWithLastGood("settings:menu-order", () =>
      publicRead(["settings.menu-order"], ["settings"], async () => (await readMenuOrder(getDb())).stored),
    );
    return parseStoredMenuOrder(read.value);
  } catch {
    return [];
  }
}

/**
 * The Turnstile site key the contact page and the two link forms (§675) draw their widget with, or
 * nothing (§254) — on when the database cannot answer, as `botCheckIsOn` is. Verifying a submission
 * reads the switch itself.
 */
export async function cachedBotCheckSiteKey(): Promise<string | undefined> {
  let enabled: boolean;
  try {
    enabled = (await publicRead(["settings.bot-check"], ["settings"], () => readBotCheck(getDb()))).enabled;
  } catch {
    enabled = DEFAULT_BOT_CHECK.enabled;
  }
  return enabled ? turnstileSiteKey() : undefined;
}

/**
 * The club's deadlines (§377) for the public pages that state them — the form's five steps, the
 * countdown on the listing, the "check your email" screen, the terms and the privacy notice — from
 * the data cache, so a visitor reading "the link is valid 48 hours" wakes nothing. A save expires
 * it (`updateDeadlines`). When the database cannot answer, today's constants: the same numbers an
 * unset setting has, and never a page that fails over a sentence.
 */
export async function cachedDeadlines(): Promise<Deadlines> {
  try {
    // The club's own numbers from the last good copy before today's constants (§447): an outage
    // must not quietly rewrite "48 hours" to a default the club may have changed.
    const read = await readWithLastGood("settings:deadlines", () => publicRead(["settings.deadlines"], ["settings"], () => readDeadlines(getDb())));
    // Under today's defaults: a copy saved before a deadline existed (§519's sitting window) lacks it.
    return { ...DEFAULT_DEADLINES, ...read.value.deadlines };
  } catch {
    return { ...DEFAULT_DEADLINES };
  }
}

/**
 * How long a message the visitor just asked for may take (§513): null when the club sends right
 * after the request (§221 `immediate`), else the longest of what holds the outbox job back — the
 * pinger's cadence at this hour on this deployment (`pingerCadenceMinutes`: fifteen minutes by day
 * on production, an hour at night), the Administrator's minimum interval between real runs (§334)
 * and the budget governor's floor (§447) — one formula with `/api/health` (`domain/email-wait.ts`).
 * The screen after the registration form, the link resend and the newsletter's pop-up say it, so
 * the two settings are read from the data cache, which a save of either expires (the `settings`
 * tag, `updateDeliveryTiming` and `updateJobCadence`); the governor's level from this instance's
 * memory, never waiting on Neon (`peekNeonBudgetLevel`). When the database cannot answer, the
 * environment's default timing and no interval: the page still renders, and says the pinger's wait.
 */
export async function cachedEmailWaitMinutes(now: Date): Promise<number | null> {
  return promisedWaitAt(await cachedEmailTiming(), now, now);
}

/**
 * The wait promised a message queued at `instant` (§513), from the two settings: the pinger's cadence
 * is the instant's (§623: a reset at 02:05 waits for the night's hourly tick, whoever looks by day),
 * the governor's floor is now's — this instance's memory knows no other.
 */
function promisedWaitAt(settings: { timing: DeliveryTiming; intervalMinutes: number }, instant: Date, now: Date): number | null {
  return emailWaitMinutes({
    timing: settings.timing,
    pingerMinutes: pingerCadenceMinutes(instant),
    intervalMinutes: settings.intervalMinutes,
    governorFloorMinutes: governorEffects(peekNeonBudgetLevel(now)).jobFloorMinutes,
  });
}

/**
 * When a message queued now leaves (§536): null when the request sends it (`immediate`), else the
 * next scheduled pass — the instant the screen after the registration form names above its question
 * («Emailul pleacă la 10:15»), from the same two settings as `cachedEmailWaitMinutes`.
 */
export async function cachedEmailLeavesAt(now: Date): Promise<Date | null> {
  const settings = await cachedEmailTiming();
  return emailLeavesAt({
    timing: settings.timing,
    now,
    pingerMinutes: pingerCadenceMinutes(now),
    intervalMinutes: settings.intervalMinutes,
    governorFloorMinutes: governorEffects(peekNeonBudgetLevel(now)).jobFloorMinutes,
  });
}

/**
 * How long the email queue's answer stands (§623): a minute — the queue moves with the clock, and
 * nothing announces a message that has merely waited longer — so a page that waits for an email costs
 * at most one query a minute, and nothing while the entry is warm. A batch that sent, deferred or gave
 * up on a message expires it at once (`processOutboxBatch`, the `email` tag).
 */
export const EMAIL_DELAY_SECONDS = 60;

/**
 * Whether the club's emails are late (§623, `readEmailDelay`), for the pages that wait for one: the
 * outbox's facts from the data cache, judged now against the wait the platform promises
 * (`cachedEmailWaitMinutes`). Null when it cannot be told — the database away, a red month's miss —
 * and a page then says nothing about it, exactly as on a day nothing is late.
 *
 * **A kept page does not shorten its life for it** (§549). A static page's render — the event page's
 * registration box — reads the same facts under a key of its own at the day's ceiling: a minute's
 * entry there would hold the whole page to a minute (`page-lifetime.ts`), every event page rendered
 * again each minute somebody looks. The `email` tag still expires it, and the page with it, at every
 * batch that moves the queue — the pause, the spent hour, the send that clears the backlog. What it
 * misses until the page's own clock is a queue that stalls without any batch running at all; the
 * pages that wait for an email are rendered per request and read the minute's entry.
 */
export async function cachedEmailDelay(now: Date): Promise<EmailDelay | null> {
  try {
    const kept = renderKind() !== "request";
    const facts = kept
      ? await publicRead(["email.delay-page"], ["email"], () => readEmailDelayFacts(getDb(), now))
      : await publicRead(["email.delay"], ["email"], () => readEmailDelayFacts(getDb(), now), EMAIL_DELAY_SECONDS);
    const settings = await cachedEmailTiming();
    // The wait a message queued at an instant is promised: the cadence is the instant's, not now's (§623).
    return judgeEmailDelay(facts, promisedWaitAt(settings, now, now), now, (instant) => promisedWaitAt(settings, instant, now));
  } catch {
    return null;
  }
}

/** The delivery timing and the minimum interval, from the data cache; the environment's default when the database cannot answer. */
async function cachedEmailTiming(): Promise<{ timing: DeliveryTiming; intervalMinutes: number }> {
  try {
    return await publicRead(["settings.email-wait"], ["settings"], async () => {
      const [{ timing }, { minutes }] = await Promise.all([readDeliveryTiming(getDb()), readJobCadence(getDb())]);
      return { timing, intervalMinutes: minutes };
    });
  } catch {
    return { timing: defaultDeliveryTiming(env.APP_ENV).timing, intervalMinutes: 0 };
  }
}

/**
 * Whether one address may carry a family at an event yet (§389, `registrations/family-gate.ts`),
 * for the one line of the five steps that says how — never promised before the schema allows it.
 * Keyed by the migration this build was compiled against, so the release that drops the old
 * constraint asks afresh rather than reading yesterday's "no"; the day's ceiling bounds the rest.
 * When the database cannot answer, "not yet": the line is left out, and nothing is promised.
 */
export async function cachedFamilyRegistrationOpen(): Promise<boolean> {
  try {
    return await publicRead(["registrations.family-open", EXPECTED_MIGRATION.tag ?? ""], ["settings"], () => familyRegistrationOpen(getDb()));
  } catch {
    return false;
  }
}

/**
 * The club's limit per address (§389, §576; the owner, 2026-09-30: up to four people on one email
 * address, and the limit said), for the public pages that state it — under the form's address box,
 * on the family's screens, on «Înscrierile mele» and in the terms — from the data cache, so a
 * visitor reading "cel mult 4 persoane" wakes nothing. A save expires it (`updateAddressCap`,
 * the `settings` tag). A sentence about the rule, never about any address (§39). When the database
 * cannot answer, the default: a page never fails over a sentence.
 */
export async function cachedAddressCap(): Promise<AddressCap> {
  try {
    return await publicRead(["settings.address-cap"], ["settings"], async () => (await readAddressCap(getDb())).cap);
  } catch {
    return { ...DEFAULT_ADDRESS_CAP };
  }
}

// --- The language switch ----------------------------------------------------------------------

/** The routes whose other-language address only the database knows: a slug per language. */
const SLUG_ROUTES = new Set([
  "/events/[slug]",
  "/events/[slug]/register",
  "/events/[slug]/declaration",
  "/events/[slug]/volunteers",
  // The raffle's public form (§984): its slug per language is the event's, as the volunteers' page's.
  "/events/[slug]/tombola",
  "/gallery/[slug]",
  "/pages/[slug]",
]);

/**
 * Where the language switcher lands (`resolveLocaleSwitch`), cached per address.
 *
 * **Only the addresses with a slug in them.** Every other route is answered without the
 * database, so there is nothing to cache — and one of those is an email link, whose path *is* a
 * secret: it must never become a cache key, which is stored and logged where a token has no
 * business being (`AGENTS.md` §12.8). The address is also the visitor's own input, so one of an
 * unreasonable length is answered live rather than filling the cache with whatever was typed.
 *
 * **Keyed by the path alone.** The query string changes nothing about where the switch lands —
 * `parseLocalizedPath` drops it and the answer never carries it — so `?interest=ok`, `?lista=2`
 * or a campaign's `?utm_…` on the same event page is one entry, not one per variant a visitor or
 * a crawler happens to send.
 */
export async function cachedLocaleSwitch(from: string, target: Locale): Promise<string> {
  const path = from.split("?")[0];
  const parsed = parseLocalizedPath(path);
  const route = parsed?.route;
  if (!route || !SLUG_ROUTES.has(route)) return resolveLocaleSwitch(getDb(), from, target);
  /*
    The switch is a redirect, never a page (§493): it has no copy to show and no resting page to send
    anybody to, so while the database cannot answer for it — away, or a red month's miss — it lands
    on the other language's listing, which needs no row, instead of a 500. The same landing a slug
    with no sibling in that language already gets. And at red, an address that could never name a
    row, or is too long to cache, lands there without the database, as `readBySlug` answers one.
  */
  const listing = getPathname({ locale: target, href: "/events" });
  const slug = parsed?.params.slug ?? "";
  if ((path.length > 300 || !isCacheableSlug(slug)) && answeringFromCacheOnly()) return listing;
  if (path.length > 300) return resolveLocaleSwitch(getDb(), from, target);
  try {
    return await publicRead(["locale-switch", target, path], ["events", "pages", "gallery"], () => resolveLocaleSwitch(getDb(), path, target));
  } catch (error) {
    if (!isDatabaseAwayError(error)) throw error;
    return listing;
  }
}
