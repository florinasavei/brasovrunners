import { and, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { events } from "@/db/schema/events";
import { memberRaces } from "@/db/schema/member-races";
import type { StaffUser } from "@/db/schema/staff-users";
import { trainingEnrolments, trainingLogs, type TrainingPlan, trainingPlans, type TrainingWorkout, trainingWorkouts } from "@/db/schema/training";
import type { Database, Transaction } from "@/db/types";
import { recordAuditEvent } from "@/modules/audit/repository";
import { mayReadRace } from "@/modules/member-races/repository";
import { canCoach, canOpenMembersZone, type StaffActor } from "@/modules/staff-identity/domain/roles";
import { findStaffUserById, lockStaffUserRole } from "@/modules/staff-identity/repository";
import { DomainError } from "@/shared/errors/domain-error";
import { isUuid } from "@/shared/ids";
import { toRepeat } from "./domain/week";
import { copyFieldsSchema, logFieldsSchema, planFieldsSchema, replyFieldsSchema, workoutFieldsSchema } from "./fields";
import { racesOfPlans } from "./plan-race";
import { countActiveMembers } from "./repository";

/**
 * The training plans' writes (§1162). Two kinds of people: a **coach** — whoever holds «Antrenor» (`canCoach`) — writes plans
 * and workouts, and answers what the people in their plan wrote; a **member** joins a plan, writes what they did, leaves.
 * Every verb asserts its right here, whatever the screen offered (BR-REQ-060-01): a coach changes their own plans alone,
 * and one whose coach is gone, which their first save takes over — the plan, never the people in it: each of them ticked that
 * one named coach may read them, so they join again under the new name (§1167). An audit row for what a coach changes — ids and
 * shapes, never a title or a word a member wrote. A member's own ticks leave none: they are the row itself.
 */
type Actor = Pick<StaffUser, "id"> & StaffActor;
type Db<T extends Record<string, unknown>> = Database<T>;

function parseOrThrow<Out>(schema: z.ZodType<Out>, value: unknown): Out {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const paths = parsed.error.issues.map((issue) => String(issue.path[0] ?? ""));
  throw new DomainError("VALIDATION_ERROR", parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "), [...new Set(paths.filter(Boolean))]);
}

function assertCoach(actor: Actor): void {
  if (!canCoach(actor)) throw new DomainError("FORBIDDEN", "only a coach writes training plans");
}

/**
 * The tick asked again inside the write, the person's own row held (§1167): the session answered before the press, and «Antrenor» may
 * have been taken back while it ran — the plan `releasePlansOf` just freed would go back to somebody who coaches no more. The
 * person's row first, then the plan: the order «Echipa» takes them in, so neither waits on the other.
 */
async function holdCoach<T extends Record<string, unknown>>(tx: Transaction<T>, actor: Actor): Promise<void> {
  assertCoach(actor);
  await lockStaffUserRole(tx, actor.id);
  const current = await findStaffUserById(tx, actor.id);
  if (!current || !canCoach(current)) throw new DomainError("FORBIDDEN", "«Antrenor» was taken back meanwhile");
}

/** The plan, if this coach may change it: their own, or one whose coach is gone. Locked for the write that follows. */
async function lockOwnPlan<T extends Record<string, unknown>>(tx: Transaction<T>, actor: Actor, planId: string): Promise<TrainingPlan> {
  await holdCoach(tx, actor);
  if (!isUuid(planId)) throw new DomainError("NOT_FOUND", "no such plan");
  const [plan] = await tx.select().from(trainingPlans).where(eq(trainingPlans.id, planId)).for("update");
  if (!plan) throw new DomainError("NOT_FOUND", "no such plan");
  if (plan.coachStaffUserId !== null && plan.coachStaffUserId !== actor.id) throw new DomainError("FORBIDDEN", "another coach leads this plan");
  return plan;
}

/** Taking over a plan left without a coach: whoever is in it agreed to be read by the one who is gone, so they are out until they agree to this one. */
async function askAgainUnder<T extends Record<string, unknown>>(tx: Transaction<T>, plan: TrainingPlan, actor: Actor, now: Date): Promise<void> {
  if (plan.coachStaffUserId === actor.id) return;
  await tx
    .update(trainingEnrolments)
    .set({ leftAt: now })
    .where(and(eq(trainingEnrolments.planId, plan.id), isNull(trainingEnrolments.leftAt)));
}

/**
 * The plans of somebody who coaches no more — «Antrenor» taken back, the role changed, the access withdrawn (§1167): hidden, so
 * nobody new agrees to a reader who is gone, and without a coach, so another one may take them over. Whoever is in them stays
 * in and still sees them; nobody reads what they write. Called in the transaction that ends the coaching.
 */
export async function releasePlansOf<T extends Record<string, unknown>>(tx: Transaction<T>, coachId: string, now: Date): Promise<void> {
  await tx.update(trainingPlans).set({ coachStaffUserId: null, publishedAt: null, updatedAt: now }).where(eq(trainingPlans.coachStaffUserId, coachId));
}

/** A race this coach may read — their own, or one shown to the zone —, or the one the plan already leads to (§1199). */
async function assertRace<T extends Record<string, unknown>>(tx: Transaction<T>, actor: Actor, raceId: string | null | undefined, had: string | null): Promise<void> {
  if (!raceId || raceId === had) return;
  const [race] = await tx.select({ id: memberRaces.id }).from(memberRaces).where(and(eq(memberRaces.id, raceId), mayReadRace(actor.id))).for("share");
  if (!race) throw new DomainError("VALIDATION_ERROR", "no such race for this coach to read", ["raceId"]);
}

export async function createPlan<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, input: unknown, now: Date): Promise<string> {
  assertCoach(actor);
  const fields = parseOrThrow(planFieldsSchema, input);
  return db.transaction(async (tx) => {
    await holdCoach(tx, actor);
    await assertRace(tx, actor, fields.raceId, null);
    const [plan] = await tx.insert(trainingPlans).values({ ...fields, coachStaffUserId: actor.id, createdAt: now, updatedAt: now }).returning({ id: trainingPlans.id });
    await recordAuditEvent(tx, { actorStaffUserId: actor.id, action: "training.plan.created", entityType: "training_plan", entityId: plan.id, metadata: { weeks: fields.weeks }, now });
    return plan.id;
  });
}

/** Fewer weeks than the workouts already written fill is refused: nothing a coach wrote disappears by a number. */
export async function savePlan<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, planId: string, expectedVersion: number, input: unknown, now: Date): Promise<void> {
  assertCoach(actor);
  const fields = parseOrThrow(planFieldsSchema, input);
  await db.transaction(async (tx) => {
    const plan = await lockOwnPlan(tx, actor, planId);
    if (plan.version !== expectedVersion) throw new DomainError("CONFLICT", "the plan was saved meanwhile");
    const [last] = await tx.select({ day: sql<number | null>`max(${trainingWorkouts.day})` }).from(trainingWorkouts).where(eq(trainingWorkouts.planId, plan.id));
    if (last?.day != null && last.day >= fields.weeks * 7) throw new DomainError("VALIDATION_ERROR", "a workout is on a week past the new end", ["weeks"]);
    await assertRace(tx, actor, fields.raceId, plan.raceId);
    await askAgainUnder(tx, plan, actor, now);
    await tx.update(trainingPlans).set({ ...fields, coachStaffUserId: actor.id, version: plan.version + 1, updatedAt: now }).where(eq(trainingPlans.id, plan.id));
    await recordAuditEvent(tx, { actorStaffUserId: actor.id, action: "training.plan.saved", entityType: "training_plan", entityId: plan.id, metadata: { weeks: fields.weeks }, now });
  });
}

