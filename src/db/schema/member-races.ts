import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { events } from "./events";
import { mediaAssets } from "./gallery";
import { staffUsers } from "./staff-users";

/**
 * The races a member writes down for themselves in the members' zone (§1162; the owner, 2026-12-29: «fiecare membru BVR să-și
 * treacă cursele și să facă, dacă vrea, public față de alți membri acest calendar, ca să se poată grupa»). Theirs alone until
 * they tick otherwise: `shown` lets the zone's other people see that they go, `goal_shown` what they aim for as well. Once run, a
 * ticked one stands on their own page (§1176, `member-profiles.ts`), for whom they chose. Gone with the account.
 */
export const memberRaces = pgTable(
  "member_races",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffUserId: uuid("staff_user_id")
      .notNull()
      .references(() => staffUsers.id, { onDelete: "cascade" }),
    /** One of the club's own races: its name and day are then read from the event while it is published; the columns below are the copy that stays. */
    eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    raceOn: date("race_on", { mode: "string" }).notNull(),
    place: text("place"),
    metres: integer("metres"),
    link: text("link"),
    /** «Vreau s-o termin», or a time in seconds; neither is a race with no goal. */
    goalFinish: boolean("goal_finish").notNull().default(false),
    goalSeconds: integer("goal_seconds"),
    /** How it went, as its runner tells it (§1176): nothing here is measured or read from anywhere. */
    resultSeconds: integer("result_seconds"),
    elevationMetres: integer("elevation_metres"),
    /** In their words: «semimaraton, trail». */
    kind: text("kind"),
    /** Seconds per kilometre, typed: an official distance and a watch's give two paces, and theirs is the one said. */
    paceSeconds: integer("pace_seconds"),
    /** «PB la semimaraton». */
    personalBest: text("personal_best"),
    stravaLink: text("strava_link"),
    pictureAssetId: uuid("picture_asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    shown: boolean("shown").notNull().default(false),
    goalShown: boolean("goal_shown").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("member_races_name_present", sql`length(btrim(${t.name})) > 0`),
    check("member_races_metres_range", sql`${t.metres} IS NULL OR ${t.metres} BETWEEN 1 AND 999000`),
    check("member_races_goal_one", sql`NOT (${t.goalFinish} AND ${t.goalSeconds} IS NOT NULL)`),
    check("member_races_goal_positive", sql`${t.goalSeconds} IS NULL OR ${t.goalSeconds} > 0`),
    check("member_races_result_range", sql`${t.resultSeconds} IS NULL OR ${t.resultSeconds} BETWEEN 1 AND 86400`),
    check("member_races_elevation_range", sql`${t.elevationMetres} IS NULL OR ${t.elevationMetres} BETWEEN 0 AND 20000`),
    check("member_races_pace_range", sql`${t.paceSeconds} IS NULL OR ${t.paceSeconds} BETWEEN 120 AND 1200`),
    check("member_races_strava_link", sql`${t.stravaLink} IS NULL OR ${t.stravaLink} ~ '^https://www[.]strava[.]com/activities/[0-9]+$'`),
    // A goal is never shown for a race that is not.
    check("member_races_goal_shown_with_race", sql`${t.shown} OR NOT ${t.goalShown}`),
    uniqueIndex("member_races_one_per_event").on(t.staffUserId, t.eventId).where(sql`${t.eventId} IS NOT NULL`),
    index("member_races_person_idx").on(t.staffUserId, t.raceOn),
    index("member_races_shown_idx").on(t.raceOn).where(sql`${t.shown}`),
  ],
);

export type MemberRace = typeof memberRaces.$inferSelect;
