import { and, asc, between, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { events, eventTranslations } from "@/db/schema/events";
import { memberConnections } from "@/db/schema/member-connections";
import { memberRaces } from "@/db/schema/member-races";
import { type MemberWatchRun, memberWatchRuns, memberWatchWorkouts } from "@/db/schema/member-watch";
import { memberWorkouts } from "@/db/schema/member-workouts";
import { staffUsers } from "@/db/schema/staff-users";
import { trainingEnrolments, trainingLogs, trainingPlans, trainingWorkouts } from "@/db/schema/training";
import type { Database } from "@/db/types";
import { catalogueOf } from "@/i18n/catalogue";
import { raceStep } from "@/modules/member-races/domain/goal";
import { raceDay, raceFacts } from "@/modules/member-races/repository";
import { readWorkoutSteps } from "@/modules/training/domain/workout-schema";
import { addDays } from "@/modules/training/domain/week";
import { type DueWorkout, WATCH_DAYS, WATCH_KINDS, type WorkoutThere } from "./domain/differences";
import { signed } from "./signed";

/** The watch link's reads (§1175): every one names whose they are, and there is none for a coach or for the team. */
type Db<T extends Record<string, unknown>> = Database<T>;

export const watchLinkOf = (personId: string) => and(eq(memberConnections.staffUserId, personId), eq(memberConnections.provider, "garmin"));

/**
 * Each of these people's runs still to do from today on, as far as the watch is told — or `days` ahead: their own, those of the plans they
 * are in now — a plan hidden since too, for they still see it — and the races they wrote in «Curse» (§1188; the owner: «și să am cursele dorite
 * în calendar»). In the language they chose. Their own line («Un rând pentru tine») is not read here: it can be about their health, and goes
 * nowhere.
 */
export async function listDueWorkouts<T extends Record<string, unknown>>(db: Db<T>, personIds: readonly string[], today: string, days: number = WATCH_DAYS): Promise<Map<string, DueWorkout[]>> {
  if (personIds.length === 0) return new Map();
  const until = addDays(today, days - 1);
  const planDay = sql<string>`(${trainingPlans.startsOn} + ${trainingWorkouts.day})::text`;
  const [own, inPlans, races] = await Promise.all([
    db
      .select({ workout: memberWorkouts, locale: staffUsers.preferredLocale })
      .from(memberWorkouts)
      .innerJoin(staffUsers, eq(staffUsers.id, memberWorkouts.staffUserId))
      .where(and(inArray(memberWorkouts.staffUserId, [...personIds]), between(memberWorkouts.day, today, until), inArray(memberWorkouts.kind, [...WATCH_KINDS])))
      .orderBy(asc(memberWorkouts.day), asc(memberWorkouts.id)),
    db
      .select({ personId: trainingEnrolments.staffUserId, workout: trainingWorkouts, day: planDay, locale: staffUsers.preferredLocale, outcome: trainingLogs.outcome })
      .from(trainingEnrolments)
      .innerJoin(staffUsers, eq(staffUsers.id, trainingEnrolments.staffUserId))
      .innerJoin(trainingPlans, eq(trainingPlans.id, trainingEnrolments.planId))
      .innerJoin(trainingWorkouts, eq(trainingWorkouts.planId, trainingPlans.id))
      .leftJoin(trainingLogs, and(eq(trainingLogs.workoutId, trainingWorkouts.id), eq(trainingLogs.staffUserId, trainingEnrolments.staffUserId)))
      .where(and(inArray(trainingEnrolments.staffUserId, [...personIds]), isNull(trainingEnrolments.leftAt), between(planDay, today, until), inArray(trainingWorkouts.kind, [...WATCH_KINDS])))
      .orderBy(asc(planDay), asc(trainingWorkouts.id)),
    db
      .select({ personId: memberRaces.staffUserId, id: memberRaces.id, name: raceFacts.name, day: raceDay, metres: memberRaces.metres, goalSeconds: memberRaces.goalSeconds, resultSeconds: memberRaces.resultSeconds, cancelled: raceFacts.cancelled, locale: staffUsers.preferredLocale })
      .from(memberRaces)
      .innerJoin(staffUsers, eq(staffUsers.id, memberRaces.staffUserId))
      .leftJoin(events, eq(events.id, memberRaces.eventId))
      .leftJoin(eventTranslations, and(eq(eventTranslations.eventId, memberRaces.eventId), eq(eventTranslations.locale, staffUsers.preferredLocale)))
      .where(and(inArray(memberRaces.staffUserId, [...personIds]), between(raceDay, today, until)))
      .orderBy(asc(raceDay), asc(memberRaces.id)),
  ]);
  const byPerson = new Map<string, DueWorkout[]>(personIds.map((id) => [id, []]));
  for (const { workout, locale } of own) {
    const title = workout.title ?? catalogueOf(locale).Training.kind[workout.kind];
    byPerson.get(workout.staffUserId)?.push({
      source: `own:${workout.id}`,
      title,
      locale,
      open: workout.outcome === null,
      workout: signed({ day: workout.day, title, note: null, steps: readWorkoutSteps(workout.steps), metres: workout.plannedMetres, seconds: workout.plannedSeconds }, "own", locale),
    });
  }
  for (const { personId, workout, day, locale, outcome } of inPlans) {
    const title = locale === "en" ? workout.titleEn : workout.titleRo;
    byPerson.get(personId)?.push({
      source: `plan:${workout.id}`,
      title,
      locale,
      open: outcome === null,
      workout: signed(
        {
          day,
          title,
          note: locale === "en" ? workout.noteEn : workout.noteRo,
          steps: readWorkoutSteps(workout.steps),
          metres: workout.plannedMetres,
          seconds: workout.plannedSeconds,
        },
        "plan",
        locale,
      ),
    });
  }
  for (const { personId, id, name, day, metres, goalSeconds, resultSeconds, locale, cancelled } of races)
    if (!cancelled) byPerson.get(personId)?.push({ source: `race:${id}`, title: name, locale, open: resultSeconds === null, workout: signed({ day, title: name, note: null, steps: raceStep(goalSeconds, metres), metres, seconds: null }, "race", locale) });
  return byPerson;
}

/** What these links' watches were already given, and what their people keep out of them (`KEPT_OUT`). */
export async function listWorkoutsThere<T extends Record<string, unknown>>(db: Db<T>, connectionIds: readonly string[]): Promise<Map<string, WorkoutThere[]>> {
  if (connectionIds.length === 0) return new Map();
  const rows = await db.select().from(memberWatchWorkouts).where(inArray(memberWatchWorkouts.connectionId, [...connectionIds]));
  return Map.groupBy(rows, (row) => row.connectionId);
}

export type WatchRunRow = Pick<MemberWatchRun, "id" | "providerRef" | "day" | "name" | "metres" | "seconds" | "device" | "receivedAt">;

/** The runs this person's watch sent, from a day on, the newest first. */
export async function listWatchRuns<T extends Record<string, unknown>>(db: Db<T>, personId: string, since: string): Promise<WatchRunRow[]> {
  return db
    .select({ id: memberWatchRuns.id, providerRef: memberWatchRuns.providerRef, day: memberWatchRuns.day, name: memberWatchRuns.name, metres: memberWatchRuns.metres, seconds: memberWatchRuns.seconds, device: memberWatchRuns.device, receivedAt: memberWatchRuns.receivedAt })
    .from(memberWatchRuns)
    .innerJoin(memberConnections, eq(memberConnections.id, memberWatchRuns.connectionId))
    .where(and(watchLinkOf(personId), gte(memberWatchRuns.day, since)))
    .orderBy(desc(memberWatchRuns.day), asc(memberWatchRuns.receivedAt), asc(memberWatchRuns.id));
}