/**
 * Who finds the plan (§1182): every member, in their list, or only whoever has its link — a team, one person. Nobody is written down as
 * chosen. A plan nobody leads becomes the coach's who presses, as with every other save.
 */
export async function setPlanPublished<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, planId: string, on: boolean, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const plan = await lockOwnPlan(tx, actor, planId);
    if ((plan.publishedAt !== null) === on && plan.coachStaffUserId === actor.id) return;
    await askAgainUnder(tx, plan, actor, now);
    await tx.update(trainingPlans).set({ publishedAt: on ? now : null, coachStaffUserId: actor.id, updatedAt: now }).where(eq(trainingPlans.id, plan.id));
    await recordAuditEvent(tx, { actorStaffUserId: actor.id, action: on ? "training.plan.published" : "training.plan.hidden", entityType: "training_plan", entityId: plan.id, metadata: {}, now });
  });
}

/** A plan with people in it, or with anything a member wrote — one who left included — is never deleted: their words would go with it. Off the members' list, only its link brings somebody new. */
export async function deletePlan<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, planId: string, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const plan = await lockOwnPlan(tx, actor, planId);
    const [written] = await tx
      .select({ id: trainingLogs.id })
      .from(trainingLogs)
      .innerJoin(trainingWorkouts, eq(trainingWorkouts.id, trainingLogs.workoutId))
      .where(eq(trainingWorkouts.planId, plan.id))
      .limit(1);
    if (written || (await countActiveMembers(tx, plan.id)) > 0) throw new DomainError("CONFLICT", "people are in this plan, or wrote in it");
    await tx.delete(trainingPlans).where(eq(trainingPlans.id, plan.id));
    await recordAuditEvent(tx, { actorStaffUserId: actor.id, action: "training.plan.deleted", entityType: "training_plan", entityId: plan.id, metadata: {}, now });
  });
}

