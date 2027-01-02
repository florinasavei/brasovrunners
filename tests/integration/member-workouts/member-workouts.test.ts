import { eq, sql } from "drizzle-orm";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { memberWorkouts } from "@/db/schema/member-workouts";
import { staffUserPermissions } from "@/db/schema/staff-user-permissions";
import { staffUsers } from "@/db/schema/staff-users";
import { computeContentHash, type LegalDocumentBody } from "@/modules/legal-documents/domain/content-hash";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-053-01, BR-REQ-060-01 (§1171) — a member's own workouts: theirs alone, whoever else is signed in; kept only under a notice
 * that describes them and taken out whatever it says; on one week with their plans' and their races, and added up beside it.
 */
const messages = { ro, en } as const;
const state = vi.hoisted(() => ({ db: undefined as unknown, cookie: undefined as string | undefined, language: "ro" as "ro" | "en" }));
vi.mock("next/cache", async () => (await import("../../helpers/next-cache")).fakeNextCache.module);
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (state.cookie ? { value: state.cookie } : undefined), set() {}, delete() {} }), headers: async () => new Headers() }));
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
  getLocale: async () => state.language,
  getMessages: async () => messages[state.language],
  getFormatter: async () => createFormatter({ locale: state.language, timeZone: "Europe/Bucharest" }),
  getTranslations: async (arg?: string | { locale?: "ro" | "en"; namespace: string }) => {
    const locale = typeof arg === "object" && arg.locale ? arg.locale : state.language;
    return createTranslator({ locale, messages: messages[locale] as never, namespace: (typeof arg === "string" ? arg : arg?.namespace) as never });
  },
}));

const { default: TrainingPage } = await import("@/app/[locale]/members-area/training/page");
const { default: OwnPage } = await import("@/app/[locale]/members-area/training/own/page");
const { default: CoachPlanPage } = await import("@/app/[locale]/members-area/coach/[planId]/page");
const { deleteOwnWorkoutAction, logOwnWorkoutAction, saveOwnWorkoutAction } = await import("@/app/[locale]/members-area/training/own/actions");
const { writeLogAction } = await import("@/app/[locale]/members-area/training/actions");
const { addOwnWorkout, deleteOwnWorkout, logOwnWorkout, saveOwnWorkout } = await import("@/modules/member-workouts/service");
const { findOwnWorkout, listOwnWorkouts, listRuns } = await import("@/modules/member-workouts/repository");
const { OWN_WORKOUTS_MAX } = await import("@/modules/member-workouts/fields");
const { createPlan, createWorkout, joinPlan, setPlanPublished, writeLog } = await import("@/modules/training/service");
const { addRace } = await import("@/modules/member-races/service");
const { insertLegalDocumentVersion } = await import("@/modules/legal-documents/repository");
const { addDays, mondayOf } = await import("@/modules/training/domain/week");
const { dayKey } = await import("@/modules/events/domain/calendar");

async function html(node: ReactNode): Promise<string> {
  const provider = createElement(NextIntlClientProvider, { locale: state.language, messages: messages[state.language] } as unknown as ComponentProps<typeof NextIntlClientProvider>, node);
  const stream = await renderToReadableStream(provider);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<!--.*?-->/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
}

type Member = { id: string; role: "MEMBER" };
const now = new Date();
const today = dayKey(now, "Europe/Bucharest");
const monday = mondayOf(today);
const typed = (over: object = {}) => ({ day: monday, kind: "easy", title: "", state: "done", km: "8,2", time: "45", effort: "2", note: "", steps: "", ...over });
const kept = { noticeDescribes: true, now };
const refusal = (code: string) => expect.objectContaining({ code });

