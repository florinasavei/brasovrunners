import { and, asc, between, eq, exists, gte, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { type MemberWorkout, memberWorkouts } from "@/db/schema/member-workouts";
import { trainingEnrolments, trainingLogs, trainingPlans, trainingWorkouts } from "@/db/schema/training";
import type { Database } from "@/db/types";
import { isRunKind } from "@/modules/training/fields";
import type { Run } from "./domain/record";

/**
 * A member's own workouts, read (§1171): every query names whose they are, and the caller passes the account that is signed in — but
 * `listSeenByCoach`, whose people said so themselves. There is no list of anybody else's, for a coach or for the team.
 */
type Db<T extends Record<string, unknown>> = Database<T>;

export async function listOwnWorkouts<T extends Record<string, unknown>>(db: Db<T>, personId: string, from: string, to: string): Promise<MemberWorkout[]> {
  return db
    .select()
    .from(memberWorkouts)
    .where(and(eq(memberWorkouts.staffUserId, personId), between(memberWorkouts.day, from, to)))
    .orderBy(asc(memberWorkouts.day), asc(memberWorkouts.createdAt), asc(memberWorkouts.id));
}

export async function findOwnWorkout<T extends Record<string, unknown>>(db: Db<T>, personId: string, workoutId: string): Promise<MemberWorkout | undefined> {
  const [workout] = await db
    .select()
    .from(memberWorkouts)
    .where(and(eq(memberWorkouts.id, workoutId), eq(memberWorkouts.staffUserId, personId)));
  return workout;
}

const seen = { id: memberWorkouts.id, personId: memberWorkouts.staffUserId, day: memberWorkouts.day, kind: memberWorkouts.kind, title: memberWorkouts.title, plannedMetres: memberWorkouts.plannedMetres, plannedSeconds: memberWorkouts.plannedSeconds, outcome: memberWorkouts.outcome, metres: memberWorkouts.metres, seconds: memberWorkouts.seconds } as const;
export type SeenWorkout = Pick<MemberWorkout, Exclude<keyof typeof seen, "personId">> & { personId: string };

/**
 * What the people this coach leads **now** put in by themselves between two days (§1195): of whoever ticked it at one of the coach's plans. The
 * coach, the plan and the tick are all in the query, so that clearing the tick, or leaving, closes it at once and no caller can ask for anybody
 * else's. Never the line they wrote for themselves, how it felt, a link, or anything a watch or Strava told.
 */
export async function listSeenByCoach<T extends Record<string, unknown>>(db: Db<T>, coachId: string, { from, to }: { from: string; to: string }): Promise<SeenWorkout[]> {
  const ticked = db
    .select({ one: sql`1` })
    .from(trainingEnrolments)
    .innerJoin(trainingPlans, eq(trainingPlans.id, trainingEnrolments.planId))
    .where(and(eq(trainingEnrolments.staffUserId, memberWorkouts.staffUserId), eq(trainingPlans.coachStaffUserId, coachId), isNull(trainingEnrolments.leftAt), isNotNull(trainingEnrolments.ownSeenAt)));
  return db
    .select(seen)
    .from(memberWorkouts)
    .where(and(between(memberWorkouts.day, from, to), exists(ticked)))
    .orderBy(asc(memberWorkouts.day), asc(memberWorkouts.createdAt), asc(memberWorkouts.id));
}

const RUN = ["done", "partly"] as const;

/** Everything this person trained from `since` on: their own workouts and what they wrote in their plans, the ones left since included. */
export async function listRuns<T extends Record<string, unknown>>(db: Db<T>, personId: string, since: string): Promise<Run[]> {
  const planDay = sql<string>`(${trainingPlans.startsOn} + ${trainingWorkouts.day})::text`;
  const [own, inPlans] = await Promise.all([
    db
      .select({ day: memberWorkouts.day, metres: memberWorkouts.metres, kind: memberWorkouts.kind })
      .from(memberWorkouts)
      .where(and(eq(memberWorkouts.staffUserId, personId), gte(memberWorkouts.day, since), inArray(memberWorkouts.outcome, [...RUN]), ne(memberWorkouts.kind, "rest"))),
    db
      .select({ day: planDay, metres: trainingLogs.metres, kind: trainingWorkouts.kind })
      .from(trainingLogs)
      .innerJoin(trainingWorkouts, eq(trainingWorkouts.id, trainingLogs.workoutId))
      .innerJoin(trainingPlans, eq(trainingPlans.id, trainingWorkouts.planId))
      .where(and(eq(trainingLogs.staffUserId, personId), gte(planDay, since), inArray(trainingLogs.outcome, [...RUN]))),
  ]);
  return [...own, ...inPlans].map(({ day, metres, kind }) => ({ day, metres: isRunKind(kind) ? (metres ?? 0) : 0, aside: !isRunKind(kind) }));
}