/** «Copiază planul»: the same workouts for the next group, from another Monday, as a draft of this coach's. Any coach's plan may be copied, a draft too (§1179). Its race comes along where this coach may read it and the copy begins before it (§1199). */
export async function copyPlan<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, planId: string, startsOn: string, now: Date): Promise<string> {
  assertCoach(actor);
  const from = parseOrThrow(copyFieldsSchema, { startsOn });
  if (!isUuid(planId)) throw new DomainError("NOT_FOUND", "no such plan");
  return db.transaction(async (tx) => {
    await holdCoach(tx, actor);
    const [plan] = await tx.select().from(trainingPlans).where(eq(trainingPlans.id, planId));
    if (!plan) throw new DomainError("NOT_FOUND", "no such plan");
    const { titleRo, titleEn, descriptionRo, descriptionEn, weeks } = plan;
    const race = (await racesOfPlans(tx, [plan], actor.id, "ro")).get(plan.raceId);
    const raceId = race && race.raceOn >= from.startsOn ? race.id : null;
    const [copy] = await tx
      .insert(trainingPlans)
      .values({ titleRo, titleEn, descriptionRo, descriptionEn, weeks, raceId, ...from, coachStaffUserId: actor.id, createdAt: now, updatedAt: now })
      .returning({ id: trainingPlans.id });
    const workouts = await tx.select().from(trainingWorkouts).where(eq(trainingWorkouts.planId, plan.id));
    if (workouts.length > 0) await tx.insert(trainingWorkouts).values(workouts.map((workout) => copyOf(workout, { planId: copy.id, day: workout.day }, actor, now)));
    await recordAuditEvent(tx, { actorStaffUserId: actor.id, action: "training.plan.copied", entityType: "training_plan", entityId: copy.id, metadata: { from: plan.id, workouts: workouts.length }, now });
    return copy.id;
  });
}

/**
 * A week's workouts in the next one too (§1194), on the days still free there, for the coach to change where they now are: a plan is mostly the
 * week before with a little more. Nothing already written is touched, so a second press adds nothing. A workout of its own each: a log stays on the one it was written at.
 */
export async function repeatWeek<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, planId: string, week: number, now: Date): Promise<number> {
  return db.transaction(async (tx) => {
    const plan = await lockOwnPlan(tx, actor, planId);
    if (!Number.isInteger(week) || week < 0 || week + 1 >= plan.weeks) throw new DomainError("VALIDATION_ERROR", "no week after this one", ["week"]);
    const fresh = toRepeat(await tx.select().from(trainingWorkouts).where(eq(trainingWorkouts.planId, plan.id)), week);
    if (fresh.length > 0) await tx.insert(trainingWorkouts).values(fresh.map((workout) => copyOf(workout, { planId: plan.id, day: workout.day + 7 }, actor, now)));
    return fresh.length;
  });
}

function copyOf(workout: TrainingWorkout, place: { planId: string | null; day: number | null }, actor: Actor, now: Date): typeof trainingWorkouts.$inferInsert {
  const { kind, titleRo, titleEn, noteRo, noteEn, steps, plannedMetres, plannedSeconds } = workout;
  return { kind, titleRo, titleEn, noteRo, noteEn, steps, plannedMetres, plannedSeconds, ...place, createdByStaffUserId: actor.id, createdAt: now, updatedAt: now };
}