describe("a member's own workouts (§1171)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  let ana: Member;
  let dan: Member;
  let coach: { id: string; role: "ADMIN"; permissions: ReadonlySet<"training.coach"> };

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    state.db = db;
  });
  afterAll(async () => close());

  async function approve(describes: boolean) {
    const body = (from: LegalDocumentBody) => (describes ? from : (JSON.parse(JSON.stringify(from).replaceAll("{{memberWorkouts}}", "")) as LegalDocumentBody));
    const translations = [
      { locale: "ro" as const, title: "C", body: body(privacyNoticeRo) },
      { locale: "en" as const, title: "P", body: body(privacyNoticeEn) },
    ];
    await insertLegalDocumentVersion(db, { key: "PRIVACY_NOTICE", version: 1, effectiveAt: new Date(now.getTime() - 86_400_000), isApproved: true, contentSha256: computeContentHash(translations), translations, now });
  }

  beforeEach(async () => {
    await resetTables(db);
    const person = async (email: string, displayName: string, role: "MEMBER" | "ADMIN") => (await db.insert(staffUsers).values({ email, displayName, role }).returning())[0].id;
    ana = { id: await person("ana@example.test", "Ana Exemplu", "MEMBER"), role: "MEMBER" };
    dan = { id: await person("dan@example.test", "Dan Exemplu", "MEMBER"), role: "MEMBER" };
    coach = { id: await person("coach@example.test", "Coach Exemplu", "ADMIN"), role: "ADMIN", permissions: new Set(["training.coach"] as const) };
    await db.insert(staffUserPermissions).values({ staffUserId: coach.id, permission: "training.coach", grantedAt: now });
    state.cookie = ana.id;
    state.language = "ro";
  });

  /** One card of the page, from its mark to the next card's. */
  const section = (markup: string, id: string) => markup.split(`data-testid="${id}"`)[1]?.split(/data-testid="my-(?:calendar|day|week|record|strava|watch)"/)[0] ?? "";
  const page = async (query: object = {}) => html(await TrainingPage({ params: Promise.resolve({ locale: state.language }), searchParams: Promise.resolve(query) }));
  const formPage = async (query: object) => html(await OwnPage({ params: Promise.resolve({ locale: state.language }), searchParams: Promise.resolve(query) }));
  const formOf = (fields: object) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({ uiLocale: "ro", ...fields })) form.set(name, String(value));
    return form;
  };
  /** Where a press sent the reader. */
  async function sentTo(going: Promise<unknown>): Promise<string> {
    try {
      await going;
    } catch (error) {
      return ((error as { digest?: string }).digest ?? String(error)).split(";")[2];
    }
    throw new Error("expected a redirect");
  }

  async function planOfAna(): Promise<{ planId: string; workoutId: string }> {
    const planId = await createPlan(db, coach, { titleRo: "Primul semimaraton", titleEn: "First half", descriptionRo: "", descriptionEn: "", startsOn: monday, weeks: "3" }, now);
    const workoutId = await createWorkout(db, coach, { planId, day: 1 }, { kind: "long", titleRo: "Alergare lungă", titleEn: "Long run", noteRo: "", noteEn: "", steps: "[]", plannedKm: "12", plannedMinutes: "" }, { now });
    await setPlanPublished(db, coach, planId, true, now);
    await joinPlan(db, ana, planId, { consented: true, coachId: coach.id, noticeDescribes: true }, now);
    return { planId, workoutId };
  }

  it("one's workout is nobody else's: not listed, not found, not changed, not deleted; and it goes with the account", async () => {
    const { id } = await addOwnWorkout(db, ana, typed({ note: "M-a durut genunchiul." }), kept);
    expect(await listOwnWorkouts(db, ana.id, monday, monday)).toMatchObject([{ metres: 8200, seconds: 2700, effort: 2, note: "M-a durut genunchiul.", outcome: "done", title: null, plannedMetres: null }]);
    for (const other of [dan, coach]) {
      expect(await listOwnWorkouts(db, other.id, monday, monday)).toEqual([]);
      expect(await findOwnWorkout(db, other.id, id)).toBeUndefined();
      expect(await listRuns(db, other.id, monday)).toEqual([]);
      await expect(saveOwnWorkout(db, other, id, typed({ km: "1" }), kept)).rejects.toEqual(refusal("NOT_FOUND"));
      await expect(logOwnWorkout(db, other, id, { outcome: "skipped" }, kept)).rejects.toEqual(refusal("NOT_FOUND"));
      await expect(deleteOwnWorkout(db, other, id)).rejects.toEqual(refusal("NOT_FOUND"));
    }
    await expect(saveOwnWorkout(db, ana, "not-an-id", typed(), kept)).rejects.toEqual(refusal("NOT_FOUND"));
    expect(await findOwnWorkout(db, ana.id, id)).toMatchObject({ metres: 8200, outcome: "done" });
    await db.delete(staffUsers).where(eq(staffUsers.id, ana.id));
    expect(await db.select().from(memberWorkouts)).toEqual([]);
  });

  it("the form's one pair of boxes is the plan while the workout is ahead and the run once it is over; the plan stays as written", async () => {
    const { id } = await addOwnWorkout(db, ana, typed({ state: "ahead", km: "10", time: "1:00", effort: "3" }), kept);
    // Nothing ahead felt like anything yet, whatever the box still held.
    expect(await findOwnWorkout(db, ana.id, id)).toMatchObject({ plannedMetres: 10_000, plannedSeconds: 3600, outcome: null, metres: null, seconds: null, effort: null });
    await logOwnWorkout(db, ana, id, { outcome: "partly", km: "7", time: "43:10", effort: "4" }, kept);
    expect(await findOwnWorkout(db, ana.id, id)).toMatchObject({ plannedMetres: 10_000, plannedSeconds: 3600, outcome: "partly", metres: 7000, seconds: 2590, effort: 4 });
    await saveOwnWorkout(db, ana, id, typed({ state: "skipped", km: "7", time: "43:10", effort: "4" }), kept);
    expect(await findOwnWorkout(db, ana.id, id)).toMatchObject({ plannedMetres: 10_000, outcome: "skipped", metres: null, seconds: null, effort: null });
    await saveOwnWorkout(db, ana, id, typed({ state: "ahead", km: "9", time: "" }), kept);
    expect(await findOwnWorkout(db, ana.id, id)).toMatchObject({ plannedMetres: 9000, plannedSeconds: null, outcome: null });
    await expect(saveOwnWorkout(db, ana, id, typed({ km: "0", time: "x" }), kept)).rejects.toEqual(expect.objectContaining({ code: "VALIDATION_ERROR", fields: ["km", "time"] }));
  });

  it("one account keeps so many and no more", async () => {
    await db.execute(sql`insert into member_workouts (staff_user_id, day, kind) select ${ana.id}, date '2020-01-01' + n % 2000, 'easy' from generate_series(1, ${OWN_WORKOUTS_MAX - 1}::int) as n`);
    await addOwnWorkout(db, ana, typed(), kept);
    await expect(addOwnWorkout(db, ana, typed(), kept)).rejects.toEqual(refusal("CONFLICT"));
    await addOwnWorkout(db, dan, typed(), kept);
  });

  it("without the notice nothing of theirs is kept and nobody is asked to; what is already there can still go", async () => {
    const { id } = await addOwnWorkout(db, ana, typed({ day: today }), kept);
    await approve(false);
    const off = { noticeDescribes: false, now };
    await expect(addOwnWorkout(db, ana, typed(), off)).rejects.toEqual(refusal("FORBIDDEN"));
    await expect(saveOwnWorkout(db, ana, id, typed(), off)).rejects.toEqual(refusal("FORBIDDEN"));
    await expect(logOwnWorkout(db, ana, id, { outcome: "done" }, off)).rejects.toEqual(refusal("FORBIDDEN"));
    await expect(formPage({ day: today })).rejects.toThrow("NOT_FOUND");
    expect(await page()).not.toContain("/zona-membri/antrenamente/al-meu?day=");
    const old = await formPage({ id });
    expect(old).not.toContain('data-testid="own-workout-form"');
    expect(old).toMatch(/Șterge antrenamentul[\s\S]*Dispare de tot[\s\S]*Da, șterge-l/);
    expect(await sentTo(deleteOwnWorkoutAction(formOf({ workoutId: id })))).toBe(`/ro/zona-membri/antrenamente?training=workoutDeleted&day=${today}#training-outcome`);
    expect(await db.select().from(memberWorkouts)).toEqual([]);
    // Somebody in no plan, with nothing run, has no empty week to look at.
    state.cookie = dan.id;
    expect(await page()).not.toContain('data-testid="my-week"');
  });

  it("the month and the week: the plan's workout, the race and their own, each on its day, with the kilometres; and nobody else's", async () => {
    await approve(true);
    const { planId, workoutId } = await planOfAna();
    await writeLog(db, ana, workoutId, { outcome: "done", km: "11.5", effort: "3", note: "" }, now);
    await addOwnWorkout(db, ana, typed({ title: "Tâmpa, seara" }), kept);
    await addOwnWorkout(db, ana, typed({ day: addDays(monday, 2), state: "ahead", km: "5", time: "" }), kept);
    await addOwnWorkout(db, dan, typed({ title: "Alergarea lui Dan", km: "20" }), kept);
    await addRace(db, ana, { name: "Crosul Exemplu", raceOn: addDays(monday, 6), place: "", km: "10", link: "", goalTime: "", goalFinish: false, shown: false, goalShown: false }, { club: null, noticeDescribes: true, now });

    const week = await page();
    expect(week.match(/data-testid="my-week-day"/g)).toHaveLength(7);
    const days = week.split('data-testid="my-week-day"').slice(1);
    expect(days[0]).toMatch(/Tâmpa, seara[\s\S]*8,2 km · Făcut/);
    expect(days[1]).toMatch(/Alergare lungă[\s\S]*11,5 km · Făcut/);
    expect(days[6]).toMatch(/Crosul Exemplu[\s\S]*10 km/);
    // Each day's whole is one press away, on its own address.
    const [first, second, third, seventh] = await Promise.all([0, 1, 2, 6].map(async (index) => section(await page({ day: addDays(monday, index) }), "my-day")));
    // How it felt is said whole, on a line of its own, with what the word means behind its «?» (§1190).
    expect(first).toMatch(/>8,2 km · 45 min · 5:29\/km<[\s\S]*data-testid="training-felt"[^>]*>Cum l-ai simțit: Ușor · 2 din 5<[\s\S]*aria-label="Cât de greu ți s-a părut/);
    expect(second).toMatch(/>11,5 km<[\s\S]*data-testid="training-felt"[^>]*>Cum l-ai simțit: Potrivit · 3 din 5</);
    // And who put each there, on its line of the week and on its card (§1190).
    const put = (markup: string) => [...markup.matchAll(/data-by="(\w+)"[\s\S]*?<span[^>]*>([^<]+)</g)].map(([, by, words]) => [by, words]);
    expect([0, 1, 6].map((index) => put(days[index])[0])).toEqual([["own", "Pus de mine"], ["coach", "De la antrenor"], ["race", "Din cursele mele"]]);
    expect([first, second].map((day) => put(day)[0])).toEqual([["own", "Pus de mine"], ["coach", "De la antrenor: Coach Exemplu"]]);
    expect(section(week, "my-week")).toMatch(/data-testid="put-legend"[\s\S]*De la antrenor[\s\S]*antrenorul vede ce scrii la el[\s\S]*Pus de mine[\s\S]*vezi doar tu/);
    // Wednesday's is still to do: it asks how it went once its day has come, so not on a Monday or a Tuesday (§1189).
    expect(third).toContain("5 km");
    expect(third.includes('data-testid="training-log"')).toBe(addDays(monday, 2) <= today);
    expect(seventh).toContain("Crosul Exemplu · 10 km");
    // The month says the same of the same days, in words for whoever does not see it.
    const month = section(week, "my-calendar");
    expect(month).toMatch(/<a[^>]*aria-label="[^"]*: Tâmpa, seara, 8,2 km, Făcut, Pus de mine"/);
    expect(month).toMatch(/<a[^>]*aria-label="[^"]*: Crosul Exemplu, 10 km, Cursă, Din cursele mele"/);
    // 8,2 run and never planned, 11,5 of 12 in the plan, 5 still ahead.
    expect(week).toMatch(/data-testid="my-week-total"[^>]*>19,7 km din 25 km</);
    expect(week).toMatch(/data-testid="my-record"/);
    expect(week).toContain("19,7 km");
    expect(week).not.toContain("Alergarea lui Dan");
    // Dan ran and planned nothing: his line names no plan (§1172), nor the week a coach he does not have.
    state.cookie = dan.id;
    const dans = await page();
    expect(dans).toMatch(/data-testid="my-week-total"[^>]*>20 km alergați</);
    expect(section(dans, "my-week")).toContain('data-testid="put-legend"');
    expect(section(dans, "my-week")).not.toContain("De la antrenor");
    state.cookie = ana.id;
    // The plan's own card is below, its workouts already on the week.
    expect(week).toContain('data-testid="training-own-plan"');

    // Another day brings its month and its week; an older link's week still opens.
    const far = addDays(monday, 70);
    const next = await page({ day: far });
    expect(next).not.toContain("Tâmpa, seara");
    expect(section(next, "my-day")).toContain("Nimic pus în ziua asta.");
    expect(section(await page({ week: addDays(monday, 9) }), "my-week")).toContain(`day=${addDays(monday, 8)}`);
    // An address typed by hand is today's.
    for (const wrong of ["2026-02-30", "x", "9999-01-01", ["a"]]) expect(section(await page({ day: wrong }), "my-week")).toContain("Tâmpa, seara");

    state.cookie = coach.id;
    const read = await html(await CoachPlanPage({ params: Promise.resolve({ locale: "ro", planId }) } as never));
    expect(read).toContain("Ana Exemplu");
    expect(read).not.toMatch(/Tâmpa, seara|Crosul Exemplu/);
  });

  it("the races they want stand under the month, the nearest first, each with its day and how far off it is (§1188)", async () => {
    await approve(true);
    await addOwnWorkout(db, ana, typed(), kept);
    expect(await page()).not.toContain('data-testid="my-wanted"');
    const want = (name: string, inDays: number, over: object = {}) => addRace(db, ana, { name, raceOn: addDays(today, inDays), place: "", km: "10", link: "", goalTime: "", goalFinish: false, shown: false, goalShown: false, ...over }, { club: null, noticeDescribes: true, profileDescribed: true, now });
    await want("Departe", 40, { km: "" });
    await want("Trecută", -3);
    await want("Mâine", 1, { goalTime: "0:50:00" });
    await want("Alergată azi", 0, { resultTime: "49:10" });
    await want("Peste cinci", 5);
    const list = section(await page(), "my-wanted");
    expect([...list.matchAll(/<b>([^<]*)</g)].map(([, name]) => name)).toEqual(["Mâine", "Peste cinci", "Departe"]);
    expect([...list.matchAll(/<small>([^<]*)</g)].map(([, line]) => line.split(" · ").slice(1).join(" · "))).toEqual(["10 km · Mâine", "10 km · peste 5 zile", "peste 40 de zile"]);
    expect(list).toContain(`href="/ro/zona-membri/antrenamente?day=${addDays(today, 5)}"`);
    expect(list).not.toContain("Încă");
    await want("Foarte departe", 200);
    const more = section(await page({ day: addDays(today, 70) }), "my-wanted");
    expect(more.match(/<b>/g)).toHaveLength(3);
    expect(more).toMatch(/href="\/ro\/zona-membri\/curse"[^>]*>Încă 1 cursă</);
    // On its day it says what they want of it, with no watch to send it to.
    const day = section(await page({ day: addDays(today, 1) }), "my-day");
    expect(day).toMatch(/Mâine · 10 km[\s\S]*data-testid="training-race-goal"[^>]*>Obiectiv: 50:00 · 5:00\/km</);
    expect(day).not.toContain('data-testid="watch-tick"');
    // Theirs alone.
    state.cookie = dan.id;
    await addOwnWorkout(db, dan, typed(), kept);
    expect(await page()).not.toContain('data-testid="my-wanted"');
  });

  it("looked at by the week or by the day, each day whole, and a press comes back to the same view (§1178)", async () => {
    await approve(true);
    const { planId, workoutId } = await planOfAna();
    await addOwnWorkout(db, ana, typed({ title: "Tâmpa, seara" }), kept);
    const [{ id }] = await db.select().from(memberWorkouts);

    const month = await page();
    expect(month).toMatch(/data-testid="training-views"[\s\S]*aria-current="page"[^>]*>[\s\S]*?Lună[\s\S]*href="\/ro\/zona-membri\/antrenamente\?view=week"[\s\S]*Săptămână[\s\S]*\?view=day"[\s\S]*Zi/);
    // The week by itself: no month beside it, its seven days with all they hold, and the weeks either side.
    const week = await page({ view: "week", day: monday });
    expect(week).not.toMatch(/data-testid="my-(?:calendar|day)"/);
    const days = week.split('data-testid="my-week-day"').slice(1);
    expect(days).toHaveLength(7);
    expect(days[0]).toMatch(/data-testid="training-workout"[\s\S]*Tâmpa, seara[\s\S]*8,2 km · 45 min · 5:29\/km<[\s\S]*Ușor · 2 din 5/);
    expect(days[1]).toMatch(/data-testid="training-workout"[\s\S]*Alergare lungă/);
    expect(week).toMatch(/data-testid="my-week-total"[^>]*>8,2 km din 20 km</);
    expect(week).toContain(`view=week&amp;day=${addDays(monday, -7)}`);
    expect(week).toContain(`view=week&amp;day=${addDays(monday, 7)}`);
    // The day by itself, with the days either side.
    const day = await page({ view: "day", day: addDays(monday, 1) });
    expect(day).not.toMatch(/data-testid="my-(?:calendar|week)"/);
    expect(section(day, "my-day")).toMatch(/Alergare lungă/);
    expect(day).not.toContain("Tâmpa, seara");
    expect(day).toMatch(new RegExp(`view=day(?:&amp;day=${monday})?"`));
    // What is no view is the month.
    for (const view of ["year", ["week", "day"]]) expect(await page({ view })).toContain('data-testid="my-calendar"');

    // Every way in and out of a card keeps the view.
    expect(days[0]).toContain(`view=week&amp;day=${monday}&amp;edit=${id}#workout-${id}`);
    expect(week).toMatch(/<input type="hidden" name="view" value="week"/);
    const log = { planId, workoutId, week: 0, outcome: "done", km: "12", effort: "", note: "", mine: monday, view: "week" };
    expect(await sentTo(writeLogAction(formOf(log)))).toBe(`/ro/zona-membri/antrenamente?training=logged&view=week&day=${monday}#workout-${workoutId}`);
    expect(await sentTo(logOwnWorkoutAction(formOf({ workoutId: id, mine: monday, view: "week", outcome: "done", km: "9", time: "", timeMinutes: "50", timeSeconds: "30" })))).toContain(`&view=week&day=${monday}`);
    expect((await db.select().from(memberWorkouts))[0]).toMatchObject({ metres: 9000, seconds: 3030 });
    expect(await sentTo(saveOwnWorkoutAction(null, formOf({ workoutId: id, view: "week", ...typed({ title: "Tâmpa, seara", time: "1", timeMinutes: "5", timeSeconds: "" }) })))).toContain(`training=workoutSaved&view=week&day=${monday}`);
    expect((await db.select().from(memberWorkouts))[0]).toMatchObject({ seconds: 3900 });
  });

  it("a workout of theirs is changed in its place on its day, from the week or its card; nobody else's opens (§1181)", async () => {
    await approve(true);
    await planOfAna();
    const { id } = await addOwnWorkout(db, ana, typed({ title: "Tâmpa, seara", state: "ahead" }), kept);
    const pen = `/ro/zona-membri/antrenamente?day=${monday}&amp;edit=${id}#workout-${id}`;
    const closed = await page({ day: monday });
    const penNamed = new RegExp(`<a[^>]*(?:aria-label="Schimbă: Tâmpa, seara"[^>]*href="${pen.replace("?", "\\?")}"|href="${pen.replace("?", "\\?")}"[^>]*aria-label="Schimbă: Tâmpa, seara")`);
    expect(section(closed, "my-day")).toMatch(penNamed);
    expect(section(closed, "my-week")).toMatch(penNamed);
    // A plan's workout is its coach's to change.
    expect(section(closed, "my-week")).not.toContain("Schimbă: Alergare lungă");
    expect(closed).not.toContain('data-testid="own-workout-form"');

    const open = await page({ day: monday, edit: id });
    const place = section(open, "my-day");
    expect(place).toMatch(new RegExp(`id="workout-${id}"[^>]*data-testid="own-workout-editing"`));
    expect(place).toContain('data-testid="own-workout-form"');
    expect(place).toContain('value="Tâmpa, seara"');
    expect(place).toContain(`name="workoutId" value="${id}"`);
    expect(place).toMatch(/Renunță[\s\S]*Șterge antrenamentul/);
    expect(place).not.toContain('data-testid="training-workout"');
    // The calendar and the week stay beside it.
    expect(open).toContain('data-testid="my-calendar"');
    expect(section(open, "my-week")).toMatch(/aria-current="true"[^>]*>|aria-label="Schimbă: Tâmpa, seara"/);
    expect((await page({ view: "week", day: monday, edit: id })).match(/data-testid="own-workout-editing"/g)).toHaveLength(1);
    // Another's id, or one of another day, opens nothing.
    const { id: other } = await addOwnWorkout(db, dan, typed({ title: "Alergarea lui Dan" }), kept);
    for (const query of [{ day: monday, edit: other }, { day: addDays(monday, 1), edit: id }, { day: monday, edit: ["a"] }]) expect(await page(query)).not.toContain('data-testid="own-workout-form"');
  });

  it("the chosen day's steps stand open in its workout's card (§1190), the day under its week (§1189); the weeks either side are a press away (§1181)", async () => {
    await approve(true);
    const steps = JSON.stringify([{ type: "step", kind: "warmup", length: { by: "time", seconds: 900 }, pace: null, note: null }, { type: "repeat", times: 2, items: [{ type: "step", kind: "run", length: { by: "time", seconds: 600 }, pace: { from: 275, to: 285 }, note: null }, { type: "step", kind: "walk", length: { by: "time", seconds: 180 }, pace: null, note: null }] }]);
    await addOwnWorkout(db, ana, typed({ title: "2 × 10 min", kind: "tempo", state: "ahead", km: "", time: "", steps }), kept);
    const month = await page({ day: monday });
    const folds = (markup: string) => markup.match(/<details[^>]*data-testid="workout-steps"[^>]*>/g) ?? [];
    for (const day of [month, await page({ view: "day", day: monday })]) {
      expect(month.indexOf('data-testid="my-week"')).toBeLessThan(month.indexOf('data-testid="my-day"'));
      const card = section(day, "my-day").split('data-testid="training-workout"')[1];
      expect(card).toMatch(/2 × 10 min[\s\S]*<summary[\s\S]*Pașii[\s\S]*Încălzire[\s\S]*15 min[\s\S]*2 × \(10 min \+ 3 min mers\)[\s\S]*4:35–4:45\/km/);
      expect(folds(card)).toEqual([expect.stringContaining('open=""')]);
    }
    // Where seven days stand one under the other, each card keeps its own folded.
    expect(folds(await page({ view: "week", day: monday }))).toEqual([expect.not.stringContaining('open=""')]);
    expect(folds(await page({ day: addDays(monday, 1) }))).toEqual([]);
    const week = section(month, "my-week");
    for (const [name, by] of [["Săptămâna dinainte", -7], ["Săptămâna următoare", 7]] as const) {
      const step = week.match(new RegExp(`<a[^>]*aria-label="${name}"[^>]*>`))?.[0] ?? "";
      expect(step).toContain(addDays(monday, by) === today ? 'href="/ro/zona-membri/antrenamente"' : `href="/ro/zona-membri/antrenamente?day=${addDays(monday, by)}"`);
    }
  });

  it("what they run on is kept and said on the card, in the week and in what is sent, and never of what is not run (§1189)", async () => {
    await approve(true);
    const { id } = await addOwnWorkout(db, ana, typed({ day: today, title: "Tâmpa", state: "ahead", surface: "TRAIL" }), kept);
    const ground = async () => (await findOwnWorkout(db, ana.id, id))?.surface;
    expect(await ground()).toBe("TRAIL");
    const read = await page();
    expect(section(read, "my-day")).toContain("Ușor · Trail · 8,2 km");
    expect(section(read, "my-week")).toContain("Trail · 8,2 km");
    expect(await formPage({ id })).toMatch(/Pe ce alergi \(opțional\)[\s\S]*<option value="TRAIL" selected="">Trail<\/option>/);
    // The link of «Distribuie» stands beside its button, hidden until the press, and brings the ground with the rest.
    const link = section(read, "my-day").match(/<input[^>]*data-testid="send-link"[^>]*>/)?.[0] ?? "";
    expect(link).toMatch(/hidden=""/);
    const code = new URL(link.match(/value="([^"]+)"/)?.[1] ?? "").searchParams.get("w");
    expect(await formPage({ w: code })).toContain('<option value="TRAIL" selected="">');

    await expect(saveOwnWorkout(db, ana, id, typed({ surface: "SAND" }), kept)).rejects.toEqual(expect.objectContaining({ code: "VALIDATION_ERROR", fields: ["surface"] }));
    for (const over of [{ kind: "strength" }, { kind: "yoga" }, { kind: "other" }, { kind: "rest" }, { surface: "" }]) {
      await saveOwnWorkout(db, ana, id, typed({ surface: "TRAIL" }), kept);
      expect(await ground()).toBe("TRAIL");
      await saveOwnWorkout(db, ana, id, typed({ surface: "TRAIL", ...over }), kept);
      expect(await ground(), JSON.stringify(over)).toBeNull();
    }
  });

  it("the gym, yoga and another sport stand on their day with how long they took, with no pace, and in no sum of the kilometres run (§1195)", async () => {
    await approve(true);
    for (const [index, over] of [{}, { kind: "other", title: "Bicicletă", km: "30", time: "90" }, { kind: "yoga", km: "", time: "40" }].entries()) await addOwnWorkout(db, ana, typed(over), { ...kept, now: new Date(now.getTime() + index) });
    const read = await page({ day: monday });
    expect(read).toMatch(/data-testid="my-week-total"[^>]*>8,2 km alergați</);
    expect(section(read, "my-week")).toMatch(/Bicicletă[\s\S]*30 km · Făcut[\s\S]*Yoga, mobilitate[\s\S]*Făcut/);
    const figures = [...section(read, "my-day").matchAll(/data-testid="training-ran"[^>]*>([^<]+)</g)].map(([, words]) => words);
    expect(figures).toEqual(["8,2 km · 45 min · 5:29/km", "30 km · 1 h 30 min", "40 min"]);
    // A rest gone by is nobody's answer to wait for; the same day's run is.
    for (const kind of ["rest", "easy"] as const) await db.insert(memberWorkouts).values({ staffUserId: ana.id, day: addDays(monday, -2), kind });
    const before = section(await page({ day: addDays(monday, -2) }), "my-week");
    expect(before).toMatch(/Ușor[\s\S]*Fără răspuns/);
    expect(before.match(/Fără răspuns/g)).toHaveLength(1);
    // Counted as trained, at nothing run.
    expect(await listRuns(db, ana.id, monday)).toEqual(expect.arrayContaining([{ day: monday, metres: 8200, aside: false }, { day: monday, metres: 0, aside: true }]));
    expect(section(read, "my-record")).toMatch(/8,2 km[\s\S]*3 antrenamente/);
  });

  it("what they did on Strava opens the boxes with its day and its kind, and with nothing else of it (§1195)", async () => {
    await approve(true);
    const begun = async (sport: string) => {
      const form = await formPage({ day: monday, sport });
      const value = (name: string) => / value="([^"]*)"/.exec(new RegExp(`<input(?=[^>]*name="${name}")[^>]*>`).exec(form)?.[0] ?? "")?.[1] ?? "";
      return [/<option value="(\w+)" selected=""/.exec(form)?.[1], value("title"), value("km"), value("day")];
    };
    const [year, month, day] = monday.split("-");
    const typedDay = `${day}.${month}.${year}`;
    expect(await begun("gym")).toEqual(["strength", "", "", typedDay]);
    expect(await begun("yoga")).toEqual(["yoga", "", "", typedDay]);
    expect(await begun("ride")).toEqual(["other", "Bicicletă", "", typedDay]);
    expect(await begun("other")).toEqual(["other", "", "", typedDay]);
    // An address typed by hand is a run's form, as ever.
    expect(await begun("karting")).toEqual(["easy", "", "", typedDay]);
    expect(await listOwnWorkouts(db, ana.id, monday, monday)).toEqual([]);
  });

  it("one still to come is asked nothing; its day come it is, and what was answered is changed there (§1189)", async () => {
    await approve(true);
    const tomorrow = addDays(today, 1);
    await addOwnWorkout(db, ana, typed({ day: tomorrow, title: "Lungă", state: "ahead" }), kept);
    const coming = section(await page({ day: tomorrow }), "my-day");
    expect(coming).toContain("Lungă");
    // No watch linked: nothing is promised to come by itself either.
    expect(coming).not.toMatch(/data-testid="(?:training-log|fills-itself)"/);

    const { id } = await addOwnWorkout(db, ana, typed({ day: today, title: "Ușor", state: "ahead" }), kept);
    expect(section(await page(), "my-day")).toMatch(/data-testid="training-log"[\s\S]*Cum a fost\?[\s\S]*value="8,2"[\s\S]*Comentariu \(opțional\)/);
    await sentTo(logOwnWorkoutAction(formOf({ workoutId: id, mine: today, outcome: "partly", km: "6", timeMinutes: "33", effort: "3", note: "Vânt." })));
    const after = section(await page(), "my-day");
    expect(after).toMatch(/Schimbă ce ai scris[\s\S]*value="6"[\s\S]*value="33"[\s\S]*Vânt\./);
    expect(after).toMatch(/<input[^>]*checked=""[^>]*value="partly"|<input[^>]*value="partly"[^>]*checked=""/);

    // A plan's, the same: one of next week's, for this week's may be today's.
    const { planId } = await planOfAna();
    await createWorkout(db, coach, { planId, day: 8 }, { kind: "tempo", titleRo: "Tempo cu grupul", titleEn: "Tempo", noteRo: "", noteEn: "", steps: "[]", plannedKm: "9", plannedMinutes: "" }, { now });
    const nextWeeks = section(await page({ day: addDays(monday, 8) }), "my-day");
    expect(nextWeeks).toContain("Tempo cu grupul");
    expect(nextWeeks).not.toContain('data-testid="training-log"');
  });

  it("a press on the plan's workout from a day comes back to that day", async () => {
    await approve(true);
    const { planId, workoutId } = await planOfAna();
    const log = { planId, workoutId, week: 0, outcome: "done", km: "12", effort: "", note: "" };
    expect(await sentTo(writeLogAction(formOf({ ...log, mine: monday })))).toBe(`/ro/zona-membri/antrenamente?training=logged&day=${monday}#workout-${workoutId}`);
    expect(await sentTo(writeLogAction(formOf(log)))).toContain(`/ro/zona-membri/antrenamente/${planId}`);
  });

  it("the form: a new one saved lands on its day; refused, it comes back as typed and names the box; somebody else's is a 404", async () => {
    await approve(true);
    const fresh = await formPage({ day: addDays(today, 1) });
    // Tomorrow's is still to be done, so that is what the first question already answers.
    expect(fresh).toMatch(/<input[^>]*checked=""[^>]*value="ahead"|<input[^>]*value="ahead"[^>]*checked=""/);
    expect(fresh).not.toContain('value="skipped"');
    // The day is typed day first, whatever the browser speaks (§1174); one that never was is today.
    expect(await formPage({ day: "2026-02-30" })).toContain(`value="${today.split("-").reverse().join(".")}"`);

    const refusedPress = await saveOwnWorkoutAction(null, formOf({ workoutId: "", ...typed({ day: "31.02.2026", km: "8,2", time: "1:5" }) }));
    expect(refusedPress).toMatchObject({ error: "VALIDATION_ERROR", fields: ["time", "day"], values: { day: ["31.02.2026"], km: ["8,2"], time: ["1:5"] } });
    expect(await db.select().from(memberWorkouts)).toEqual([]);

    const landed = await sentTo(saveOwnWorkoutAction(null, formOf({ workoutId: "", ...typed({ day: "06.05.2026" }) })));
    const [saved] = await db.select().from(memberWorkouts);
    expect(landed).toBe(`/ro/zona-membri/antrenamente?training=workoutSaved&day=2026-05-06#workout-${saved.id}`);
    const editing = await formPage({ id: saved.id });
    expect(editing).toContain('value="8,2"');
    expect(editing).toContain('value="45"');
    expect(editing).toContain('value="skipped"');

    expect(await sentTo(logOwnWorkoutAction(formOf({ workoutId: saved.id, mine: "2026-05-06", outcome: "done", km: "9", time: "bad" })))).toBe("/ro/zona-membri/antrenamente?training=wrong&day=2026-05-06#training-outcome");
    state.cookie = dan.id;
    await expect(formPage({ id: saved.id })).rejects.toThrow("NOT_FOUND");
    expect(await sentTo(deleteOwnWorkoutAction(formOf({ workoutId: saved.id })))).toBe("/ro/zona-membri/antrenamente?training=gone#training-outcome");
    expect(await db.select().from(memberWorkouts)).toHaveLength(1);
  });

  it("a link to the run on Strava: asked and kept only under a notice that names it, a run's address and nothing else, shown to its owner (§1176)", async () => {
    const run = "https://www.strava.com/activities/123456789";
    const linked = { ...kept, linkDescribed: true };
    const { id } = await addOwnWorkout(db, ana, typed({ day: today, stravaLink: `${run}?share_sig=x` }), linked);
    expect(await findOwnWorkout(db, ana.id, id)).toMatchObject({ stravaLink: run });
    for (const wrong of ["https://strava.app.link/abc", "https://example.test/activities/1", "https://www.strava.com/athletes/1", "nu e un link"]) {
      await expect(logOwnWorkout(db, ana, id, { outcome: "done", stravaLink: wrong }, linked), wrong).rejects.toEqual(expect.objectContaining({ code: "VALIDATION_ERROR", fields: ["stravaLink"] }));
    }
    // A notice that does not say it: no box, and what is there stays as it was written.
    await approve(true);
    await logOwnWorkout(db, ana, id, { outcome: "done", km: "9", stravaLink: "" }, kept);
    expect(await findOwnWorkout(db, ana.id, id)).toMatchObject({ metres: 9000, stravaLink: run });

    const week = await page();
    expect(week).toMatch(new RegExp(`href="${run}"[^>]*>View on Strava<`));
    expect(await formPage({ id })).toContain(`value="${run}"`);
    // Still ahead, its «Cum a fost?» asks for the link too, and the press keeps it.
    const { id: ahead } = await addOwnWorkout(db, ana, typed({ day: today, state: "ahead", km: "5", time: "" }), kept);
    expect(await page()).toContain(`id="strava-${ahead}"`);
    await sentTo(logOwnWorkoutAction(formOf({ workoutId: ahead, mine: monday, outcome: "done", stravaLink: run })));
    expect(await findOwnWorkout(db, ana.id, ahead)).toMatchObject({ outcome: "done", stravaLink: run });
    state.cookie = dan.id;
    await addOwnWorkout(db, dan, typed({ day: today }), kept);
    expect(await page()).not.toContain(run);
  });

  it("a notice that names the workouts and not the link asks for no link (§1176)", async () => {
    const body = (from: LegalDocumentBody) => JSON.parse(JSON.stringify(from).replaceAll("{{runnerProfile}}", "")) as LegalDocumentBody;
    const translations = [
      { locale: "ro" as const, title: "C", body: body(privacyNoticeRo) },
      { locale: "en" as const, title: "P", body: body(privacyNoticeEn) },
    ];
    await insertLegalDocumentVersion(db, { key: "PRIVACY_NOTICE", version: 1, effectiveAt: new Date(now.getTime() - 86_400_000), isApproved: true, contentSha256: computeContentHash(translations), translations, now });
    const { id } = await addOwnWorkout(db, ana, typed({ day: today, state: "ahead", km: "5", time: "" }), kept);
    const week = await page();
    expect(week).toContain('data-testid="training-log"');
    expect(week).not.toContain('name="stravaLink"');
    expect(await formPage({ id })).not.toContain('name="stravaLink"');
    await sentTo(logOwnWorkoutAction(formOf({ workoutId: id, mine: monday, outcome: "done", stravaLink: "https://www.strava.com/activities/1" })));
    expect(await findOwnWorkout(db, ana.id, id)).toMatchObject({ outcome: "done", stravaLink: null });
  });

  it("reads in English on the English page", async () => {
    await approve(true);
    await addOwnWorkout(db, ana, typed({ kind: "strength", km: "", time: "40", effort: "" }), kept);
    state.language = "en";
    const week = await page();
    expect(week).toContain("My week");
    expect(week).toContain("My record");
    expect(week).toContain("Gym, strength");
    expect(week).toContain("/en/members-area/training/own?day=");
    expect(week).not.toMatch(/Săptămâna|Evidența|forță/);
  });
});
