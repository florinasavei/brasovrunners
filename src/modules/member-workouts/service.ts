import { and, count, eq } from "drizzle-orm";
import type { z } from "zod";
import { memberConnections } from "@/db/schema/member-connections";
import { memberWatchRuns } from "@/db/schema/member-watch";
import { memberWorkouts } from "@/db/schema/member-workouts";
import { staffUsers, type StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { canOpenMembersZone, type StaffActor } from "@/modules/staff-identity/domain/roles";
import { WORKOUT_TITLE_MAX } from "@/modules/training/fields";
import { watchLinkOf } from "@/modules/watch/repository";
import { DomainError } from "@/shared/errors/domain-error";
import { isUuid } from "@/shared/ids";
import { OWN_WORKOUTS_MAX, ownLogFieldsSchema, ownWorkoutFieldsSchema } from "./fields";

/**
 * A member's own workouts, written (§1171): by that account alone — every write names the owner in its condition, so somebody
 * else's is «not found», never «not yours». Kept only while the privacy notice in force describes them (BR-REQ-053-01). No
 * audit row: the row is the person's own note about themselves.
 */
type Actor = Pick<StaffUser, "id"> & StaffActor;
type Db<T extends Record<string, unknown>> = Database<T>;
/** `linkDescribed`: whether the notice in force describes the link to Strava (§1176); until it does, the link is left as it was. */
type Options = { noticeDescribes: boolean; linkDescribed?: boolean; now: Date };

function parseOrThrow<Out>(schema: z.ZodType<Out>, value: unknown): Out {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const paths = parsed.error.issues.map((issue) => String(issue.path[0] ?? ""));
  throw new DomainError("VALIDATION_ERROR", parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "), [...new Set(paths.filter(Boolean))]);
}

function assertMember(actor: Actor, noticeDescribes: boolean): void {
  if (!canOpenMembersZone(actor)) throw new DomainError("FORBIDDEN", "only the members' zone keeps workouts");
  if (!noticeDescribes) throw new DomainError("FORBIDDEN", "the privacy notice in force does not describe the members' own workouts");
}

/** How it went, as the row keeps it: nothing was run of a workout skipped. */
function wentAs({ outcome, km, time, effort, note, stravaLink }: z.output<typeof ownLogFieldsSchema>, linkDescribed: boolean) {
  const ran = outcome !== "skipped";
  return { outcome, metres: ran ? km : null, seconds: ran ? time : null, effort: ran ? effort : null, note, ...(!ran ? { stravaLink: null } : linkDescribed ? { stravaLink } : {}) };
}

/** The form's one pair of boxes says what is planned while the workout is ahead, and what was run once it is over: then the plan stays as it was written. */
function valuesOf(input: unknown, linkDescribed: boolean) {
  const { state, day, kind, surface, title, steps, ...facts } = parseOrThrow(ownWorkoutFieldsSchema, input);
  const what = { day, kind, surface: kind === "strength" || kind === "rest" ? null : surface, title, steps };
  return state === "ahead"
    ? { ...what, plannedMetres: facts.km, plannedSeconds: facts.time, outcome: null, metres: null, seconds: null, effort: null, note: facts.note, stravaLink: null }
    : { ...what, ...wentAs({ ...facts, outcome: state }, linkDescribed) };
}

export async function addOwnWorkout<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, input: unknown, { noticeDescribes, linkDescribed = false, now }: Options): Promise<{ id: string; day: string }> {
  assertMember(actor, noticeDescribes);
  const values = valuesOf(input, linkDescribed);
  return db.transaction(async (tx) => {
    // The account's row, locked: two presses at once count the same workouts and neither passes the bound.
    await tx.select({ id: staffUsers.id }).from(staffUsers).where(eq(staffUsers.id, actor.id)).for("update");
    const [{ total }] = await tx.select({ total: count() }).from(memberWorkouts).where(eq(memberWorkouts.staffUserId, actor.id));
    if (total >= OWN_WORKOUTS_MAX) throw new DomainError("CONFLICT", "too many workouts on one account");
    const [workout] = await tx
      .insert(memberWorkouts)
      .values({ ...values, staffUserId: actor.id, createdAt: now, updatedAt: now })
      .returning({ id: memberWorkouts.id, day: memberWorkouts.day });
    return workout;
  });
}

const own = (actor: Actor, workoutId: string) => and(eq(memberWorkouts.id, workoutId), eq(memberWorkouts.staffUserId, actor.id));

async function write<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, workoutId: string, values: Partial<typeof memberWorkouts.$inferInsert>, now: Date): Promise<{ id: string; day: string }> {
  const [workout] = isUuid(workoutId)
    ? await db
        .update(memberWorkouts)
        .set({ ...values, updatedAt: now })
        .where(own(actor, workoutId))
        .returning({ id: memberWorkouts.id, day: memberWorkouts.day })
    : [];
  if (!workout) throw new DomainError("NOT_FOUND", "no such workout");
  return workout;
}

export async function saveOwnWorkout<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, workoutId: string, input: unknown, { noticeDescribes, linkDescribed = false, now }: Options): Promise<{ id: string; day: string }> {
  assertMember(actor, noticeDescribes);
  return write(db, actor, workoutId, valuesOf(input, linkDescribed), now);
}

/** «Cum a fost?»: what was planned stays beside what was run. */
export async function logOwnWorkout<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, workoutId: string, input: unknown, { noticeDescribes, linkDescribed = false, now }: Options): Promise<{ id: string; day: string }> {
  assertMember(actor, noticeDescribes);
  return write(db, actor, workoutId, wentAs(parseOrThrow(ownLogFieldsSchema, input), linkDescribed), now);
}

/**
 * A comment on a run only their watch knows (§1189; the owner: «trebuie să am ceva gen comentariu la activitate»): kept as a workout of theirs,
 * done that day under the run's own name, and the run then stands for it. What the watch measured is not copied (§1177).
 */
export async function logWatchRun<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, runId: string, input: Readonly<Record<string, unknown>>, options: Options): Promise<{ id: string; day: string }> {
  const [run] = isUuid(runId)
    ? await db
        .select({ day: memberWatchRuns.day, name: memberWatchRuns.name })
        .from(memberWatchRuns)
        .innerJoin(memberConnections, eq(memberConnections.id, memberWatchRuns.connectionId))
        .where(and(eq(memberWatchRuns.id, runId), watchLinkOf(actor.id)))
    : [];
  if (!run) throw new DomainError("NOT_FOUND", "no such run");
  const { outcome, ...facts } = input;
  return addOwnWorkout(db, actor, { ...facts, state: outcome, day: run.day, kind: "easy", title: (run.name ?? "").slice(0, WORKOUT_TITLE_MAX) }, options);
}

/** Always allowed, whatever the notice in force says: a person may take out what they wrote. */
export async function deleteOwnWorkout<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, workoutId: string): Promise<{ day: string }> {
  const [gone] = isUuid(workoutId) ? await db.delete(memberWorkouts).where(own(actor, workoutId)).returning({ day: memberWorkouts.day }) : [];
  if (!gone) throw new DomainError("NOT_FOUND", "no such workout");
  return gone;
}
