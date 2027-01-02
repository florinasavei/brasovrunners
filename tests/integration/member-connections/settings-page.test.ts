import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { memberProfiles } from "@/db/schema/member-profiles";
import { memberRaces } from "@/db/schema/member-races";
import { staffUserPermissions } from "@/db/schema/staff-user-permissions";
import { staffUsers } from "@/db/schema/staff-users";
import { trainingPlans } from "@/db/schema/training";
import { computeContentHash, type LegalDocumentBody } from "@/modules/legal-documents/domain/content-hash";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import type { StaffRole } from "@/modules/staff-identity/domain/roles";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-041-01, BR-REQ-053-01, BR-REQ-060-01 (§1191) — «Setări» in the members' zone: who sees each thing of theirs as it stands now, and the
 * choice where there is one — the page's audience saved from here and back here, a tick at each race —, for its reader alone, and only the parts
 * the privacy notice in force describes. The linked accounts have tests of their own (`strava-link.test.ts`, `watch-link.test.ts`). Everybody
 * and every race here is made up.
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

const { default: SettingsPage } = await import("@/app/[locale]/members-area/settings/page");
const { default: RunsPage } = await import("@/app/[locale]/members-area/runs/page");
const { tickRaceAction } = await import("@/app/[locale]/members-area/races/actions");
const { saveProfileAction } = await import("@/app/[locale]/runners/actions");
const { moderateProfile } = await import("@/modules/runner-profile/service");
const { joinPlan, leavePlan, setOwnSeen } = await import("@/modules/training/service");
const { insertLegalDocumentVersion } = await import("@/modules/legal-documents/repository");
const { dayKey } = await import("@/modules/events/domain/calendar");
const { mondayOf } = await import("@/modules/training/domain/week");

async function html(node: ReactNode): Promise<string> {
  const provider = createElement(NextIntlClientProvider, { locale: state.language, messages: messages[state.language] } as unknown as ComponentProps<typeof NextIntlClientProvider>, node);
  const stream = await renderToReadableStream(provider);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<!--.*?-->/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
}

type Person = { id: string; role: StaffRole; displayName: string };
const now = new Date();
const inDays = (days: number) => dayKey(new Date(now.getTime() + days * 86_400_000), "Europe/Bucharest");

