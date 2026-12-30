import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eventTranslations, events } from "@/db/schema/events";
import { staffUserPermissions } from "@/db/schema/staff-user-permissions";
import { staffUsers } from "@/db/schema/staff-users";
import { computeContentHash, type LegalDocumentBody } from "@/modules/legal-documents/domain/content-hash";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-060-01, BR-REQ-053-01 (§1162) — the training plans as pages: the member's tab stands only under a notice that
 * describes it, the coaches' only for a coach, and each page's door is asked again by the page itself.
 */
const messages = { ro, en } as const;
const state = vi.hoisted(() => ({ db: undefined as unknown, cookie: undefined as string | undefined }));
vi.mock("next/cache", async () => (await import("../../helpers/next-cache")).fakeNextCache.module);
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (state.cookie ? { value: state.cookie } : undefined), set() {}, delete() {} }), headers: async () => new Headers() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/auth", () => ({ auth: async () => null, signIn: async () => {}, signOut: async () => {} }));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("@/app/[locale]/admin/actions", () => ({ signOutAction: async () => {} }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getLocale: async () => "ro",
  getMessages: async () => messages.ro,
  getFormatter: async () => createFormatter({ locale: "ro", timeZone: "Europe/Bucharest" }),
  getTranslations: async (arg?: string | { locale?: "ro" | "en"; namespace: string }) => {
    const locale = typeof arg === "object" && arg.locale ? arg.locale : "ro";
    return createTranslator({ locale, messages: messages[locale] as never, namespace: (typeof arg === "string" ? arg : arg?.namespace) as never });
  },
}));

const { default: RunsPage } = await import("@/app/[locale]/members-area/page");
const { default: TrainingPage } = await import("@/app/[locale]/members-area/training/page");
const { default: PlanPage } = await import("@/app/[locale]/members-area/training/[planId]/page");
const { default: CoachPage } = await import("@/app/[locale]/members-area/coach/page");
const { default: CoachPlanPage } = await import("@/app/[locale]/members-area/coach/[planId]/page");
const { default: WorkoutPage } = await import("@/app/[locale]/members-area/coach/workout/page");
const { createPlan, createWorkout, joinPlan, saveWorkout, setPlanPublished, writeLog } = await import("@/modules/training/service");
const { addRace } = await import("@/modules/member-races/service");
const { insertLegalDocumentVersion } = await import("@/modules/legal-documents/repository");
const { addDays, mondayOf } = await import("@/modules/training/domain/week");

async function html(node: ReactNode): Promise<string> {
  const provider = createElement(NextIntlClientProvider, { locale: "ro", messages: ro } as unknown as ComponentProps<typeof NextIntlClientProvider>, node);
  const stream = await renderToReadableStream(provider);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<!--.*?-->/g, "");
}


/** One date of a standing weekly run, tomorrow: what the zone's «Alergări» draws, in this week or the next. */
async function seedRun(db: TestDatabase, status: "PUBLISHED" | "DRAFT" = "PUBLISHED"): Promise<string> {
  const [event] = await db
    .insert(events)
    .values({ type: "GROUP_RUN", startsAt: new Date(Date.now() + 86_400_000), registrationMode: "NONE", repeatRule: { cadence: "WEEKLY", weekdays: [1, 2, 3, 4, 5, 6, 7] }, editorialStatus: status, publishedAt: status === "PUBLISHED" ? new Date(Date.now() - 86_400_000) : null, locationName: "Stadion" })
    .returning();
  await db.insert(eventTranslations).values([
    { eventId: event.id, locale: "ro", slug: `e-${event.id.slice(0, 8)}`, title: "Alergarea de luni" },
    { eventId: event.id, locale: "en", slug: `x-${event.id.slice(0, 8)}`, title: "Monday run" },
  ]);
  return event.id;
}

const INTERVALS = JSON.stringify([
  { type: "step", kind: "warmup", length: { by: "time", seconds: 900 }, pace: null, note: null },
  { type: "repeat", times: 2, items: [{ type: "repeat", times: 6, items: [{ type: "step", kind: "run", length: { by: "distance", metres: 400 }, pace: { from: 270, to: 285 }, note: null }, { type: "step", kind: "rest", length: { by: "distance", metres: 200 }, pace: null, note: null }] }] },
]);

