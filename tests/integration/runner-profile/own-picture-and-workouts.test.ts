import { eq } from "drizzle-orm";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mediaAssets } from "@/db/schema/gallery";
import { memberProfiles } from "@/db/schema/member-profiles";
import { memberWorkouts } from "@/db/schema/member-workouts";
import { staffUserPermissions } from "@/db/schema/staff-user-permissions";
import { staffUsers } from "@/db/schema/staff-users";
import { trainingPlans } from "@/db/schema/training";
import { formatCalendarDay } from "@/i18n/dates";
import { computeContentHash, type LegalDocumentBody } from "@/modules/legal-documents/domain/content-hash";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import type { StaffRole } from "@/modules/staff-identity/domain/roles";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-038-01, BR-REQ-053-01, BR-REQ-060-01 (§1196) — what a member adds to their name and to their page by themselves: a picture beside the
 * name, put and taken off by them alone and drawn wherever the name has a mark; and the workouts they did, on the page by their own tick, with
 * nothing of them but the day, the kind, the kilometres and the time. Neither under a notice that does not describe it. Everybody here is made up.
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

const { default: RunnerPage } = await import("@/app/[locale]/runners/[address]/page");
const { default: RacesPage } = await import("@/app/[locale]/members-area/races/page");
const { default: SettingsPage } = await import("@/app/[locale]/members-area/settings/page");
const { default: CoachPage } = await import("@/app/[locale]/members-area/coach/page");
const { default: CoachPlanPage } = await import("@/app/[locale]/members-area/coach/[planId]/page");
const { putOwnPictureAction, setWorkoutsShownAction, takeOffOwnPictureAction } = await import("@/app/[locale]/runners/actions");
const { POST } = await import("@/app/api/members/race-picture/route");
const { addRace } = await import("@/modules/member-races/service");
const { ORPHAN_ASSET_DAYS, sweepOrphanAssets } = await import("@/modules/media/references");
const { objectKey, readLocalObject } = await import("@/modules/media/storage");
const { saveProfile } = await import("@/modules/runner-profile/service");
const { joinPlan } = await import("@/modules/training/service");
const { mondayOf } = await import("@/modules/training/domain/week");
const { insertLegalDocumentVersion } = await import("@/modules/legal-documents/repository");
const { dayKey } = await import("@/modules/events/domain/calendar");

async function html(node: ReactNode): Promise<string> {
  const provider = createElement(NextIntlClientProvider, { locale: state.language, messages: messages[state.language] } as unknown as ComponentProps<typeof NextIntlClientProvider>, node);
  const stream = await renderToReadableStream(provider);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<!--.*?-->/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
}

type Person = { id: string; role: StaffRole; displayName: string };
const now = new Date();
const inDays = (days: number) => dayKey(new Date(now.getTime() + days * 86_400_000), "Europe/Bucharest");

