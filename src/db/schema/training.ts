import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { events } from "./events";
import { memberRaces } from "./member-races";
import { staffUsers } from "./staff-users";

/**
 * Training plans in the members' zone (§1162; the owner, 2026-12-29: «cel mai important, o să am planuri de antrenament», with
 * coaches who «vor da planuri de antrenament și vor supraveghea»). A coach is a person holding «Antrenor» (`training.coach`)
 * beside their role; a member joins a plan themselves and writes what they did.
 *
 * Four tables: the plans, their workouts (and the coaches' library: a workout with no plan), who is in a plan, and what
 * each member wrote about a workout. What a member writes can be about their health, so it is read by them and by their
 * plan's coach alone, and it goes with the account (`ON DELETE CASCADE`).
 */
export const trainingPlans = pgTable(
  "training_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Who leads it and alone changes it; null once they coach no more (`releasePlansOf`) — any coach may then take it over, and reads nobody in it before they join again. */
    coachStaffUserId: uuid("coach_staff_user_id").references(() => staffUsers.id, { onDelete: "set null" }),
    titleRo: text("title_ro").notNull(),
    titleEn: text("title_en").notNull(),
    /** Who it is for and what it leads to; both languages or neither. */
    descriptionRo: text("description_ro"),
    descriptionEn: text("description_en"),
    /** Always a Monday: a workout's `day` counts from it. */
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    weeks: integer("weeks").notNull(),
    /** The race it leads to (§1199): its coach's own, or one whoever wrote it shows to the zone. Null for none, and once that race is deleted. */
    raceId: uuid("race_id").references(() => memberRaces.id, { onDelete: "set null" }),
    /** In every member's list from here; null: only whoever has its link finds it (§1182). Every coach reads it either way (§1179). */
    publishedAt: timestamp("published_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("training_plans_titles_present", sql`length(btrim(${t.titleRo})) > 0 AND length(btrim(${t.titleEn})) > 0`),
    check("training_plans_description_both", sql`(${t.descriptionRo} IS NULL) = (${t.descriptionEn} IS NULL)`),
    check("training_plans_starts_monday", sql`extract(isodow from ${t.startsOn}) = 1`),
    check("training_plans_weeks_range", sql`${t.weeks} BETWEEN 1 AND 30`),
    index("training_plans_coach_idx").on(t.coachStaffUserId),
  ],
);

export type TrainingPlan = typeof trainingPlans.$inferSelect;

export const trainingWorkouts = pgTable(
  "training_workouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Null: a workout of the coaches' library, on no day. */
    planId: uuid("plan_id").references(() => trainingPlans.id, { onDelete: "cascade" }),
    /** The day of the plan, 0 its first Monday; null in the library alone. */
    day: integer("day"),
    /** A club run whose card in the members' zone shows this workout too; null for none, and once the run is gone. */
    eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
    kind: text("kind", { enum: ["easy", "intervals", "tempo", "long", "race", "strength", "yoga", "other", "rest"] }).notNull(),
    titleRo: text("title_ro").notNull(),
    titleEn: text("title_en").notNull(),
    noteRo: text("note_ro"),
    noteEn: text("note_en"),
    /** The steps (`training/domain/workout.ts`), checked there at every save and at every read. */
    steps: jsonb("steps").notNull().default([]),
    /** What the coach says it comes to, in metres and seconds; null: reckoned from the steps. */
    plannedMetres: integer("planned_metres"),
    plannedSeconds: integer("planned_seconds"),
    createdByStaffUserId: uuid("created_by_staff_user_id").references(() => staffUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("training_workouts_kind_known", sql`${t.kind} IN ('easy', 'intervals', 'tempo', 'long', 'race', 'strength', 'yoga', 'other', 'rest')`),
    check("training_workouts_day_with_plan", sql`(${t.planId} IS NULL) = (${t.day} IS NULL)`),
    check("training_workouts_day_range", sql`${t.day} IS NULL OR ${t.day} BETWEEN 0 AND 209`),
    check("training_workouts_titles_present", sql`length(btrim(${t.titleRo})) > 0 AND length(btrim(${t.titleEn})) > 0`),
    check("training_workouts_note_both", sql`(${t.noteRo} IS NULL) = (${t.noteEn} IS NULL)`),
    check("training_workouts_steps_list", sql`jsonb_typeof(${t.steps}) = 'array'`),
    check("training_workouts_planned_positive", sql`(${t.plannedMetres} IS NULL OR ${t.plannedMetres} > 0) AND (${t.plannedSeconds} IS NULL OR ${t.plannedSeconds} > 0)`),
    index("training_workouts_plan_day_idx").on(t.planId, t.day),
    index("training_workouts_event_idx").on(t.eventId).where(sql`${t.eventId} IS NOT NULL`),
  ],
);

export type TrainingWorkout = typeof trainingWorkouts.$inferSelect;

export const trainingEnrolments = pgTable(
  "training_enrolments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => trainingPlans.id, { onDelete: "cascade" }),
    staffUserId: uuid("staff_user_id")
      .notNull()
      .references(() => staffUsers.id, { onDelete: "cascade" }),
    /** The tick «antrenorul vede ce scriu» — no enrolment without it — and the notice the person had in front of them. */
    consentedAt: timestamp("consented_at", { withTimezone: true }).notNull(),
    /** The second tick, theirs to give and take back (§1195): the coach also sees the workouts they put in by themselves, on the plan's days. Null is not given. */
    ownSeenAt: timestamp("own_seen_at", { withTimezone: true }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull(),
    /** Out of the plan: from here the coach reads nothing the member wrote. */
    leftAt: timestamp("left_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("training_enrolments_one_active").on(t.planId, t.staffUserId).where(sql`${t.leftAt} IS NULL`),
    index("training_enrolments_person_idx").on(t.staffUserId),
  ],
);

export type TrainingEnrolment = typeof trainingEnrolments.$inferSelect;

export const trainingLogs = pgTable(
  "training_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => trainingWorkouts.id, { onDelete: "cascade" }),
    staffUserId: uuid("staff_user_id")
      .notNull()
      .references(() => staffUsers.id, { onDelete: "cascade" }),
    outcome: text("outcome", { enum: ["done", "partly", "skipped"] }).notNull(),
    metres: integer("metres"),
    /** How it felt, 1 (very easy) to 5 (very hard). */
    effort: integer("effort"),
    /** One line for the coach; can be about health. */
    note: text("note"),
    /** The coach's one line back. */
    reply: text("reply"),
    repliedByStaffUserId: uuid("replied_by_staff_user_id").references(() => staffUsers.id, { onDelete: "set null" }),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("training_logs_one_per_person").on(t.workoutId, t.staffUserId),
    check("training_logs_outcome_known", sql`${t.outcome} IN ('done', 'partly', 'skipped')`),
    check("training_logs_metres_range", sql`${t.metres} IS NULL OR ${t.metres} BETWEEN 0 AND 300000`),
    check("training_logs_effort_range", sql`${t.effort} IS NULL OR ${t.effort} BETWEEN 1 AND 5`),
    index("training_logs_person_idx").on(t.staffUserId),
  ],
);

export type TrainingLog = typeof trainingLogs.$inferSelect;
