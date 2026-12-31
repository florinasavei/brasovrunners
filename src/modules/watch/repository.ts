import { and, asc, between, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { memberConnections } from "@/db/schema/member-connections";
import { type MemberWatchRun, memberWatchRuns, memberWatchWorkouts } from "@/db/schema/member-watch";
import { memberWorkouts } from "@/db/schema/member-workouts";
import { staffUsers } from "@/db/schema/staff-users";
import { trainingEnrolments, trainingLogs, trainingPlans, trainingWorkouts } from "@/db/schema/training";
import type { Database } from "@/db/types";
import { catalogueOf } from "@/i18n/catalogue";
import { readWorkoutSteps } from "@/modules/training/domain/workout-schema";
import { addDays } from "@/modules/training/domain/week";
import { type DueWorkout, WATCH_DAYS, type WorkoutThere } from "./domain/differences";
import { signed } from "./signed";

/** The watch link's reads (§1175): every one names whose they are, and there is none for a coach or for the team. */
type Db<T extends Record<string, unknown>> = Database<T>;

export const watchLinkOf = (personId: string) => and(eq(memberConnections.staffUserId, personId), eq(memberConnections.provider, "garmin"));

/** What a watch leads somebody through: a run. Strength is not one, a rest is nothing, and a race is run by its own plan. */
const RUNNING = ["easy", "intervals", "tempo", "long"] as const;

/**
 * Each of these people's running workouts from today on, as far as the watch is told: their own, and those of the plans they are in now —
 * a plan hidden since too, for they still see it. In the language they chose. Their own line («Un rând pentru tine») is not read here: it
 * can be about their health, and goes nowhere.
 */
export async function listDueWorkouts<T extends Record<string, unknown>>(db: Db<T>, personIds: readonly string[], today: string): Promise<Map<string, DueWorkout[]>> {
  if (personIds.length === 0) return new Map();
  const until = addDays(today, WATCH_DAYS - 1);
  const planDay = sql<string>`(${trainingPlans.startsOn} + ${trainingWorkouts.day})::text`;
  const [own, inPlans] = await Promise.all([
    db
      .select({ workout: memberWorkouts, locale: staffUsers.preferredLocale })
      .from(memberWorkouts)
      .innerJoin(staffUsers, eq(staffUsers.id, memberWorkouts.staffUserId))
      .where(and(inArray(memberWorkouts.staffUserId, [...personIds]), between(memberWorkouts.day, today, until), inArray(memberWorkouts.kind, [...RUNNING])))
      .orderBy(asc(memberWorkouts.day), asc(memberWorkouts.id)),
    db
      .select({ personId: trainingEnrolments.staffUserId, workout: trainingWorkouts, day: planDay, locale: staffUsers.preferredLocale, outcome: trainingLogs.outcome })
      .from(trainingEnrolments)
      .innerJoin(staffUsers, eq(staffUsers.id, trainingEnrolments.staffUserId))
      .innerJoin(trainingPlans, eq(trainingPlans.id, trainingEnrolments.planId))
      .innerJoin(trainingWorkouts, eq(trainingWorkouts.planId, trainingPlans.id))
      .leftJoin(trainingLogs, and(eq(trainingLogs.workoutId, trainingWorkouts.id), eq(trainingLogs.staffUserId, trainingEnrolments.staffUserId)))
      .where(and(inArray(trainingEnrolments.staffUserId, [...personIds]), isNull(trainingEnrolments.leftAt), between(planDay, today, until), inArray(trainingWorkouts.kind, [...RUNNING])))
      .orderBy(asc(planDay), asc(trainingWorkouts.id)),
  ]);
  const byPerson = new Map<string, DueWorkout[]>(personIds.map((id) => [id, []]));
  for (const { workout, locale } of own)
    byPerson.get(workout.staffUserId)?.push({
      source: `own:${workout.id}`,
      open: workout.outcome === null,
      workout: signed(
        { day: workout.day, title: workout.title ?? catalogueOf(locale).Training.kind[workout.kind], note: null, steps: readWorkoutSteps(workout.steps), metres: workout.plannedMetres, seconds: workout.plannedSeconds },
        "own",
        locale,
      ),
    });
  for (const { personId, workout, day, locale, outcome } of inPlans)
    byPerson.get(personId)?.push({
      source: `plan:${workout.id}`,
      open: outcome === null,
      workout: signed(
        {
          day,
          title: locale === "en" ? workout.titleEn : workout.titleRo,
          note: locale === "en" ? workout.noteEn : workout.noteRo,
          steps: readWorkoutSteps(workout.steps),
          metres: workout.plannedMetres,
          seconds: workout.plannedSeconds,
        },
        "plan",
        locale,
      ),
    });
  return byPerson;
}

/** What these links' watches were already given. */
export async function listWorkoutsThere<T extends Record<string, unknown>>(db: Db<T>, connectionIds: readonly string[]): Promise<Map<string, WorkoutThere[]>> {
  if (connectionIds.length === 0) return new Map();
  const rows = await db.select().from(memberWatchWorkouts).where(inArray(memberWatchWorkouts.connectionId, [...connectionIds]));
  return Map.groupBy(rows, (row) => row.connectionId);
}

export type WatchRunRow = Pick<MemberWatchRun, "id" | "day" | "name" | "metres" | "seconds" | "device">;

/** The runs this person's watch sent, from a day on, the newest first. */
export async function listWatchRuns<T extends Record<string, unknown>>(db: Db<T>, personId: string, since: string): Promise<WatchRunRow[]> {
  return db
    .select({ id: memberWatchRuns.id, day: memberWatchRuns.day, name: memberWatchRuns.name, metres: memberWatchRuns.metres, seconds: memberWatchRuns.seconds, device: memberWatchRuns.device })
    .from(memberWatchRuns)
    .innerJoin(memberConnections, eq(memberConnections.id, memberWatchRuns.connectionId))
    .where(and(watchLinkOf(personId), gte(memberWatchRuns.day, since)))
    .orderBy(desc(memberWatchRuns.day), asc(memberWatchRuns.receivedAt), asc(memberWatchRuns.id));
}
