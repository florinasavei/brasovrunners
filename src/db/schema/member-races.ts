import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { events } from "./events";
import { staffUsers } from "./staff-users";

/**
 * The races a member writes down for themselves in the members' zone (§1162; the owner, 2026-12-29: «fiecare membru BVR să-și
 * treacă cursele și să facă, dacă vrea, public față de alți membri acest calendar, ca să se poată grupa»). Theirs alone until
 * they tick otherwise: `shown` lets the zone's other people see that they go, `goal_shown` what they aim for as well. Never on
 * a public page, and gone with the account.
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
    // A goal is never shown for a race that is not.
    check("member_races_goal_shown_with_race", sql`${t.shown} OR NOT ${t.goalShown}`),
    uniqueIndex("member_races_one_per_event").on(t.staffUserId, t.eventId).where(sql`${t.eventId} IS NOT NULL`),
    index("member_races_person_idx").on(t.staffUserId, t.raceOn),
    index("member_races_shown_idx").on(t.raceOn).where(sql`${t.shown}`),
  ],
);

export type MemberRace = typeof memberRaces.$inferSelect;
