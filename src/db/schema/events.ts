import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { legalDocuments } from "./legal-documents";
import { locale } from "./locale";
import { staffUsers } from "./staff-users";

// AGENTS.md §10.1 defines these sets. They are database enums so an unsupported value is
// rejected by the database, not only by application validation (BR-REQ-010-01 criterion 3).

/**
 * What the event *is*: a group run, a race, a hike, a coffee, or another kind of meetup.
 *
 * It was one seven-value `event_kind` — community run, trail run, interval session, long run,
 * meetup, race, other — and that list mixed two questions. "Trail run" answered *where* you run,
 * "interval session" answered *how*, and the club had to pick one chip for an event that was
 * both. Migration `0023` split it (`DECISIONS.md` §61): this enum answers what the event is,
 * `event_surface` below answers what you run on, and the pace or the session shape is the
 * title's job. HIKE and COFFEE are the two things this club does on foot and at a table that are
 * not runs, by the owner's word on 2026-09-17. MEETUP was "what is left"; since §121 its label
 * is **special event** — the value keeps its name because Postgres does not rename enum values
 * — and GEAR_TEST (migration `0044`) is the shoe-testing evening that used to hide in it;
 * EXTERNAL (the same migration) is somebody else's event the club goes to together. An eighth
 * value is a migration, not free text.
 */
export const eventType = pgEnum("event_type", ["GROUP_RUN", "RACE", "HIKE", "COFFEE", "MEETUP", "GEAR_TEST", "EXTERNAL"]);

/**
 * What the event is run on. Nullable, because a meetup is run on nothing.
 *
 * Three values, the club's own three words. A fourth is a migration, not free text — the point
 * of a closed set is that adding to it is a decision, and that the public page renders it in
 * the reader's language rather than in whichever one the organizer typed.
 */
export const eventSurface = pgEnum("event_surface", ["ASPHALT", "TRAIL", "MIXED"]);

export const eventStatus = pgEnum("event_status", ["SCHEDULED", "CANCELLED", "COMPLETED"]);

export const editorialStatus = pgEnum("editorial_status", [
  "DRAFT",
  "IN_REVIEW",
  "PUBLISHED",
  "ARCHIVED",
]);

export const registrationMode = pgEnum("registration_mode", ["NONE", "INTERNAL", "EXTERNAL"]);

/**
 * How hard the event is, as a closed set rather than a typed word.
 *
 * It was `difficulty_label`, free text, and `DECISIONS.md` §36 accepted the consequence that an
 * English page would show whatever Romanian the club typed. For a fact with three possible
 * answers that trade buys nothing: an enum is the same single decision by the club, rendered in
 * the reader's own language, and it also stops "Mediu", "mediu" and "Medium" being three
 * difficulties in a filter that does not exist yet but will.
 *
 * Three values at first, because three is what the club used; five since §412 (the owner,
 * 2026-09-25: "foarte ușor, ușor, mediu, greu și foarte greu") — `VERY_EASY` before `EASY` and
 * `VERY_HARD` after `HARD`, so the enum's own order is the scale's order (migration `0078`,
 * `ADD VALUE … BEFORE/AFTER`, the three old values untouched). A sixth is a migration, not a
 * free-text escape hatch — the point of the closed set is that adding to it is a decision.
 */
export const eventDifficulty = pgEnum("event_difficulty", ["VERY_EASY", "EASY", "MODERATE", "HARD", "VERY_HARD"]);

/**
 * Whether the event costs money, and how — three answers, not two.
 *
 * `FREE` and `PAID` were migration `0018`'s pair, and the amount was deliberately left for "the
 * day the club runs an event that charges". That day arrived as a question rather than a race:
 * the owner, 2026-09-24, on "Cu taxă" showing no box for the money — "usually nothing is paid;
 * the exception is Wings for Life, where a donation is made on another site". `DONATION` is that
 * third answer: no fee the platform or the club takes, a link to somewhere else where a runner
 * gives what they choose. `cost_amount` (free text — a price is rarely just a number: "50 lei",
 * "20 € la ridicarea kitului") and `cost_url` (https, below) are what `PAID` and `DONATION` point
 * at — the amount required on a paid event, the link required on a donation, each optional the
 * other way round, and both null on `FREE` and on an event that has not said.
 */
export const eventCostType = pgEnum("event_cost_type", ["FREE", "PAID", "DONATION"]);

/**
 * Whether the event page publishes who is coming (BR-REQ-039-01, AGENTS.md §12.3).
 *
 * `HIDDEN` is the default and the only value any existing row has, because publishing the names
 * of the people who entered a race is a disclosure of their personal data — not a display
 * option. The club turns it on per event, knowing what it is turning on, and the approved
 * privacy notice has to say that it happens before it may be turned on at all.
 *
 * `NAMES` is the whole of the other setting: the registered name, and nothing else. There is no
 * value here that publishes an email, a status, a bib or a count of who has not confirmed —
 * those would each be a different disclosure, and adding one is a change to this enum with a
 * decision behind it rather than a flag somebody sets.
 */
export const participantListVisibility = pgEnum("participant_list_visibility", ["HIDDEN", "NAMES"]);

export type ParticipantListVisibility = (typeof participantListVisibility.enumValues)[number];

/**
 * «Clubul pe lista publică» (§753, amending §32, §143 and §396): what the public list's «Club» column
 * says. The club is free text the person typed, and a public list is a disclosure — so the default shows
 * only the club's own name, for whoever typed it (§756).
 *
 * - `members_only` — «Doar Brașov Runners»: the cell holds the club's name for a registration whose typed
 *   club names the club, whoever typed it (§756: no account on «Echipa» is asked); blank for every other
 *   row. The value keeps the name §753 gave it.
 * - `as_typed` — «Cum l-au scris»: the typed club, as before this setting existed.
 * - `hidden` — «Nu arăta clubul»: no column at all.
 *
 * Display only: the backoffice, the exports, the desk and the bibs keep the typed club.
 */
export const publicListClub = pgEnum("public_list_club", ["members_only", "as_typed", "hidden"]);

export type PublicListClub = (typeof publicListClub.enumValues)[number];

/**
 * «Cine se poate oferi» (§820, amending §754 and §768): who may offer as a volunteer for one event. A closed set at the database,
 * like every choice here.
 *
 * - `ANYONE` — «Oricine, de pe pagina evenimentului»: the public form, as it always was. The default.
 * - `MEMBERS` — «Doar membrii clubului»: the form is shown to a signed-in member of the club (the members' zone's account, §524) and
 *   to nobody else; a stranger is told so and sent to the members' sign-in.
 * - `INVITED` — «Doar cu invitație de la club»: no form on the event's page; the volunteers' page opens only from the personal link of
 *   an invitation the club emailed (`event_volunteer_invitations`).
 */
export const volunteersAccess = pgEnum("volunteers_access", ["ANYONE", "MEMBERS", "INVITED"]);

export type VolunteersAccess = (typeof volunteersAccess.enumValues)[number];