/** Where a workout goes: a day of a plan of this coach's, or the library. */
export type WorkoutPlace = { planId: string; day: number } | "library";

async function assertPlace<T extends Record<string, unknown>>(tx: Transaction<T>, actor: Actor, place: WorkoutPlace): Promise<{ planId: string | null; day: number | null }> {
  assertCoach(actor);
  if (place === "library") return { planId: null, day: null };
  const plan = await lockOwnPlan(tx, actor, place.planId);
  if (!Number.isInteger(place.day) || place.day < 0 || place.day >= plan.weeks * 7) throw new DomainError("VALIDATION_ERROR", "a day outside the plan", ["day"]);
  return { planId: plan.id, day: place.day };
}

/** A run of the site's, or the one the workout is already on: a draft event is never told through a workout. */
async function assertRun<T extends Record<string, unknown>>(tx: Transaction<T>, eventId: string | null, had: string | null): Promise<void> {
  if (eventId === null || eventId === had) return;
  const [run] = await tx.select({ id: events.id }).from(events).where(and(eq(events.id, eventId), eq(events.editorialStatus, "PUBLISHED"))).for("share");
  if (!run) throw new DomainError("VALIDATION_ERROR", "no such published run", ["eventId"]);
}

function workoutValues(fields: z.output<typeof workoutFieldsSchema>) {
  const { plannedKm, plannedMinutes, ...rest } = fields;
  return { ...rest, plannedMetres: plannedKm, plannedSeconds: plannedMinutes };
}

export async function createWorkout<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, place: WorkoutPlace, input: unknown, options: { alsoInLibrary?: boolean; now: Date }): Promise<string> {
  assertCoach(actor);
  const values = workoutValues(parseOrThrow(workoutFieldsSchema, input));
  const { now } = options;
  return db.transaction(async (tx) => {
    const at = await assertPlace(tx, actor, place);
    await assertRun(tx, values.eventId, null);
    const row = { ...values, createdByStaffUserId: actor.id, createdAt: now, updatedAt: now };
    const [workout] = await tx.insert(trainingWorkouts).values({ ...row, ...at }).returning({ id: trainingWorkouts.id });
    if (options.alsoInLibrary && at.planId !== null) await tx.insert(trainingWorkouts).values({ ...row, planId: null, day: null, eventId: null });
    return workout.id;
  });
}

/** The workout, if this coach may change it: on a plan they lead, or in the library, which every coach keeps. */
async function lockOwnWorkout<T extends Record<string, unknown>>(tx: Transaction<T>, actor: Actor, workoutId: string): Promise<TrainingWorkout> {
  assertCoach(actor);
  if (!isUuid(workoutId)) throw new DomainError("NOT_FOUND", "no such workout");
  const [found] = await tx.select({ planId: trainingWorkouts.planId }).from(trainingWorkouts).where(eq(trainingWorkouts.id, workoutId));
  if (!found) throw new DomainError("NOT_FOUND", "no such workout");
  // The plan first, then the workout: the order every writer takes.
  if (found.planId !== null) await lockOwnPlan(tx, actor, found.planId);
  const [workout] = await tx.select().from(trainingWorkouts).where(eq(trainingWorkouts.id, workoutId)).for("update");
  if (!workout) throw new DomainError("NOT_FOUND", "no such workout");
  return workout;
}

/** A save keeps what the members wrote about the workout: it is the same row, on the day the form says. */
export async function saveWorkout<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, workoutId: string, day: number | null, input: unknown, options: { alsoInLibrary?: boolean; now: Date }): Promise<void> {
  assertCoach(actor);
  const values = workoutValues(parseOrThrow(workoutFieldsSchema, input));
  const { now } = options;
  await db.transaction(async (tx) => {
    const workout = await lockOwnWorkout(tx, actor, workoutId);
    const at = await assertPlace(tx, actor, workout.planId === null ? "library" : { planId: workout.planId, day: day ?? workout.day ?? 0 });
    await assertRun(tx, values.eventId, workout.eventId);
    await tx.update(trainingWorkouts).set({ ...values, ...at, updatedAt: now }).where(eq(trainingWorkouts.id, workout.id));
    if (options.alsoInLibrary && at.planId !== null) {
      await tx.insert(trainingWorkouts).values({ ...values, planId: null, day: null, eventId: null, createdByStaffUserId: actor.id, createdAt: now, updatedAt: now });
    }
  });
}

