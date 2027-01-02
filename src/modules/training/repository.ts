import { and, asc, count, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { staffUsers } from "@/db/schema/staff-users";
import { trainingEnrolments, type TrainingLog, trainingLogs, type TrainingPlan, trainingPlans, type TrainingWorkout, trainingWorkouts } from "@/db/schema/training";
import type { Database } from "@/db/types";

/**
 * The training plans' reads (§1162). Each says whose eyes it is for: a member lists the plans shown to all and their own; a
 * coach reads the words of the people in their own plan **now** — the join on an enrolment nobody has left is the rule, so
 * leaving a plan closes it to the coach in the same query.
 */
type Db<T extends Record<string, unknown>> = Database<T>;

export type PlanCard = TrainingPlan & { coachName: string | null; members: number };

/** Who leads the plan now, or null. */
export function coachOf(plan: PlanCard): { id: string; name: string } | null {
  return plan.coachStaffUserId !== null && plan.coachName !== null ? { id: plan.coachStaffUserId, name: plan.coachName } : null;
}

const activeMembers = sql<number>`(select count(*)::int from ${trainingEnrolments} where ${trainingEnrolments.planId} = ${trainingPlans.id} and ${trainingEnrolments.leftAt} is null)`;

const cardColumns = {
  id: trainingPlans.id,
  coachStaffUserId: trainingPlans.coachStaffUserId,
  titleRo: trainingPlans.titleRo,
  titleEn: trainingPlans.titleEn,
  descriptionRo: trainingPlans.descriptionRo,
  descriptionEn: trainingPlans.descriptionEn,
  startsOn: trainingPlans.startsOn,
  weeks: trainingPlans.weeks,
  raceId: trainingPlans.raceId,
  publishedAt: trainingPlans.publishedAt,
  version: trainingPlans.version,
  createdAt: trainingPlans.createdAt,
  updatedAt: trainingPlans.updatedAt,
  coachName: staffUsers.displayName,
  members: activeMembers,
} as const;

/** Whether this person is in the plan now; joined with `training_plans`. */
export const inPlanNow = (personId: string) => sql`exists (select 1 from ${trainingEnrolments} where ${trainingEnrolments.planId} = ${trainingPlans.id} and ${trainingEnrolments.staffUserId} = ${personId} and ${trainingEnrolments.leftAt} is null)`;

/**
 * What a member's «Antrenamente» lists, the newest start first: the plans shown to every member, to choose from, and — shown or not —
 * every plan that still holds something of theirs: one they are in, and one they left with words in it (`wrote`), which they
 * alone may read and delete (§1167).
 */
export async function listPlansForMember<T extends Record<string, unknown>>(db: Db<T>, personId: string): Promise<(PlanCard & { wrote: boolean })[]> {
  const wrote = sql<boolean>`exists (select 1 from ${trainingLogs} inner join ${trainingWorkouts} on ${trainingWorkouts.id} = ${trainingLogs.workoutId} where ${trainingWorkouts.planId} = ${trainingPlans.id} and ${trainingLogs.staffUserId} = ${personId})`;
  return db
    .select({ ...cardColumns, wrote })
    .from(trainingPlans)
    .leftJoin(staffUsers, eq(staffUsers.id, trainingPlans.coachStaffUserId))
    .where(or(isNotNull(trainingPlans.publishedAt), inPlanNow(personId), wrote))
    .orderBy(desc(trainingPlans.startsOn), asc(trainingPlans.titleRo));
}

/** A coach's own plans and the ones left without a coach, drafts included. */
export async function listPlansOfCoach<T extends Record<string, unknown>>(db: Db<T>, coachId: string): Promise<PlanCard[]> {
  return db
    .select(cardColumns)
    .from(trainingPlans)
    .leftJoin(staffUsers, eq(staffUsers.id, trainingPlans.coachStaffUserId))
    .where(or(eq(trainingPlans.coachStaffUserId, coachId), isNull(trainingPlans.coachStaffUserId)))
    .orderBy(desc(trainingPlans.startsOn), asc(trainingPlans.titleRo));
}

/**
 * Every other coach's plans, drafts included (§1179; the owner: «planurile de antrenament trebuie să poată fi văzute de orice antrenor»): to
 * read and to copy. Who is in one, and what they wrote, stays its own coach's to read (`listGroup`).
 */
export async function listPlansOfOtherCoaches<T extends Record<string, unknown>>(db: Db<T>, coachId: string): Promise<PlanCard[]> {
  return db
    .select(cardColumns)
    .from(trainingPlans)
    .innerJoin(staffUsers, eq(staffUsers.id, trainingPlans.coachStaffUserId))
    .where(ne(trainingPlans.coachStaffUserId, coachId))
    .orderBy(desc(trainingPlans.startsOn), asc(trainingPlans.titleRo));
}

export async function findPlan<T extends Record<string, unknown>>(db: Db<T>, planId: string): Promise<PlanCard | undefined> {
  const [plan] = await db.select(cardColumns).from(trainingPlans).leftJoin(staffUsers, eq(staffUsers.id, trainingPlans.coachStaffUserId)).where(eq(trainingPlans.id, planId));
  return plan;
}

export async function listWorkoutsOfPlan<T extends Record<string, unknown>>(db: Db<T>, planId: string): Promise<TrainingWorkout[]> {
  return db.select().from(trainingWorkouts).where(eq(trainingWorkouts.planId, planId)).orderBy(asc(trainingWorkouts.day), asc(trainingWorkouts.createdAt));
}

export async function findWorkout<T extends Record<string, unknown>>(db: Db<T>, workoutId: string): Promise<TrainingWorkout | undefined> {
  const [workout] = await db.select().from(trainingWorkouts).where(eq(trainingWorkouts.id, workoutId));
  return workout;
}

export type RunWorkout = { workout: TrainingWorkout; plan: Pick<TrainingPlan, "id" | "titleRo" | "titleEn"> | null };

/** The workouts the coaches put on these club runs, by run: from the library or a published plan — one only its link opens shows nothing of itself. */
export async function listWorkoutsOfRuns<T extends Record<string, unknown>>(db: Db<T>, eventIds: readonly string[]): Promise<Map<string, RunWorkout[]>> {
  if (eventIds.length === 0) return new Map();
  const rows = await db
    .select({ workout: trainingWorkouts, plan: { id: trainingPlans.id, titleRo: trainingPlans.titleRo, titleEn: trainingPlans.titleEn } })
    .from(trainingWorkouts)
    .leftJoin(trainingPlans, eq(trainingPlans.id, trainingWorkouts.planId))
    .where(and(inArray(trainingWorkouts.eventId, [...eventIds]), or(isNull(trainingWorkouts.planId), isNotNull(trainingPlans.publishedAt))))
    .orderBy(asc(trainingWorkouts.createdAt));
  const byRun = new Map<string, RunWorkout[]>();
  for (const row of rows) byRun.set(row.workout.eventId as string, [...(byRun.get(row.workout.eventId as string) ?? []), row]);
  return byRun;
}

/** «Biblioteca»: the workouts on no plan, shared by the coaches. */
export async function listLibrary<T extends Record<string, unknown>>(db: Db<T>): Promise<TrainingWorkout[]> {
  return db.select().from(trainingWorkouts).where(isNull(trainingWorkouts.planId)).orderBy(asc(trainingWorkouts.titleRo));
}

/** The plans this person is in now, by id, and whether its coach also sees what they put in by themselves (§1195). */
export async function activePlansOf<T extends Record<string, unknown>>(db: Db<T>, personId: string): Promise<Map<string, { ownSeen: boolean }>> {
  const rows = await db
    .select({ planId: trainingEnrolments.planId, ownSeenAt: trainingEnrolments.ownSeenAt })
    .from(trainingEnrolments)
    .where(and(eq(trainingEnrolments.staffUserId, personId), isNull(trainingEnrolments.leftAt)));
  return new Map(rows.map(({ planId, ownSeenAt }) => [planId, { ownSeen: ownSeenAt !== null }]));
}

/** What this person wrote about a plan's workouts, by workout: theirs to read whether they are still in it or not. */
export async function listOwnLogs<T extends Record<string, unknown>>(db: Db<T>, planId: string, personId: string): Promise<Map<string, TrainingLog>> {
  const rows = await db
    .select({ log: trainingLogs })
    .from(trainingLogs)
    .innerJoin(trainingWorkouts, eq(trainingWorkouts.id, trainingLogs.workoutId))
    .where(and(eq(trainingWorkouts.planId, planId), eq(trainingLogs.staffUserId, personId)));
  return new Map(rows.map(({ log }) => [log.workoutId, log]));
}

export type GroupMember = { id: string; name: string; joinedAt: Date; logs: Map<string, TrainingLog> };

/**
 * «Grupa»: who is in the plan now and what each wrote. The caller has asserted that the reader leads this plan — never one
 * without a coach, whoever may take it over (§1167); a person who left is in no row and none of their words are read.
 */
export async function listGroup<T extends Record<string, unknown>>(db: Db<T>, planId: string): Promise<GroupMember[]> {
  const people = await db
    .select({ id: staffUsers.id, name: staffUsers.displayName, joinedAt: trainingEnrolments.joinedAt })
    .from(trainingEnrolments)
    .innerJoin(staffUsers, eq(staffUsers.id, trainingEnrolments.staffUserId))
    .where(and(eq(trainingEnrolments.planId, planId), isNull(trainingEnrolments.leftAt)))
    .orderBy(asc(staffUsers.displayName));
  if (people.length === 0) return [];
  const rows = await db
    .select({ log: trainingLogs })
    .from(trainingLogs)
    .innerJoin(trainingWorkouts, eq(trainingWorkouts.id, trainingLogs.workoutId))
    .where(
      and(
        eq(trainingWorkouts.planId, planId),
        inArray(
          trainingLogs.staffUserId,
          people.map((person) => person.id),
        ),
      ),
    );
  return people.map((person) => ({ ...person, logs: new Map(rows.filter(({ log }) => log.staffUserId === person.id).map(({ log }) => [log.workoutId, log])) }));
}

export type CoachedPlan = Pick<TrainingPlan, "id" | "titleRo" | "titleEn" | "startsOn" | "weeks"> & { workouts: TrainingWorkout[]; logs: Map<string, TrainingLog> };
export type Coached = { id: string; name: string; plans: CoachedPlan[] };

/**
 * «Pe cine antrenezi» (§1194): everybody in a plan this coach leads **now**, by name, with what those plans hold from `from` to `to` and what
 * they wrote of it. A plan over before `from` is left out; one still to start is there, with no workout on these days. The coach is part of
 * the query, so no caller can ask for somebody else's people; whoever left a plan is in no row (§1162).
 */
export async function listCoached<T extends Record<string, unknown>>(db: Db<T>, coachId: string, { from, to }: { from: string; to: string }): Promise<Coached[]> {
  const rows = await db
    .select({
      id: staffUsers.id,
      name: staffUsers.displayName,
      plan: { id: trainingPlans.id, titleRo: trainingPlans.titleRo, titleEn: trainingPlans.titleEn, startsOn: trainingPlans.startsOn, weeks: trainingPlans.weeks },
    })
    .from(trainingEnrolments)
    .innerJoin(trainingPlans, eq(trainingPlans.id, trainingEnrolments.planId))
    .innerJoin(staffUsers, eq(staffUsers.id, trainingEnrolments.staffUserId))
    .where(and(eq(trainingPlans.coachStaffUserId, coachId), isNull(trainingEnrolments.leftAt), sql`${trainingPlans.startsOn} + ${trainingPlans.weeks} * 7 > ${from}::date`))
    .orderBy(asc(staffUsers.displayName), asc(trainingPlans.startsOn), asc(trainingPlans.titleRo));
  if (rows.length === 0) return [];
  const workouts = await db
    .select({ workout: trainingWorkouts })
    .from(trainingWorkouts)
    .innerJoin(trainingPlans, eq(trainingPlans.id, trainingWorkouts.planId))
    .where(and(inArray(trainingPlans.id, [...new Set(rows.map(({ plan }) => plan.id))]), sql`${trainingPlans.startsOn} + ${trainingWorkouts.day} between ${from}::date and ${to}::date`))
    .orderBy(asc(trainingWorkouts.day), asc(trainingWorkouts.createdAt));
  const logs =
    workouts.length === 0
      ? []
      : await db
          .select()
          .from(trainingLogs)
          .where(
            and(
              inArray(
                trainingLogs.workoutId,
                workouts.map(({ workout }) => workout.id),
              ),
              inArray(trainingLogs.staffUserId, [...new Set(rows.map(({ id }) => id))]),
            ),
          );
  const people = new Map<string, Coached>();
  for (const { id, name, plan } of rows) {
    const ofPlan = workouts.filter(({ workout }) => workout.planId === plan.id).map(({ workout }) => workout);
    const theirs = new Map(logs.filter((log) => log.staffUserId === id && ofPlan.some((workout) => workout.id === log.workoutId)).map((log) => [log.workoutId, log]));
    const person = people.get(id) ?? { id, name, plans: [] };
    person.plans.push({ ...plan, workouts: ofPlan, logs: theirs });
    people.set(id, person);
  }
  return [...people.values()];
}

export async function countActiveMembers<T extends Record<string, unknown>>(db: Db<T>, planId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(trainingEnrolments).where(and(eq(trainingEnrolments.planId, planId), isNull(trainingEnrolments.leftAt)));
  return row?.n ?? 0;
}