/**
 * Events.
 *
 * The full M1 column set from AGENTS.md §12.3 is present even though the pilot reads only a
 * few of them. Columns are free to add now and a migration later, and the M2 footprints
 * (`race_id`) are required to be here from the start.
 */
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    // M2 footprint: a race groups child distance events (BR-REQ-012-01). No behaviour yet.
    raceId: uuid("race_id"),

    type: eventType("type").notNull(),
    surface: eventSurface("surface"),
    eventStatus: eventStatus("event_status").notNull().default("SCHEDULED"),

    /**
     * Publication, for the whole event rather than per language.
     *
     * This column used to live on `event_translations`, so Romanian could be PUBLISHED while
     * English was still a draft. It no longer can: an event is published or it is not, and both
     * languages go live together (`DECISIONS.md` §28, superseding the per-locale wording of
     * AGENTS.md §11.2). BR-REQ-040-02 still forbids a cross-locale fallback — a locale with no
     * translation row is a 404, and so is an event that is not PUBLISHED — but the half-published
     * state that rule used to have to describe cannot occur any more.
     *
     * The rule that makes it safe is enforced in `content/events/service.ts#transitionEvent`:
     * PUBLISHED requires a complete translation in every locale. A CHECK cannot say that
     * honestly — it would have to read `event_translations` — so the only thing asserted here is
     * what a CHECK *can* see: a published event carries the date it was first published.
     */
    editorialStatus: editorialStatus("editorial_status").notNull().default("DRAFT"),

    /**
     * When the event was first published — and it is never cleared.
     *
     * Unpublishing moves `editorial_status` back to DRAFT, which is what every public query
     * reads, but the timestamp stays. It is the record of "this has been public at least once",
     * which is what AGENTS.md §11.5 keys slug stability on: a slug is editable before first
     * publication and stable afterwards, and clearing this on unpublish would hand back an
     * editable slug for a URL people have already followed and search engines have indexed.
     */
    publishedAt: timestamp("published_at", { withTimezone: true }),

    /**
     * Optimistic concurrency for the event row (AGENTS.md §11.5, BR-REQ-051-01 criterion 5).
     *
     * The same guard `event_translations.version` gives a translation save, now that the event
     * row carries publication and the whole registration block: two organizers configuring one
     * race on a Sunday morning is the ordinary case, and last-write-wins would silently discard
     * one of them. Incremented by every save and every transition.
     */
    /**
     * When the organizer sent the thank-you (§82): once per event, by hand, to everyone who
     * was checked in. Null until then; the button disappears afterwards.
     */
    thanksSentAt: timestamp("thanks_sent_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),

    /**
     * The calendar invitation's `SEQUENCE` (§672; RFC 5546 §2.1.4): how many times what a runner's
     * calendar holds about this date — its time, its place, whether it happens — has changed since
     * it was first sent. Bumped by the editor's save when the start, the race's start or the place a
     * page shows moves (`calendarSequenceMoves`, the same comparison that fills «Detalii
     * actualizate», §331), when the date is cancelled and when it is on again; never by a programme
     * row, a note or any other column, so an invitation already answered is not asked again over a
     * typo. Not `version`, which every save and every supplementary place moves. Zero on every
     * event until it changes; read only by the email renderer, never by a public page.
     */
    calendarSequence: integer("calendar_sequence").notNull().default(0),

    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),

    /**
     * The gun time, when the race's own start differs from when the event begins.
     *
     * `starts_at` keeps its meaning exactly: when the event begins — the gathering — and it is
     * what the ordering, the upcoming/past cut-off, the sitemap and the listing all read. A
     * runner needs both times, and they are not the same fact: 09:00 (event start),
     * 10:00 (race start). Null when the club has stated only one time; the page then shows only that one
     * rather than inventing a gathering an hour before.
     */
    raceStartsAt: timestamp("race_starts_at", { withTimezone: true }),

    /**
     * «Start» on «Cronometrare» (§986; the owner, 2026-11-18: «un buton „Start" pe pagină, pe care îl apasă un
     * organizator la pistol»): the moment the gun actually went, pressed at the start line by whoever enters results,
     * and who pressed it. Null until pressed — then the planned gun (`race_starts_at`, else `starts_at`) is what the
     * finish line counts from. **Read by the results alone** (`results/results.ts#gunOf`): the public page, the
     * checkpoints' limits, the emails, iCal and the editor keep the planned times, so pressing it changes nothing a
     * visitor or a runner reads. Moved by a second press and cleared by «Anulează startul» only while no «Sosit» result
     * is stored; audited `event.race_gun_set` / `event.race_gun_cleared`. Never carried by a duplicate, a repeat, a
     * series edit or the JSON file: a gun belongs to the one race that heard it.
     */
    raceGunAt: timestamp("race_gun_at", { withTimezone: true }),
    raceGunByStaffUserId: uuid("race_gun_by_staff_user_id").references(() => staffUsers.id, { onDelete: "set null" }),

    timezone: text("timezone").notNull().default("Europe/Bucharest"),

    /**
     * The meeting point on a map: a link the organizer pasted, stored and never assembled.
     *
     * `latitude` and `longitude` sat beside this until migration `0023` and are gone: an
     * organizer was asked for two decimal numbers to produce a link they could have pasted in
     * one move from the map they were already looking at (`DECISIONS.md` §61). Stored rather
     * than built also keeps the map provider out of the code — AGENTS.md §8 forbids a hostname
     * literal anywhere under `src/` and exempts no provider — and it lets the club link a named
     * venue page or a pin it has already dropped, which coordinates never could.
     *
     * The database requires https, so `javascript:` and `data:` cannot be stored even by a
     * seed or a hand-written `UPDATE`.
     *
     * It is **where to meet**, and nothing else. The route is `route_url` below — the two were
     * one column until somebody needed both on the same event (`DECISIONS.md` §49).
     */
    mapUrl: text("map_url"),

    /**
     * «Coordonate»: the meeting point as two decimal numbers, typed by the organizer — optional,
     * and read for one thing only, the weather (§416, amending §402). The forecast is asked for
     * the pin the map link carries first (`weather/domain/place.ts`); these are the place when the
     * link carries none (a short link, a venue page, no link at all), and the club's own
     * coordinates (`CLUB_COORDINATES`) when these are empty too.
     *
     * Back beside `map_url` after migration `0023` took the old pair away (§61): not as the way
     * to say where to meet — the link still is — but because a short share link names no place a
     * server can read without asking the map provider, and the club asked for the forecast "exact
     * pe locația selectată". Both or neither, and in range, at the database too.
     */
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),

    /**
     * «Vremea» (§666, amending §402 and §469): whose weather the event shows — `forecast` (Open-Meteo
     * at the event's place, the default and every event's behaviour before the column), `custom`
     * (the club's own text, `event_translations.weather_note`, in its place) or `off` (none).
     * Read through `weather/domain/mode.ts#readWeatherMode`, which reads anything else as the forecast.
     */
    weatherMode: text("weather_mode").notNull().default("forecast"),

    /**
     * The course: where the run actually goes (BR-REQ-011-01 criterion 8).
     *
     * A link and never a file, because media storage is deferred (`AGENTS.md` §17) and there is
     * nowhere to put a GPX yet. The club already draws its routes somewhere — Strava, Komoot,
     * a map service — and the link to that is worth more than a copy that goes stale.
     *
     * Separate from `map_url` because a runner asks two different questions: "where do I turn
     * up" and "where does it go", and an event usually answers them with two different pages.
     * https at the database for the same reason `map_url` is: this URL is pasted by an
     * organizer and clicked by a visitor, and the constraint is what holds when the value
     * arrives from a seed or a hand-written `UPDATE` rather than from the form.
     */
    routeUrl: text("route_url"),

    /**
     * «Traseul»'s maps (§718): at most one Strava route and one Garmin Connect course,
     * `[{ provider, id, style?, mapHash?, token? }]` — the ids and the strictly-patterned values
     * `events/domain/route-maps.ts` reads out of the link or the embed code the club pasted, never
     * the pasted HTML. The page builds the link and the map's address from them, and loads the map
     * only when the visitor presses. Read through `readRouteMaps`, which drops anything else; null is
     * "no maps". The same on every date of a series and carried by a duplicate, like the route (§49).
     */
    routeMaps: jsonb("route_maps"),

    /**
     * «Traseul»'s GPX file (§718): `{ key, name, size, uploadedAt }` — the object the club uploaded to
     * the site's storage (`AGENTS.md` §17), under `<env>/route-gpx/<uuid>/<name>.gpx`, kept outside
     * the pictures' sweep (it is no `media_assets` row). Read through `events/domain/route-gpx.ts#readRouteGpx`.
     * Null is "no file". Carried by a series and a duplicate like the route; the object is deleted
     * when the last row naming its key lets go of it.
     */
    routeGpx: jsonb("route_gpx"),

    /**
     * «Arată profilul traseului pe pagină» (§802, §805): whether the event page draws the elevation profile
     * the GPX gives (`routes/elevation/`). On by default, so every event that had a file keeps its chart; off, the
     * page draws no chart — the maps, the GPX download and the table «Puncte pe traseu» stay as they were. The
     * checkpoints' own «Arată pe profilul traseului» and the race number's design tick (§750) are other settings.
     * Carried by a series and a duplicate like the route (§49).
     */
    showRouteProfile: boolean("show_route_profile").notNull().default(true),

    /**
     * «Clasamentul e public pe pagina evenimentului» (§808, race results part 1): whether the event page shows the
     * results entered in the backoffice (`event_results`). Off for every event that exists and every one created
     * after this column — results are a disclosure, like the public participant list (`participant_list_visibility`):
     * only an Administrator switches it on, and only while the privacy notice in force describes the results
     * (`{{results}}`, `describesResults`). `results_published_at` is the moment it was last switched on, null while
     * off. **Never carried by a duplicate, a repeat or a JSON file**: a copy of an event has no results, and a
     * disclosure is decided for the one race it is about.
     */
    resultsPublished: boolean("results_published").notNull().default(false),
    resultsPublishedAt: timestamp("results_published_at", { withTimezone: true }),

    /**
     * «Toate numele în clasament» (§1029; the owner, race day 2026-11-21: «Trebuie să pot pune clasamentul și pe site cu nume oricum,
     * gen să fac override la ce a bifat el la toți», asked first and choosing it): the Administrator's switch that names every
     * confirmed runner in the published results — the club's decision over each runner's own «Vreau să apar pe lista de participanți &
     * rezultate» and over the notice they registered under (`results/domain/public-name.ts#publicResultName`, `allNames`). It names
     * nobody on the public participant list, and never undoes a hide of the club's own (an Administrator's «Apare pe site» unticked,
     * §910) nor a special guest the event hides (§743). Off for every event; set on «Clasament» alone, audited. Never carried by a
     * duplicate, a repeat or a JSON file, like the results' own switch above.
     */
    resultsAllNames: boolean("results_all_names").notNull().default(false),

    /**
     * «Categorii de vârstă» (§850): the ages at which the race's result categories start, youngest first — `[18, 35, 45, 55]`
     * for «sub 18», «18-34», «35-44», «45-54», «55+» — read through `results/domain/age-bands.ts#ageBandStartsOf`. Null is the
     * platform's bands (the club's statistics', §787), which every race had before this column: a race that chose none ranks
     * as before. A category is a sex and a band, so the list gives twice as many. Set on «Clasament» by whoever enters
     * results; a change ranks the stored results again in the same transaction. Not carried by a duplicate, a repeat or the
     * JSON file: the next race decides its own categories, as it decides its results.
     */
    resultAgeBands: jsonb("result_age_bands"),

    /**
     * «Premii» (§850): how many places each podium awards (1–10, three by default — the podium) and whether the categories are
     * awarded at all beside the overall podium by sex (on by default; a race that awards «top 5 men and top 5 women» turns it off).
     * Read by «Clasament»'s «Premii» card alone — the public page shows every place as before. Set on «Clasament» by whoever enters
     * results, audited. Not carried by a duplicate, a repeat or the JSON file, like the age bands.
     */
    awardPlaces: integer("award_places").notNull().default(3),
    awardCategories: boolean("award_categories").notNull().default(true),

    // No `video_url` / `video_poster_url` here any more (§481, §491): a film is a `youtube` node in
    // the description (§266), carrying its own stored poster (§403); migration 0092 moved every
    // stored film there. BR-V2.10 stopped declaring the two columns and `events_video_url_is_https`;
    // BR-V2.11's contract migration 0095 drops them from the database, a release later, because
    // BR-V2.09 still declared them while BR-V2.10 migrated (AGENTS.md §7.6, §494).

    /**
     * The club's Strava group event for this occurrence (BR-REQ-011-01 criterion 10): the
     * page where members RSVP on Strava. One occurrence's link, so it is never carried onto a
     * duplicate or a repeat. Checked to be a Strava page at the form (`isStravaLink`).
     */
    stravaEventUrl: text("strava_event_url"),
    /**
     * The Facebook event for this occurrence (§144): where most of the club says "going". One
     * occurrence's link, like the Strava one; checked to be a Facebook page at the form.
     */
    facebookEventUrl: text("facebook_event_url"),

    /**
     * The other organization an event is held with (`DECISIONS.md` §121; the owner: "a co-host
     * race — this year we had a featured co-host event with another ONG"): its name, and its
     * page. Shown beside the club's name on the page and named as a second organizer in the
     * structured data. Null when the club hosts alone, which is the rule.
     */
    coHostName: text("co_host_name"),
    coHostUrl: text("co_host_url"),

    /**
     * Every organization the event is held with (`DECISIONS.md` §168; the owner: "several
     * co-hosts, each with a name and an optional link"): an ordered array of
     * `[{ name, url }]` — the club's partners in the order the editor lists them, at most
     * eight. Read through `events/domain/co-hosts.ts`, which drops what is not a partner
     * rather than rendering it, and which reads a row written before this column as the one
     * co-host the two columns above held. Those two stay, unread, until a later contraction
     * removes them (`AGENTS.md` §7.6).
     *
     * Null and `[]` are different answers: null is "never saved since this column existed",
     * and only null falls back to the two columns above; `[]` is "the club removed every
     * partner", which must not bring the old name back.
     */
    coHosts: jsonb("co_hosts"),

    /**
     * "Linkuri și fișiere" (`DECISIONS.md` §332; the owner: "other links such as google drive
     * files for GPX track files, etc"): an ordered array of `[{ kind, url, labelRo, labelEn }]`,
     * at most twelve — the GPX on Google Drive, the extended rules as a PDF, the album, the
     * results. `kind` is one of `events/domain/links.ts#EVENT_LINK_KINDS`, the address https,
     * each label optional and at most 80 characters; an empty label is the kind's own word in the
     * reader's language, so a link never holds up publication (it is not part of §28's gate).
     *
     * Links and never files: the file stays wherever the club keeps it (`AGENTS.md` §17), which
     * is also why this is a sibling of `route_url` rather than an upload. The same on every date
     * of a series and carried by a duplicate, like the route (§49). Read through
     * `readEventLinks`, which drops an entry that is not a link rather than rendering it; null is
     * "no links", like `[]` — the save writes null for an empty list, so a row that never had any
     * and one whose links were all removed are the same value to a series edit.
     */
    links: jsonb("links"),

    /**
     * A standing recurrence (`DECISIONS.md` §122): on the *source* event, how it repeats —
     * `{ cadence, weekdays, until }`, `until` a date or null for "indefinitely" — and the
     * maintenance job keeps the coming weeks' occurrences created from it. Each occurrence is
     * its own row (a date can be cancelled or moved on its own), and names its source in
     * `repeat_of`, which is what the job counts from. Null on an event that does not repeat and
     * on every occurrence; a partial index finds the sources without reading the table.
     */
    repeatRule: jsonb("repeat_rule"),
    repeatOf: uuid("repeat_of").references((): AnyPgColumn => events.id, { onDelete: "set null" }),

    /**
     * «Înlocuit de» (§1094): on a cancelled event — a date of a series above all — the event held in its place, City Lights
     * on the weekly run's Wednesday, so the site says «Înlocuită de …» with a link and not only «Anulat». Null everywhere else: the
     * service keeps it only while the status is cancelled, the public read names it only then, and a deleted replacement leaves
     * the date plainly cancelled. Never carried to the series' other dates.
     */
    replacedByEventId: uuid("replaced_by_event_id").references((): AnyPgColumn => events.id, { onDelete: "set null" }),

    /**
     * The programme as data (`DECISIONS.md` §117): the timed rows — when, what, where — that
     * the page shows as a list, the reminder repeats and the calendar carries as one entry
     * each. `[{ startsAt, endsAt, label: { ro, en }, place }]`, instants as ISO strings, read
     * through `events/domain/schedule.ts` so a row nobody wrote this way is dropped, never
     * rendered. On the event rather than the translation: the time and the place are the same
     * fact in either language (§36), only the label is a translation, and it carries both.
     * Null is "no programme", like `schedule_json` on the translation, which stays as the
     * prose beneath the rows.
     */
    scheduleItems: jsonb("schedule_items"),

    distanceMeters: integer("distance_meters"),
    /**
     * «Aproximativ» beside «Distanță (m)» (§598, the twin of §585's climb; the owner, 2026-09-30:
     * «la distanță vreau să pot pune aproximativ, ca și la elevație»): the club knows the length only
     * roughly and says so. Every surface then reads «≈ 10 km» and «circa 10 km (aproximativ)»
     * through `distanceWords`, never a bare number. Meaningless without a distance: the editor saves
     * it false when the box is empty.
     */
    distanceEstimated: boolean("distance_estimated").notNull().default(false),
    elevationGainMeters: integer("elevation_gain_meters"),
    /**
     * «Estimativ» beside «Diferență de nivel (m)» (§585; the owner, 2026-09-30: «la elevație,
     * trebuie să pot pune "estimativ"»): the club knows the climb only roughly — a GPS track, a
     * guess from the map — and says so. Every surface then reads «≈ 350 m D+» and «circa 350 m
     * diferență de nivel (estimativ)» through `elevationWords`, never a bare number. Meaningless
     * without a number: the editor saves it false when the number is empty.
     */
    elevationGainEstimated: boolean("elevation_gain_estimated").notNull().default(false),
    /**
     * "Eveniment de noapte" — the organizer's override of the computed answer (§394, replacing
     * §382's "Necesită frontală" checkbox; the owner, 2026-09-25: "«Necesită frontală» ar trebui
     * să fie cumva «eveniment de noapte» setat automat în funcție de ora de start și când apune
     * soarele"). `null` is "Automat": the start and the end against civil dusk and dawn of its own
     * date at the club's place (`events/domain/night.ts`); `true` is "Da" and `false` is "Nu", whatever the sun does.
     *
     * The column keeps §382's name — renaming it would be a contract migration for a word — and
     * the code calls it `nightOverride`. Migration `0076_night_override` dropped the NOT NULL and
     * the default and turned every `false` into `null`: nobody had said "Nu", only not ticked a box.
     */
    nightOverride: boolean("headlamp_required"),
    /**
     * Offer the optional self-declaration on the event's page (§393; the owner, 2026-09-25: "I
     * might need a 'declarație pe propria răspundere' for group runs as well, especially for the
     * trail one"). Only a group run (§111) whose surface is asphalt or trail has a declaration to
     * offer — `GROUP_RUN_DECLARATION_ASPHALT` or `_TRAIL`, by the surface — and only while the club
     * has an approved version of that kind in force (`groupRunDeclarationKey`). It gates nothing:
     * a group run takes no registration, and signing is never a condition of turning up.
     *
     * Not null with a default, so every row written before it reads as "not offered". The editor
     * ticks it by default for a trail group run (the mountain rescue asks for it on the Tâmpa run)
     * and leaves it off for asphalt.
     */
    offersGroupRunDeclaration: boolean("offers_group_run_declaration").notNull().default(false),

    /**
     * The four facts that are the same event in either language (`DECISIONS.md` §36).
     *
     * They lived on `event_translations` and were typed twice — and the second copy was not a
     * translation, it was the same fact again: the street address is identical word for word,
     * and the meeting point, the difficulty and the cost are one thing the club decided once.
     * An organizer filling an event in was answering the same question in two panels.
     *
     * The accepted consequence, recorded rather than discovered later: these render on the
     * English page in whatever words the club typed, so `/en/events/...` shows "Parcul
     * Tractorul" and "Gratuit". That is the club's own vocabulary for its own places, and the
     * owner chose it over retyping. The title, the page address, the short description and the
     * two SEO fields stay per language, because those genuinely are translations.
     *
     * Nullable at the database, required by `content/events/fields.ts` on every save: the column
     * has to accept the rows that existed before the migration that added it, and
     * `transitionEvent` refuses to publish an event whose meeting point is still blank — unless
     * the place is to be announced (below), which is the one state in which blank is an answer.
     */
    locationName: text("location_name"),
    locationAddress: text("location_address"),

    /**
     * The place is not announced yet (`DECISIONS.md` §328; the owner, 2026-09-23: "I want to be
     * able to set the location as TBD, and to not announce it yet").
     *
     * A state of the event, not an empty field. While it is true, every public reader is handed
     * no place at all — `events/repository.ts` returns null for the name (in either language),
     * the address and the map link, in SQL, so a surface that forgets the flag shows nothing
     * rather than the hidden place — and each surface says "Locația se anunță în curând" where
     * the place would be. What the organizer typed meanwhile stays in the three columns above,
     * visible to staff and published the moment this goes back to false.
     *
     * Not null with a default, so every row written before it reads as "announced", which is
     * what they were.
     */
    locationToBeAnnounced: boolean("location_to_be_announced").notNull().default(false),

    /**
     * The date is not announced yet (`DECISIONS.md` §533; the owner, 2026-09-28: "events with no
     * date specified, as I can already do without a location").
     *
     * The same shape as the place's switch above (§328): a state of the event, not an empty field.
     * While it is true, every public reader is handed no date at all — `events/repository.ts`
     * returns null for the start, the end and the race's start, in SQL, so a surface that forgets
     * the flag shows nothing rather than the provisional date — and each surface says "Data se
     * anunță în curând" where the date would be. `starts_at` keeps whatever the organizer typed,
     * for staff and the backoffice's order, and is published the moment this goes back to false.
     * Registration stays shut meanwhile: the service holds `registration_opens_soon` on (§451).
     */
    dateToBeAnnounced: boolean("date_to_be_announced").notNull().default(false),

    /**
     * The time is not announced yet, the day is (`DECISIONS.md` §533; the owner, 2026-09-28: "the
     * same with the time — the time may still change"). Read with `date_to_be_announced` as one
     * rule, "the start is not announced": registration stays «în curând», the calendar and the feed
     * leave the event out, and every public reader is handed no start — only the day, as a date
     * with no time (`announcedDay` in `events/repository.ts`), which the page, the card and the
     * share picture say with «Ora se anunță în curând». When both are on, the date wins: no day.
     */
    timeToBeAnnounced: boolean("time_to_be_announced").notNull().default(false),

    /**
     * «Doar pentru membrii BVR» (§552; the owner, 2026-09-28): the event exists only for a signed-in
     * member of the club (§524) and for the backoffice. The shape of the place's and the start's
     * switches (§328, §533) — a state of the event, withheld in SQL: `publishedAnyDateIn` in
     * `events/repository.ts`, the condition every public read shares, requires it false, so the
     * listing, the calendar, the feed, the sitemap, the share pictures and the new-event alert never
     * meet such a row. Its page, its `.ics` and its registration form answer only a members' session,
     * read live, never from the public cache. Switching it on cancels nothing: registrations stay.
     */
    membersOnly: boolean("members_only").notNull().default(false),

    /**
     * «Primește voluntari» (§754; the owner, 2026-10-13: «I want to register volunteers for a race»): the event
     * offers a public «Vreau să fiu voluntar» form on its page — and only while a role still needs people
     * and the privacy notice in force describes volunteers. Off by default, ticked on the editor's
     * «Voluntari» card (its own form: the event's save never writes it). The roles and the people are
     * `event_volunteer_roles` and `event_volunteers`; none of it is a registration.
     */
    acceptsVolunteers: boolean("accepts_volunteers").notNull().default(false),

    /**
     * «Oferim tricouri voluntarilor» (§765; the owner, 2026-10-14: «opțional (configurabil) bifă pentru tricou — acum
     * nu vom da tricouri»): while it is on, the public volunteer form asks «Mărimea tricoului» and the organizers see
     * it on each row; off by default, and a size left on a row from before it was switched off is shown nowhere
     * (`shirtSizeShown`). Ticked in the «Voluntari» card's own form beside `accepts_volunteers`: the event's save
     * never writes it, and a copy of an event never inherits it.
     */
    volunteersShirts: boolean("volunteers_shirts").notNull().default(false),
    /**
     * «Numerele voluntarilor încep de la» (migration `0203`, §948) — **kept, read by nothing** since §1023: the first number of
     * the volunteers' old series, which drew into `event_volunteers.bib_number`. The volunteers are numbered V001, V002, … by
     * themselves now (`event_volunteers.volunteer_number`), so the box left the «Voluntari» card and nothing draws from this
     * start; what it holds stays, untouched. Expand only: dropped by a later contract release once no serving code reads it.
     */
    volunteerBibStart: integer("volunteer_bib_start"),
    /**
     * «Cel mult câte roluri poate bifa o persoană» (migration `0206`, §951, amending §761; the owner, 2026-11-16: «voluntarii
     * primesc prea multe roluri» — and, asked where it goes wrong, «Bifează prea multe pe formular»; asked for: «cel mult 2
     * roluri, sau unul»): the most roles one person may tick under «Ce ești dispus(ă) să faci» on the event's **public**
     * volunteers' form — from the page, from an invitation's link or as a member alike. Null — the default, so no event
     * changes by itself — is any number, as §761 had it. A whole number from 1 to 20 (`domain/volunteer.ts#isVolunteerChoicesMax`,
     * and the CHECK below). The form's help line says it and the sign-up refuses a post over it
     * (`volunteers.ts#submitVolunteer`); the organizers' own entry and «Modifică» are not limited, nor the roles they give, and
     * a person who ticked more before the limit was set keeps what they ticked. Set by the «Voluntari» card's own form
     * (`volunteers.ts#setVolunteerChoicesMax`), never by the editor's save; one edition's own, like «Oferim tricouri
     * voluntarilor» above: no series edit, copy, repeat or event file carries it.
     */
    volunteerChoicesMax: integer("volunteer_choices_max"),

    /**
     * «Arată public câți voluntari mai sunt necesari» (§773, the §634 rule on the volunteers' count; the owner, 2026-10-14:
     * «vreau să bifez dacă să afișez sau nu numărătoarea voluntarilor — știi că am mai avut probleme din astea»): a public
     * number is the club's choice. Off by default — the volunteers' page then draws no count, never how many,
     * never how many; the backoffice always shows the counts. Ticked in the «Voluntari» card's own form: the event's save
     * never writes it, the event's file does not carry it, and a copy of an event never inherits it.
     */
    volunteersShowCounts: boolean("volunteers_show_counts").notNull().default(false),

    /**
     * «Cine se poate oferi» (§820, amending §754 and §768; the owner, 2026-10-19: «invite only volunteer … Brașov Runners only
     * volunteers»): anyone from the event's page (the default, what it always was), the club's signed-in members only, or only a
     * person the club invited by email. Saved by the «Voluntari» card's own form beside `accepts_volunteers`; the event's save
     * never writes it. Unlike the ticks above it travels with a copy of the event, a repeat and the event's file: it is the club's
     * standing rule for who helps, and every value but the default only narrows the door.
     */
    volunteersAccess: volunteersAccess("volunteers_access").notNull().default("ANYONE"),

    /**
     * «Lista voluntarilor e publică pe pagina evenimentului» (§821, amending §754 and §143/§396; the owner, 2026-10-19: «private vs
     * public lists of volunteers»): the volunteers' list is the team's alone (the editor's card, the CSV, the badges) unless the club
     * ticks this. Ticked, the event's page draws a card «Voluntarii» with the **name and the given role** of each confirmed volunteer
     * who ticked «Vreau să apar pe lista publică a voluntarilor» (`event_volunteers.list_opt_in`) — and only while the privacy notice
     * in force describes it (`{{volunteersList}}`) and the volunteer ticked under a notice that did; the others are a count, never
     * a name, an address or a telephone number. Off by default. Saved by the «Voluntari» card's own form beside the other ticks; the
     * event's save never writes it. Like `volunteers_access` it travels with a copy of the event, a repeat and the event's file.
     */
    volunteersListPublic: boolean("volunteers_list_public").notNull().default(false),

    /**
     * «Arată butonul „Vreau să fiu voluntar" pe pagina evenimentului» (§835, amending §754 and §820; the owner, 2026-10-20: «I want to be able to
     * allow registration for volunteers but I want to control if the button is visible on the website or not»): «Primește voluntari»
     * (`accepts_volunteers`) stays the switch that opens the sign-up; this tick decides whether the public site **advertises** it. Ticked
     * (the default, so every event looks as it always did) the event's page draws the box «Căutăm voluntari» and its button. Unticked, no
     * public surface links to the volunteers' page — but the page still answers, under «Cine se poate oferi», to whoever has its link
     * (the club shares it by hand: the «Voluntari» card shows it, to copy). Saved by the card's own form beside the other ticks; the
     * event's save never writes it. Travels with a copy of the event, a repeat and the event's file, like `volunteers_access`.
     */
    volunteersButtonShown: boolean("volunteers_button_shown").notNull().default(true),

    /**
     * The picture of «Planul voluntarilor» (migration `0207`, §952; the owner, 2026-11-16, with a picture of Saturday's route and
     * its volunteers' points numbered on it: «trebui sa pot incarca si planul voluntarilor pe traseu in genul [pozei]»): the plan
     * as the organizers drew it — the map with the points on it — a stored picture (`media_assets`, §66), or null for none.
     *
     * **Retired by «Poze și hărți» (migration `0213`, §978): written by nobody and read by nobody but `media/references.ts`.** A
     * plan holds several pictures since, in their own table (`volunteer-plan.ts`), into which the
     * migration copied each event's one picture. The column stays until a later contract release drops it: the reference check
     * still counts it, so nothing it names is swept before then, and the events' blank row still names it.
     *
     * **No foreign key, for the cover's reason** (`cover_media_asset_id` below): `gallery.ts` imports this file, so a
     * `references(() => mediaAssets.id)` here would make the two schema files import each other. The guard is the cover's too:
     * `media/references.ts` counts the column, so neither the sweep nor a delete from the pictures page takes a picture a plan
     * uses; the plan's read joins the store, so an id that names nothing is no picture rather than a broken one; and the write
     * refuses an id that is no stored picture.
     *
     * The organizers' own, and one edition's: no public column reads it, and neither a series' later dates, a copy of the event
     * nor the event's file carries it — it is this date's plan, and a file read on another environment would name another
     * bucket's object.
     */
    volunteerPlanMediaAssetId: uuid("volunteer_plan_media_asset_id"),

    /**
     * The two facts that stopped being free text in migration `0018`.
     *
     * Null means the club has not said, and the page then omits the row rather than guessing —
     * an event with no stated cost is not thereby free, and one with no stated difficulty is
     * not thereby easy. That is why neither column has a default.
     *
     * Since §526 `difficulty` is retired: no code reads it. Every save still writes a best-effort
     * word into it (`legacyDifficultyOf`, `events/domain/difficulty.ts`) so the release before it,
     * which reads only this column, shows something near the truth during a rollback; the level
     * below is the fact. The column leaves the schema in a later contract migration.
     */
    difficulty: eventDifficulty("difficulty"),
    /**
     * How hard the event is, on the club's scale of fifteen (§526): five bands — ușor, mediu,
     * greuț, greu, foarte greu (`DIFFICULTY_BANDS`) — of three steps each, 1 «Ușor 1» and 15
     * «Foarte greu 3»; the band is ceil(level / 3). One column for the one fact, so a filter, an
     * order or a comparison is one number. Nullable on purpose: "the club has not said" is a real
     * state, and the page then omits the pill rather than guessing. Migration `0104` mapped the old
     * words onto it: foarte ușor → 1, ușor → 2, mediu → 5, greu → 11, foarte greu → 14.
     */
    difficultyLevel: smallint("difficulty_level"),
    costType: eventCostType("cost_type"),
    /**
     * What a paid event costs, or what a donation suggests — free text (§343), because a price
     * is rarely just a number: "50 lei", "20 € la ridicarea kitului", "sugerat 50 lei". Required
     * by `content/events/fields.ts` when `cost_type` is `PAID`, optional on `DONATION`, kept
     * whatever it holds while a different kind is chosen — like the meeting point while the
     * place is to be announced (§328) — so switching back does not lose what was typed.
     */
    costAmount: text("cost_amount"),
    /**
     * Where a paid event is settled, or where a donation is made — https, checked here as
     * `map_url` is. Optional on `PAID` ("Unde se plătește"); required by `fields.ts` on
     * `DONATION`, where it is the whole point of the fact. Null on `FREE` and on an unstated cost.
     */
    costUrl: text("cost_url"),

    /**
     * The one event the landing page leads with, or none.
     *
     * At most one row may carry it, and that is enforced by the partial unique index below
     * rather than by application code — the same reasoning as the capacity guard. Two featured
     * events is not a cosmetic bug: the hero would render one of them arbitrarily, and the
     * club would have no way to tell which without reading the database.
     */
    featured: boolean("featured").notNull().default(false),

    /**
     * A special edition (`DECISIONS.md` §168; the owner: "I need to define special events as
     * well") — an anniversary, a charity run, a date the club joins somebody else's race.
     *
     * Unlike `featured`, which is the one event the site leads with, any number of rows may
     * carry this and one date of a series may carry it alone: a weekly run that overlaps with
     * another club's race this Wednesday is special that Wednesday and ordinary the next. So
     * there is no unique index here and nothing to clear — it is a badge on the card and the
     * page, and a tie-break in the listing's order, never the hero's flag.
     */
    isSpecial: boolean("is_special").notNull().default(false),

    /**
     * «Copertă» (the facelift's phase 2, §709; `docs/REDESIGN.md`): the event's cover picture — a
     * stored picture of the gallery (`media_assets`, §66), a real photograph of the club and never a
     * stock or generated one (the plan's decision 6) — with its crop, the four fractions of §541, or
     * null for the whole picture. The listing card, the home page's cards and the calendar's panel
     * draw it from phase 3 on; until then nothing public reads it but the public cache's row.
     *
     * **No foreign key, on purpose.** `gallery.ts` imports this file (an album belongs to an event), so
     * a `references(() => mediaAssets.id)` here would make the two schema files import each other, and
     * which one evaluates first would decide whether the enums exist yet. The guard is the one every
     * picture held by address already has (the bib design's, §560): `media/references.ts` counts the
     * column, so neither the sweep nor a delete from the pictures page can take a picture a cover
     * uses, and every read joins the store, so an id that names nothing is no cover rather than a
     * broken one. The save refuses an id that is no stored picture (`service.ts`).
     *
     * A series carries both by scope like the route (§49, §130), and a repeat or a duplicate copies
     * them: the Wednesday run wears the same cover every Wednesday.
     */
    coverMediaAssetId: uuid("cover_media_asset_id"),
    coverCrop: jsonb("cover_crop"),

    /**
     * Where this race's numbers start, and what colour they are printed (§173; the owner:
     * "cred că ar fi mai ușor să dăm numerele de concurs în ordinea înscrierii, așa se face de
     * obicei, dar există un prefix de cursă — spre exemplu numerele pot începe cu 1 acum dar la
     * alte curse sunt de la 100 în funcție de distanță și au altă culoare").
     *
     * This is what makes a bib a *race's* bib rather than a row's: the 5 km starts at 100 and
     * prints green, the 10 km starts at 500 and prints blue, and the number a runner is given
     * says which start line they belong on before anybody reads a word. Both are the event's,
     * because the club runs one distance per event today (multi-distance races are M2) and an
     * event is therefore exactly the unit a band belongs to.
     *
     * The start is where the first number is drawn from; it never renumbers anybody. The colour
     * is a hex triplet the sheet prints as the band behind the number, and null means the
     * club's own.
     */
    bibStartNumber: integer("bib_start_number").notNull().default(1),
    bibColour: text("bib_colour"),

    /**
     * The spare bibs for on-the-spot entries (§444): the numbers reserved for the desk, from
     * `walk_in_bib_start`, `walk_in_bib_count` of them, printed ahead with an empty name line and
     * handed to a walk-in, the name written on with a marker. Null, both of them, is no spares —
     * every event before this.
     *
     * **Written only by the print** (`bibs.ts#reserveSpareBibs`), never by the editor's save: the
     * club types how many and the platform reserves them after the highest number anybody has, or
     * extends the reservation by the next free numbers — so it can never land on a number
     * somebody holds. **The allocator never draws from it**: not a confirmation, not the batch.
     */
    walkInBibStart: integer("walk_in_bib_start"),
    walkInBibCount: integer("walk_in_bib_count"),

    /**
     * The rest of what a bib looks like (`DECISIONS.md` §249): what is printed, how large the
     * number is, where the name sits, a picture instead of the coloured band, a sponsors'
     * strip, and whether the sheet carries cut marks.
     *
     * One JSON column rather than eight, because none of it is ever queried — a bib is drawn,
     * never filtered — and the ninth setting would otherwise be a ninth migration. Null is the
     * platform's own design, which is what every event created before this has;
     * `readBibDesign` in `modules/registrations/bib-design.ts` is the only reader, and it
     * answers with the defaults for anything it cannot read rather than throwing: a bib that
     * fails to print is worse than a bib that prints plainly.
     */
    bibDesign: jsonb("bib_design"),

    /**
     * What the event's volunteer badges look like (§764; the owner, 2026-10-14: «Și trebuie să putem
     * face design și printa ecusoane de voluntari (similar cu BIB-urile)»): the size of the strip, the
     * header band or its picture, the logo, the short title, the word «VOLUNTAR», the writing area for
     * the name and the coordinator's telephone. One JSON column for the reason `bib_design` is one: it
     * is drawn, never queried. Null is the platform's own design; `readBadgeDesign` in
     * `modules/volunteers/badges/badge-design.ts` is the only reader and never throws. No volunteer's
     * data is in it, nor printed from it: a badge carries a role, never a name.
     */
    badgeDesign: jsonb("badge_design"),

    /**
     * When this event's race numbers were settled at the close (`DECISIONS.md` §214). **Retired
     * since §548; nothing reads or writes it**: a number is drawn by each confirmation, so there is
     * no settle. It stays, expand-only, until a contract release drops it.
     */
    bibsSettledAt: timestamp("bibs_settled_at", { withTimezone: true }),

    capacity: integer("capacity"),
    /**
     * How long the waiting list may grow (§348; the owner: "for the waiting list, I also need
     * to set a queue length"). Null is no limit — every event before this column, unchanged;
     * zero is no waiting list at all: once the places are gone, registration is refused.
     *
     * The queue it bounds is `WAITLISTED` plus every waiting-list offer still open — the line the
     * queue panel shows (§92). Counted by the allocator under the event lock
     * (`registrations/service.ts#allocateOrWaitlist`), so two people can never take its last
     * slot. Lowering it removes nobody already waiting; it only refuses the next. Meaningless
     * without a `capacity`: an uncapped event never waitlists anybody.
     */
    waitlistCapacity: integer("waitlist_capacity"),
    /**
     * Whether a freed or added place is offered to the waiting list on its own (§615, amending §104,
     * §587 and §589): «Locurile din lista de așteptare se alocă automat» — «Da» or «Nu» under the
     * capacity. True, the default and every event before the column, is what `fillAvailableSpots`
     * has always done: the place goes to the head of the line in the transaction that frees it. False,
     * `fillAvailableSpots` offers nothing — the one gate, read off the locked row — and the organizer
     * hands each place to a named person («Trimite-i oferta», `offerPlaceToByStaff`) or seats
     * a walk-in at the desk («Dă-i un loc»). Newcomers queue while anyone waits, under either value.
     */
    waitlistAutoOffer: boolean("waitlist_auto_offer").notNull().default(true),
    /**
     * «Locurile libere le dau doar eu» (§906): off by default — every event before the column, unchanged.
     * On, a registration from the **public** form never takes a free place: it joins the official
     * waiting list in its order even beside a free place, or is refused like a full race when the list
     * has no room (a limit reached, or 0). Free places are given by the staff's verbs alone — the staff
     * entry, the desk, «Trimite-i oferta», «Dă-i un loc», «Oferă-i un loc acum» — and, while
     * `waitlist_auto_offer` is on, by the line's own automatic offer, unchanged. One condition inside the
     * one allocator, on the entry's channel (`placeForNewcomer`'s `channel`), never on `kind`; the
     * capacity formula is untouched, so it can only ever give fewer places, never one too many.
     */
    freePlacesByOfferOnly: boolean("free_places_by_offer_only").notNull().default(false),
    /**
     * «Anunță-mă când rămân N locuri» (§906): null is off, the default. Set, the Administrators are emailed
     * (`PLACES_ALERT`, through the outbox) when the free places drop to N or fewer, and again when they
     * reach 0 — once per crossing, remembered in `places_alert_sent`, and re-armed when places free up
     * above N. Checked after every allocator write in the request that wrote it (`places-alert.ts`),
     * never by a job of its own.
     */
    placesAlertAt: integer("places_alert_at"),
    /** What the alert above already said for the current crossing: null nothing, `LOW` the «N or fewer», `FULL` the «0». */
    placesAlertSent: text("places_alert_sent"),
    /**
     * «Locuri păstrate pentru club» (§914): of `capacity`, how many places the site never gives — 0 by default,
     * every event before the column, unchanged. A **public** entry (the form, its emailed link for another
     * person, a family's form, a restart, the confirmation of a row the form wrote) takes a place only while
     * fewer than `capacity − places_kept_for_club` are taken, and the line's automatic offers fill only up to
     * that number; every staff verb keeps the whole capacity. A threshold on the entry's channel inside the one
     * allocator (`registrations/domain/kept-places.ts`), never on `kind`; the capacity formula is untouched, so
     * it can only ever give fewer places to the public, never one too many. Meaningless on an uncapped event
     * (read as 0 there). The site announces `capacity − places_kept_for_club` places.
     */
    placesKeptForClub: integer("places_kept_for_club").notNull().default(0),
    /**
     * «Eliberează singur locurile nesemnate la termen» (§914): off by default. On, at the participation window's
     * deadline the declaration holds still unsigned and past their own deadline are released, whether or not
     * anybody waits, and nobody is given their places by itself. Read by the maintenance run the deadline wakes.
     */
    releaseUnsignedAtDeadline: boolean("release_unsigned_at_deadline").notNull().default(false),
    /**
     * The release's memory (§914): the window deadline it last ran for, null never. Written without moving
     * `version`, like `places_alert_sent`; no form posts it, and no copy, series date or JSON file carries it.
     * A window moved to another deadline arms the release again.
     */
    unsignedReleasedFor: timestamp("unsigned_released_for", { withTimezone: true }),
    /**
     * The participation window (`DECISIONS.md` §104): for an event further away than
     * `confirmation_opens_days_before`, a registration that clears email verification keeps its
     * place until `confirmation_deadline_days_before` the start, and the declaration — the
     * confirmation — is signed inside that window rather than within thirty minutes. Zero
     * "opens" switches the window off (sign at once, the pilot's rule); the deadline is days
     * before the start. Defaults 7 and 2.
     */
    confirmationOpensDaysBefore: integer("confirmation_opens_days_before").notNull().default(7),
    confirmationDeadlineDaysBefore: integer("confirmation_deadline_days_before").notNull().default(2),
    /**
     * How many hours before the start this event's reminder goes (§81, §377): null is the club's
     * number ("Termene" on `/admin/emails`), zero is no reminder, anything else this event's own.
     * Set in the editor's registration box for an event registered here, carried by a series edit.
     */
    reminderHoursBefore: smallint("reminder_hours_before"),

    /**
     * The youngest a participant may be **on the day of the event**, in whole years (§329,
     * amending §321; the owner: "actually this min age must be set at event level!").
     *
     * The club's fourteen is the default — `MIN_PARTICIPANT_AGE` in `registrations/domain/age.ts`
     * says the same number, and every event that existed before this column was given it, so no
     * event's rule changed the day it was added. Since §515 fourteen is also the floor: the editor
     * refuses less, and a row stored with less under §329 (when zero meant no minimum) binds as
     * fourteen (`effectiveMinimumAge`). `submitRegistration` counts it at every door; the guardian
     * rule (eighteen, §108) is not this column's.
     */
    minAge: integer("min_age").notNull().default(14),

    registrationMode: registrationMode("registration_mode").notNull().default("NONE"),

    /**
     * «Acceptă răspunsuri „Vin!" din pagină, calendar și email» (§811, «Vin!» part 1): the club's tick for a turn-up
     * event — one that asks for no registration (`registration_mode = NONE`). While it is on, and the event is
     * published, not cancelled and still ahead, and the privacy notice in force describes «Vin!» (`{{rsvp}}`), the
     * page offers a person the answer «Vin!» (`modules/rsvp/domain/offered.ts`, the one rule) and shows how many come.
     * Off for every event that exists and every one created after this column. Carried by a series, a duplicate and
     * the JSON file like the route's profile tick (§805); the answers themselves (`event_rsvps`) are never carried.
     */
    rsvpEnabled: boolean("rsvp_enabled").notNull().default(false),
    /**
     * «Trimite emailul „Vii?” înainte de această dată» (§823; the owner, 2026-10-19: «I need to set how these emails are
     * sent»): under «Acceptă răspunsuri „Vin!"», whether the day-before question (§818) is sent for THIS event. On for every event
     * that exists and every one created after this column — the question goes out, as it did, unless the club unticks it for one
     * date. It decides nothing else: «Vin!» on the page, the calendar and the count follow `rsvp_enabled` alone. Carried by a
     * series, a duplicate and the JSON file like the profile tick (§805), the JSON written only when it is **off**.
     */
    rsvpAskEnabled: boolean("rsvp_ask_enabled").notNull().default(true),
    registrationOpensAt: timestamp("registration_opens_at", { withTimezone: true }),
    /**
     * «Înscrierile se deschid în curând» — announced, with no date yet (§451). While true, an
     * internal registration stays `NOT_YET_OPEN` whatever the clock says, and every surface says
     * "soon" instead of a date; the organizer opens it by switching this off (at once, or with a
     * date typed then). The editor refuses it together with `registrationOpensAt`; a row another
     * writer left with both is read as "soon" (`registrationState` asks this first), so the
     * stricter of the two always wins. Only an internal registration reads it.
     */
    registrationOpensSoon: boolean("registration_opens_soon").notNull().default(false),
    registrationClosesAt: timestamp("registration_closes_at", { withTimezone: true }),
    /**
     * «Înscrieri publice deschise» (§906; the owner, 2026-11-03: «cumva trebuie să pot controla mai bine»):
     * the public form's own door, beside the dates. On by default — every event before the column keeps
     * the door its dates give it. Off, the site's button goes at once whatever the dates say, the public
     * form and the emailed link for another person are refused on the server (`submitRegistration`, under
     * the event's lock too), and every staff verb keeps working: the staff entry, the desk, «Trimite-i
     * oferta», «Dă-i un loc», «Oferă-i un loc acum», «Mută pe lista oficială», «Adaugă pe lista de
     * așteptare» and the invitations. A registration already sent goes on as it would have. Audited
     * (`event.public_registration_changed`). Only an internal registration reads it.
     */
    publicRegistrationOpen: boolean("public_registration_open").notNull().default(true),

    /**
     * «Kit de participare» → «Tricou» (§554; the owner, 2026-09-29: «doar dacă e bifat tricoul să
     * avem alegerea mărimii în formular»): the event gives its runners a T-shirt, so the registration
     * form asks the size. False by default — every event before this column asks none — and a size
     * posted for an event without one is stored as NONE under the lock (`domain/kit.ts`). A series
     * carries it by scope and a duplicate keeps it, like the rest of the registration block.
     */
    kitShirt: boolean("kit_shirt").notNull().default(false),

    /**
     * «Avem tombolă» (migration `0205`, §949; the owner, 2026-11-16: «o setare per eveniment cum ar fi „avem tombolă" dar doar
     * în backoffice vizibil»): the club draws a raffle at this event. The club's internal switch, ticked by an Administrator —
     * it is a box of the event editor, whose save is theirs (§542); the Organizer reads it. It shows the «Tombolă» tick on
     * the registrations' and the volunteers' lists — which the Organizer presses too — and nothing else: no public page, email
     * or count reads it (it is not among `PUBLIC_COLUMNS`), and the draw itself is made outside the site, from «Lista pentru
     * tombolă». False by default; one edition's own, so neither a series edit, a copy nor the event's file carries it.
     */
    hasRaffle: boolean("has_raffle").notNull().default(false),

    /**
     * «Cine poate participa» (migration `0217`, §984; the owner, 2026-11-18: «trebuie să bifez acolo cine se poate înscrie: doar
     * alergătorii și elitele și voluntarii»): the three groups of a raffle, each ticked by default — «Alergătorii» (the confirmed real
     * registrations with a race number not marked «Elită»; one marked «Ambasador» runs as a runner), «Elitele» (the registrations marked «Elită»
     * and the lines of the race's elite list) and «Voluntarii» (the confirmed volunteers with a number). They decide in both modes
     * below (`volunteers/domain/raffle.ts#raffleParticipation`). Boxes of the editor beside «Avem tombolă», saved with the event — the
     * Administrator's save (§542); one edition's own, like `has_raffle`: no series edit, copy or event file carries them, and no public
     * query reads them but the sign-up's gate (`raffleSignUpGate`).
     */
    raffleRunners: boolean("raffle_runners").notNull().default(true),
    raffleElites: boolean("raffle_elites").notNull().default(true),
    raffleVolunteers: boolean("raffle_volunteers").notNull().default(true),
    /**
     * «Cum» (§984; the owner, 2026-11-18: «Vreau să pot bifa asta: tombolă din oficiu vs tombolă cu înscriere separată»): false is
     * «Din oficiu» — everybody of the ticked groups is in, as since §949 — and true «Cu înscriere separată»: only those who signed up
     * (`event_raffle_entries`), having accepted «Regulamentul tombolei». False by default, so no event changes by itself.
     */
    raffleSignUp: boolean("raffle_sign_up").notNull().default(false),
    /**
     * «Înscrierile la tombolă sunt deschise» (§984): while ticked — and only in the sign-up mode, with the rules and the notice in
     * force — the doors take sign-ups; the organizers untick it at the draw. False by default.
     */
    raffleSignUpOpen: boolean("raffle_sign_up_open").notNull().default(false),

    /**
     * «Condiții de participare» → «Informații medicale» (§557; the owner, 2026-09-29: «trebuie să am
     * o bifă și pentru acele informații medicale, pentru că nu știu ce să fac cu ele»): the event asks
     * the optional health note (BR-REQ-031-05), GDPR art. 9 data the club collects only when it
     * decides to. False by default — every event before this column stops asking — and a note posted
     * for an event that does not ask is stored as null under the lock. A series carries it by scope
     * and a duplicate keeps it, as `kit_shirt` (§554).
     */
    askHealthNote: boolean("ask_health_note").notNull().default(false),

    // The EVENT_DECLARATION document version an internal registration must accept.
    declarationDocumentId: uuid("declaration_document_id").references(() => legalDocuments.id),

    externalProvider: text("external_provider"),
    externalRegistrationUrl: text("external_registration_url"),

    /**
     * Off, until the club decides otherwise for one specific event (BR-REQ-039-01).
     *
     * The default is the rule, not a convenience: every event that exists today, and every event
     * created after this column, publishes nobody. Switching it on is a deliberate act in the
     * backoffice, and a participant can still keep their own name off the page
     * (`registrations.list_opt_out`).
     */
    participantListVisibility: participantListVisibility("participant_list_visibility")
      .notNull()
      .default("HIDDEN"),

    /**
     * «Lista de așteptare e publică» (§628): off, until the club decides otherwise for one event.
     *
     * A narrowing of the public list's states (§396, §421), never a widening: with it on, the
     * ticked waiting-list rows appear only behind both of the privacy notice's gates as before;
     * with it off — the default for every event that exists and every one created after this
     * column — no waiting row is read at all. The editor stores `true` only beside
     * `participant_list_visibility = NAMES` on an internal event, so it never holds a truth the
     * list cannot act on.
     */
    waitlistPublic: boolean("waitlist_public").notNull().default(false),

    /**
     * «Arată public câți așteaptă» (§634): whether the public card, the event page and each person
     * on the waiting list are told how many wait. On by default — every event that exists keeps
     * the sentences it had — and the club unticks it per event. A display switch over counts that
     * exist anyway: the allocator and every queue read ignore it, and the backoffice counts stay.
     * Independent of `waitlist_public`, which publishes names and answers a different question.
     */
    waitlistCountPublic: boolean("waitlist_count_public").notNull().default(true),

    /**
     * «Lista ascunsă» (§647, amending §643): four columns — the hidden list's group of three, and «Arată public numărătoarea», which acts on every event.
     *
     * - `hidden_list_enabled` — «Folosește lista ascunsă»: whether the registration page offers
     *   «Pune pe lista ascunsă» at all. Off by default; the migration switched it on for every event
     *   that already had a row on the list (`registrations.outside_capacity`), so nothing it showed
     *   disappears. Off again, nothing changes for the rows already on the list — they stay off the
     *   places — and the two below it that name the hidden list stop acting until it is on.
     * - `hidden_list_bib_start` — «Numerele listei ascunse încep de la»: null, the hidden list draws
     *   from the race's own series, as every row did; set, its own series from there upward, in
     *   confirmation order (`bibs.ts#pickBibNumber`). A save that moves it, the race's first number
     *   or its places refuses a start inside the race's series, or a start whose series would run into
     *   the desk's spare numbers (`service.ts#assertHiddenListNumbers`).
     * - `participant_count_public` — «Arată public numărătoarea»: off, «Cine vine» shows the names with
     *   no number at all (no count in the title, no counted line, no position). On every event,
     *   whatever the switch says: it is the editor's tick beside «Arată public câți așteaptă».
     * - `hidden_list_counted` — «Numără și lista ascunsă»: on, «Cine vine» and «confirmați» count the
     *   hidden list too. Never the places line or the free places: the hidden list takes no place.
     *
     * Display and numbering only: the allocator, the capacity formula and every queue read ignore all
     * four, and which names appear on the public list never depends on them (§32).
     */
    hiddenListEnabled: boolean("hidden_list_enabled").notNull().default(false),
    hiddenListBibStart: integer("hidden_list_bib_start"),
    participantCountPublic: boolean("participant_count_public").notNull().default(true),
    hiddenListCounted: boolean("hidden_list_counted").notNull().default(false),
    /**
     * `hidden_list_public` — «Arată invitații speciali pe lista publică» (§743, amending §648 and §643): off
     * by default, the special guests are on no public list — not «Cine vine», not the pending or waiting
     * rows, not the race-number column — whether or not they ticked «Vreau să apar»; on, today's rule (the
     * tick alone decides). Acts only while `hidden_list_enabled` is on. Display only: the capacity formula,
     * the allocator and the numbers never read it.
     */
    hiddenListPublic: boolean("hidden_list_public").notNull().default(false),

    /**
     * `public_list_club` — «Clubul pe lista publică» (§753): what the list's «Club» column shows. The
     * default `members_only` is the rule, not a convenience: every event that exists and every one created
     * after this column shows less than before — the club's own name for whoever typed it (§756), nothing
     * else. Display only (see `publicListClub`).
     */
    publicListClub: publicListClub("public_list_club").notNull().default("members_only"),

    // AGENTS.md §12.3. Nullable because every row that exists today was written by a seed
    // rather than by a person, and inventing an author for it would be a lie in the trail.
    createdByStaffUserId: uuid("created_by_staff_user_id").references(() => staffUsers.id, {
      onDelete: "set null",
    }),
    updatedByStaffUserId: uuid("updated_by_staff_user_id").references(() => staffUsers.id, {
      onDelete: "set null",
    }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // The pilot guard rail that blocked any capacity value — `events_capacity_must_be_null_
    // during_pilot` — is removed here, and only here: BR-REQ-034-02's locked capacity
    // transaction (`modules/registrations/service.ts`) and its concurrency suite
    // (`tests/concurrency/capacity.test.ts`) exist and pass first. WEEKEND.md and
    // DECISIONS.md record why the guard existed and when removing it became safe.

    // AGENTS.md §12.3: capacity and a declaration are internal-registration concepts only.
    check(
      "events_capacity_and_declaration_are_internal_only",
      sql`(${t.registrationMode} = 'INTERNAL') OR (${t.capacity} IS NULL AND ${t.declarationDocumentId} IS NULL)`,
    ),

    // External registration must be an HTTPS link and only on external events.
    check(
      "events_external_fields_external_only",
      sql`(${t.registrationMode} = 'EXTERNAL' AND ${t.externalRegistrationUrl} LIKE 'https://%')
          OR (${t.registrationMode} <> 'EXTERNAL' AND ${t.externalRegistrationUrl} IS NULL AND ${t.externalProvider} IS NULL)`,
    ),

    check("events_end_after_start", sql`${t.endsAt} IS NULL OR ${t.endsAt} > ${t.startsAt}`),

    /**
     * The race cannot start before the event begins, nor after it ends.
     *
     * A gun time before the gathering is a typo every time, and it would render as a page
     * telling runners to arrive an hour after the race started.
     */
    check(
      "events_race_start_within_event",
      sql`${t.raceStartsAt} IS NULL
          OR (${t.raceStartsAt} >= ${t.startsAt}
              AND (${t.endsAt} IS NULL OR ${t.raceStartsAt} <= ${t.endsAt}))`,
    ),

    // «Start» (§986): who pressed it only beside the moment — the account may be removed (`SET NULL`), the moment stays.
    check("events_race_gun_actor", sql`${t.raceGunByStaffUserId} IS NULL OR ${t.raceGunAt} IS NOT NULL`),

    /**
     * https only, at the database.
     *
     * The form validates too, but the form is not the last line: a seed, a migration or a
     * direct `UPDATE` all reach this column, and a stored `javascript:` URL is a script that
     * runs when a visitor clicks the club's own map link.
     */
    /**
     * A band has to start somewhere a three- or four-digit bib can reach (§173), and the colour
     * has to be a colour: the sheet paints it straight into the printed band, so a stored
     * `red; background: url(...)` would be a style injection into a PDF the club hands out.
     * Six hex digits, hash included, or nothing.
     */
    check("events_bib_start_number_positive", sql`${t.bibStartNumber} >= 1 AND ${t.bibStartNumber} <= 99000`),
    check("events_volunteer_bib_start_range", sql`${t.volunteerBibStart} IS NULL OR (${t.volunteerBibStart} >= 1 AND ${t.volunteerBibStart} <= 99000)`),
    // «Cel mult câte roluri poate bifa o persoană» (§951): no limit, or one to twenty — `VOLUNTEER_CHOICES_MAX_LOWEST` / `_HIGHEST` say the same in words.
    check("events_volunteer_choices_max_range", sql`${t.volunteerChoicesMax} IS NULL OR (${t.volunteerChoicesMax} >= 1 AND ${t.volunteerChoicesMax} <= 20)`),
    check("events_bib_colour_is_hex", sql`${t.bibColour} IS NULL OR ${t.bibColour} ~ '^#[0-9a-fA-F]{6}$'`),
    // The desk's spares (§444): a start and a count or neither, within a five-digit bib, and at
    // most 500 numbers across every print. `domain/spare-bibs.ts` says the same in words; the
    // `IS NOT NULL`s are needed, since half a pair makes the rest NULL.
    check(
      "events_walk_in_bibs",
      sql`(${t.walkInBibStart} IS NULL AND ${t.walkInBibCount} IS NULL) OR (${t.walkInBibStart} IS NOT NULL AND ${t.walkInBibCount} IS NOT NULL AND ${t.walkInBibStart} >= 1 AND ${t.walkInBibCount} >= 1 AND ${t.walkInBibCount} <= 500 AND ${t.walkInBibStart} + ${t.walkInBibCount} - 1 <= 99999)`,
    ),

    check("events_map_url_is_https", sql`${t.mapUrl} IS NULL OR ${t.mapUrl} LIKE 'https://%'`),
    // «Vremea» (§666): one of the three; the domain's `WEATHER_MODES` says the same in words.
    check("events_weather_mode_known", sql`${t.weatherMode} IN ('forecast', 'custom', 'off')`),
    // «Premii» (§850): one to ten places a podium awards.
    check("events_award_places_range", sql`${t.awardPlaces} >= 1 AND ${t.awardPlaces} <= 10`),
    // The club's scale of fifteen (§526): five bands of three steps.
    check("events_difficulty_level_in_scale", sql`${t.difficultyLevel} IS NULL OR ${t.difficultyLevel} BETWEEN 1 AND 15`),
    // «Coordonate» (§416): both or neither, each in its range — a pair the forecast can ask for. The
    // `IS NOT NULL`s are needed: half a pair makes the BETWEEN branch NULL, which a CHECK lets through.
    check(
      "events_coordinates_pair_in_range",
      sql`(${t.latitude} IS NULL AND ${t.longitude} IS NULL) OR (${t.latitude} IS NOT NULL AND ${t.longitude} IS NOT NULL AND ${t.latitude} BETWEEN -90 AND 90 AND ${t.longitude} BETWEEN -180 AND 180)`,
    ),
    check("events_cost_url_is_https", sql`${t.costUrl} IS NULL OR ${t.costUrl} LIKE 'https://%'`),
    check(
      "events_route_url_is_https",
      sql`${t.routeUrl} IS NULL OR ${t.routeUrl} LIKE 'https://%'`,
    ),
    check(
      "events_strava_event_url_is_https",
      sql`${t.stravaEventUrl} IS NULL OR ${t.stravaEventUrl} LIKE 'https://%'`,
    ),
    check(
      "events_facebook_event_url_is_https",
      sql`${t.facebookEventUrl} IS NULL OR ${t.facebookEventUrl} LIKE 'https://%'`,
    ),
    check(
      "events_co_host_url_is_https",
      sql`${t.coHostUrl} IS NULL OR ${t.coHostUrl} LIKE 'https://%'`,
    ),

    /**
     * The links (§332): an array of at most twelve, every address https — the same guarantee
     * the single-link columns above give, for a list. The form refuses first and says which
     * row; this is what holds when a seed or a hand-written `UPDATE` writes the column. The
     * `CASE` fixes the order: `jsonb_array_length` raises on a scalar, and a check that raises
     * is a refusal nobody can read, where one that answers false names itself.
     */
    check(
      "events_links_is_a_short_array_of_https_links",
      sql`${t.links} IS NULL OR CASE WHEN jsonb_typeof(${t.links}) = 'array' THEN jsonb_array_length(${t.links}) <= 12 AND NOT jsonb_path_exists(${t.links}, '$[*] ? (!(@.url.type() == "string" && @.url starts with "https://"))') ELSE false END`,
    ),

    /**
     * «Traseul»'s maps (§718): an array of at most two, each naming a known provider and an id of
     * digits — the parser's guarantee, held at the layer a seed or a hand-written `UPDATE` reaches.
     * Counted the positive way — every entry must match the good filter — because a negated jsonpath
     * filter over a missing member is "unknown", which a CHECK lets through.
     */
    check(
      "events_route_maps_is_a_short_array_of_ids",
      sql`${t.routeMaps} IS NULL OR CASE WHEN jsonb_typeof(${t.routeMaps}) = 'array' THEN jsonb_array_length(${t.routeMaps}) <= 2 AND jsonb_array_length(${t.routeMaps}) = jsonb_array_length(jsonb_path_query_array(${t.routeMaps}, '$[*] ? ((@.provider == "strava" || @.provider == "garmin") && @.id like_regex "^[0-9]{1,20}$")')) ELSE false END`,
    ),
    /**
     * «Traseul»'s GPX (§718): an object whose key is one of the GPX keys the upload writes. The
     * `COALESCE` turns a missing key's NULL into a refusal: a CHECK passes on NULL.
     */
    check(
      "events_route_gpx_names_a_gpx_key",
      sql`${t.routeGpx} IS NULL OR (jsonb_typeof(${t.routeGpx}) = 'object' AND COALESCE((${t.routeGpx} ->> 'key') ~ '^[a-z]+/route-gpx/[0-9a-f-]{36}/[a-z0-9-]{1,60}\\.gpx$', false))`,
    ),

    check(
      "events_non_negative_measurements",
      sql`(${t.distanceMeters} IS NULL OR ${t.distanceMeters} >= 0)
          AND (${t.elevationGainMeters} IS NULL OR ${t.elevationGainMeters} >= 0)`,
    ),
    check(
      "events_registration_window_ordered",
      sql`${t.registrationOpensAt} IS NULL OR ${t.registrationClosesAt} IS NULL
          OR ${t.registrationClosesAt} >= ${t.registrationOpensAt}`,
    ),

    /**
     * A capacity is a number of places, so zero is not one.
     *
     * AGENTS.md §12.3 lists "positive capacity" among the checks; it could not be written while
     * the pilot guard forced the column to stay NULL, and it matters now that an organizer types
     * the number into a form. Capacity 0 would read as "unlimited is off, and nobody may enter",
     * which is what `registration_mode = NONE` already says honestly.
     */
    check("events_capacity_positive", sql`${t.capacity} IS NULL OR ${t.capacity} > 0`),

    /**
     * A waiting list's length is a count of people (§348): zero — no waiting list — or more.
     * Null is no limit. The form says the same bound; this is for the seed and the script.
     */
    check("events_waitlist_capacity_non_negative", sql`${t.waitlistCapacity} IS NULL OR ${t.waitlistCapacity} >= 0`),

    /** «Anunță-mă când rămân N locuri» (§906): a count of places, nought («only when full») or more; null is off. */
    check("events_places_alert_at_non_negative", sql`${t.placesAlertAt} IS NULL OR ${t.placesAlertAt} >= 0`),
    /** What the alert already sent (§906): nothing, the «N or fewer», or the «0». */
    check("events_places_alert_sent_known", sql`${t.placesAlertSent} IS NULL OR ${t.placesAlertSent} IN ('LOW', 'FULL')`),

    /** «Locuri păstrate pentru club» (§914): a count of places, nought or more… */
    check("events_places_kept_non_negative", sql`${t.placesKeptForClub} >= 0`),
    /** …never more than the places there are; an uncapped event's number means nothing (the editor saves 0 there). */
    check("events_places_kept_within_capacity", sql`${t.capacity} IS NULL OR ${t.placesKeptForClub} <= ${t.capacity}`),

    /**
     * A minimum age a person can have (§329): zero to ninety-nine. Since §515 the form refuses
     * under fourteen and the code reads anything under it as fourteen; raising this CHECK to 14 is
     * a contract step for a later release (AGENTS.md §7.6), after the rows under it are updated.
     */
    check("events_min_age_in_range", sql`${t.minAge} >= 0 AND ${t.minAge} <= 99`),

    /**
     * A reminder lead an event can have (§377): none (zero) to a week, the club setting's own
     * bounds. The editor offers four choices; this is for the seed, the script and the hand-written
     * `UPDATE`.
     */
    check(
      "events_reminder_hours_before_in_range",
      sql`${t.reminderHoursBefore} IS NULL OR (${t.reminderHoursBefore} >= 0 AND ${t.reminderHoursBefore} <= 168)`,
    ),

    /**
     * A start list can only be published for an event this platform actually registers.
     *
     * For `NONE` there are no participants to list, and for `EXTERNAL` the people who entered
     * are the other organizer's — the club holds no registrations for them and must not appear
     * to publish any. Set here as well as in the service for the reason every other check on
     * this table is: a seed or a hand-written `UPDATE` reaches this column too.
     */
    check(
      "events_participant_list_internal_only",
      sql`${t.participantListVisibility} = 'HIDDEN' OR ${t.registrationMode} = 'INTERNAL'`,
    ),

    check("events_version_positive", sql`${t.version} >= 1`),

    /** A cover's crop is a window on a picture (§709): no crop without the picture it crops. */
    check("events_cover_crop_needs_picture", sql`${t.coverCrop} IS NULL OR ${t.coverMediaAssetId} IS NOT NULL`),

    /**
     * A published event has a first-publication date.
     *
     * The whole of "PUBLISHED requires both locales complete" cannot be a CHECK — the rows it
     * would have to read are in another table — so this asserts the half that is honestly
     * visible from here, and `content/events/service.ts` asserts the rest.
     */
    check(
      "events_published_has_a_publication_date",
      sql`${t.editorialStatus} <> 'PUBLISHED' OR ${t.publishedAt} IS NOT NULL`,
    ),
    check("events_race_id_implies_race_type", sql`${t.raceId} IS NULL OR ${t.type} = 'RACE'`),

    /**
     * At most one featured event, enforced by the database.
     *
     * A partial unique index over the flag: every row with `featured = true` collides with
     * every other, and rows with `false` are not in the index at all, so the ordinary case
     * has no contention. Application code that "remembers" to clear the previous flag is a
     * race between two organizers, not a rule.
     */
    uniqueIndex("events_only_one_featured").on(t.featured).where(sql`${t.featured}`),

    index("events_status_starts_at_idx").on(t.eventStatus, t.startsAt),
    // Every public query filters on publication and orders by the start, now that publication
    // is a column here rather than on the translation the query joins.
    index("events_editorial_status_starts_at_idx").on(t.editorialStatus, t.startsAt),
    index("events_type_starts_at_idx").on(t.type, t.startsAt),
    index("events_registration_mode_starts_at_idx").on(t.registrationMode, t.startsAt),
    // The standing series (§122): the few sources with a rule, and each source's occurrences
    // by date — the two reads the job makes every quarter hour, both off an index.
    index("events_repeat_rule_idx").on(t.id).where(sql`${t.repeatRule} IS NOT NULL`),
    index("events_repeat_of_starts_at_idx").on(t.repeatOf, t.startsAt),
  ],
);

