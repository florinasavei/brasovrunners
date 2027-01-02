import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { eventSurface } from "./events";
import { staffUsers } from "./staff-users";

/**
 * The workouts a member puts in for themselves (§1171; the owner, 2026-12-30: «trebuie să-mi pot pune și singur antrenamente… și
 * să-mi fac tracking»): one row from the plan to the run — what they mean to do, then how it went. Apart from the coaches' plans
 * (`training.ts`) on purpose: no other member and no colleague has a query that reads this table, so theirs alone is the shape of the
 * data and not a condition somebody may forget. Two queries read it for somebody else, each once its owner ticked it: `listSeenByCoach` (§1195),
 * what they did and how long, for the coach of a plan they are in, and `listOnProfile` (§1196), the latest done, for whoever their own page is open
 * to. It can say something about their health; gone with the account.
 */
export const memberWorkouts = pgTable(
  "member_workouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffUserId: uuid("staff_user_id")
      .notNull()
      .references(() => staffUsers.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    kind: text("kind", { enum: ["easy", "intervals", "tempo", "long", "race", "strength", "yoga", "other", "rest"] }).notNull(),
    /** What they run on (§1189; the owner: «și tipul alergării, asta de mâine e pe trail»), in an event's own words; null is not said. */
    surface: eventSurface("surface"),
    /** In the words its owner writes; null is the kind's own word. */
    title: text("title"),
    /** The steps, as a coach's workout keeps them (`training/domain/workout.ts`). */
    steps: jsonb("steps").notNull().default([]),
    plannedMetres: integer("planned_metres"),
    plannedSeconds: integer("planned_seconds"),
    /** How it went; null while it is still to be done. */
    outcome: text("outcome", { enum: ["done", "partly", "skipped"] }),
    metres: integer("metres"),
    seconds: integer("seconds"),
    /** How it felt, 1 (very easy) to 5 (very hard). */
    effort: integer("effort"),
    /** One line for themselves; can be about health. */
    note: text("note"),
    /** Their run on Strava, a link they paste (§1176): nothing is asked of Strava for it. */
    stravaLink: text("strava_link"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("member_workouts_kind_known", sql`${t.kind} IN ('easy', 'intervals', 'tempo', 'long', 'race', 'strength', 'yoga', 'other', 'rest')`),
    check("member_workouts_title_present", sql`${t.title} IS NULL OR length(btrim(${t.title})) > 0`),
    check("member_workouts_steps_list", sql`jsonb_typeof(${t.steps}) = 'array'`),
    check("member_workouts_planned_positive", sql`(${t.plannedMetres} IS NULL OR ${t.plannedMetres} > 0) AND (${t.plannedSeconds} IS NULL OR ${t.plannedSeconds} > 0)`),
    check("member_workouts_outcome_known", sql`${t.outcome} IS NULL OR ${t.outcome} IN ('done', 'partly', 'skipped')`),
    check("member_workouts_metres_range", sql`${t.metres} IS NULL OR ${t.metres} BETWEEN 1 AND 300000`),
    check("member_workouts_seconds_range", sql`${t.seconds} IS NULL OR ${t.seconds} BETWEEN 1 AND 86400`),
    check("member_workouts_effort_range", sql`${t.effort} IS NULL OR ${t.effort} BETWEEN 1 AND 5`),
    // What was run is said of a workout that was run: none of it on one still ahead or skipped.
    check("member_workouts_facts_when_run", sql`${t.outcome} IN ('done', 'partly') IS TRUE OR (${t.metres} IS NULL AND ${t.seconds} IS NULL AND ${t.effort} IS NULL)`),
    check("member_workouts_strava_link", sql`${t.stravaLink} IS NULL OR (${t.outcome} IN ('done', 'partly') IS TRUE AND ${t.stravaLink} ~ '^https://www[.]strava[.]com/activities/[0-9]+$')`),
    index("member_workouts_person_day_idx").on(t.staffUserId, t.day),
  ],
);

export type MemberWorkout = typeof memberWorkouts.$inferSelect;
