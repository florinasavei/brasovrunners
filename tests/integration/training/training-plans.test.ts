import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs } from "@/db/schema/audit-logs";
import { events } from "@/db/schema/events";
import { memberRaces } from "@/db/schema/member-races";
import { memberWorkouts } from "@/db/schema/member-workouts";
import { staffUserPermissions } from "@/db/schema/staff-user-permissions";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import { trainingEnrolments, trainingLogs, trainingPlans, trainingWorkouts } from "@/db/schema/training";
import { listSeenByCoach } from "@/modules/member-workouts/repository";
import type { StaffPermission, StaffRole } from "@/modules/staff-identity/domain/roles";
import { changeStaffRole, revokeStaffUser, setStaffPermission } from "@/modules/staff-identity/service";
import { listPlansToRaces, racesOfPlans } from "@/modules/training/plan-race";
import { activePlansOf, findPlan, listCoached, listGroup, listLibrary, listOwnLogs, listPlansForMember, listPlansOfCoach, listPlansOfOtherCoaches, listWorkoutsOfPlan } from "@/modules/training/repository";
import { copyPlan, createPlan, createWorkout, deletePlan, deleteWorkout, joinPlan, leavePlan, releasePlansOf, repeatWeek, replyToLog, savePlan, saveWorkout, setOwnSeen, setPlanPublished, writeLog } from "@/modules/training/service";
import { fillEnglish } from "@/modules/training/translate";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-060-01, BR-REQ-053-01 (§1162) — the training plans on real PostgreSQL (PGlite): who writes a plan, whose plan it
 * is, that nobody joins without the tick and the notice, that a coach reads a member's words only while they are in that
 * coach's own plan, and that what a member wrote is never deleted by somebody else's press. Since §1167 the consent is to one
 * named coach: a plan that changes hands leaves its people to agree again, and what they wrote stays theirs to read and delete.
 */
const NOW = new Date("2027-01-05T09:00:00.000Z");
const PLAN = { titleRo: "Primul semimaraton", titleEn: "First half marathon", descriptionRo: "", descriptionEn: "", startsOn: "2027-01-06", weeks: "4" };
const WORKOUT = { kind: "easy", titleRo: "Ușor", titleEn: "Easy", noteRo: "", noteEn: "", steps: "", plannedKm: "6", plannedMinutes: "" };
const LOG = { outcome: "partly", km: "4,5", effort: "4", note: "M-a durut genunchiul." };

type Person = { id: string; role: StaffRole; permissions: ReadonlySet<StaffPermission> };
/** The person as «Echipa»'s verbs ask for them: the id and the role are all these read. */
const acting = (who: Person) => who as unknown as StaffUser;