describe("«Setări» in the members' zone (§1191)", () => {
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

  const page = async (query: object = {}) => html(await SettingsPage({ params: Promise.resolve({ locale: state.language }), searchParams: Promise.resolve(query) }));
  const formOf = (fields: Record<string, string>) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({ uiLocale: state.language, ...fields })) form.set(name, value);
    return form;
  };
  async function sentTo(going: Promise<unknown>): Promise<string> {
    try {
      await going;
    } catch (error) {
      return ((error as { digest?: string }).digest ?? String(error)).split(";")[2];
    }
    throw new Error("expected a redirect");
  }
  /** Each thing of theirs and who sees it, as the page says it, in order. */
  const seen = (drawn: string) => [...drawn.matchAll(/data-testid="seen-(\w+)"[\s\S]*?data-testid="seen-by"[^>]*><svg[\s\S]*?<\/svg>([^<]*)</g)].map(([, what, who]) => [what, who]);
  const seenBy = (drawn: string, what: string) => seen(drawn).find(([one]) => one === what)?.[1];
  const row = (drawn: string, what: string) => drawn.split(`data-testid="seen-${what}"`)[1].split(/data-testid="seen-(?!by)/)[0];
  const members = `Doar membrii ${CLUB_SHORT_NAME}`;

  it("with nothing of theirs yet, says of each thing who sees it; the page's choice stands open, and nobody else's name is on it", async () => {
    await approve();
    const drawn = await page();
    expect(seen(drawn)).toEqual([["picture", members], ["profile", "Doar tu"], ["races", "Alegi la fiecare"], ["workouts", "Doar tu"], ["plans", "Doar tu"], ["coming", "Alegi la fiecare"]]);
    expect(row(drawn, "profile")).toMatch(/<details[^>]* open=""[\s\S]*Cine îl vede[\s\S]*name="from" value="settings"/);
    expect(row(drawn, "profile").match(/name="shownTo"/g)).toHaveLength(3);
    expect(row(drawn, "races")).toContain("Nu ai trecut încă nicio cursă.");
    expect(row(drawn, "plans")).toContain("Acum nu ești în niciun plan.");
    // No key of any service here, so no account to link and no empty part about them.
    expect(drawn).not.toContain('data-testid="settings-accounts"');
    // The last of the tabs, and the one open.
    const nav = /data-testid="members-tabs"[\s\S]*?<\/nav>/.exec(drawn)?.[0] ?? "";
    expect([...nav.matchAll(/<a [^>]*href="([^"]+)"/g)].map(([, href]) => href).at(-1)).toBe("/ro/zona-membri/setari");
    expect(nav.match(/<a [^>]*aria-current="page"[^>]*>/g)).toEqual([expect.stringContaining('href="/ro/zona-membri/setari"')]);
  });

  it("the page's audience is chosen here and the reader stays here; an answer the radios never gave, and an Administrator's stop, are said", async () => {
    await approve();
    const save = (shownTo: string) => sentTo(saveProfileAction(formOf({ shownTo, from: "settings" })));
    expect(await save("members")).toBe("/ro/zona-membri/setari?profile=saved#profile-outcome");
    const drawn = await page({ profile: "saved" });
    expect(drawn).toMatch(/id="profile-outcome"[\s\S]*Am salvat\./);
    expect(seenBy(drawn, "profile")).toBe(members);
    // Chosen once, the choice is a press away.
    expect(row(drawn, "profile")).toMatch(/<details(?![^>]* open)[^>]*>[\s\S]*Schimbă cine îl vede/);
    expect(row(drawn, "profile")).toMatch(/<input(?=[^>]*value="members")(?=[^>]*checked)[^>]*>/);

    await save("anyone");
    expect(seenBy(await page(), "profile")).toBe("Oricine are linkul");
    expect(await save("everybody")).toBe("/ro/zona-membri/setari?profile=wrong#profile-outcome");
    expect(await page({ profile: "wrong" })).toContain("N-am salvat.");
    expect((await db.select().from(memberProfiles)).map((profile) => profile.shownTo)).toEqual(["anyone"]);
    // Anywhere else the save still opens the page it is about, and a word about a press of nobody here is not repeated.
    expect(await sentTo(saveProfileAction(formOf({ shownTo: "anyone" })))).toBe("/ro/alergatori/ana-exemplu?profile=saved");
    expect(await page({ profile: "stopped" })).not.toContain('id="profile-outcome"');

    await moderateProfile(db, coach, ana.id, { reason: "o poză a altcuiva" }, now);
    const stopped = await page();
    expect(seenBy(stopped, "profile")).toBe("Doar tu");
    expect(row(stopped, "profile")).toContain("Un administrator a oprit profilul: o poză a altcuiva.");
  });

  it("each race has its tick, the ones ahead first; how many others see is counted", async () => {
    await approve();
    const add = async (name: string, days: number, shown: boolean, who = ana) => (await db.insert(memberRaces).values({ staffUserId: who.id, name, raceOn: inDays(days), metres: 10_000, shown }).returning())[0].id;
    await add("Crosul de Demult", -400, false);
    await add("Crosul de Ieri", -20, true);
    await add("Crosul de Departe", 90, false);
    const near = await add("Crosul de Aproape", 10, false);
    await add("Crosul lui Dan", 12, true, dan);

    const drawn = await page();
    const races = (of: string) => [...row(of, "races").matchAll(/<input(?=[^>]*type="checkbox")([^>]*)>[\s\S]*?>(Crosul [^<·]*)</g)].map(([, box, name]) => [name, / checked=""/.test(box)]);
    expect(races(drawn)).toEqual([["Crosul de Aproape", false], ["Crosul de Departe", false], ["Crosul de Ieri", true], ["Crosul de Demult", false]]);
    expect(seenBy(drawn, "races")).toBe("1 din 4 bifate");
    expect(drawn).not.toContain("Crosul lui Dan");
    // In two lists, as on «Curse»; who sees the ones run is said once over them, while their page is open to nobody, and not at each.
    expect(row(drawn, "races")).toMatch(/Curse planificate[\s\S]*Crosul de Aproape[\s\S]*Curse alergate[\s\S]*Acum le vezi doar tu, și pe cele bifate: profilul tău nu e deschis altora\.[\s\S]*Crosul de Ieri/);
    expect(row(drawn, "races")).not.toContain('data-testid="tick-line"');

    await tickRaceAction(formOf({ raceId: near, what: "race", on: "on" })).catch(() => {});
    const after = await page();
    expect(races(after)[0]).toEqual(["Crosul de Aproape", true]);
    expect(seenBy(after, "races")).toBe("2 din 4 bifate");
    await saveProfileAction(formOf({ shownTo: "members", from: "settings" })).catch(() => {});
    expect(row(await page(), "races")).not.toContain("profilul tău nu e deschis altora");
  });

  it("what they write at a plan is its coach's too, by name, until they leave it", async () => {
    await approve();
    const [plan] = await db.insert(trainingPlans).values({ coachStaffUserId: coach.id, titleRo: "Primul semimaraton", titleEn: "First half", startsOn: mondayOf(inDays(-7)), weeks: 3, publishedAt: now }).returning();
    // One they could join is nobody's to read from them.
    expect(seenBy(await page(), "plans")).toBe("Doar tu");
    await joinPlan(db, ana, plan.id, { consented: true, coachId: coach.id, noticeDescribes: true }, now);
    const drawn = await page();
    expect(seenBy(drawn, "plans")).toBe("Tu și antrenorul planului");
    expect(row(drawn, "plans")).toMatch(new RegExp(`href="/ro/zona-membri/antrenamente/${plan.id}"[^>]*>Primul semimaraton · Antrenor: Coach Exemplu<`));
    // What they put in alone stays their own until they tick it, here or on the plan (§1195).
    expect(seenBy(drawn, "workouts")).toBe("Doar tu");
    expect(row(drawn, "workouts")).toMatch(/data-testid="own-seen"[\s\S]*Coach Exemplu vede și ce îmi pun eu în calendar: sală, yoga, alergări/);
    await setOwnSeen(db, ana, plan.id, true, { noticeDescribes: true, now });
    const ticked = await page();
    expect(seenBy(ticked, "workouts")).toBe("Tu și antrenorul planului");
    expect(row(ticked, "workouts")).toMatch(/Nu vede rândul tău, cum l-ai simțit, nici ce vine de pe ceas sau din Strava\./);
    await leavePlan(db, ana, plan.id, false, now);
    const left = await page();
    expect([seenBy(left, "workouts"), seenBy(left, "plans")]).toEqual(["Doar tu", "Doar tu"]);
    expect(left).not.toContain('data-testid="own-seen"');
  });

  it("offers no such tick while the notice in force does not describe it, and says that only they see it (§1195)", async () => {
    await approve("ownWorkoutsSeen");
    const [plan] = await db.insert(trainingPlans).values({ coachStaffUserId: coach.id, titleRo: "Primul semimaraton", titleEn: "First half", startsOn: mondayOf(inDays(-7)), weeks: 3, publishedAt: now }).returning();
    await joinPlan(db, ana, plan.id, { consented: true, coachId: coach.id, noticeDescribes: true, ownSeen: true }, now);
    const drawn = await page();
    expect(seenBy(drawn, "workouts")).toBe("Doar tu");
    expect(drawn).not.toContain('data-testid="own-seen"');
  });

  it("says nothing of what the notice in force does not describe; with neither the plans nor the races in it there is no tab and no page", async () => {
    await approve("memberRaces", "runnerProfile", "memberPicture");
    expect(seen(await page()).map(([what]) => what)).toEqual(["workouts", "plans", "coming"]);
    await resetNotice();
    await approve("trainingPlans");
    expect(seen(await page()).map(([what]) => what)).toEqual(["picture", "profile", "races", "coming"]);
    await resetNotice();
    await approve("trainingPlans", "memberRaces", "runnerProfile");
    await expect(page()).rejects.toThrow("NOT_FOUND");
    expect(await html(await RunsPage({ params: Promise.resolve({ locale: "ro" }) }))).not.toContain("/ro/zona-membri/setari");
  });
  async function resetNotice() {
    const rows = await db.select().from(staffUsers);
    await resetTables(db);
    await db.insert(staffUsers).values(rows);
  }

  it("is behind the zone's door, and reads in English on the English page", async () => {
    await approve();
    await saveProfileAction(formOf({ shownTo: "members" })).catch(() => {});
    state.language = "en";
    const drawn = await page();
    expect(seen(drawn)).toEqual([["picture", `${CLUB_SHORT_NAME} members only`], ["profile", `${CLUB_SHORT_NAME} members only`], ["races", "You choose at each one"], ["workouts", "Only you"], ["plans", "Only you"], ["coming", "You choose at each one"]]);
    expect(drawn.replace(/<[^>]+>/g, " ")).not.toMatch(/Setări|Cine|Doar|Alegi|Cursele|antrenor/i);
    state.cookie = undefined;
    expect(await sentTo(page())).toBe("/en/sign-in?to=members");
  });
});