/**
 * Event translations. One row per event per locale.
 *
 * No editorial status here: publication is one state for the whole event (`events`
 * `editorial_status`, `DECISIONS.md` §28), so both languages go live together and a
 * half-published event cannot exist. BR-REQ-040-02 still holds — a locale with no translation
 * row is a 404 in that locale and never a fallback to the other language.
 */
export const eventTranslations = pgTable(
  "event_translations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    locale: locale("locale").notNull(),

    slug: text("slug").notNull(),
    title: text("title").notNull(),
    /**
     * The short description as plain words — what the listing card, the meta description and
     * the JSON-LD carry, and what "complete before publishing" checks. Since `DECISIONS.md`
     * §73 it is *derived* from `excerpt_json` on save whenever that is set: the words of the
     * rich excerpt, without its pictures.
     */
    excerpt: text("excerpt"),
    /**
     * The short description as written in the editor (§11.3): a small rich body — a sentence
     * or two and, since §73, a picture — shown on the hero and at the top of the event page.
     * Null for events written before it existed; `excerpt` is then the whole of it.
     */
    excerptJson: jsonb("excerpt_json"),
    bodyJson: jsonb("body_json"),
    /**
     * The event's rules, per language, in the same editor as the description (§96): what the
     * declaration says the participant has read "on the event's page", shown there under
     * `#rules` and linked from every email. Null when the organizer wrote none.
     */
    rulesJson: jsonb("rules_json"),
    /**
     * The programme, per language (§96): kit pickup hours, the briefing, the start, the
     * cut-offs, the awards — what a trail race publishes and a runner reads the night before.
     * Same editor; shown under `#schedule`; linked from the emails.
     */
    scheduleJson: jsonb("schedule_json"),
    /**
     * The route / training description, per language (§387): the pit stops, the climbs, what to
     * expect — and a map, which is a picture in the text (§72–§73), not a field of its own.
     * Same editor and contract as the description; written in the "Traseul" card; shown under
     * `#route` on the event page with the route's own links. Null when the organizer wrote none.
     */
    routeDescriptionJson: jsonb("route_description"),
    /**
     * "What to bring", one line, per language (`DECISIONS.md` §81): it goes on the
     * confirmation and the reminder — the two emails a participant keeps. Editorial, so it
     * lives on the translation; plain text, at most 300 characters, because an email is read
     * on a phone the morning of.
     */
    checklist: text("checklist"),

    /*
     * `location_name`, `location_address`, `difficulty_label` and `cost_text` were here and are
     * gone (migration `0017`, `DECISIONS.md` §36). They are the same fact in both languages
     * rather than a translation of one, so they live on `events`. The columns survived one
     * release after the code stopped reading them, which is what AGENTS.md §7.6 requires: a
     * rollback has to find a schema the previous code can still run against.
     *
     * `cover_alt_text` stays. It is genuinely per language — alt text is prose a translator
     * writes, not a fact about the event.
     */
    coverAltText: text("cover_alt_text"),

    /**
     * The place's *name* in this language, since migration `0058` — the one part of §36's
     * move the owner took back ("ar trebui să pot pune și denumirea locației în română și în
     * engleză"). The fact stays one: `events.location_name` is still required, still what the
     * desk, the calendar, the declaration and every reader without a translation at hand
     * shows. This is the word for it on this language's page — "Tractorul Park" on the English
     * one — and null means "the event's own name", which is what every row written before
     * this column has. Never a fallback to the *other* language: a blank here reads the event
     * row, exactly as before (BR-REQ-040-02 is untouched).
     *
     * Since §362 the editor asks the place once per language (the Locul box, both required) and
     * the event's own save writes this column on both rows — the Romanian box here and on
     * `events.location_name`, the English box here even when it says the same — under the event
     * row's version, never a text save's. So a saved event carries its name in both rows; null is
     * left only on rows nobody has saved since, and still means "the event's own name".
     */
    locationName: text("location_name"),

    /**
     * «Locul, pe scurt» (migration `0181`; the owner, 2026-10-27, of the month's picture: «show short
     * location as well like "Tampa", "Parc"»): a word or two for the place, in this language, drawn
     * after the hour on «Salvează ca imagine» (§855) where the meeting point's full name has no room.
     * Optional, both languages or neither (§352), at most 30 characters (checked in
     * `content/events/fields.ts`, as `discount_note` is); written by the event's own save with the
     * place's name, under the event row's version (§362). Null means "none": the picture draws no
     * place for the date. Never shown while the place is to be announced (§328): the public read
     * withholds it with the name.
     */
    locationShort: text("location_short"),

    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),

    /**
     * The club's discount on an external event's own fee, per language (`DECISIONS.md` §394):
     * shown only on an `EXTERNAL`-registration, `PAID` event — the organizer sets the price, the
     * club only knows what its members get off it. Free text, at most 200 characters (checked in
     * `content/events/fields.ts`, not here — the same discipline `checklist` follows), both
     * languages or neither. Null on every other event: the service clears it whenever a saved
     * event stops being `EXTERNAL` + `PAID`, whether the words were posted in the same save
     * (`translationColumnsFrom`) or the mode moved from a settings-only save that posts no words
     * at all (`clearDiscountNoteIfNotAllowed`) — an Organizer with settings rights but no text
     * rights leaves no stale note nobody can read.
     */
    discountNote: text("discount_note"),

    /**
     * The club's own weather text, per language (§666): shown in place of the forecast — on the page's
     * «Vremea» row and the reminder's line — while `events.weather_mode` is `custom`, and kept, unread,
     * while it is not, so switching back finds it. Plain text, at most 200 characters (checked in
     * `content/events/fields.ts`, as `discount_note` is), both languages or neither (§352). A language
     * without one shows no weather at all (§28), never the other language's words.
     */
    weatherNote: text("weather_note"),

    /**
     * «Mesaj cât înscrierile pe site sunt oprite», per language (migration `0202`, §948; the owner, 2026-11-15, of the
     * card's «Înscrierile pe site sunt oprite de organizatori.»: «vreau să scrie mai frumos sau să pot customiza
     * mesajul»): the club's own sentence, shown in place of the platform's while «Înscrieri publice deschise» is
     * unticked (`events.public_registration_open`, §906) — on the event's card, on its page and in its calendar entry.
     * Kept, unread, while the door is open, so the next closing finds it. Plain text, at most 200 characters (checked in
     * `content/events/fields.ts`, as `discount_note` is), both languages or neither (§352). Null means the platform's
     * sentence. Never the other language's words (§28): a language without one reads the platform's own.
     */
    pausedNote: text("paused_note"),

    // AGENTS.md §12.4. The author is what turns "an Author edits their own drafts"
    // (BR-REQ-051-01 criterion 1) into a rule the server can check rather than a description.
    authorStaffUserId: uuid("author_staff_user_id").references(() => staffUsers.id, {
      onDelete: "set null",
    }),
    reviewedByStaffUserId: uuid("reviewed_by_staff_user_id").references(() => staffUsers.id, {
      onDelete: "set null",
    }),

    /**
     * Optimistic concurrency (AGENTS.md §11.5, BR-REQ-051-01 criterion 5).
     *
     * Incremented by every save. A save carrying a stale number is a conflict, never a
     * last-write-wins overwrite — see `saveEventTranslation` in
     * `src/modules/content/events/service.ts`.
     */
    version: integer("version").notNull().default(1),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("event_translations_event_locale_unique").on(t.eventId, t.locale),
    // Slugs are scoped per locale, so `ro` and `en` may each use "crosul-brasovului".
    unique("event_translations_locale_slug_unique").on(t.locale, t.slug),
    check("event_translations_version_positive", sql`${t.version} >= 1`),

    /**
     * The two fields every public page renders, present rather than blank.
     *
     * `NOT NULL` alone permits `''`, and a translation whose title is an empty string is what a
     * half-filled second locale looks like. Publication requires a complete translation in every
     * locale (`content/events/service.ts#transitionEvent`); this is the part of "complete" a
     * CHECK can state honestly from inside one row.
     *
     * It was three until migration `0017`. The third named `location_name`, which is no longer
     * on this table — the meeting point is one value for the whole event and is checked there.
     */
    check(
      "event_translations_required_fields_present",
      sql`length(btrim(${t.title})) > 0
          AND length(btrim(${t.slug})) > 0`,
    ),
  ],
);