describe("the training plans (§1162)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  let coach: Person;
  let otherCoach: Person;
  let admin: Person;
  let member: Person;
  let other: Person;
  let joining: { consented: boolean; coachId: string; noticeDescribes: boolean };

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
  });
  afterAll(async () => close());

  async function person(name: string, role: StaffRole, coaches = false): Promise<Person> {
    const [row] = await db.insert(staffUsers).values({ email: `${name.toLowerCase()}@example.test`, displayName: name, role }).returning();
    if (coaches) await db.insert(staffUserPermissions).values({ staffUserId: row.id, permission: "training.coach", grantedAt: NOW });
    return { id: row.id, role, permissions: new Set(coaches ? (["training.coach"] as const) : []) };
  }

  beforeEach(async () => {
    await resetTables(db);
    coach = await person("Coach", "ADMIN", true);
    otherCoach = await person("Second", "CONTRIBUTOR", true);
    admin = await person("Admin", "SUPERADMIN");
    member = await person("Member", "MEMBER");
    other = await person("Other", "MEMBER");
    joining = { consented: true, coachId: coach.id, noticeDescribes: true };
  });

  async function runningPlan() {
    const planId = await createPlan(db, coach, PLAN, NOW);
    const workoutId = await createWorkout(db, coach, { planId, day: 2 }, WORKOUT, { now: NOW });
    await setPlanPublished(db, coach, planId, true, NOW);
    return { planId, workoutId };
  }

  it("a plan starts on its week's Monday, is a draft until shown, and is audited without its words", async () => {
    const planId = await createPlan(db, coach, PLAN, NOW);
    expect(await findPlan(db, planId)).toMatchObject({ startsOn: "2027-01-04", weeks: 4, publishedAt: null, coachName: "Coach", members: 0 });
    expect(await listPlansForMember(db, member.id)).toEqual([]);
    await setPlanPublished(db, coach, planId, true, NOW);
    expect(await listPlansForMember(db, member.id)).toHaveLength(1);
    const rows = await db.select().from(auditLogs);
    expect(rows.map((row) => row.action).sort()).toEqual(["training.plan.created", "training.plan.published"]);
    expect(JSON.stringify(rows)).not.toContain("semimaraton");
  });

  it("the tick «Antrenor» writes a plan, or an Administrator's rank (§1190): not a member, not a volunteer", async () => {
    const own = await createPlan(db, admin, PLAN, NOW);
    expect(await findPlan(db, own)).toMatchObject({ coachStaffUserId: admin.id });
    const { planId, workoutId } = await runningPlan();
    // Another coach's stays that coach's, whatever the rank.
    await expect(setPlanPublished(db, admin, planId, false, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
    for (const actor of [member, { ...otherCoach, permissions: new Set<StaffPermission>() }, { ...member, permissions: new Set<StaffPermission>(["training.coach"]) }]) {
      await expect(createPlan(db, actor, PLAN, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(createWorkout(db, actor, "library", WORKOUT, { now: NOW })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(setPlanPublished(db, actor, planId, false, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(deleteWorkout(db, actor, workoutId, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("a coach changes their own plans alone; one left without a coach is taken over by the next save", async () => {
    const { planId, workoutId } = await runningPlan();
    for (const press of [
      () => savePlan(db, otherCoach, planId, 1, PLAN, NOW),
      () => setPlanPublished(db, otherCoach, planId, false, NOW),
      () => deletePlan(db, otherCoach, planId, NOW),
      () => createWorkout(db, otherCoach, { planId, day: 1 }, WORKOUT, { now: NOW }),
      () => saveWorkout(db, otherCoach, workoutId, 2, WORKOUT, { now: NOW }),
      () => deleteWorkout(db, otherCoach, workoutId, NOW),
    ]) {
      await expect(press()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(await listPlansOfCoach(db, otherCoach.id)).toEqual([]);
    await joinPlan(db, member, planId, joining, NOW);
    await writeLog(db, member, workoutId, LOG, NOW);
    await db.delete(staffUsers).where(eq(staffUsers.id, coach.id));
    expect(await listPlansOfCoach(db, otherCoach.id)).toMatchObject([{ id: planId, members: 1 }]);
    await savePlan(db, otherCoach, planId, 1, PLAN, NOW);
    // The save asks everybody again, as the press that shows it does (§1167): the new coach reads nobody who agreed to the old one.
    expect(await findPlan(db, planId)).toMatchObject({ coachStaffUserId: otherCoach.id, version: 2, members: 0 });
    expect(await listGroup(db, planId)).toEqual([]);
  });

  // 0 — the tick is asked again inside the write.
  it("a press under way when «Antrenor» is taken back changes nothing: the plan stays free, and no new one is made (§1167)", async () => {
    const { planId, workoutId } = await runningPlan();
    await joinPlan(db, member, planId, joining, NOW);
    await changeStaffRole(db, acting(admin), coach.id, "CONTRIBUTOR");
    await setStaffPermission(db, acting(admin), { targetId: coach.id, permission: "training.coach", on: false, now: NOW });
    // `coach` is what their session answered before the untick: it still holds the permission.
    for (const press of [
      () => savePlan(db, coach, planId, 1, PLAN, NOW),
      () => setPlanPublished(db, coach, planId, true, NOW),
      () => deletePlan(db, coach, planId, NOW),
      () => createWorkout(db, coach, { planId, day: 1 }, WORKOUT, { now: NOW }),
      () => saveWorkout(db, coach, workoutId, 2, WORKOUT, { now: NOW }),
      () => deleteWorkout(db, coach, workoutId, NOW),
      () => createPlan(db, coach, PLAN, NOW),
      () => copyPlan(db, coach, planId, PLAN.startsOn, NOW),
    ]) {
      await expect(press()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(await db.select({ id: trainingPlans.id, coachStaffUserId: trainingPlans.coachStaffUserId, publishedAt: trainingPlans.publishedAt }).from(trainingPlans)).toEqual([{ id: planId, coachStaffUserId: null, publishedAt: null }]);
    expect(await findPlan(db, planId)).toMatchObject({ members: 1 });
    // Gone from «Echipa» altogether: the same answer.
    await revokeStaffUser(db, acting(admin), coach.id);
    await expect(savePlan(db, coach, planId, 1, PLAN, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("«Pe cine antrenezi»: the people in the plans this coach leads now, by name, with those days' workouts and their own words; never another coach's, one who left, or a plan over by then (§1194)", async () => {
    const { planId, workoutId } = await runningPlan();
    const later = await createWorkout(db, coach, { planId, day: 9 }, WORKOUT, { now: NOW });
    const second = await createPlan(db, coach, { ...PLAN, titleRo: "Al doilea", startsOn: "2027-01-11" }, NOW);
    const foreign = await createPlan(db, otherCoach, PLAN, NOW);
    for (const plan of [planId, second]) await joinPlan(db, other, plan, joining, NOW);
    await joinPlan(db, member, planId, joining, NOW);
    await joinPlan(db, member, foreign, { ...joining, coachId: otherCoach.id }, NOW);
    await writeLog(db, member, workoutId, LOG, NOW);
    const week = { from: "2027-01-04", to: "2027-01-10" };
    const people = await listCoached(db, coach.id, week);
    expect(people.map(({ name, plans }) => [name, plans.map(({ id, workouts }) => [id, workouts.map((workout) => workout.id)])])).toEqual([
      ["Member", [[planId, [workoutId]]]],
      ["Other", [[planId, [workoutId]], [second, []]]],
    ]);
    expect(people[0].plans[0].logs.get(workoutId)).toMatchObject({ metres: 4500, note: LOG.note });
    expect(people[1].plans[0].logs.size).toBe(0);
    expect((await listCoached(db, coach.id, { from: "2027-01-11", to: "2027-01-17" }))[0].plans[0].workouts.map(({ id }) => id)).toEqual([later]);
    // Four weeks from 4 January: over on the 31st. The second has one more.
    expect((await listCoached(db, coach.id, { from: "2027-01-31", to: "2027-02-06" })).map(({ name }) => name)).toEqual(["Member", "Other"]);
    expect((await listCoached(db, coach.id, { from: "2027-02-01", to: "2027-02-07" })).map(({ name, plans }) => [name, plans.length])).toEqual([["Other", 1]]);
    expect((await listCoached(db, otherCoach.id, week)).map(({ name, plans }) => [name, plans.map(({ id }) => id)])).toEqual([["Member", [foreign]]]);
    await leavePlan(db, member, planId, false, NOW);
    expect((await listCoached(db, coach.id, week)).map(({ name }) => name)).toEqual(["Other"]);
    expect(await listCoached(db, admin.id, week)).toEqual([]);
  });

  it("a plan whose coach is gone is taken over without the people in it: the new coach reads and answers nobody before they join again under that name (§1167)", async () => {
    const { planId, workoutId } = await runningPlan();
    await joinPlan(db, member, planId, joining, NOW);
    await writeLog(db, member, workoutId, LOG, NOW);
    const logId = (await listOwnLogs(db, planId, member.id)).get(workoutId)?.id ?? "";
    await revokeStaffUser(db, acting(admin), coach.id);

    // Hidden and nobody's, still the member's to read and to write in; a coach who only opens it answers nothing.
    expect(await findPlan(db, planId)).toMatchObject({ coachStaffUserId: null, publishedAt: null, members: 1 });
    expect(await listPlansForMember(db, member.id)).toMatchObject([{ id: planId, wrote: true }]);
    expect(await listPlansForMember(db, other.id)).toEqual([]);
    await writeLog(db, member, workoutId, { ...LOG, km: "5" }, NOW);
    await expect(replyToLog(db, otherCoach, logId, { reply: "Bravo" }, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });

    await setPlanPublished(db, otherCoach, planId, true, NOW);
    expect(await findPlan(db, planId)).toMatchObject({ coachStaffUserId: otherCoach.id, members: 0 });
    expect(await listGroup(db, planId)).toEqual([]);
    await expect(replyToLog(db, otherCoach, logId, { reply: "Bravo" }, NOW)).rejects.toMatchObject({ code: "NOT_FOUND" });
    // A page still open from before names the coach who is gone: its tick agrees to nobody.
    await expect(joinPlan(db, member, planId, joining, NOW)).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["consent"] });
    await joinPlan(db, member, planId, { ...joining, coachId: otherCoach.id }, NOW);
    expect((await listGroup(db, planId))[0].logs.get(workoutId)).toMatchObject({ metres: 5000 });
    // The plan's own coach saving it again asks nobody anything.
    await savePlan(db, otherCoach, planId, 1, PLAN, NOW);
    expect(await findPlan(db, planId)).toMatchObject({ members: 1 });
  });

  it.each(["the tick taken back", "the role changed to a member's"])("%s: that coach's plans are hidden and free to take over, a draft too, and no other's (§1167)", async (how) => {
    const { planId } = await runningPlan();
    const draft = await createPlan(db, coach, PLAN, NOW);
    const others = await createPlan(db, otherCoach, PLAN, NOW);
    await setPlanPublished(db, otherCoach, others, true, NOW);
    // Still a colleague, the tick kept: still theirs.
    await changeStaffRole(db, acting(admin), coach.id, "MODERATOR");
    expect(await findPlan(db, planId)).toMatchObject({ coachStaffUserId: coach.id, publishedAt: NOW });

    if (how === "the tick taken back") await setStaffPermission(db, acting(admin), { targetId: coach.id, permission: "training.coach", on: false, now: NOW });
    else await changeStaffRole(db, acting(admin), coach.id, "MEMBER");
    for (const id of [planId, draft]) expect(await findPlan(db, id)).toMatchObject({ coachStaffUserId: null, publishedAt: null });
    expect(await findPlan(db, others)).toMatchObject({ coachStaffUserId: otherCoach.id, publishedAt: NOW });
    expect((await listPlansOfCoach(db, otherCoach.id)).map((plan) => plan.id).sort()).toEqual([planId, draft, others].sort());
  });

  it("an Administrator keeps their plans without the tick, and leaves them with the rank that stood for it (§1190)", async () => {
    const { planId } = await runningPlan();
    await setStaffPermission(db, acting(admin), { targetId: coach.id, permission: "training.coach", on: false, now: NOW });
    expect(await findPlan(db, planId)).toMatchObject({ coachStaffUserId: coach.id, publishedAt: NOW });
    await changeStaffRole(db, acting(admin), coach.id, "MODERATOR");
    expect(await findPlan(db, planId)).toMatchObject({ coachStaffUserId: null, publishedAt: null });
  });

  it("a hidden plan stays with whoever is in it or wrote in it; out already, they delete what they wrote and it leaves their list (§1167)", async () => {
    const { planId, workoutId } = await runningPlan();
    await joinPlan(db, member, planId, joining, NOW);
    await setPlanPublished(db, coach, planId, false, NOW);
    expect(await listPlansForMember(db, member.id)).toMatchObject([{ id: planId, wrote: false }]);
    expect(await listPlansForMember(db, other.id)).toEqual([]);
    await writeLog(db, member, workoutId, LOG, NOW);
    expect(await leavePlan(db, member, planId, false, NOW)).toEqual({ left: true });
    expect(await listPlansForMember(db, member.id)).toMatchObject([{ id: planId, wrote: true }]);
    expect(await leavePlan(db, member, planId, true, NOW)).toEqual({ left: false });
    expect(await db.select().from(trainingLogs)).toEqual([]);
    expect(await listPlansForMember(db, member.id)).toEqual([]);
  });

  it("refuses a stale save, a workout outside the plan and an end before a workout already written", async () => {
    const { planId } = await runningPlan();
    await savePlan(db, coach, planId, 1, { ...PLAN, weeks: "5" }, NOW);
    await expect(savePlan(db, coach, planId, 1, PLAN, NOW)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(createWorkout(db, coach, { planId, day: 35 }, WORKOUT, { now: NOW })).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["day"] });
    await createWorkout(db, coach, { planId, day: 34 }, WORKOUT, { now: NOW });
    await expect(savePlan(db, coach, planId, 2, PLAN, NOW)).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["weeks"] });
  });

  it("nobody joins without the tick or without the notice; twice is once", async () => {
    const { planId } = await runningPlan();
    await expect(joinPlan(db, member, planId, { ...joining, consented: false }, NOW)).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["consent"] });
    await expect(joinPlan(db, member, planId, { ...joining, noticeDescribes: false }, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await joinPlan(db, member, planId, joining, NOW);
    await joinPlan(db, member, planId, joining, NOW);
    expect(await db.select().from(trainingEnrolments)).toHaveLength(1);
    expect(await activePlansOf(db, member.id)).toEqual(new Map([[planId, { ownSeen: false }]]));
  });

  it("a plan in nobody's list is joined by whoever has its link, and is then in theirs alone; one nobody leads by nobody (§1182)", async () => {
    const { planId } = await runningPlan();
    await setPlanPublished(db, coach, planId, false, NOW);
    expect(await listPlansForMember(db, member.id)).toEqual([]);
    await joinPlan(db, member, planId, joining, NOW);
    expect((await listPlansForMember(db, member.id)).map((plan) => plan.id)).toEqual([planId]);
    expect(await listPlansForMember(db, other.id)).toEqual([]);
    await db.transaction((tx) => releasePlansOf(tx, coach.id, NOW));
    await expect(joinPlan(db, other, planId, joining, NOW)).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["consent"] });
    // Whoever says who sees it leads it from then on, the choice kept as it was too; its people agree again to the new coach.
    await setPlanPublished(db, otherCoach, planId, false, NOW);
    expect(await findPlan(db, planId)).toMatchObject({ coachStaffUserId: otherCoach.id, publishedAt: null, members: 0 });
  });

  it("a member writes once per workout and changes it; somebody outside the plan writes nothing", async () => {
    const { planId, workoutId } = await runningPlan();
    await expect(writeLog(db, member, workoutId, LOG, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await joinPlan(db, member, planId, joining, NOW);
    expect(await writeLog(db, member, workoutId, LOG, NOW)).toEqual({ planId, day: 2 });
    await writeLog(db, member, workoutId, { ...LOG, outcome: "skipped" }, NOW);
    const logs = await listOwnLogs(db, planId, member.id);
    // A skipped workout has no kilometres and no effort, whatever the boxes still held.
    expect([...logs.values()]).toMatchObject([{ outcome: "skipped", metres: null, effort: null, note: "M-a durut genunchiul." }]);
    expect((await listOwnLogs(db, planId, other.id)).size).toBe(0);
  });

  it("the coach reads and answers only while the person is in the plan", async () => {
    const { planId, workoutId } = await runningPlan();
    await joinPlan(db, member, planId, joining, NOW);
    await writeLog(db, member, workoutId, LOG, NOW);
    const [seen] = await listGroup(db, planId);
    const log = seen.logs.get(workoutId);
    expect(log).toMatchObject({ note: "M-a durut genunchiul.", metres: 4500 });
    await expect(replyToLog(db, otherCoach, log?.id ?? "", { reply: "Nu" }, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await replyToLog(db, coach, log?.id ?? "", { reply: "Vineri doar 4 km." }, NOW);
    // The member changes their words; the coach's line stays.
    await writeLog(db, member, workoutId, { ...LOG, km: "5" }, NOW);
    expect((await listOwnLogs(db, planId, member.id)).get(workoutId)).toMatchObject({ reply: "Vineri doar 4 km.", metres: 5000 });

    await leavePlan(db, member, planId, false, NOW);
    expect(await listGroup(db, planId)).toEqual([]);
    await expect(replyToLog(db, coach, log?.id ?? "", { reply: "Unde ești?" }, NOW)).rejects.toMatchObject({ code: "NOT_FOUND" });
    // Still the member's own, and there again when they come back.
    expect((await listOwnLogs(db, planId, member.id)).size).toBe(1);
    await joinPlan(db, member, planId, joining, NOW);
    expect((await listGroup(db, planId))[0].logs.size).toBe(1);
  });

  it("what somebody puts in alone is read by the coach of their plan once they tick it there, and while they are in it; never their line, how it felt or a link (§1195)", async () => {
    const { planId } = await runningPlan();
    const gym = { day: "2027-01-07", kind: "strength" as const, title: "Picioare", outcome: "done" as const, seconds: 2400, effort: 4, note: "M-a durut genunchiul.", stravaLink: "https://www.strava.com/activities/1" };
    await db.insert(memberWorkouts).values([
      { ...gym, staffUserId: member.id },
      { ...gym, staffUserId: member.id, day: "2027-02-20" },
      { ...gym, staffUserId: other.id, title: "A altcuiva" },
    ]);
    for (const who of [member, other]) await joinPlan(db, who, planId, joining, NOW);
    const readBy = (who: Person) => listSeenByCoach(db, who.id, { from: "2027-01-04", to: "2027-01-31" });
    const tick = (who: Person, on: boolean, noticeDescribes = true) => setOwnSeen(db, who, planId, on, { noticeDescribes, now: NOW });
    expect(await readBy(coach)).toEqual([]);

    await expect(tick(member, true, false)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(tick(otherCoach, true)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setOwnSeen(db, member, "x", true, { noticeDescribes: true, now: NOW })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await tick(member, true);
    expect(await activePlansOf(db, member.id)).toEqual(new Map([[planId, { ownSeen: true }]]));
    expect(await readBy(coach)).toEqual([{ id: expect.any(String), personId: member.id, day: "2027-01-07", kind: "strength", title: "Picioare", plannedMetres: null, plannedSeconds: null, outcome: "done", metres: null, seconds: 2400 }]);
    for (const who of [otherCoach, admin, member, other]) expect(await readBy(who)).toEqual([]);
    // Taken back whenever they want, whatever the notice says by then.
    await tick(member, false, false);
    expect(await readBy(coach)).toEqual([]);

    // Given at the door as well. Out of the plan it is over, and coming back asks again.
    await leavePlan(db, other, planId, false, NOW);
    await joinPlan(db, other, planId, { ...joining, ownSeen: true }, NOW);
    expect((await readBy(coach)).map(({ title }) => title)).toEqual(["A altcuiva"]);
    await leavePlan(db, other, planId, false, NOW);
    expect(await readBy(coach)).toEqual([]);
    await joinPlan(db, other, planId, joining, NOW);
    expect(await readBy(coach)).toEqual([]);

    // It was this coach they ticked it for: whoever takes the plan over reads nothing.
    await tick(other, true);
    await db.transaction((tx) => releasePlansOf(tx, coach.id, NOW));
    expect(await readBy(coach)).toEqual([]);
    await setPlanPublished(db, otherCoach, planId, true, NOW);
    expect(await readBy(otherCoach)).toEqual([]);
  });

  it("leaving with the tick deletes what that person wrote in that plan, and nobody else's", async () => {
    const { planId, workoutId } = await runningPlan();
    for (const who of [member, other]) {
      await joinPlan(db, who, planId, joining, NOW);
      await writeLog(db, who, workoutId, LOG, NOW);
    }
    await leavePlan(db, member, planId, true, NOW);
    expect((await db.select().from(trainingLogs)).map((row) => row.staffUserId)).toEqual([other.id]);
  });

  it("a coach's press never deletes a member's words; an account's deletion takes them all", async () => {
    const { planId, workoutId } = await runningPlan();
    await joinPlan(db, member, planId, joining, NOW);
    await writeLog(db, member, workoutId, LOG, NOW);
    await expect(deleteWorkout(db, coach, workoutId, NOW)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(deletePlan(db, coach, planId, NOW)).rejects.toMatchObject({ code: "CONFLICT" });
    // Out of the plan, their words still hold it.
    await leavePlan(db, member, planId, false, NOW);
    await expect(deletePlan(db, coach, planId, NOW)).rejects.toMatchObject({ code: "CONFLICT" });
    await revokeStaffUser(db, acting(admin), member.id);
    expect([await db.select().from(trainingLogs), await db.select().from(trainingEnrolments)]).toEqual([[], []]);
    await deleteWorkout(db, coach, workoutId, NOW);
    await deletePlan(db, coach, planId, NOW);
    expect(await db.select().from(trainingPlans)).toEqual([]);
  });

  it("a copy is a draft of the coach who made it, from another Monday, with the workouts and without the people", async () => {
    const { planId } = await runningPlan();
    await joinPlan(db, member, planId, joining, NOW);
    const copyId = await copyPlan(db, otherCoach, planId, "2027-03-03", NOW);
    expect(await findPlan(db, copyId)).toMatchObject({ startsOn: "2027-03-01", coachStaffUserId: otherCoach.id, publishedAt: null, members: 0 });
    expect(await listWorkoutsOfPlan(db, copyId)).toMatchObject([{ day: 2, titleRo: "Ușor", plannedMetres: 6000 }]);
    // Another coach's draft is copied as well (§1179); a member copies nothing.
    await setPlanPublished(db, coach, planId, false, NOW);
    expect(await findPlan(db, await copyPlan(db, otherCoach, planId, "2027-04-07", NOW))).toMatchObject({ startsOn: "2027-04-05", coachStaffUserId: otherCoach.id, publishedAt: null });
    await expect(copyPlan(db, member, planId, "2027-03-03", NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  /** A race somebody wrote at «Curse», made up; theirs alone unless `shown`. */
  async function race(who: Person, over: Partial<typeof memberRaces.$inferInsert> = {}): Promise<string> {
    const [row] = await db.insert(memberRaces).values({ staffUserId: who.id, name: "Semimaratonul Exemplu", raceOn: "2027-03-07", metres: 21_100, ...over }).returning();
    return row.id;
  }
  /** What a reader is told of the race a plan leads to. */
  const ledTo = async (planId: string, who: Person) => {
    const plan = await findPlan(db, planId);
    return plan ? (await racesOfPlans(db, [plan], who.id, "ro")).get(plan.raceId) : undefined;
  };

  it("a plan leads to a race its coach may read, their own or one shown to the zone; nobody else's is taken, and none of it is told (§1199, BR-REQ-053-01)", async () => {
    const own = await race(coach);
    const planId = await createPlan(db, coach, { ...PLAN, raceId: own }, NOW);
    expect(await findPlan(db, planId)).toMatchObject({ raceId: own });
    const shown = await race(member, { name: "Crosul Exemplu", shown: true });
    await savePlan(db, coach, planId, 1, { ...PLAN, raceId: shown }, NOW);
    expect(await ledTo(planId, coach)).toMatchObject({ id: shown, name: "Crosul Exemplu", raceOn: "2027-03-07", metres: 21_100, cancelled: false });

    const kept = await race(member, { name: "Cursa Tăinuită" });
    for (const raceId of [kept, "6f1c2f0e-6a0f-4a57-9a43-3f1f0a1b2c3d", "not-an-id"]) {
      await expect(savePlan(db, coach, planId, 2, { ...PLAN, raceId }, NOW), raceId).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["raceId"] });
      await expect(createPlan(db, coach, { ...PLAN, raceId }, NOW), raceId).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["raceId"] });
    }
    // Shown no more, it stays at the plan that has it, told to its writer alone: a save of the other boxes is not refused for it.
    await db.update(memberRaces).set({ shown: false }).where(eq(memberRaces.id, shown));
    await savePlan(db, coach, planId, 2, { ...PLAN, weeks: "5", raceId: shown }, NOW);
    expect(await findPlan(db, planId)).toMatchObject({ raceId: shown, weeks: 5 });
    expect([await ledTo(planId, coach), await ledTo(planId, other)]).toEqual([undefined, undefined]);
    expect(await ledTo(planId, member)).toMatchObject({ id: shown, shown: false });
  });

  it("what changes at the race is changed at the plan; a form without the box leaves it, an empty one takes it off, and a race deleted leaves the plan (§1199)", async () => {
    const own = await race(coach);
    const planId = await createPlan(db, coach, { ...PLAN, raceId: own }, NOW);
    await db.update(memberRaces).set({ raceOn: "2027-03-14", metres: 10_000 }).where(eq(memberRaces.id, own));
    expect(await ledTo(planId, coach)).toMatchObject({ raceOn: "2027-03-14", metres: 10_000 });
    await savePlan(db, coach, planId, 1, { ...PLAN, weeks: "5" }, NOW);
    expect(await findPlan(db, planId)).toMatchObject({ raceId: own, weeks: 5 });
    await savePlan(db, coach, planId, 2, { ...PLAN, raceId: "" }, NOW);
    expect(await findPlan(db, planId)).toMatchObject({ raceId: null });
    await savePlan(db, coach, planId, 3, { ...PLAN, raceId: own }, NOW);
    await db.delete(memberRaces).where(eq(memberRaces.id, own));
    expect(await findPlan(db, planId)).toMatchObject({ raceId: null, titleRo: PLAN.titleRo });
  });

  it("from a race, a person is led to the plans they may find: the ones shown to every member, and the ones they lead or are in; and only of a race told to them (§1199)", async () => {
    const own = await race(coach);
    const planId = await createPlan(db, coach, { ...PLAN, raceId: own }, NOW);
    const found = async (who: Person) => (await listPlansToRaces(db, who.id, "ro")).map(({ title, href, race: to }) => [title, href, to.id]);
    const ways = { coach: [PLAN.titleRo, `/ro/zona-membri/antrenor/${planId}`, own], member: [PLAN.titleRo, `/ro/zona-membri/antrenamente/${planId}`, own] };
    // Theirs alone, and the plan in nobody's list.
    expect([await found(coach), await found(member)]).toEqual([[ways.coach], []]);
    await joinPlan(db, member, planId, joining, NOW);
    expect(await found(member)).toEqual([]);
    await db.update(memberRaces).set({ shown: true }).where(eq(memberRaces.id, own));
    expect([await found(member), await found(other), await found(otherCoach)]).toEqual([[ways.member], [], []]);
    await setPlanPublished(db, coach, planId, true, NOW);
    expect([await found(other), await found(otherCoach)]).toEqual([[ways.member], [ways.member]]);
    await leavePlan(db, member, planId, false, NOW);
    await setPlanPublished(db, coach, planId, false, NOW);
    expect(await found(member)).toEqual([]);
  });

  it("a copy leads to the same race where its coach may read it and it is still ahead of the copy (§1199)", async () => {
    const own = await race(coach);
    const planId = await createPlan(db, coach, { ...PLAN, raceId: own }, NOW);
    const copied = async (who: Person, startsOn: string) => (await findPlan(db, await copyPlan(db, who, planId, startsOn, NOW)))?.raceId;
    expect([await copied(coach, "2027-02-01"), await copied(coach, "2027-03-08"), await copied(otherCoach, "2027-02-01")]).toEqual([own, null, null]);
    await db.update(memberRaces).set({ shown: true }).where(eq(memberRaces.id, own));
    expect(await copied(otherCoach, "2027-02-01")).toBe(own);
  });

  it("a workout put in, changed or taken out is a change of the plan, and says when (§1199)", async () => {
    const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);
    const { planId, workoutId } = await runningPlan();
    await saveWorkout(db, coach, workoutId, 2, WORKOUT, { now: at(1) });
    expect((await listWorkoutsOfPlan(db, planId))[0]).toMatchObject({ createdAt: NOW, updatedAt: at(1) });
    await deleteWorkout(db, coach, workoutId, at(2));
    expect(await findPlan(db, planId)).toMatchObject({ createdAt: NOW, updatedAt: at(2) });
  });

  it("a week is copied into the next one, on its free days: a second press adds nothing, what was written stays where it was, and it is the plan's own coach who does it (§1194)", async () => {
    const { planId, workoutId } = await runningPlan();
    await createWorkout(db, coach, { planId, day: 6 }, { ...WORKOUT, kind: "race", titleRo: "Cursa" }, { now: NOW });
    await createWorkout(db, coach, { planId, day: 4 }, { ...WORKOUT, titleRo: "Lung" }, { now: NOW });
    await createWorkout(db, coach, { planId, day: 11 }, { ...WORKOUT, titleRo: "Pus deja" }, { now: NOW });
    await joinPlan(db, member, planId, joining, NOW);
    await writeLog(db, member, workoutId, LOG, NOW);
    for (const added of [1, 0]) expect(await repeatWeek(db, coach, planId, 0, NOW)).toBe(added);
    const days = async () => (await listWorkoutsOfPlan(db, planId)).map(({ day, titleRo }) => `${day} ${titleRo}`);
    expect(await days()).toEqual(["2 Ușor", "4 Lung", "6 Cursa", "9 Ușor", "11 Pus deja"]);
    // A workout of its own: changed there, the first week's keeps its words and what the member wrote.
    const copied = (await listWorkoutsOfPlan(db, planId)).find(({ day }) => day === 9);
    await saveWorkout(db, coach, copied?.id ?? "", 9, { ...WORKOUT, titleRo: "Ușor, mai lung", plannedKm: "8" }, { now: NOW });
    expect((await listWorkoutsOfPlan(db, planId)).find(({ id }) => id === workoutId)).toMatchObject({ day: 2, titleRo: "Ușor", plannedMetres: 6000 });
    expect([...(await listOwnLogs(db, planId, member.id)).keys()]).toEqual([workoutId]);
    for (const week of [3, -1, 1.5]) await expect(repeatWeek(db, coach, planId, week, NOW)).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["week"] });
    for (const who of [otherCoach, member]) await expect(repeatWeek(db, who, planId, 0, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("every coach finds the others' plans, drafts too, each under its coach; theirs to change stay their own (§1179)", async () => {
    const { planId, workoutId } = await runningPlan();
    const draftId = await createPlan(db, coach, { ...PLAN, titleRo: "Primul maraton", startsOn: "2027-06-07" }, NOW);
    const ownId = await createPlan(db, otherCoach, PLAN, NOW);
    expect(await listPlansOfOtherCoaches(db, otherCoach.id)).toMatchObject([{ id: draftId, coachName: "Coach", publishedAt: null }, { id: planId, coachName: "Coach" }]);
    expect(await listPlansOfOtherCoaches(db, coach.id)).toMatchObject([{ id: ownId, coachName: "Second" }]);
    expect((await listPlansOfCoach(db, otherCoach.id)).map((plan) => plan.id)).toEqual([ownId]);
    const verbs = [() => savePlan(db, otherCoach, planId, 1, PLAN, NOW), () => setPlanPublished(db, otherCoach, planId, false, NOW), () => deletePlan(db, otherCoach, draftId, NOW), () => createWorkout(db, otherCoach, { planId, day: 3 }, WORKOUT, { now: NOW }), () => deleteWorkout(db, otherCoach, workoutId, NOW)];
    for (const verb of verbs) await expect(verb()).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Left without a coach, it is among the plans to take over, and no longer another's.
    await db.update(trainingPlans).set({ coachStaffUserId: null }).where(eq(trainingPlans.id, draftId));
    expect((await listPlansOfOtherCoaches(db, otherCoach.id)).map((plan) => plan.id)).toEqual([planId]);
    expect((await listPlansOfCoach(db, otherCoach.id)).map((plan) => plan.id).sort()).toEqual([draftId, ownId].sort());
  });

  it("the library: kept beside the day's own, shared by the coaches, never on a plan's page", async () => {
    const planId = await createPlan(db, coach, PLAN, NOW);
    await createWorkout(db, coach, { planId, day: 0 }, WORKOUT, { alsoInLibrary: true, now: NOW });
    const [kept] = await listLibrary(db);
    expect(kept).toMatchObject({ planId: null, day: null, titleRo: "Ușor" });
    await saveWorkout(db, otherCoach, kept.id, null, { ...WORKOUT, titleRo: "Foarte ușor" }, { now: NOW });
    expect(await listWorkoutsOfPlan(db, planId)).toMatchObject([{ titleRo: "Ușor" }]);
    await deleteWorkout(db, otherCoach, kept.id, NOW);
    expect(await db.select().from(trainingWorkouts)).toHaveLength(1);
  });

  it("a workout goes on a published run alone; its copies do not, and the run's deletion leaves the workout", async () => {
    const run = async (editorialStatus: "PUBLISHED" | "DRAFT") => {
      const [event] = await db.insert(events).values({ type: "GROUP_RUN", startsAt: NOW, registrationMode: "NONE", editorialStatus, publishedAt: editorialStatus === "PUBLISHED" ? NOW : null }).returning();
      return event.id;
    };
    const planId = await createPlan(db, coach, PLAN, NOW);
    for (const eventId of [await run("DRAFT"), "not-a-run", planId]) {
      await expect(createWorkout(db, coach, { planId, day: 0 }, { ...WORKOUT, eventId }, { now: NOW })).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["eventId"] });
    }
    const eventId = await run("PUBLISHED");
    await createWorkout(db, coach, { planId, day: 0 }, { ...WORKOUT, eventId }, { alsoInLibrary: true, now: NOW });
    expect(await listLibrary(db)).toMatchObject([{ eventId: null }]);
    expect(await listWorkoutsOfPlan(db, await copyPlan(db, coach, planId, "2027-03-03", NOW))).toMatchObject([{ eventId: null }]);
    expect(await listWorkoutsOfPlan(db, planId)).toMatchObject([{ eventId }]);
    // A run hidden since keeps the workout savable.
    await db.update(events).set({ editorialStatus: "DRAFT", publishedAt: null }).where(eq(events.id, eventId));
    const [workout] = await listWorkoutsOfPlan(db, planId);
    await saveWorkout(db, coach, workout.id, 1, { ...WORKOUT, eventId }, { now: NOW });
    await db.delete(events).where(eq(events.id, eventId));
    expect(await listWorkoutsOfPlan(db, planId)).toMatchObject([{ day: 1, eventId: null }]);
  });

  it("an empty English box is translated at the save; with no translator the save names it (§352)", async () => {
    const translator = { provider: "deepl" as const, translate: async ({ texts }: { texts: readonly string[] }) => texts.map((text) => `EN ${text}`) };
    const typed = { ...PLAN, titleEn: "", descriptionRo: "Pentru începători.", descriptionEn: "" };
    const filled = await fillEnglish(db, coach, typed, ["title", "description"], NOW, translator as never);
    expect(filled).toMatchObject({ titleEn: "EN Primul semimaraton", descriptionEn: "EN Pentru începători." });
    // English already written is never replaced.
    expect(await fillEnglish(db, coach, { ...PLAN }, ["title"], NOW, translator as never)).toMatchObject({ titleEn: "First half marathon" });
    const untouched = await fillEnglish(db, coach, typed, ["title", "description"], NOW, null);
    await expect(createPlan(db, coach, untouched, NOW)).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: expect.arrayContaining(["titleEn"]) });
  });
});
