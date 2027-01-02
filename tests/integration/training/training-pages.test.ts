import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eventTranslations, events } from "@/db/schema/events";
import { memberWorkouts } from "@/db/schema/member-workouts";
import { staffUserPermissions } from "@/db/schema/staff-user-permissions";
import { staffUsers } from "@/db/schema/staff-users";
import { trainingEnrolments } from "@/db/schema/training";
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
/** What a plan's coach presses on its page, and no other coach does. */
const OWN_PRESSES = [ro.Training.add, ro.Training.change, ro.Training.remove, ro.Training.form.fold, ro.Training.delete.fold];
const state = vi.hoisted(() => ({ db: undefined as unknown, cookie: undefined as string | undefined, path: undefined as string | undefined }));
vi.mock("next/cache", async () => (await import("../../helpers/next-cache")).fakeNextCache.module);
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (state.cookie ? { value: state.cookie } : undefined), set() {}, delete() {} }), headers: async () => new Headers(state.path ? { "x-br-path": state.path } : {}) }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  // The calendar's swipe steps the month through the router, which no test mounts.
  useRouter: () => ({ push() {}, refresh() {}, prefetch() {} }),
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

const { default: RunsPage } = await import("@/app/[locale]/members-area/runs/page");
const { default: TrainingPage } = await import("@/app/[locale]/members-area/training/page");
const { default: PlanPage } = await import("@/app/[locale]/members-area/training/[planId]/page");
const { default: CoachPage } = await import("@/app/[locale]/members-area/coach/page");
const { default: CoachPlanPage } = await import("@/app/[locale]/members-area/coach/[planId]/page");
const { default: WorkoutPage } = await import("@/app/[locale]/members-area/coach/workout/page");
const { default: RacesPage } = await import("@/app/[locale]/members-area/races/page");
const { joinPlanAction, leavePlanAction, repeatWeekAction, replyToLogAction, setOwnSeenAction, setPlanPublishedAction } = await import("@/app/[locale]/members-area/training/actions");
const { createPlan, createWorkout, joinPlan, releasePlansOf, replyToLog, savePlan, saveWorkout, setPlanPublished, writeLog } = await import("@/modules/training/service");
const { LEGAL_TEMPLATES } = await import("@/modules/legal-documents/templates/catalogue");
const { changeStaffRole, setStaffPermission } = await import("@/modules/staff-identity/service");
const { addRace } = await import("@/modules/member-races/service");
const { insertLegalDocumentVersion } = await import("@/modules/legal-documents/repository");
const { addDays, daysBetween, mondayOf } = await import("@/modules/training/domain/week");
const { dayKey } = await import("@/modules/events/domain/calendar");
const { activePlansOf, findPlan, listOwnLogs } = await import("@/modules/training/repository");
const { whenWords } = await import("@/modules/training/workout-words");

async function html(node: ReactNode): Promise<string> {
  const provider = createElement(NextIntlClientProvider, { locale: "ro", messages: ro } as unknown as ComponentProps<typeof NextIntlClientProvider>, node);
  const stream = await renderToReadableStream(provider);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<!--.*?-->/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
}