describe("a member's own picture, and the workouts on their page (§1196)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  let ana: Person;
  let dan: Person;
  let coach: Person;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    state.db = db;
  });
  afterAll(async () => close());

  /** The notice in force, without the parts named. */
  async function approve(...without: string[]) {
    const body = (from: LegalDocumentBody) => JSON.parse(without.reduce((text, marker) => text.replaceAll(`{{${marker}}}`, ""), JSON.stringify(from))) as LegalDocumentBody;
    const translations = [
      { locale: "ro" as const, title: "C", body: body(privacyNoticeRo) },
      { locale: "en" as const, title: "P", body: body(privacyNoticeEn) },
    ];
    await insertLegalDocumentVersion(db, { key: "PRIVACY_NOTICE", version: 1, effectiveAt: new Date(now.getTime() - 86_400_000), isApproved: true, contentSha256: computeContentHash(translations), translations, now });
  }

  beforeEach(async () => {
    await resetTables(db);
    const person = async (email: string, displayName: string, role: StaffRole): Promise<Person> => {
      const [row] = await db.insert(staffUsers).values({ email, displayName, role }).returning();
      return { id: row.id, role, displayName };
    };
    ana = await person("ana@example.test", "Ana Exemplu", "MEMBER");
    dan = await person("dan@example.test", "Dan Exemplu", "MEMBER");
    coach = await person("coach@example.test", "Coach Exemplu", "ADMIN");
    await db.insert(staffUserPermissions).values({ staffUserId: coach.id, permission: "training.coach", grantedAt: now });
    Object.assign(state, { cookie: ana.id, language: "ro" });
  });

  const as = (person: Person | null) => {
    state.cookie = person?.id;
  };
  const asked = (params: object = {}, query: object = {}) => ({ params: Promise.resolve({ locale: state.language, ...params }), searchParams: Promise.resolve(query) }) as never;
  const runnerPage = async (address: string) => html(await RunnerPage(asked({ address })));
  const racesPage = async (query: object = {}) => html(await RacesPage(asked({}, query)));
  const settingsPage = async () => html(await SettingsPage(asked()));
  const formOf = (fields: Record<string, string> = {}) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({ uiLocale: state.language, ...fields })) form.set(name, value);
    return form;
  };
  /** Each row of «Setări» and who sees it, as the page says it. */
  const seenBy = (drawn: string, what: string) => new RegExp(`data-testid="seen-${what}"[\\s\\S]*?data-testid="seen-by"[^>]*><svg[\\s\\S]*?</svg>([^<]*)<`).exec(drawn)?.[1];
  const row = (drawn: string, what: string) => drawn.split(`data-testid="seen-${what}"`)[1].split(/data-testid="seen-(?!by)/)[0];

  async function uploaded(): Promise<string> {
    const body = new FormData();
    const picture = await sharp({ create: { width: 800, height: 1000, channels: 3, background: "#336699" } }).png().toBuffer();
    body.set("file", new File([new Uint8Array(picture)], "Ana acasă.png", { type: "image/png" }));
    const answer = await POST(new Request("http://localhost/api/members/race-picture", { method: "POST", body }));
    return ((await answer.json()) as { assetId: string }).assetId;
  }
  const prefixOf = async (assetId: string) => (await db.select().from(mediaAssets).where(eq(mediaAssets.id, assetId)))[0]?.keyPrefix;
  const pictureOf = async (person: Person) => (await db.select().from(staffUsers).where(eq(staffUsers.id, person.id)))[0].pictureAssetId;
  const put = async (pictureAssetId: string) => putOwnPictureAction(formOf({ pictureAssetId }));
  const race = { name: "Cursa Exemplu", raceOn: inDays(20), place: "Poiana Exemplu", km: "21,1", link: "", goalTime: "", goalFinish: false, shown: true, goalShown: false };
  const own = { club: null, noticeDescribes: true, profileDescribed: true, now };

  it("a picture is put beside a name by whoever's it is, alone; another takes its place, and the first one's files are gone", async () => {
    await approve();
    const first = await uploaded();
    expect(await put(first)).toBe(true);
    expect(await pictureOf(ana)).toBe(first);

    // Somebody else's is nobody's to put on, by any id; and what names no picture changes nothing.
    as(dan);
    for (const wrong of [first, crypto.randomUUID(), "nimic", ""]) expect(await put(wrong), wrong).toBe(false);
    expect(await pictureOf(dan)).toBeNull();

    as(ana);
    expect(await put("")).toBe(false);
    expect(await pictureOf(ana)).toBe(first);
    const before = (await prefixOf(first)) as string;
    const second = await uploaded();
    expect(await put(second)).toBe(true);
    expect(await prefixOf(first)).toBeUndefined();
    expect(await readLocalObject(objectKey(before, "thumb"))).toBeNull();
    // Beside a name, it is swept by nobody.
    const kept = (await prefixOf(second)) as string;
    const later = new Date(now.getTime() + (ORPHAN_ASSET_DAYS + 1) * 86_400_000);
    await sweepOrphanAssets(db, later);
    await sweepOrphanAssets(db, new Date(later.getTime() + (ORPHAN_ASSET_DAYS + 1) * 86_400_000));
    expect(await prefixOf(second)).toBe(kept);

    // On a race of theirs as well, it stays the race's when it leaves the name; with neither, it is gone.
    await addRace(db, ana, { ...race, pictureAssetId: second }, own);
    await takeOffOwnPictureAction(formOf());
    expect(await pictureOf(ana)).toBeNull();
    expect(await prefixOf(second)).toBe(kept);
    const third = await uploaded();
    await put(third);
    await takeOffOwnPictureAction(formOf());
    expect(await prefixOf(third)).toBeUndefined();
  });

  it("it stands for the initials wherever the name has a mark, and only its owner's own mark leads to where it is changed", async () => {
    await approve();
    await addRace(db, ana, race, own);
    const way = (drawn: string) => /<a(?=[^>]*data-testid="own-circle")[^>]*>/.exec(drawn)?.[0] ?? "";
    const before = await racesPage();
    expect(way(before)).toMatch(/(?=.*href="\/ro\/zona-membri\/setari#picture")(?=.*aria-label="Pune-ți o poză")/);
    expect(before).toMatch(/data-testid="own-circle"[^>]*><div[^>]*>AE</);
    const settings = await settingsPage();
    expect(seenBy(settings, "picture")).toBe(`Doar membrii ${CLUB_SHORT_NAME}`);
    expect(settings).toMatch(/<li[^>]*id="picture"/);
    expect(row(settings, "picture")).toContain("Alege poza");
    expect(row(settings, "picture")).not.toContain("Scoate poza");

    const asset = await uploaded();
    await put(asset);
    const small = `${await prefixOf(asset)}/thumb`;
    const mine = await racesPage();
    expect(way(mine)).toContain('aria-label="Schimbă-ți poza"');
    expect(mine.split('data-testid="own-circle"')[1].slice(0, 600)).toContain(small);
    expect(row(await settingsPage(), "picture")).toContain("Scoate poza");

    // Beside their name for another member, at a race both read of.
    as(dan);
    const common = await racesPage({ view: "all" });
    expect(common).toContain(small);
    expect(way(common)).toContain('aria-label="Pune-ți o poză"');
    // For the coach they are on a plan of: in the week of everybody, and on the plan read as theirs.
    const [plan] = await db.insert(trainingPlans).values({ coachStaffUserId: coach.id, titleRo: "Primul semimaraton", titleEn: "First half", startsOn: mondayOf(inDays(0)), weeks: 3, publishedAt: now }).returning();
    await joinPlan(db, ana, plan.id, { consented: true, coachId: coach.id, noticeDescribes: true }, now);
    as(coach);
    expect(await html(await CoachPage(asked()))).toContain(small);
    expect((await html(await CoachPlanPage(asked({ planId: plan.id }, { who: ana.id })))).split('data-testid="coach-followed"')[1]).toContain(small);

    // On their own page, for whoever it is open to; the way to change it is its owner's.
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    for (const reader of [null, dan]) {
      as(reader);
      const page = await runnerPage(address);
      expect(page).toContain(small);
      expect(way(page)).toBe("");
    }
    as(ana);
    expect(way(await runnerPage(address))).toContain('aria-label="Schimbă-ți poza"');
    expect(seenBy(await settingsPage(), "picture")).toBe("Oricine are linkul");
  });

  it("a notice that says nothing of a picture: initials for everybody, no way to put one, and one put before can still be taken off", async () => {
    await approve("memberPicture");
    await addRace(db, ana, race, own);
    const asset = await uploaded();
    expect(await put(asset)).toBe(false);
    expect(await pictureOf(ana)).toBeNull();
    await db.update(staffUsers).set({ pictureAssetId: asset }).where(eq(staffUsers.id, ana.id));
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    for (const drawn of [await racesPage({ view: "all" }), await settingsPage(), await runnerPage(address)]) expect(drawn).not.toMatch(/\/thumb|data-testid="own-circle"|data-testid="seen-picture"/);
    await takeOffOwnPictureAction(formOf());
    expect(await pictureOf(ana)).toBeNull();
  });

  /** One of theirs on that day, done unless said otherwise. */
  const workout = (day: string, over: Partial<typeof memberWorkouts.$inferInsert> = {}) => db.insert(memberWorkouts).values({ staffUserId: ana.id, day, kind: "easy", outcome: "done", ...over });
  const section = (drawn: string) => drawn.split('data-testid="profile-workouts"')[1]?.split("</section>")[0] ?? null;
  const listed = (drawn: string) => [...(section(drawn) ?? "").matchAll(/data-testid="profile-workout"[\s\S]*?<p[^>]*>([^<]*)<\/p><p[^>]*>([^<]*)</g)].map(([, what, day]) => [what, day]);
  const on = (day: number) => formatCalendarDay(inDays(day), { locale: state.language });

  it("the workouts done are on their page by their tick alone: the day, the kind, the kilometres and the time, the latest first, none still ahead", async () => {
    await approve();
    await workout(inDays(-3), { title: "Tura cu Nea Exemplu", metres: 8200, seconds: 2700, effort: 4, note: "M-a durut genunchiul.", stravaLink: "https://www.strava.com/activities/2" });
    await workout(inDays(-1), { kind: "yoga", seconds: 1800, outcome: "partly" });
    await workout(inDays(-2), { kind: "tempo", outcome: "skipped" });
    await workout(inDays(-4), { kind: "rest" });
    await workout(inDays(-5), { kind: "long", outcome: null });
    await workout(inDays(2), { kind: "long" });
    await workout(inDays(-1), { staffUserId: dan.id, kind: "strength" });
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    expect(section(await runnerPage(address))).toBeNull();

    await setWorkoutsShownAction(formOf({ on: "on" }));
    as(null);
    const drawn = await runnerPage(address);
    expect(listed(drawn)).toEqual([
      ["Yoga, mobilitate · 30 min", on(-1)],
      ["Ușor · 8,2 km · 45 min", on(-3)],
    ]);
    expect(section(drawn)).not.toMatch(/Nea Exemplu|genunchiul|strava|\/km|Cum/i);
    state.language = "en";
    expect(listed(await runnerPage(address))[1]).toEqual(["Easy · 8.2 km · 45 min", on(-3)]);
    state.language = "ro";

    // The latest few, whatever there is behind them.
    for (let days = 6; days < 12; days += 1) await workout(inDays(-days), { metres: 5000 });
    expect(listed(await runnerPage(address))).toHaveLength(6);
    as(ana);
    await setWorkoutsShownAction(formOf());
    for (const reader of [ana, null]) {
      as(reader);
      expect(section(await runnerPage(address))).toBeNull();
    }
  });

  it("with none to show, its owner alone reads why; «Setări» asks only whoever has a page, and says who sees them", async () => {
    await approve();
    expect(await settingsPage()).not.toContain('data-testid="workouts-shown"');
    // Before there is a page, a press makes none.
    await setWorkoutsShownAction(formOf({ on: "on" }));
    expect(await db.select().from(memberProfiles)).toEqual([]);

    const address = await saveProfile(db, ana, "nobody", { noticeDescribes: true, now });
    const asking = await settingsPage();
    expect(row(asking, "workouts")).toMatch(/data-testid="workouts-shown"[\s\S]*Arată pe profilul meu și ultimele antrenamente făcute/);
    await setWorkoutsShownAction(formOf({ on: "on" }));
    // Ticked, on a page nobody else opens yet.
    expect(seenBy(await settingsPage(), "workouts")).toBe("Doar tu");
    await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    const ticked = await settingsPage();
    expect(seenBy(ticked, "workouts")).toBe("Oricine are linkul");
    expect(row(ticked, "workouts")).toMatch(/<input(?=[^>]*name="on")(?=[^>]*checked)[^>]*>[\s\S]*Niciodată rândul tău/);

    expect(section(await runnerPage(address))).toContain("Aici apar antrenamentele făcute");
    as(null);
    expect(section(await runnerPage(address))).toBeNull();
  });

  it("a notice that says nothing of the workouts on a page: no tick, a press that sends one opens nothing, a tick given before shows nothing", async () => {
    await approve("profileWorkouts");
    await workout(inDays(-1), { metres: 8200 });
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    const shownAt = async () => (await db.select().from(memberProfiles))[0].workoutsShownAt;
    await setWorkoutsShownAction(formOf({ on: "on" }));
    expect(await shownAt()).toBeNull();

    await db.update(memberProfiles).set({ workoutsShownAt: now });
    const settings = await settingsPage();
    expect(settings).not.toContain('data-testid="workouts-shown"');
    expect(seenBy(settings, "workouts")).toBe("Doar tu");
    expect(section(await runnerPage(address))).toBeNull();
    await setWorkoutsShownAction(formOf());
    expect(await shownAt()).toBeNull();
  });
});