/** Refused while somebody in the plan wrote about it: a coach's press never erases a member's words. */
export async function deleteWorkout<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, workoutId: string, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const workout = await lockOwnWorkout(tx, actor, workoutId);
    const [written] = await tx.select({ id: trainingLogs.id }).from(trainingLogs).where(eq(trainingLogs.workoutId, workout.id)).limit(1);
    if (written) throw new DomainError("CONFLICT", "members wrote about this workout");
    await tx.delete(trainingWorkouts).where(eq(trainingWorkouts.id, workout.id));
    // A plan with one workout less is a plan changed (§1199): the others say it by their own rows.
    if (workout.planId !== null) await tx.update(trainingPlans).set({ updatedAt: now }).where(eq(trainingPlans.id, workout.planId));
    await recordAuditEvent(tx, { actorStaffUserId: actor.id, action: "training.workout.deleted", entityType: "training_workout", entityId: workout.id, metadata: { planId: workout.planId }, now });
  });
}

/** The coach's one line back, to somebody in their own plan now — never in one without a coach (§1167); empty takes it away. */
export async function replyToLog<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, logId: string, input: unknown, now: Date): Promise<{ planId: string }> {
  assertCoach(actor);
  const { reply } = parseOrThrow(replyFieldsSchema, input);
  if (!isUuid(logId)) throw new DomainError("NOT_FOUND", "no such line");
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ planId: trainingWorkouts.planId, personId: trainingLogs.staffUserId })
      .from(trainingLogs)
      .innerJoin(trainingWorkouts, eq(trainingWorkouts.id, trainingLogs.workoutId))
      .where(eq(trainingLogs.id, logId));
    if (!found?.planId) throw new DomainError("NOT_FOUND", "no such line");
    const plan = await lockOwnPlan(tx, actor, found.planId);
    if (plan.coachStaffUserId !== actor.id) throw new DomainError("FORBIDDEN", "nobody leads this plan yet");
    if (!(await activeEnrolment(tx, plan.id, found.personId))) throw new DomainError("NOT_FOUND", "this person left the plan");
    await tx
      .update(trainingLogs)
      .set({ reply, repliedByStaffUserId: reply === null ? null : actor.id, repliedAt: reply === null ? null : now })
      .where(eq(trainingLogs.id, logId));
    return { planId: plan.id };
  });
}

// --- The member ------------------------------------------------------------------------------------------------------------

async function activeEnrolment<T extends Record<string, unknown>>(db: Db<T> | Transaction<T>, planId: string, personId: string) {
  const [row] = await db
    .select()
    .from(trainingEnrolments)
    .where(and(eq(trainingEnrolments.planId, planId), eq(trainingEnrolments.staffUserId, personId), isNull(trainingEnrolments.leftAt)));
  return row;
}

function assertMember(actor: Actor): void {
  if (!canOpenMembersZone(actor)) throw new DomainError("FORBIDDEN", "only the club's accounts join a plan");
}

/**
 * «Vreau planul ăsta»: only with the tick that says what the coach will read, and only while the privacy notice in force
 * describes it (BR-REQ-053-01) — the caller reads that and passes it in. The tick names one coach (`coachId`, from the form it
 * was drawn in): on a page left open while the plan changed hands it agrees to nobody (§1167). A plan in nobody's list is joined the
 * same way: whoever names it has its link, its id being one nobody guesses (§1182). Pressed twice, it is one enrolment.
 */