/** One date of a standing weekly run, tomorrow: what the zone's «Alergări de grup» draws, in this week or the next. */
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
  // The club's day, as the pages read it: for two hours after midnight the world's is still yesterday.
  const today = dayKey(now, "Europe/Bucharest");
  const monday = mondayOf(today);
  let coach: { id: string; role: "ADMIN"; permissions: ReadonlySet<"training.coach"> };
  let member: { id: string; role: "MEMBER" };
  let planId: string;
  let workoutId: string;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    state.db = db;
  });
  afterAll(async () => close());

  /** The notice in force, with the plans in it or not, and without the other parts named. */
  async function approve(describes: boolean, ...without: string[]) {
    const gone = describes ? without : ["trainingPlans", ...without];
    const body = (from: LegalDocumentBody) => JSON.parse(gone.reduce((text, marker) => text.replaceAll(`{{${marker}}}`, ""), JSON.stringify(from))) as LegalDocumentBody;
    const translations = [
      { locale: "ro" as const, title: "C", body: body(privacyNoticeRo) },
      { locale: "en" as const, title: "P", body: body(privacyNoticeEn) },
    ];
    await insertLegalDocumentVersion(db, { key: "PRIVACY_NOTICE", version: 1, effectiveAt: new Date(now.getTime() - 86_400_000), isApproved: true, contentSha256: computeContentHash(translations), translations, now });
  }

  beforeEach(async () => {
    await resetTables(db);
    state.path = undefined;
    const [c] = await db.insert(staffUsers).values({ email: "coach@example.test", displayName: "Coach Exemplu", role: "ADMIN" }).returning();
    await db.insert(staffUserPermissions).values({ staffUserId: c.id, permission: "training.coach", grantedAt: now });
    const [m] = await db.insert(staffUsers).values({ email: "member@example.test", displayName: "Membru Exemplu", role: "MEMBER" }).returning();
    coach = { id: c.id, role: "ADMIN", permissions: new Set(["training.coach"] as const) };
    member = { id: m.id, role: "MEMBER" };
    planId = await createPlan(db, coach, { titleRo: "Primul semimaraton", titleEn: "First half", descriptionRo: "", descriptionEn: "", startsOn: monday, weeks: "3" }, now);
    workoutId = await createWorkout(db, coach, { planId, day: 0 }, { kind: "intervals", titleRo: "Intervale", titleEn: "Intervals", noteRo: "", noteEn: "", steps: INTERVALS, plannedKm: "", plannedMinutes: "" }, { now });
    await setPlanPublished(db, coach, planId, true, now);
  });

  const joining = () => ({ consented: true, coachId: coach.id, noticeDescribes: true });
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
    expect(page).not.toContain('data-testid="coach-people"');
  });

  it("the coaches' pages are a coach's: a member and a colleague without the tick get a 404", async () => {
    await approve(true);
    const [volunteer] = await db.insert(staffUsers).values({ email: "volunteer@example.test", displayName: "Volunteer", role: "MODERATOR" }).returning();
    for (const id of [member.id, volunteer.id]) {
      state.cookie = id;
      await expect(CoachPage(at())).rejects.toThrow("NOT_FOUND");
      await expect(CoachPlanPage(at({ planId }))).rejects.toThrow("NOT_FOUND");
      await expect(WorkoutPage(asked({}, { id: workoutId }))).rejects.toThrow("NOT_FOUND");
      expect(await html(await TrainingPage(at()))).not.toContain("/zona-membri/antrenor");
    }
  });

  it("an Administrator opens them without the tick, and reads what any other coach does: nobody's name or words (§1190)", async () => {
    await approve(true);
    await joinPlan(db, member, planId, joining(), now);
    await writeLog(db, member, workoutId, { outcome: "partly", km: "5", effort: "", note: "M-a durut genunchiul." }, now);
    const [admin] = await db.insert(staffUsers).values({ email: "admin@example.test", displayName: "Admin", role: "ADMIN" }).returning();
    state.cookie = admin.id;
    expect(await html(await TrainingPage(at()))).toContain('href="/ro/zona-membri/antrenor"');
    expect(await html(await CoachPage(at()))).toMatch(/data-testid="coach-other-plan"[\s\S]*Primul semimaraton/);
    const page = await html(await CoachPlanPage(at({ planId })));
    expect(page).toContain('data-testid="training-not-yours"');
    for (const word of ["Membru Exemplu", "genunchiul"]) expect(page).not.toContain(word);
    await expect(WorkoutPage(asked({}, { id: workoutId }))).rejects.toThrow("NOT_FOUND");
  });

  it("another coach reads the plan, a draft too, and copies it: no other press is on it, nobody's name or words, and its workout is not theirs to open (§1179)", async () => {
    await approve(true);
    await joinPlan(db, member, planId, joining(), now);
    await writeLog(db, member, workoutId, { outcome: "partly", km: "5", effort: "", note: "M-a durut genunchiul." }, now);
    const [second] = await db.insert(staffUsers).values({ email: "second@example.test", displayName: "Second", role: "CONTRIBUTOR" }).returning();
    await db.insert(staffUserPermissions).values({ staffUserId: second.id, permission: "training.coach", grantedAt: now });
    state.cookie = second.id;
    for (const shown of [true, false]) {
      if (!shown) await setPlanPublished(db, coach, planId, false, now);
      const zone = await html(await CoachPage(at()));
      expect(zone).not.toContain('data-testid="coach-plan"');
      expect(zone).toMatch(/data-testid="coach-other-plan"[\s\S]*Primul semimaraton[\s\S]*Antrenor: Coach Exemplu/);
      const page = await html(await CoachPlanPage(at({ planId })));
      expect(page).toContain('data-testid="coach-reading"');
      expect(page).toContain('data-testid="training-not-yours"');
      expect(page.match(/data-testid="coach-day"/g)).toHaveLength(7);
      expect(page).toContain("2 × (6 × (400 m + 200 m pauză))");
      expect(page).not.toContain("Membru Exemplu");
      expect(page).not.toContain("genunchiul");
      expect(page).not.toContain("/zona-membri/antrenor/antrenament");
      // Of the plan's own forms the copy alone is there; the others beside it are the frame's.
      expect(page).toContain(ro.Training.copy.action);
      expect(page).toContain(shown ? ro.Training.audience.nowMembers : ro.Training.audience.nowLink);
      expect(page).not.toContain('data-testid="plan-audience"');
      for (const press of OWN_PRESSES) expect(page).not.toContain(`${press}<`);
    }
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
    await joinPlan(db, member, planId, joining(), now);
    // The page opens on today (§1177); the workout stands on its own day, a press away on the calendar and in the week.
    const mine = await html(await TrainingPage(asked({}, { day: monday })));
    expect(mine).toContain('data-testid="training-own-plan"');
    expect(mine).toMatch(/data-testid="my-week"[\s\S]*data-testid="my-day"[\s\S]*data-testid="training-log"/);
    expect(mine).not.toContain('data-testid="training-plan"');
  });

  it("the coach's plan shows the seven days and who is worth a word, with the member's line; the member's page never another's", async () => {
    await approve(true);
    await joinPlan(db, member, planId, joining(), now);
    await writeLog(db, member, workoutId, { outcome: "partly", km: "5", effort: "", note: "M-a durut genunchiul." }, now);
    state.cookie = coach.id;
    const page = await html(await CoachPlanPage(at({ planId })));
    for (const press of OWN_PRESSES) expect(page).toContain(`${press}<`);
    expect(page.match(/data-testid="coach-day"/g)).toHaveLength(7);
    expect(page).toContain("M-a durut genunchiul.");
    expect(page).toContain('data-testid="training-attention"');
    const [other] = await db.insert(staffUsers).values({ email: "other@example.test", displayName: "Other", role: "MEMBER" }).returning();
    state.cookie = other.id;
    expect(await html(await PlanPage(at({ planId })))).not.toContain("genunchiul");
  });

  /** Where a press or a page sent the reader. */
  async function sentTo(going: Promise<unknown>): Promise<string> {
    try {
      await going;
    } catch (error) {
      return ((error as { digest?: string }).digest ?? String(error)).split(";")[2];
    }
    throw new Error("expected a redirect");
  }
  const press = (action: (form: FormData) => Promise<void>, fields: Record<string, string>) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({ uiLocale: "ro", planId, ...fields })) form.set(name, value);
    return sentTo(action(form));
  };

  it("a plan off the list since: its member still reads and leaves it, and finds, out of it, the press that deletes what they wrote; only its link opens it (§1167, §1182)", async () => {
    await approve(true);
    await joinPlan(db, member, planId, joining(), now);
    await writeLog(db, member, workoutId, { outcome: "done", km: "5", effort: "", note: "M-a durut genunchiul." }, now);
    await setPlanPublished(db, coach, planId, false, now);
    const [other] = await db.insert(staffUsers).values({ email: "other@example.test", displayName: "Other", role: "MEMBER" }).returning();
    state.cookie = other.id;
    expect(await html(await TrainingPage(at()))).not.toContain(planId);
    const byLink = await html(await PlanPage(at({ planId })));
    expect(byLink).toContain('data-testid="training-join"');
    expect(byLink).toMatch(/Antrenor: Coach Exemplu<[\s\S]*data-testid="plan-seen-by"[\s\S]*Îl vede doar cine are linkul<[\s\S]*data-testid="plan-head"[\s\S]*3 săptămâni/);
    expect(byLink).not.toContain("genunchiul");
    state.cookie = member.id;
    expect(await html(await TrainingPage(at()))).toContain('data-testid="training-own-plan"');
    const hidden = await html(await PlanPage(at({ planId })));
    expect(hidden).toContain('data-testid="training-leave"');
    expect(hidden).toContain("Coach Exemplu nu mai vede ce ai scris. Poți intra din nou oricând, din linkul planului.");
    expect(hidden).not.toContain('data-testid="training-join"');

    expect(await press(leavePlanAction, {})).toBe(`/ro/zona-membri/antrenamente?training=left#training-outcome`);
    expect(await html(await TrainingPage(at()))).toContain(`/zona-membri/antrenamente/${planId}`);
    const left = await html(await PlanPage(at({ planId })));
    expect(left).toContain("M-a durut genunchiul.");
    expect(left).toContain('data-testid="training-erase"');
    expect(left).not.toContain('data-testid="training-log"');
    expect(await press(leavePlanAction, { erase: "on" })).toContain("training=erased");
    expect(await html(await TrainingPage(at()))).not.toContain(planId);
    // Nobody leads it any more: its link opens nothing to somebody with no words in it.
    await db.transaction((tx) => releasePlansOf(tx, coach.id, now));
    await expect(PlanPage(at({ planId }))).rejects.toThrow("NOT_FOUND");
  });

  it("a plan's coach chooses who finds it, whoever has its link or every member, and sends the link; whoever opens it signed out comes back to it (§1182)", async () => {
    await approve(true);
    const [other] = await db.insert(staffUsers).values({ email: "other@example.test", displayName: "Other", role: "MEMBER" }).returning();
    /** The box ticked among the two, by its value. */
    const ticked = (page: string) => /<input(?=[^>]*name="on")(?=[^>]*checked="")[^>]*value="([01])"/.exec(page.replace(/<input([^>]*)>/g, (_, inside: string) => `<input${inside.split(/ (?=[a-z-]+=)/).sort().join(" ")}>`))?.[1];
    for (const [on, said, listed] of [["0", "Îl vede doar cine are linkul", false], ["1", "Îl văd toți membrii", true]] as const) {
      state.cookie = coach.id;
      await press(setPlanPublishedAction, { on });
      const page = await html(await CoachPlanPage(at({ planId })));
      expect(page).toMatch(new RegExp(`data-testid="plan-audience"[\\s\\S]*${said}`));
      expect(ticked(page), said).toBe(on);
      expect(page).toContain('data-testid="send"');
      state.cookie = other.id;
      expect((await html(await TrainingPage(at()))).includes(planId), said).toBe(listed);
      expect(await html(await PlanPage(at({ planId })))).toContain('data-testid="training-join"');
    }
    expect(await press(joinPlanAction, { consent: "on", coachId: coach.id })).toContain("training=joined");
    state.cookie = undefined;
    expect(await sentTo(PlanPage(at({ planId })))).toContain(planId);
  });

  it("a plan left without a coach: its member is told and writes for themselves; another coach takes it over and reads nobody before they agree (§1167)", async () => {
    await approve(true);
    await joinPlan(db, member, planId, joining(), now);
    await writeLog(db, member, workoutId, { outcome: "partly", km: "5", effort: "", note: "M-a durut genunchiul." }, now);
    const [admin, second] = await db
      .insert(staffUsers)
      .values([
        { email: "admin@example.test", displayName: "Admin", role: "SUPERADMIN" },
        { email: "second@example.test", displayName: "Al Doilea", role: "ADMIN" },
      ])
      .returning();
    await db.insert(staffUserPermissions).values({ staffUserId: second.id, permission: "training.coach", grantedAt: now });
    await replyToLog(db, coach, (await listOwnLogs(db, planId, member.id)).get(workoutId)?.id ?? "", { reply: "Odihnește-te două zile." }, now);
    state.cookie = coach.id;
    expect(await html(await CoachPlanPage(at({ planId })))).toContain("I-ai răspuns: Odihnește-te două zile.");
    await changeStaffRole(db, admin, coach.id, "CONTRIBUTOR");
    await setStaffPermission(db, admin, { targetId: coach.id, permission: "training.coach", on: false, now });

    state.cookie = member.id;
    const orphan = await html(await PlanPage(at({ planId })));
    expect(orphan).toContain('data-testid="training-no-coach"');
    expect(orphan).toContain("Comentariu (opțional)");
    expect(orphan).not.toContain("Coach Exemplu");
    // Said on a week with nothing in it too (§1167).
    const bare = await html(await PlanPage(asked({ planId }, { week: "2" })));
    expect(bare).toContain('data-testid="training-week-empty"');
    expect(bare).toContain('data-testid="training-no-coach"');
    state.cookie = second.id;
    const free = await html(await CoachPlanPage(at({ planId })));
    expect(free).toContain('data-testid="training-no-coach"');
    // Nobody could join by it yet: whoever chooses who sees the plan leads it, and then has a link to send.
    expect(free).not.toContain('data-testid="send"');
    expect(free).toContain("Cine e în plan (1)");
    expect(free).not.toMatch(/genunchiul|Membru Exemplu/);

    expect(await press(setPlanPublishedAction, { on: "1" })).toContain("training=published");
    expect(await html(await CoachPlanPage(at({ planId })))).not.toMatch(/genunchiul|Membru Exemplu/);
    // The way in names the new coach, says they read what is already there, and stands beside the press that deletes it.
    state.cookie = member.id;
    const again = await html(await PlanPage(at({ planId })));
    expect(again).toContain('data-testid="training-join-already"');
    expect(again).toContain('data-testid="training-erase"');
    expect(await press(joinPlanAction, { consent: "on", coachId: coach.id })).toContain("training=consentMissing");
    expect(await press(joinPlanAction, { consent: "on", coachId: second.id })).toContain("training=joined");
    state.cookie = second.id;
    const taken = await html(await CoachPlanPage(at({ planId })));
    expect(taken).toContain("M-a durut genunchiul.");
    // The first coach's answer is there as theirs, never as this one's to send again (§1167).
    expect(taken).toMatch(/data-testid="training-earlier-reply"[^>]*><b>Antrenorul:<\/b> Odihnește-te două zile\./);
    expect(taken).not.toContain("I-ai răspuns");
    expect(taken).not.toContain('value="Odihnește-te');
  });

  it("the coach's own page reads nobody's words while the notice in force does not describe the plans (BR-REQ-053-01)", async () => {
    await approve(false);
    await joinPlan(db, member, planId, joining(), now);
    await writeLog(db, member, workoutId, { outcome: "done", km: "5", effort: "", note: "M-a durut genunchiul." }, now);
    state.cookie = coach.id;
    expect(await html(await CoachPlanPage(at({ planId })))).not.toContain("genunchiul");
    expect(await html(await CoachPage(at()))).not.toMatch(/genunchiul|Membru Exemplu/);
  });

  it("a coach who owes the team's undertaking is sent to it from the tab, and a press does nothing until they accept (§1006, §1167)", async () => {
    await approve(true);
    const [colleague] = await db.insert(staffUsers).values({ email: "volunteer@example.test", displayName: "Voluntar", role: "CONTRIBUTOR" }).returning();
    await db.insert(staffUserPermissions).values({ staffUserId: colleague.id, permission: "training.coach", grantedAt: now });
    const mine = await createPlan(db, { ...coach, id: colleague.id }, { titleRo: "Al meu", titleEn: "Mine", descriptionRo: "", descriptionEn: "", startsOn: monday, weeks: "3" }, now);
    const translations = (["ro", "en"] as const).map((locale) => ({ locale, ...LEGAL_TEMPLATES.STAFF_DATA_AGREEMENT[locale] }));
    await insertLegalDocumentVersion(db, { key: "STAFF_DATA_AGREEMENT", version: 1, effectiveAt: new Date(now.getTime() - 86_400_000), isApproved: true, contentSha256: computeContentHash(translations), translations, now });
    state.cookie = colleague.id;
    state.path = "/ro/zona-membri/antrenor";
    expect(await sentTo(CoachPage(at()))).toBe("/ro/admin/acord?returnTo=%2Fro%2Fzona-membri%2Fantrenor");
    // Their own zone, as a member's, asks nothing.
    expect(await html(await TrainingPage(at()))).toContain("/ro/zona-membri/antrenor");
    expect(await press(setPlanPublishedAction, { planId: mine, on: "1" })).toBe("/ro/zona-membri/antrenor");
    expect(await findPlan(db, mine)).toMatchObject({ publishedAt: null });
    // An Administrator is never asked.
    state.cookie = coach.id;
    expect(await html(await CoachPage(at()))).toContain("Primul semimaraton");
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
    await joinPlan(db, member, planId, joining(), now);
    await addRace(db, member, { name: "Crosul Exemplu", raceOn: addDays(monday, 12), place: "", km: "10", link: "", goalTime: "", goalFinish: false, shown: false, goalShown: false }, { club: null, noticeDescribes: true, now });
    state.cookie = member.id;
    // The plan leads to it and its calendar has it, whatever week is open under them (§1190); the week, on its own day alone.
    const first = await html(await PlanPage(asked({ planId }, { week: "1" })));
    expect(first).toMatch(/data-testid="plan-race"[\s\S]*Crosul Exemplu[\s\S]*data-testid="plan-calendar"[\s\S]*: Crosul Exemplu, 10 km, Cursă"/);
    expect(first).not.toContain('data-testid="training-race"');
    const second = await html(await PlanPage(asked({ planId }, { week: "2" })));
    expect(second).toContain('data-testid="training-race"');
    expect(second).toContain("Crosul Exemplu · 10 km");
    state.cookie = coach.id;
    expect(await html(await CoachPlanPage(asked({ planId }, { week: "2" })))).not.toContain("Crosul Exemplu");
  });

  /** A plan's page, whole, for whoever is signed in: by its calendar, or as the tree. */
  const whole = async (as: string, query: object = {}) => {
    state.cookie = as;
    const Page = as === member.id ? PlanPage : CoachPlanPage;
    return html(await Page(asked({ planId }, query)));
  };
  /** The calendar's day by its number, from 0: what its cell holds. */
  const dayOn = (page: string, day: number) => page.split('data-testid="plan-calendar"')[1].split("</table>")[0].split("<td").slice(1)[day];

  it("a plan whole on a calendar up to its race: a day opens its week, a free one takes a workout from its coach alone (§1190)", async () => {
    await approve(true);
    await createWorkout(db, coach, { planId, day: 19 }, { kind: "race", titleRo: "Crosul Exemplu", titleEn: "Example race", noteRo: "", noteEn: "", steps: "[]", plannedKm: "21,1", plannedMinutes: "" }, { now });
    const page = await whole(coach.id);
    expect(page).toMatch(/data-testid="plan-head"[\s\S]*3 săptămâni · 2 antrenamente/);
    expect(page).toMatch(new RegExp(`data-testid="plan-race"[\\s\\S]*week=3#day-19"[\\s\\S]*Crosul Exemplu[\\s\\S]*21,1 km · peste ${daysBetween(today, addDays(monday, 19))} `));
    expect(page.split('data-testid="plan-calendar"')[1].split("</table>")[0].match(/<td/g)).toHaveLength(21);
    // On a Monday that day is today, and its link says so between its name and its address.
    expect(dayOn(page, 0)).toMatch(new RegExp(`<a aria-label="[^"]*: Intervale, [^"]* km"[^>]* href="/ro/zona-membri/antrenor/${planId}\\?week=1#day-0"`));
    expect(dayOn(page, 19)).toMatch(/aria-label="[^"]*: Crosul Exemplu, 21,1 km, Cursă"/);
    expect(dayOn(page, 1)).toContain(`/zona-membri/antrenor/antrenament?plan=${planId}&amp;day=1"`);
    // The week asked for is the one under it; a day asked for by its link stands in it.
    const third = await whole(coach.id, { week: "3" });
    expect(third).toContain('id="day-19"');
    expect(third).not.toContain('id="day-0"');

    // Its member has the same calendar with how each went, and nothing to put on it.
    await joinPlan(db, member, planId, joining(), now);
    const before = await whole(member.id);
    expect(dayOn(before, 1)).not.toContain("<a");
    await writeLog(db, member, workoutId, { outcome: "done", km: "9", effort: "", note: "" }, now);
    expect(dayOn(await whole(member.id), 0)).toMatch(/aria-label="[^"]*: Intervale, 9 km, Făcut"/);
    // One person's plan is that person's: its coach has the same marks. In a group's nobody's stand for the group's (§1194).
    expect(dayOn(await whole(coach.id), 0)).toMatch(/aria-label="[^"]*: Intervale, 9 km, Făcut"/);
    const [second] = await db.insert(staffUsers).values({ email: "second@example.test", displayName: "Second", role: "MEMBER" }).returning();
    await joinPlan(db, { id: second.id, role: "MEMBER" }, planId, joining(), now);
    expect(dayOn(await whole(coach.id), 0)).not.toContain("Făcut");
  });

  /** The coach writes a race at «Curse» and the plan leads to it (§1199): on the last Saturday of its three weeks. */
  async function leadingTo(shown: boolean): Promise<string> {
    const raceId = await addRace(db, coach, { name: "Semimaratonul Exemplu", raceOn: addDays(monday, 19), place: "", km: "21,1", link: "", goalTime: "1:55:30", goalFinish: false, shown, goalShown: false }, { club: null, noticeDescribes: true, now });
    await savePlan(db, coach, planId, 1, { titleRo: "Primul semimaraton", titleEn: "First half", descriptionRo: "", descriptionEn: "", startsOn: monday, weeks: "3", raceId }, now);
    return raceId;
  }
  const races = async (as: string, query: object = {}) => {
    state.cookie = as;
    return html(await RacesPage(asked({}, query)));
  };
  /** From one mark to the next, of what a page drew. */
  const part = (page: string, from: string, to = "data-testid=") => (page.split(from)[1] ?? "").split(to)[0];

  it("the race its coach chose stands over the plan, on its day and in the lists, and from «Curse» the way is back to the plan (§1199)", async () => {
    await approve(true);
    const raceId = await leadingTo(true);
    const days = daysBetween(today, addDays(monday, 19));
    // Each is led to where it stands at «Curse» for them: among the coach's own, and among everybody's for the others.
    for (const [as, href] of [[coach.id, `/ro/zona-membri/curse#race-${raceId}`], [member.id, `/ro/zona-membri/curse?view=all#common-${raceId}`]] as const) {
      const page = await whole(as, { week: "3" });
      const head = part(page, 'data-testid="plan-race"', 'data-testid="plan-views"');
      expect(head).toMatch(new RegExp(`href="${href.replace("?", "\\?")}"[\\s\\S]*Semimaratonul Exemplu[\\s\\S]*21,1 km · peste ${days} `));
      expect(dayOn(page, 19)).toMatch(/aria-label="[^"]*: Semimaratonul Exemplu, 21,1 km, Cursă"/);
      expect(part(page, 'data-testid="training-race"', "</a>")).toMatch(/Cursa planului[\s\S]*Semimaratonul Exemplu · 21,1 km/);
      // Everybody reads it, so nobody is told that they alone do; what the coach wants of it is theirs to show, and was not ticked.
      expect(head).not.toContain("vezi doar tu");
      expect(page).not.toContain("1:55:30");
    }
    state.cookie = member.id;
    expect(part(await html(await TrainingPage(at())), 'data-testid="plan-leads-to"')).toMatch(/Semimaratonul Exemplu[\s\S]*21,1 km/);
    state.cookie = coach.id;
    expect(part(await html(await CoachPage(at())), 'data-testid="plan-leads-to"')).toMatch(/Semimaratonul Exemplu[\s\S]*21,1 km/);
    expect(part(await whole(coach.id, { view: "weeks" }), 'data-testid="plan-leads-to"')).toContain("Semimaratonul Exemplu");

    const ways = (page: string) => [...page.matchAll(/<a[^>]*data-testid="race-plan"[^>]*>[\s\S]*?<\/a>/g)].map(([link]) => [/href="([^"]+)"/.exec(link)?.[1], link.replace(/<[^>]+>/g, "")]);
    const said = "Plan de antrenament: Primul semimaraton";
    // Once on the coach's own line, and once under «Cine unde merge», where the others find it.
    expect(ways(await races(coach.id))).toEqual([[`/ro/zona-membri/antrenor/${planId}`, said], [`/ro/zona-membri/antrenor/${planId}`, said]]);
    expect(ways(await races(member.id, { view: "all" }))).toEqual([[`/ro/zona-membri/antrenamente/${planId}`, said]]);

    // The coach chooses it in the plan's form, where it stands chosen.
    const form = part(await whole(coach.id), 'data-testid="training-plan-form"', "</form>");
    expect(form).toMatch(new RegExp(`<optgroup label="Cursele tale"><option value="${raceId}" selected="">Semimaratonul Exemplu · [^<]* · 21,1 km</option></optgroup>`));
  });

  it("a race not ticked «Publică» is read at the plan by the coach who wrote it, told so, and by nobody else (§1199, BR-REQ-053-01)", async () => {
    await approve(true);
    await leadingTo(false);
    await joinPlan(db, member, planId, joining(), now);
    const [admin] = await db.insert(staffUsers).values({ email: "admin@example.test", displayName: "Admin", role: "ADMIN" }).returning();
    expect(part(await whole(coach.id), 'data-testid="plan-race"', 'data-testid="plan-views"')).toMatch(/Semimaratonul Exemplu[\s\S]*vezi doar tu/);
    for (const as of [member.id, admin.id]) {
      for (const view of ["calendar", "weeks"]) expect(await whole(as, { view, week: "3" })).not.toContain("Semimaratonul Exemplu");
      expect(await races(as, { view: "all" })).not.toMatch(/Semimaratonul Exemplu|race-plan/);
      state.cookie = as;
      expect(await html(await TrainingPage(at()))).not.toContain("Semimaratonul Exemplu");
    }
    state.cookie = admin.id;
    expect(await html(await CoachPage(at()))).not.toContain("Semimaratonul Exemplu");
  });

  it("under a notice that says nothing of the members' races, no plan says its race and none is chosen; the save leaves it where it was (§1199, BR-REQ-053-01)", async () => {
    await approve(true, "memberRaces");
    const raceId = await leadingTo(true);
    const page = await whole(coach.id);
    expect(page).toContain('data-testid="training-plan-form"');
    expect(page).not.toMatch(/Semimaratonul Exemplu|name="raceId"/);
    expect(await whole(member.id)).not.toContain("Semimaratonul Exemplu");
    await savePlan(db, coach, planId, 2, { titleRo: "Alt nume", titleEn: "Another name", descriptionRo: "", descriptionEn: "", startsOn: monday, weeks: "3" }, now);
    expect(await findPlan(db, planId)).toMatchObject({ raceId, titleRo: "Alt nume" });
  });

  it("each workout says when it was put there and, once changed, when; the plan the last change in it; a line and its answer, when each was written (§1199)", async () => {
    await approve(true);
    await joinPlan(db, member, planId, joining(), now);
    const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
    const shown = async (as: string) => {
      const page = await whole(as, { week: "1" });
      const day = as === member.id ? 'data-testid="training-workout"' : 'data-testid="coach-day"';
      return [part(page, 'data-testid="plan-head"', 'data-testid="plan-views"'), page.split(day)[1]].map((drawn) => /data-testid="when-changed"[^>]*>([^<]*)</.exec(drawn)?.[1]);
    };
    const [put, changed] = [`Adăugat: ${whenWords(now, "ro")}`, `Actualizat: ${whenWords(later(30), "ro")}`];
    for (const as of [member.id, coach.id]) expect(await shown(as)).toEqual([put, put]);
    await saveWorkout(db, coach, workoutId, 0, { kind: "intervals", titleRo: "Intervale", titleEn: "Intervals", noteRo: "Pe pistă.", noteEn: "On the track.", steps: INTERVALS, plannedKm: "", plannedMinutes: "" }, { now: later(30) });
    for (const as of [member.id, coach.id]) expect(await shown(as)).toEqual([changed, changed]);

    await writeLog(db, member, workoutId, { outcome: "done", km: "9", effort: "", note: "A mers bine." }, later(60));
    const log = (await listOwnLogs(db, planId, member.id)).get(workoutId);
    await replyToLog(db, coach, log?.id ?? "", { reply: "Bravo." }, later(90));
    const saidAt = (minutes: number) => `data-testid="said-at">${whenWords(later(minutes), "ro", { apart: true })}<`;
    for (const as of [member.id, coach.id]) {
      const page = await whole(as, { week: "1" });
      expect(page).toMatch(new RegExp(`A mers bine\\.<small[^>]*${saidAt(60)}`));
      expect(page).toMatch(new RegExp(`Bravo\\.<small[^>]*${saidAt(90)}`));
    }
  });

  it("«Pe cine antrenezi» stands first for a coach: everybody in their plans, the week each had, why one is worth a word, their line and the box to answer in; nobody else's people (§1194)", async () => {
    await approve(true);
    state.cookie = coach.id;
    expect(await html(await CoachPage(at()))).toContain('data-testid="coach-people-empty"');
    await joinPlan(db, member, planId, joining(), now);
    await writeLog(db, member, workoutId, { outcome: "partly", km: "5", effort: "", note: "M-a durut genunchiul." }, now);
    const page = await html(await CoachPage(at()));
    expect(page).toMatch(/data-testid="coach-people"[\s\S]*data-testid="coach-person"[\s\S]*Membru Exemplu<[\s\S]*Ți-a scris<[\s\S]*făcut 1 din 1 · 5 km din [\s\S]*M-a durut genunchiul\.[\s\S]*data-testid="training-answer"[\s\S]*data-testid="coach-plan"/);
    // The name opens the plan as they have it, the day that day of it.
    expect(page).toContain(`href="/ro/zona-membri/antrenor/${planId}?who=${member.id}&amp;week=1"`);
    expect(page).toMatch(new RegExp(`<a aria-label="Membru Exemplu, luni, [^"]*: Intervale, 5 km, Pe jumătate" href="[^"]*who=${member.id}&amp;week=1#day-0"`));
    // The week before: still theirs, the plan to start, and nobody is worth a word of a week gone by.
    const before = await html(await CoachPage(asked({}, { from: addDays(monday, -3) })));
    expect(before).toMatch(/Membru Exemplu<[\s\S]*începe luni, /);
    expect(before).not.toMatch(/Ți-a scris|genunchiul/);
    // What is no day is this week's.
    expect(await html(await CoachPage(asked({}, { from: "azi" })))).toContain("Ți-a scris<");

    const [second] = await db.insert(staffUsers).values({ email: "second@example.test", displayName: "Second", role: "CONTRIBUTOR" }).returning();
    await db.insert(staffUserPermissions).values({ staffUserId: second.id, permission: "training.coach", grantedAt: now });
    state.cookie = second.id;
    expect(await html(await CoachPage(at()))).not.toMatch(/Membru Exemplu|genunchiul/);
    state.cookie = member.id;
    await press(leavePlanAction, {});
    state.cookie = coach.id;
    expect(await html(await CoachPage(at()))).not.toMatch(/Membru Exemplu|genunchiul/);
  });

  it("an answer given from there, from one person's plan or from the group's week comes back to that very place (§1194)", async () => {
    await approve(true);
    await joinPlan(db, member, planId, joining(), now);
    await writeLog(db, member, workoutId, { outcome: "done", km: "", effort: "", note: "A mers." }, now);
    const logId = (await listOwnLogs(db, planId, member.id)).get(workoutId)?.id ?? "";
    state.cookie = coach.id;
    const reply = { logId, reply: "Bravo." };
    expect(await press(replyToLogAction, { ...reply, planId: "", from: monday, who: member.id })).toBe(`/ro/zona-membri/antrenor?training=replied&from=${monday}#person-${member.id}`);
    expect(await press(replyToLogAction, { ...reply, week: "0", who: member.id })).toBe(`/ro/zona-membri/antrenor/${planId}?training=replied&week=1&who=${member.id}#week`);
    expect(await press(replyToLogAction, { ...reply, week: "0", who: "https://example.test", from: "azi" })).toBe(`/ro/zona-membri/antrenor/${planId}?training=replied&week=1#group`);
    const page = await html(await CoachPage(at()));
    expect(page).toContain("I-ai răspuns: Bravo.");
    expect(page).not.toContain("Ți-a scris<");
  });

  it("a coach follows one of a group by name, through the calendar, the days and the tree: that one's marks and words alone; a name from outside opens the group (§1194)", async () => {
    await approve(true);
    const [second] = await db.insert(staffUsers).values({ email: "second@example.test", displayName: "Al Doilea", role: "MEMBER" }).returning();
    for (const [id, note] of [[member.id, "M-a durut genunchiul."], [second.id, "A mers bine."]] as const) {
      await joinPlan(db, { id, role: "MEMBER" }, planId, joining(), now);
      await writeLog(db, { id, role: "MEMBER" }, workoutId, { outcome: id === member.id ? "partly" : "done", km: "5", effort: "4", note }, now);
    }
    const group = await whole(coach.id);
    expect(group).toMatch(/data-testid="coach-followed"[\s\S]*aria-current="page"[\s\S]*Toată grupa[\s\S]*Al Doilea[\s\S]*Membru Exemplu/);
    expect(group.match(/data-testid="training-group-member"/g)).toHaveLength(2);
    const one = await whole(coach.id, { who: member.id });
    expect(dayOn(one, 0)).toMatch(/aria-label="[^"]*: Intervale, 5 km, Pe jumătate"[^>]* href="[^"]*who=/);
    expect(one).toMatch(/data-testid="training-workout"[\s\S]*Cum l-a simțit: Greu \(4 din 5\)[\s\S]*data-testid="training-their-word"[^>]*><b>Membru Exemplu:<\/b> M-a durut genunchiul\.[\s\S]*data-testid="training-answer"/);
    expect(one).toContain(ro.Training.coached.shared);
    expect(one).not.toMatch(/A mers bine|data-testid="training-group-member"/);
    expect(await whole(coach.id, { who: member.id, view: "weeks" })).toMatch(/data-testid="plan-tree-workout"[\s\S]*Pe jumătate/);
    for (const who of [coach.id, "nimeni", [member.id, second.id]]) expect((await whole(coach.id, { who })).match(/data-testid="training-group-member"/g)).toHaveLength(2);
    // Another coach who types the name reads the plan, and of nobody in it.
    const [third] = await db.insert(staffUsers).values({ email: "third@example.test", displayName: "Third", role: "ADMIN" }).returning();
    expect(await whole(third.id, { who: member.id })).not.toMatch(/genunchiul|Membru Exemplu|data-testid="coach-followed"/);
  });

  /** The gym they put in alone on the plan's first Wednesday, with a line for themselves. */
  const putInAlone = () => db.insert(memberWorkouts).values({ staffUserId: member.id, day: addDays(monday, 2), kind: "strength", title: "Picioare", outcome: "done", seconds: 2400, effort: 4, note: "M-a durut genunchiul." });
  const formOf = (fields: Record<string, string>) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({ uiLocale: "ro", planId, ...fields })) form.set(name, value);
    return form;
  };

  it("what a member puts in alone is on their coach's pages by their tick alone, said to be theirs; never their line, how it felt, or anything once it is taken back (§1195)", async () => {
    await approve(true);
    await joinPlan(db, member, planId, joining(), now);
    await putInAlone();
    // The plan they are in asks them, by the coach's name; not ticked, they alone see it.
    expect(await whole(member.id)).toMatch(/data-testid="own-seen"[\s\S]*Coach Exemplu vede și ce îmi pun eu în calendar: sală, yoga, alergări[\s\S]*Acum le vezi doar tu\./);
    const coached = async () => {
      state.cookie = coach.id;
      return { week: await html(await CoachPage(at())), plan: await whole(coach.id), followed: await whole(coach.id, { who: member.id }) };
    };
    for (const page of Object.values(await coached())) expect(page).not.toMatch(/Picioare|Pus de alergător/);

    state.cookie = member.id;
    await setOwnSeenAction(formOf({ on: "on" }));
    const mine = await html(await TrainingPage(at()));
    expect(mine).toMatch(/data-testid="put-legend"[\s\S]*Pus de mine[\s\S]*vezi tu și antrenorul planului[\s\S]*href="\/ro\/zona-membri\/setari#who-sees"/);
    const seen = await coached();
    expect(seen.week).toMatch(/aria-label="Membru Exemplu, miercuri, [^"]*: Picioare, Făcut, Pus de alergător"/);
    expect(dayOn(seen.plan, 2)).toMatch(/aria-label="[^"]*: Picioare, Făcut, Pus de alergător"/);
    expect(seen.plan).toMatch(/data-testid="coach-own"[\s\S]*Picioare<[\s\S]*Pus de alergător[\s\S]*Sală, forță · 40 min · Făcut/);
    for (const page of Object.values(seen)) expect(page).not.toMatch(/genunchiul|Cum l-a simțit/);

    // In a group it is on that one's card, and the group's days have nobody's.
    const [second] = await db.insert(staffUsers).values({ email: "second@example.test", displayName: "Al Doilea", role: "MEMBER" }).returning();
    await joinPlan(db, { id: second.id, role: "MEMBER" }, planId, joining(), now);
    const group = await whole(coach.id);
    expect(dayOn(group, 2)).not.toContain("Picioare");
    const cards = group.split('data-testid="training-group-member"').slice(1);
    expect(cards.map((card) => [card.includes("Membru Exemplu"), card.includes("Picioare")])).toEqual(expect.arrayContaining([[true, true], [false, false]]));
    expect(await whole(coach.id, { who: second.id })).not.toContain("Picioare");

    // Another coach reads the plan, and nothing of anybody in it.
    const [third] = await db.insert(staffUsers).values({ email: "third@example.test", displayName: "Third", role: "ADMIN" }).returning();
    expect(await whole(third.id, { who: member.id })).not.toMatch(/Picioare|Membru Exemplu/);

    state.cookie = member.id;
    await setOwnSeenAction(formOf({}));
    for (const page of Object.values(await coached())) expect(page).not.toContain("Picioare");
  });

  it("the second tick at the door is there, and counts, only under a notice that says what the coach would see (§1195)", async () => {
    await approve(true);
    const door = await whole(member.id);
    // Not asked of anybody: the plan is theirs without it.
    expect(door.match(/<input(?=[^>]*name="ownSeen")[^>]*>/)?.[0]).not.toMatch(/required|checked/);
    expect(await press(joinPlanAction, { consent: "on", coachId: coach.id, ownSeen: "on" })).toContain("training=joined");
    expect(await activePlansOf(db, member.id)).toEqual(new Map([[planId, { ownSeen: true }]]));
  });

  it("a notice that says nothing of it: no tick, a press that sends one opens nothing, and a tick given before shows nothing (§1195)", async () => {
    await approve(true, "ownWorkoutsSeen");
    expect(await whole(member.id)).not.toContain('name="ownSeen"');
    expect(await press(joinPlanAction, { consent: "on", coachId: coach.id, ownSeen: "on" })).toContain("training=joined");
    await setOwnSeenAction(formOf({ on: "on" }));
    expect(await activePlansOf(db, member.id)).toEqual(new Map([[planId, { ownSeen: false }]]));
    expect(await whole(member.id)).not.toContain('data-testid="own-seen"');

    await db.update(trainingEnrolments).set({ ownSeenAt: now });
    await putInAlone();
    state.cookie = coach.id;
    for (const page of [await html(await CoachPage(at())), await whole(coach.id)]) expect(page).not.toContain("Picioare");
  });

  it("the same plan as a tree: its weeks, in each its workouts, in each the steps; the pens are its coach's (§1190)", async () => {
    await approve(true);
    const [second] = await db.insert(staffUsers).values({ email: "second@example.test", displayName: "Second", role: "ADMIN" }).returning();
    await joinPlan(db, member, planId, joining(), now);
    for (const [who, pens] of [[coach.id, true], [second.id, false], [member.id, false]] as const) {
      const page = await whole(who, { view: "weeks", week: "1" });
      expect(page.split('data-testid="plan-views"')[1]).toMatch(/^[\s\S]*?Calendar[\s\S]*?aria-current="page"[\s\S]*?Pe săptămâni/);
      expect(page).not.toMatch(/data-testid="(?:plan-calendar|coach-day|training-log)"/);
      const weeks = page.match(/<details[^>]*data-testid="plan-tree-week"[^>]*>/g) ?? [];
      expect(weeks.map((week) => week.includes('open=""'))).toEqual([true, false, false]);
      expect(page).toMatch(/data-testid="plan-tree-workout"[\s\S]*Intervale[\s\S]*2 × \(6 × \(400 m \+ 200 m pauză\)\)/);
      expect(page.includes('aria-label="Schimbă: Intervale"'), who).toBe(pens);
      expect(page.includes(`antrenament?plan=${planId}&amp;day=1"`), who).toBe(pens);
    }
    // What the address may not say is the calendar.
    for (const view of ["tree", ["weeks", "calendar"]]) expect(await whole(member.id, { view })).toContain('data-testid="plan-calendar"');
  });

  it("a week goes into the next one with one press, which opens filled; nothing to copy or no week after it, no press; another coach has none (§1194)", async () => {
    await approve(true);
    state.cookie = coach.id;
    const press = (week: string) => CoachPlanPage(asked({ planId }, { week })).then(html).then((page) => /data-testid="repeat-week"[\s\S]*?<\/form>/.exec(page)?.[0]);
    expect(await press("1")).toContain("Copiază în săptămâna 2");
    expect(await press("2")).toBeUndefined();
    const form = new FormData();
    for (const [name, value] of Object.entries({ uiLocale: "ro", planId, week: "0" })) form.set(name, value);
    await expect(repeatWeekAction(form)).rejects.toMatchObject({ digest: expect.stringContaining(`/ro/zona-membri/antrenor/${planId}?training=weekRepeated&week=2#week`) });
    expect(await press("1")).toBeUndefined();
    expect(await press("2")).toContain("Copiază în săptămâna 3");
    form.set("week", "1");
    await expect(repeatWeekAction(form)).rejects.toMatchObject({ digest: expect.stringContaining("week=3#week") });
    expect(await press("3")).toBeUndefined();
    const [second] = await db.insert(staffUsers).values({ email: "second@example.test", displayName: "Second", role: "CONTRIBUTOR" }).returning();
    await db.insert(staffUserPermissions).values({ staffUserId: second.id, permission: "training.coach", grantedAt: now });
    state.cookie = second.id;
    expect(await press("3")).toBeUndefined();
    await expect(repeatWeekAction(form)).rejects.toMatchObject({ digest: expect.stringContaining("training=gone") });
  });

  it("a coach writes in Romanian: the English boxes are closed under what is in them, and with no plan yet the boxes of the first are open (§1194)", async () => {
    await approve(true);
    state.cookie = coach.id;
    const fold = (page: string) => /<details[^>]*data-testid="in-english"[^>]*>[\s\S]*?<\/summary>/.exec(page)?.[0] ?? "";
    const empty = fold(await html(await WorkoutPage(asked({}, { plan: planId, day: "1" }))));
    expect(empty).toContain("În engleză: traducem noi");
    expect(empty).not.toMatch(/<details[^>]* open/);
    expect(fold(await html(await WorkoutPage(asked({}, { id: workoutId }))))).toContain("În engleză: Intervals");
    const opened = (page: string) => /<details[^>]*data-testid="coach-new-plan"[^>]*>/.exec(page)?.[0].includes(" open");
    expect(opened(await html(await CoachPage(at())))).toBe(false);
    const [admin] = await db.insert(staffUsers).values({ email: "admin@example.test", displayName: "Admin", role: "ADMIN" }).returning();
    state.cookie = admin.id;
    expect(opened(await html(await CoachPage(at())))).toBe(true);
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
