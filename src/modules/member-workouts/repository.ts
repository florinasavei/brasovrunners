import { and, asc, between, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { type MemberWorkout, memberWorkouts } from "@/db/schema/member-workouts";
import { trainingLogs, trainingPlans, trainingWorkouts } from "@/db/schema/training";
import type { Database } from "@/db/types";
import type { Run } from "./domain/record";

/**
 * A member's own workouts, read (§1171): every query names whose they are, and the caller passes the account that is signed in —
 * there is no list of anybody else's, for a coach or for the team.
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
  return [...own, ...inPlans].map(({ day, metres, kind }) => ({ day, metres: metres ?? 0, aside: kind === "strength" }));
}
