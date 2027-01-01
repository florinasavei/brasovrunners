import { sql } from "drizzle-orm";
import { check, date, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { memberConnections } from "./member-connections";

/**
 * What a member's linked watch and the site give each other (§1175; the owner, 2026-12-30: «să-mi fac tracking», «să pot lega contul de
 * garmin connect să pot pune direct antrenamentele acolo»): the runs that came from it, and the workouts that went to its calendar. Both
 * hang on the link itself and not on the person, so unlinking — or deleting the account — takes them along: a promise the data keeps,
 * not a step somebody may forget. No coach, no other member and no colleague has a query that reads either.
 */
export const memberWatchRuns = pgTable(
  "member_watch_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => memberConnections.id, { onDelete: "cascade" }),
    /** The watch maker's own name for the run: sent again, it is written over and never twice. */
    providerRef: text("provider_ref").notNull(),
    /** By the runner's own clock. */
    day: date("day", { mode: "string" }).notNull(),
    name: text("name"),
    metres: integer("metres"),
    seconds: integer("seconds"),
    /** The watch, as its maker writes it: said beside every run of its. */
    device: text("device"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("member_watch_runs_once").on(t.connectionId, t.providerRef),
    check("member_watch_runs_measured_positive", sql`(${t.metres} IS NULL OR ${t.metres} > 0) AND (${t.seconds} IS NULL OR ${t.seconds} > 0)`),
    index("member_watch_runs_day_idx").on(t.connectionId, t.day),
  ],
);

export type MemberWatchRun = typeof memberWatchRuns.$inferSelect;

export const memberWatchWorkouts = pgTable(
  "member_watch_workouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => memberConnections.id, { onDelete: "cascade" }),
    /** Which of ours it is: `own:<id>`, `plan:<id>` or `race:<id>`. No reference on purpose: one deleted here is still to be taken back over there. */
    source: text("source").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    /** The maker's two names for it; both empty on one its person unticked, once nothing of it is over there (§1188). */
    workoutRef: text("workout_ref").notNull(),
    scheduleRef: text("schedule_ref").notNull(),
    /** A digest of what was sent: once ours reads otherwise, it is sent again. «off» (`KEPT_OUT`): its person unticked it, and it is not sent. */
    fingerprint: text("fingerprint").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("member_watch_workouts_once").on(t.connectionId, t.source)],
);

export type MemberWatchWorkout = typeof memberWatchWorkouts.$inferSelect;