describe("the training pages (§1162)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  const now = new Date();
  const monday = mondayOf(now.toISOString().slice(0, 10));
  let coach: { id: string; role: "ADMIN"; permissions: ReadonlySet<"training.coach"> };
  let member: { id: string; role: "MEMBER" };
  let planId: string;
  let workoutId: string;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    state.db = db;
  });
  afterAll(async () => close());

  async function approve(describes: boolean) {
    const body = (from: LegalDocumentBody) => (describes ? from : (JSON.parse(JSON.stringify(from).replaceAll("{{trainingPlans}}", "")) as LegalDocumentBody));
    const translations = [
      { locale: "ro" as const, title: "C", body: body(privacyNoticeRo) },
      { locale: "en" as const, title: "P", body: body(privacyNoticeEn) },
    ];
    await insertLegalDocumentVersion(db, { key: "PRIVACY_NOTICE", version: 1, effectiveAt: new Date(now.getTime() - 86_400_000), isApproved: true, contentSha256: computeContentHash(translations), translations, now });
  }

  beforeEach(async () => {
    await resetTables(db);
    const [c] = await db.insert(staffUsers).values({ email: "coach@example.test", displayName: "Coach Exemplu", role: "ADMIN" }).returning();
    await db.insert(staffUserPermissions).values({ staffUserId: c.id, permission: "training.coach", grantedAt: now });
    const [m] = await db.insert(staffUsers).values({ email: "member@example.test", displayName: "Membru Exemplu", role: "MEMBER" }).returning();
    coach = { id: c.id, role: "ADMIN", permissions: new Set(["training.coach"] as const) };
    member = { id: m.id, role: "MEMBER" };
    planId = await createPlan(db, coach, { titleRo: "Primul semimaraton", titleEn: "First half", descriptionRo: "", descriptionEn: "", startsOn: monday, weeks: "3" }, now);
    workoutId = await createWorkout(db, coach, { planId, day: 0 }, { kind: "intervals", titleRo: "Intervale", titleEn: "Intervals", noteRo: "", noteEn: "", steps: INTERVALS, plannedKm: "", plannedMinutes: "" }, { now });
    await setPlanPublished(db, coach, planId, true, now);
  });

  const at = (params: object = {}) => ({ params: Promise.resolve({ locale: "ro", ...params }) }) as never;
  const asked = (params: object, query: object) => ({ params: Promise.resolve({ locale: "ro", ...params }), searchParams: Promise.resolve(query) }) as never;

  it("without the notice there is no member's tab and no page; the coach still prepares, told why", async () => {
    await approve(false);
    state.cookie = member.id;
    await expect(TrainingPage(at())).rejects.toThrow("NOT_FOUND");
    await expect(PlanPage(at({ planId }))).rejects.toThrow("NOT_FOUND");
    state.cookie = coach.id;
    const page = await html(await CoachPage(at()));
    expect(page).toContain('data-testid="training-not-open"');
    expect(page).toContain("Primul semimaraton");
  });

  it("the coaches' pages are a coach's: a member and an Administrator without the tick get a 404", async () => {
    await approve(true);
    const [admin] = await db.insert(staffUsers).values({ email: "admin@example.test", displayName: "Admin", role: "SUPERADMIN" }).returning();
    for (const id of [member.id, admin.id]) {
      state.cookie = id;
      await expect(CoachPage(at())).rejects.toThrow("NOT_FOUND");
      await expect(CoachPlanPage(at({ planId }))).rejects.toThrow("NOT_FOUND");
      await expect(WorkoutPage(asked({}, { id: workoutId }))).rejects.toThrow("NOT_FOUND");
      expect(await html(await TrainingPage(at()))).not.toContain("/zona-membri/antrenor");
    }
  });

  it("another coach does not open the plan, nor its workout", async () => {
    await approve(true);
    const [second] = await db.insert(staffUsers).values({ email: "second@example.test", displayName: "Second", role: "CONTRIBUTOR" }).returning();
    await db.insert(staffUserPermissions).values({ staffUserId: second.id, permission: "training.coach", grantedAt: now });
    state.cookie = second.id;
    await expect(CoachPlanPage(at({ planId }))).rejects.toThrow("NOT_FOUND");
    await expect(WorkoutPage(asked({}, { id: workoutId }))).rejects.toThrow("NOT_FOUND");
    await expect(WorkoutPage(asked({}, { plan: planId, day: "1" }))).rejects.toThrow("NOT_FOUND");
  });

  it("a member chooses, joins and reads the week: the steps in words, the repeat on one line, the form to say how it was", async () => {
    await approve(true);
    state.cookie = member.id;
    const list = await html(await TrainingPage(at()));
    expect(list).toContain('data-testid="training-plan"');
    const before = await html(await PlanPage(at({ planId })));
    expect(before).toContain('data-testid="training-join"');
    expect(before).toContain("2 × (6 × (400 m + 200 m pauză))");
    expect(before).toContain("4:30–4:45/km");
    expect(before).not.toContain('data-testid="training-log"');
    await joinPlan(db, member, planId, { consented: true, noticeDescribes: true }, now);
    const mine = await html(await TrainingPage(at()));
    expect(mine).toContain('data-testid="training-own-plan"');
    expect(mine).toContain('data-testid="training-log"');
    expect(mine).not.toContain('data-testid="training-plan"');
  });

  it("the coach's plan shows the seven days and who is worth a word, with the member's line; the member's page never another's", async () => {
    await approve(true);
    await joinPlan(db, member, planId, { consented: true, noticeDescribes: true }, now);
    await writeLog(db, member, workoutId, { outcome: "partly", km: "5", effort: "", note: "M-a durut genunchiul." }, now);
    state.cookie = coach.id;
    const page = await html(await CoachPlanPage(at({ planId })));
    expect(page.match(/data-testid="coach-day"/g)).toHaveLength(7);
    expect(page).toContain("M-a durut genunchiul.");
    expect(page).toContain('data-testid="training-attention"');
    const [other] = await db.insert(staffUsers).values({ email: "other@example.test", displayName: "Other", role: "MEMBER" }).returning();
    state.cookie = other.id;
    expect(await html(await PlanPage(at({ planId })))).not.toContain("genunchiul");
  });

  const ON_RUN = { kind: "intervals", titleRo: "Intervale", titleEn: "Intervals", noteRo: "", noteEn: "", steps: INTERVALS, plannedKm: "", plannedMinutes: "" };

  it("a workout put on a club run is on its card for every member, with the way to its plan — while the plan is shown and the notice describes it", async () => {
    await approve(true);
    const run = await seedRun(db);
    state.cookie = member.id;
    expect(await html(await RunsPage(at()))).not.toContain('data-testid="run-workouts"');
    await saveWorkout(db, coach, workoutId, 0, { ...ON_RUN, eventId: run }, { now });
    const page = await html(await RunsPage(at()));
    expect(page.match(/data-testid="run-workouts"/g)).toHaveLength(1);
    expect(page).toContain("2 × (6 × (400 m + 200 m pauză))");
    expect(page).toContain(`/zona-membri/antrenamente/${planId}`);
    state.cookie = coach.id;
    expect(await html(await WorkoutPage(asked({}, { id: workoutId })))).toMatch(new RegExp(`<option value="${run}" selected`));
    await setPlanPublished(db, coach, planId, false, now);
    state.cookie = member.id;
    expect(await html(await RunsPage(at()))).not.toContain('data-testid="run-workouts"');
  });

  it("without the notice a run's card says nothing of its workout", async () => {
    await approve(false);
    await saveWorkout(db, coach, workoutId, 0, { ...ON_RUN, eventId: await seedRun(db) }, { now });
    state.cookie = member.id;
    const page = await html(await RunsPage(at()));
    expect(page).toContain("Alergarea de luni");
    expect(page).not.toContain('data-testid="run-workouts"');
  });

  it("a member's own race stands on its day of the plan, for them alone", async () => {
    await approve(true);
    await joinPlan(db, member, planId, { consented: true, noticeDescribes: true }, now);
    await addRace(db, member, { name: "Crosul Exemplu", raceOn: addDays(monday, 12), place: "", km: "10", link: "", goalTime: "", goalFinish: false, shown: false, goalShown: false }, { club: null, noticeDescribes: true, now });
    state.cookie = member.id;
    expect(await html(await PlanPage(asked({ planId }, { week: "1" })))).not.toContain("Crosul Exemplu");
    const second = await html(await PlanPage(asked({ planId }, { week: "2" })));
    expect(second).toContain('data-testid="training-race"');
    expect(second).toContain("Crosul Exemplu · 10 km");
    state.cookie = coach.id;
    expect(await html(await CoachPlanPage(asked({ planId }, { week: "2" })))).not.toContain("Crosul Exemplu");
  });

  it("the workout's form: a day of the plan, or refused past its end; the steps handed to the editor", async () => {
    await approve(true);
    state.cookie = coach.id;
    const page = await html(await WorkoutPage(asked({}, { id: workoutId })));
    expect(page).toContain('data-testid="workout-steps-editor"');
    expect(page).toContain('value="4:30"');
    await html(await WorkoutPage(asked({}, { plan: planId, day: "20" })));
    await expect(WorkoutPage(asked({}, { plan: planId, day: "21" }))).rejects.toThrow("NOT_FOUND");
    expect(addDays(monday, 0)).toBe(monday);
  });
});