export async function joinPlan<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, planId: string, input: { consented: boolean; coachId: string; noticeDescribes: boolean; /** The second tick (`setOwnSeen`), given at the door. */ ownSeen?: boolean }, now: Date): Promise<void> {
  assertMember(actor);
  if (!input.noticeDescribes) throw new DomainError("FORBIDDEN", "the privacy notice in force does not describe the training plans");
  if (!input.consented) throw new DomainError("VALIDATION_ERROR", "the tick about what the coach reads is required", ["consent"]);
  if (!isUuid(planId)) throw new DomainError("NOT_FOUND", "no such plan");
  await db.transaction(async (tx) => {
    const [plan] = await tx.select().from(trainingPlans).where(eq(trainingPlans.id, planId)).for("share");
    if (!plan) throw new DomainError("NOT_FOUND", "no such plan");
    if (plan.coachStaffUserId === null || plan.coachStaffUserId !== input.coachId) throw new DomainError("VALIDATION_ERROR", "the tick named another coach", ["consent"]);
    await tx
      .insert(trainingEnrolments)
      .values({ planId: plan.id, staffUserId: actor.id, consentedAt: now, ownSeenAt: input.ownSeen ? now : null, joinedAt: now })
      .onConflictDoNothing({ target: [trainingEnrolments.planId, trainingEnrolments.staffUserId], where: isNull(trainingEnrolments.leftAt) });
  });
}

/**
 * «Antrenorul vede și ce îmi pun singur» (§1195; the owner: «ca să le vadă antrenorul meu»), ticked or cleared by whoever is in the plan. Cleared at any
 * time; ticked only while the privacy notice in force describes it (BR-REQ-053-01). Gone with the enrolment: the next coach is asked for again.
 */
export async function setOwnSeen<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, planId: string, on: boolean, { noticeDescribes, now }: { noticeDescribes: boolean; now: Date }): Promise<void> {
  assertMember(actor);
  if (on && !noticeDescribes) throw new DomainError("FORBIDDEN", "the privacy notice in force does not say that a coach may see somebody's own workouts");
  const changed = isUuid(planId)
    ? await db
        .update(trainingEnrolments)
        .set({ ownSeenAt: on ? now : null })
        .where(and(eq(trainingEnrolments.planId, planId), eq(trainingEnrolments.staffUserId, actor.id), isNull(trainingEnrolments.leftAt)))
        .returning({ id: trainingEnrolments.id })
    : [];
  if (changed.length === 0) throw new DomainError("NOT_FOUND", "not in this plan");
}

/** Out of the plan. The coach reads nothing from now on; `erase` also deletes everything the person wrote in it — for somebody out already, it is the whole press (`left: false`). */
export async function leavePlan<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, planId: string, erase: boolean, now: Date): Promise<{ left: boolean }> {
  assertMember(actor);
  if (!isUuid(planId)) throw new DomainError("NOT_FOUND", "no such plan");
  return db.transaction(async (tx) => {
    const ended = await tx
      .update(trainingEnrolments)
      .set({ leftAt: now })
      .where(and(eq(trainingEnrolments.planId, planId), eq(trainingEnrolments.staffUserId, actor.id), isNull(trainingEnrolments.leftAt)))
      .returning({ id: trainingEnrolments.id });
    if (erase) {
      await tx.delete(trainingLogs).where(
        and(eq(trainingLogs.staffUserId, actor.id), sql`${trainingLogs.workoutId} in (select ${trainingWorkouts.id} from ${trainingWorkouts} where ${trainingWorkouts.planId} = ${planId})`),
      );
    }
    return { left: ended.length > 0 };
  });
}

/** «Cum a fost?»: one row per workout and person, written again as often as they like. The coach's line stays. */
export async function writeLog<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, workoutId: string, input: unknown, now: Date): Promise<{ planId: string; day: number }> {
  assertMember(actor);
  const fields = parseOrThrow(logFieldsSchema, input);
  if (!isUuid(workoutId)) throw new DomainError("NOT_FOUND", "no such workout");
  return db.transaction(async (tx) => {
    const [workout] = await tx.select().from(trainingWorkouts).where(eq(trainingWorkouts.id, workoutId)).for("share");
    if (!workout || workout.planId === null || workout.day === null) throw new DomainError("NOT_FOUND", "no such workout");
    if (!(await activeEnrolment(tx, workout.planId, actor.id))) throw new DomainError("FORBIDDEN", "not in this plan");
    const values = { outcome: fields.outcome, metres: fields.outcome === "skipped" ? null : fields.km, effort: fields.outcome === "skipped" ? null : fields.effort, note: fields.note, updatedAt: now };
    await tx
      .insert(trainingLogs)
      .values({ workoutId: workout.id, staffUserId: actor.id, createdAt: now, ...values })
      .onConflictDoUpdate({ target: [trainingLogs.workoutId, trainingLogs.staffUserId], set: values });
    return { planId: workout.planId, day: workout.day };
  });
}
