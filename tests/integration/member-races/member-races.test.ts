import { and, eq } from "drizzle-orm";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { events, eventTranslations } from "@/db/schema/events";
import { memberRaces } from "@/db/schema/member-races";
import { staffUserPermissions } from "@/db/schema/staff-user-permissions";
import { staffUsers } from "@/db/schema/staff-users";
import { computeContentHash, type LegalDocumentBody } from "@/modules/legal-documents/domain/content-hash";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-053-01, BR-REQ-039-01 (§1162) — the members' races: a person's own until they tick, the goal by its own tick, one
 * race told once, and nothing at all under a notice that does not describe them.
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
  useRouter: () => ({ push() {} }),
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


const { default: RacesPage } = await import("@/app/[locale]/members-area/races/page");
const { saveRaceAction, deleteRaceAction, tickRaceAction } = await import("@/app/[locale]/members-area/races/actions");
const { default: CoachPlanPage } = await import("@/app/[locale]/members-area/coach/[planId]/page");
const { createPlan, joinPlan, setPlanPublished } = await import("@/modules/training/service");
const { addRace, saveRace, deleteRace, tickRace } = await import("@/modules/member-races/service");
const { saveProfile } = await import("@/modules/runner-profile/service");
const { listOwnRaces, listShownRaces } = await import("@/modules/member-races/repository");
const { RACES_PER_PERSON_MAX } = await import("@/modules/member-races/fields");
const { insertLegalDocumentVersion } = await import("@/modules/legal-documents/repository");

async function html(node: ReactNode): Promise<string> {
  const provider = createElement(NextIntlClientProvider, { locale: "ro", messages: ro } as unknown as ComponentProps<typeof NextIntlClientProvider>, node);
  const stream = await renderToReadableStream(provider);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<!--.*?-->/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
}

type Member = { id: string; role: "MEMBER" };
const now = new Date();
const inDays = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);
const typed = (over: object = {}) => ({ name: "Cursa Exemplu", raceOn: inDays(60), place: "București", km: "21,1", link: "", goalTime: "", goalFinish: false, shown: false, goalShown: false, ...over });
const own = { club: null, noticeDescribes: true, now };

describe("the members' races (§1162)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  let ana: Member;
  let dan: Member;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    state.db = db;
  });
  afterAll(async () => close());

  async function approve(describes: boolean) {
    const body = (from: LegalDocumentBody) => (describes ? from : (JSON.parse(JSON.stringify(from).replaceAll("{{memberRaces}}", "")) as LegalDocumentBody));
    const translations = [
      { locale: "ro" as const, title: "C", body: body(privacyNoticeRo) },
      { locale: "en" as const, title: "P", body: body(privacyNoticeEn) },
    ];
    await insertLegalDocumentVersion(db, { key: "PRIVACY_NOTICE", version: 1, effectiveAt: new Date(now.getTime() - 86_400_000), isApproved: true, contentSha256: computeContentHash(translations), translations, now });
  }

  beforeEach(async () => {
    await resetTables(db);
    const person = async (email: string, displayName: string): Promise<Member> => {
      const [row] = await db.insert(staffUsers).values({ email, displayName, role: "MEMBER" }).returning();
      return { id: row.id, role: "MEMBER" };
    };
    ana = await person("ana@example.test", "Ana Exemplu");
    dan = await person("dan@example.test", "Dan Exemplu");
    state.cookie = ana.id;
  });

  const page = async (query: object = {}) => html(await RacesPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve(query) }));

  async function clubRace(editorialStatus: "PUBLISHED" | "DRAFT" = "PUBLISHED") {
    const [event] = await db.insert(events).values({ type: "RACE", startsAt: new Date(`${inDays(30)}T08:00:00Z`), registrationMode: "NONE", editorialStatus, publishedAt: now, locationName: "Sub Tâmpa", distanceMeters: 10000 }).returning();
    await db.insert(eventTranslations).values([{ eventId: event.id, locale: "ro", slug: "crosul", title: "Crosul clubului", excerpt: "x" }, { eventId: event.id, locale: "en", slug: "the-cross", title: "The club's cross", excerpt: "x" }]);
    return { id: event.id, name: "Crosul clubului", raceOn: inDays(30), place: "Sub Tâmpa", metres: 10000 };
  }

  it("a race is its owner's alone until the tick; the goal needs a tick of its own, and never shows without the race's", async () => {
    const id = await addRace(db, ana, typed({ goalTime: "1:55", goalFinish: true, goalShown: true }), own);
    expect(await listShownRaces(db, "ro", inDays(0))).toEqual([]);
    expect(await listOwnRaces(db, ana.id, "ro")).toMatchObject([{ name: "Cursa Exemplu", metres: 21100, goalSeconds: 6900, goalFinish: false, shown: false, goalShown: false }]);
    expect(await listOwnRaces(db, dan.id, "ro")).toEqual([]);

    await saveRace(db, ana, id, typed({ goalTime: "1:55", shown: true }), own);
    expect(await listShownRaces(db, "ro", inDays(0))).toMatchObject([{ personName: "Ana Exemplu", goalSeconds: null, goalFinish: false }]);
    await saveRace(db, ana, id, typed({ goalTime: "1:55", shown: true, goalShown: true }), own);
    expect(await listShownRaces(db, "ro", inDays(0))).toMatchObject([{ goalSeconds: 6900 }]);
    // Past, it leaves the list; and a list for a coach's group asks for those people alone.
    expect(await listShownRaces(db, "ro", inDays(61))).toEqual([]);
    expect(await listShownRaces(db, "ro", inDays(0), [dan.id])).toEqual([]);
    expect(await listShownRaces(db, "ro", inDays(0), [])).toEqual([]);
  });

  it("«Publică» ticked on the race itself: that race alone, its goal by its own tick, and nobody else's (§1188)", async () => {
    await approve(true);
    const id = await addRace(db, ana, typed({ goalTime: "1:55" }), own);
    const other = await addRace(db, ana, typed({ name: "Cealaltă", raceOn: inDays(70) }), own);
    const press = (raceId: string, what: "race" | "goal", on: boolean) => {
      const form = new FormData();
      for (const [name, value] of Object.entries({ uiLocale: "ro", raceId, what, ...(on ? { on: "on" } : {}) })) form.set(name, value);
      return tickRaceAction(form);
    };
    const ticks = async () => (await listOwnRaces(db, ana.id, "ro")).map(({ name, shown, goalShown }) => [name, shown, goalShown]);
    // The goal's is not one without the race's.
    await press(id, "goal", true);
    expect(await ticks()).toEqual([["Cursa Exemplu", false, false], ["Cealaltă", false, false]]);
    await press(id, "race", true);
    await press(id, "goal", true);
    expect(await ticks()).toEqual([["Cursa Exemplu", true, true], ["Cealaltă", false, false]]);
    expect(await listShownRaces(db, "ro", inDays(0))).toMatchObject([{ name: "Cursa Exemplu", goalSeconds: 6900 }]);
    // Nothing else of it changed.
    expect((await listOwnRaces(db, ana.id, "ro"))[0]).toMatchObject({ raceOn: inDays(60), place: "București", metres: 21100, goalSeconds: 6900 });

    state.cookie = dan.id;
    await press(id, "race", false);
    await press(other, "race", true);
    expect(await ticks()).toEqual([["Cursa Exemplu", true, true], ["Cealaltă", false, false]]);
    await expect(tickRace(db, dan, id, { what: "race", on: false }, { noticeDescribes: true, now })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(tickRace(db, ana, "not-an-id", { what: "race", on: true }, { noticeDescribes: true, now })).rejects.toMatchObject({ code: "NOT_FOUND" });

    // Unticked, its goal goes with it and waits for its own tick again.
    state.cookie = ana.id;
    await press(id, "race", false);
    await press(id, "race", true);
    expect(await ticks()).toEqual([["Cursa Exemplu", true, false], ["Cealaltă", false, false]]);

    // Under a notice that does not describe them nothing more is shown, and what was can still be taken back.
    await expect(tickRace(db, ana, other, { what: "race", on: true }, { noticeDescribes: false, now })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await tickRace(db, ana, id, { what: "race", on: false }, { noticeDescribes: false, now });
    expect(await ticks()).toEqual([["Cursa Exemplu", false, false], ["Cealaltă", false, false]]);
  });

  it("each race says who sees it, by its tick and by whom the page is open to (§1188)", async () => {
    await approve(true);
    await addRace(db, ana, typed({ name: "Cu obiectiv", goalTime: "1:55", shown: true }), own);
    await addRace(db, ana, typed({ name: "Doar a mea", raceOn: inDays(61) }), own);
    await addRace(db, ana, typed({ name: "Alergată", raceOn: inDays(-30), shown: true }), own);
    const cards = async () => {
      const drawn = (await page()).split('data-testid="own-race"').slice(1).map((card) => card.split("</li>")[0]);
      return Object.fromEntries(["Cu obiectiv", "Doar a mea", "Alergată"].map((name) => [name, drawn.find((card) => card.includes(`>${name}<`)) ?? ""]));
    };
    const box = (card: string, testId: string) => / checked=""/.test(/<input[^>]*type="checkbox"[^>]*>/.exec(card.split(`data-testid="${testId}"`)[1] ?? "")?.[0] ?? "");
    const closed = await cards();
    expect([box(closed["Cu obiectiv"], "race-public"), box(closed["Cu obiectiv"], "race-goal-public"), box(closed["Doar a mea"], "race-public"), box(closed["Alergată"], "race-public")]).toEqual([true, false, false, true]);
    expect(closed["Cu obiectiv"]).toContain("O văd ceilalți membri.");
    expect(closed["Doar a mea"]).toContain("O vezi doar tu.");
    expect(closed["Alergată"]).toContain("Deocamdată o vezi doar tu: profilul tău nu e deschis altora.");
    // The goal's tick is there only beside a goal, of a race that is shown and still ahead.
    expect(Object.entries(closed).filter(([, card]) => card.includes('data-testid="race-goal-public"')).map(([name]) => name)).toEqual(["Cu obiectiv"]);

    const owner = { ...ana, displayName: "Ana Exemplu" };
    await saveProfile(db, owner, "members", { noticeDescribes: true, now });
    expect((await cards())["Alergată"]).toContain("O văd ceilalți membri, pe profilul tău.");
    await saveProfile(db, owner, "anyone", { noticeDescribes: true, now });
    const open = await cards();
    for (const name of ["Cu obiectiv", "Alergată"]) expect(open[name]).toContain("O vede oricine, pe profilul tău.");
    expect(open["Doar a mea"]).toContain("O vezi doar tu.");
  });

  it("a goal is written by its time, by a road distance's or by its pace, and kept as the time over the whole race (§1180)", async () => {
    await approve(true);
    const longer = { name: "Semimaraton Exemplu", km: "21,6" };
    const id = await addRace(db, ana, typed({ ...longer, goalTime: "1:40:00", goalOver: "half", shown: true, goalShown: true }), own);
    expect(await listOwnRaces(db, ana.id, "ro")).toMatchObject([{ metres: 21600, goalSeconds: 6143 }]);
    await saveRace(db, ana, id, typed({ ...longer, goalTime: "1:40:00", goalPace: "4:30", goalBy: "pace", shown: true, goalShown: true }), own);
    expect(await listOwnRaces(db, ana.id, "ro")).toMatchObject([{ goalSeconds: 5832 }]);
    // Of a race with no kilometres a pace says nothing: the box that is missing is the one named.
    for (const goal of [{ goalPace: "4:44" }, { goalTime: "1:40:00", goalOver: "half" }]) await expect(addRace(db, ana, typed({ km: "", ...goal }), own)).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["km"] });

    // A race of the club's is as long as its event says, whatever is typed.
    const race = await clubRace();
    const club = { id: race.id, name: "Crosul clubului", raceOn: inDays(30), place: null, metres: 10000 };
    const joined = await addRace(db, dan, typed({ goalPace: "5:00" }), { ...own, club });
    expect(await listOwnRaces(db, dan.id, "ro")).toMatchObject([{ goalSeconds: 3000 }]);
    await saveRace(db, dan, joined, typed({ km: "99", goalPace: "6:00" }), own);
    expect(await listOwnRaces(db, dan.id, "ro")).toMatchObject([{ metres: 10000, goalSeconds: 3600 }]);
  });

  it("a race ahead in figures: its length and climb, the pace and the time wanted, and the clock along the way (§1180)", async () => {
    await approve(true);
    const described = { ...own, profileDescribed: true };
    const id = await addRace(db, ana, typed({ name: "Semimaraton Exemplu", km: "21,6", elevation: "43", kind: "semimaraton, pe echipe", goalTime: "1:40:00", goalOver: "half", shown: true, goalShown: true }), described);
    const drawn = await page();
    const card = drawn.slice(drawn.indexOf('data-testid="own-race"'), drawn.indexOf('data-testid="races-profile"'));
    for (const said of ["Distanță", "21,6 km", "Elevație", "43 m", "Ritm dorit", "4:44/km", "Timp dorit", "1:42:23", "1:40:00 la semimaraton", "semimaraton, pe echipe", "Timpi de trecere", "Sosire, 21,6 km"]) expect(card, said).toContain(said);
    // The others read the goal as its runner said it.
    expect(await page({ view: "all" })).toContain("Obiectiv: 1:40:00 la semimaraton · 4:44/km");
    // Its form gives it back the same way, with the pace beside it; how it went waits in a fold.
    const form = await page({ edit: id });
    expect(form).toMatch(/name="goalTime"[^>]*value="1"|value="1"[^>]*name="goalTime"/);
    expect(form).toMatch(/<option value="half" selected/);
    expect(form).toMatch(/name="goalPace"[^>]*value="4:44"|value="4:44"[^>]*name="goalPace"/);
    expect(form).toContain("Adică 1:42:23 pe toată cursa (21,6 km), la 4:44/km.");
    expect(form).toMatch(/<details[^>]*data-testid="race-result"/);
    expect(form).toMatch(/<section[^>]*data-testid="race-wanted"/);
    // Of a race already run it is the other way round.
    const ran = await page({ past: "1" });
    expect(ran).toMatch(/<section[^>]*data-testid="race-result"/);
    expect(ran).toMatch(/<details[^>]*data-testid="race-wanted"/);
  });

  it("the races already run are narrowed and put in order, each choice a link that keeps the others and leaves the list open (§1191)", async () => {
    await approve(true);
    const ran = (name: string, daysAgo: number, over: object) => addRace(db, ana, typed({ name, raceOn: inDays(-daysAgo), ...over }), { ...own, profileDescribed: true });
    await ran("Cros Exemplu", 400, { km: "5", kind: "asfalt", resultTime: "25:00" });
    await ran("Munte Exemplu", 30, { km: "21,1", kind: "trail", resultTime: "2:30:00" });
    await ran("Semi Exemplu", 800, { km: "21,1", kind: "asfalt", resultTime: "1:45:00", personalBest: "PB la semimaraton" });
    await addRace(db, ana, typed({ name: "Cursă viitoare" }), own);
    const fold = async (query: object = {}) => {
      const drawn = (await page(query)).split('data-testid="races-past"');
      const [, tag] = /<details([^>]*)$/.exec(drawn[0]) ?? [];
      const held = drawn[1].split("</details>")[0];
      const links = [...held.matchAll(/<a[^>]*href="([^"]*)"[^>]*>/g)].map((match) => match[1].replaceAll("&amp;", "&"));
      return { open: / open=""/.test(`${tag}${held.slice(0, held.indexOf(">"))}`), held, links, names: [...drawn[1].matchAll(/>((?:Cros|Munte|Semi|Parc) Exemplu)</g)].map((match) => match[1]) };
    };
    // Three races are read at a glance: nothing to choose.
    expect((await fold()).held).not.toMatch(/data-testid="races-(order|filters)"/);

    await ran("Parc Exemplu", 10, { km: "", kind: "trail" });
    const all = await fold();
    expect(all.open).toBe(false);
    expect(all.names).toEqual(["Parc Exemplu", "Munte Exemplu", "Cros Exemplu", "Semi Exemplu"]);
    for (const word of ["Cele mai noi", "Cele mai vechi", "Cele mai lungi", "Cele mai rapide", "Trail · 2", "Asfalt · 2", `${inDays(-800).slice(0, 4)} · 1`]) expect(all.held, word).toContain(word);
    expect(all.links).toContain("/ro/zona-membri/curse?sort=longest#past-races");
    expect(all.links).toContain("/ro/zona-membri/curse?sort=newest&kind=trail#past-races");

    const longest = await fold({ sort: "longest" });
    expect(longest).toMatchObject({ open: true, names: ["Munte Exemplu", "Semi Exemplu", "Cros Exemplu", "Parc Exemplu"] });
    expect((await fold({ sort: "fastest" })).names).toEqual(["Semi Exemplu", "Cros Exemplu", "Munte Exemplu", "Parc Exemplu"]);
    // A choice keeps the order it was made under, and is taken back by its own chip or by the one for all.
    const road = await fold({ sort: "oldest", kind: "asfalt" });
    expect(road.names).toEqual(["Semi Exemplu", "Cros Exemplu"]);
    expect(road.links).toContain("/ro/zona-membri/curse?sort=oldest#past-races");
    expect((await fold({ sort: "newest", year: inDays(-800).slice(0, 4) })).names).toEqual(["Semi Exemplu"]);
    // Nothing both trail and a best: said, with the way back.
    const none = await fold({ sort: "newest", kind: "trail", best: "1" });
    expect(none.names).toEqual([]);
    expect(none.held).toContain('role="status"');
    // An address that asks for what no race has asks for nothing.
    expect((await fold({ sort: "toString", kind: "înot", year: "1999" }))).toMatchObject({ open: false, names: all.names });
  });

  it("nobody changes or deletes somebody else's race, and an account's deletion takes its own", async () => {
    const id = await addRace(db, ana, typed({ shown: true }), own);
    await expect(saveRace(db, dan, id, typed({ name: "Alta" }), own)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteRace(db, dan, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await addRace(db, dan, typed(), own);
    await db.delete(staffUsers).where(eq(staffUsers.id, ana.id));
    expect(await db.select().from(memberRaces)).toMatchObject([{ staffUserId: dan.id }]);
  });

  it("a notice that does not describe the races: no tab, no page, no save — and what was written can still be deleted", async () => {
    const id = await addRace(db, ana, typed(), own);
    await approve(false);
    await expect(page()).rejects.toThrow("NOT_FOUND");
    await expect(addRace(db, ana, typed(), { ...own, noticeDescribes: false })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(saveRace(db, ana, id, typed(), { ...own, noticeDescribes: false })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await deleteRace(db, ana, id);
    expect(await db.select().from(memberRaces)).toEqual([]);
  });

  it("a race of the club's is the event's: its name in the reader's language, once per person, and the copy when it is unpublished", async () => {
    const club = await clubRace();
    await addRace(db, ana, typed({ name: "altceva", shown: true }), { ...own, club });
    await addRace(db, ana, typed({ goalFinish: true, shown: true, goalShown: true }), { ...own, club });
    expect(await listOwnRaces(db, ana.id, "en")).toMatchObject([{ name: "The club's cross", raceOn: inDays(30), slug: "the-cross", goalFinish: true, metres: 10000 }]);
    await db.update(events).set({ eventStatus: "CANCELLED" }).where(eq(events.id, club.id));
    expect(await listOwnRaces(db, ana.id, "ro")).toMatchObject([{ cancelled: true }]);
    await db.update(eventTranslations).set({ title: "Titlu nepublicat" }).where(and(eq(eventTranslations.eventId, club.id), eq(eventTranslations.locale, "ro")));
    await db.update(events).set({ editorialStatus: "DRAFT" }).where(eq(events.id, club.id));
    expect(await listShownRaces(db, "ro", inDays(0))).toMatchObject([{ name: "Crosul clubului", slug: null, cancelled: false }]);
  });

  it("a race of the club's says no more than its own page: the place in the reader's language, none while it is to be announced, and never a provisional day (§1167)", async () => {
    const club = await clubRace();
    await addRace(db, ana, typed({ shown: true }), { ...own, club });
    await db.update(eventTranslations).set({ locationName: "Under Mount Tâmpa" }).where(and(eq(eventTranslations.eventId, club.id), eq(eventTranslations.locale, "en")));
    expect(await listOwnRaces(db, ana.id, "en")).toMatchObject([{ place: "Under Mount Tâmpa" }]);
    expect(await listOwnRaces(db, ana.id, "ro")).toMatchObject([{ place: "Sub Tâmpa" }]);
    // The place taken back: nothing of it, not even the copy from when it was announced.
    await db.update(events).set({ locationToBeAnnounced: true, locationName: "Locul secret" }).where(eq(events.id, club.id));
    // The day taken back and a provisional one typed: the zone keeps the day the member wrote the race down with.
    await db.update(events).set({ dateToBeAnnounced: true, startsAt: new Date(`${inDays(45)}T08:00:00Z`) }).where(eq(events.id, club.id));
    for (const races of [await listOwnRaces(db, ana.id, "ro"), await listShownRaces(db, "ro", inDays(0))]) expect(races).toMatchObject([{ place: null, raceOn: inDays(30) }]);
    await db.update(events).set({ dateToBeAnnounced: false, locationToBeAnnounced: false }).where(eq(events.id, club.id));
    expect(await listShownRaces(db, "ro", inDays(0))).toMatchObject([{ place: "Locul secret", raceOn: inDays(45) }]);
  });

  it("a plan's coach reads beside a person the next race they show to everybody, and nothing of one they keep to themselves", async () => {
    await approve(true);
    const [row] = await db.insert(staffUsers).values({ email: "coach@example.test", displayName: "Coach Exemplu", role: "ADMIN" }).returning();
    await db.insert(staffUserPermissions).values({ staffUserId: row.id, permission: "training.coach", grantedAt: now });
    const coach = { id: row.id, role: "ADMIN" as const, permissions: new Set(["training.coach"] as const) };
    const planId = await createPlan(db, coach, { titleRo: "Plan", titleEn: "Plan", descriptionRo: "", descriptionEn: "", startsOn: inDays(0), weeks: "4" }, now);
    await setPlanPublished(db, coach, planId, true, now);
    await joinPlan(db, ana, planId, { consented: true, coachId: coach.id, noticeDescribes: true }, now);
    await addRace(db, ana, typed({ name: "Cursa Tainuita", raceOn: inDays(20) }), own);
    await addRace(db, ana, typed({ shown: true, goalTime: "1:55" }), own);
    state.cookie = row.id;
    const drawn = await html(await CoachPlanPage({ params: Promise.resolve({ locale: "ro", planId }), searchParams: Promise.resolve({}) }));
    expect(drawn).toContain("Următoarea cursă: Cursa Exemplu");
    expect(drawn).not.toContain("Cursa Tainuita");
    expect(drawn).not.toContain("1:55");
  });

  it("an account holds so many races and no more", async () => {
    await db.insert(memberRaces).values(Array.from({ length: RACES_PER_PERSON_MAX }, (_, index) => ({ staffUserId: ana.id, name: `Cursa ${index}`, raceOn: inDays(10) })));
    await expect(addRace(db, ana, typed(), own)).rejects.toMatchObject({ code: "CONFLICT" });
    await addRace(db, dan, typed(), own);
  });

  it("the page: my races on their own, and on «Calendar comun» the club's and the shown ones, one card for a race two people wrote (§1192)", async () => {
    await approve(true);
    await clubRace();
    const mine = await addRace(db, ana, typed({ goalTime: "1:55", shown: true }), own);
    await addRace(db, dan, typed({ name: "cursa  exemplu", goalFinish: true, shown: true, goalShown: true, link: "https://example.test/cursa" }), own);
    await addRace(db, dan, typed({ name: "Trail Secret", raceOn: inDays(90) }), own);
    const other = await addRace(db, dan, typed({ name: "Trail Exemplu", raceOn: inDays(90), shown: true, goalTime: "4:00" }), own);
    const drawn = await page();
    expect(drawn).toContain("/ro/zona-membri/curse");
    expect(drawn.match(/data-testid="own-race"/g)).toHaveLength(1);
    expect(drawn).not.toContain('data-testid="common-race"');
    expect(drawn).toContain("Cursele mele · 1");
    expect(drawn).toContain("Calendar comun · 3");

    const all = await page({ view: "all" });
    expect(all).not.toContain('data-testid="own-race"');
    const cards = all.split('data-testid="common-race"').slice(1);
    // Written in the same instant, either of the two names may be the first's.
    expect(cards.map((card) => [/>Crosul clubului</, />cursa\s+exemplu</i, />Trail Exemplu</].findIndex((name) => name.test(card)))).toEqual([0, 1, 2]);
    // The club's: nobody yet, and picked as the event it is.
    expect(cards[0]).toContain("Încă n-a spus nimeni că merge.");
    expect(cards[0]).toContain("/ro/zona-membri/curse?event=");
    // Mine and his: both names, his goal alone, for mine has no tick, and the link only he gave.
    for (const said of ["Mergi și tu", "Ana Exemplu", "Dan Exemplu", "Obiectiv: s-o termin", "https://example.test/cursa"]) expect(cards[1], said).toContain(said);
    expect(cards[1]).not.toContain("1:55");
    expect(cards[1]).not.toContain("Merg și eu");
    expect(cards[2]).toContain(`/ro/zona-membri/curse?like=${other}`);
    expect(all).not.toContain("Trail Secret");
    expect(all).not.toContain("4:00");
    // The month opens on the nearest race, whose day leads to its card.
    const anchor = / id="(race-[^"]+)"/.exec(all)?.[1];
    expect(all).toContain(`href="#${anchor}"`);
    expect(all).toMatch(/data-state="(race|others)"/);
    // «Adaugă o cursă» from there opens the empty form, its ticks empty.
    expect(all).toContain("/ro/zona-membri/curse?new=1");
    const fresh = await page({ new: "1", view: "all" });
    expect(fresh.split('data-testid="race-form"')[1].split("</form>")[0].match(/<input[^>]*type="checkbox"[^>]*checked/g)).toBeNull();
    expect(fresh).toMatch(/<details[^>]* open=""/);

    // «Merg și eu» fills in what the race is and nothing of what the other person said of it.
    const like = await page({ like: other });
    expect(like).toContain('value="Trail Exemplu"');
    expect(like).not.toContain("4:00");
    // The race's own boxes, not the ticks on the cards (§1188).
    const boxes = (at: string) => at.split('data-testid="race-form"')[1].split("</form>")[0];
    expect(boxes(like).match(/<input[^>]*type="checkbox"[^>]*checked/g)).toBeNull();
    // Somebody else's race is never opened to be changed.
    expect(boxes(await page({ edit: other }))).not.toContain('name="raceId"');
    expect(boxes(await page({ edit: mine }))).toContain(`name="raceId" value="${mine}"`);
  });

  it("a press saves for whoever is signed in, says what happened by a code, and picks a club race only from the ones listed", async () => {
    await approve(true);
    const press = async (action: (form: FormData) => Promise<unknown>, fields: Record<string, string>) => {
      const form = new FormData();
      for (const [name, value] of Object.entries({ uiLocale: "ro", ...fields })) form.set(name, value);
      try {
        return await action(form);
      } catch (error) {
        return ((error as { digest?: string }).digest ?? String(error)).split(";")[2];
      }
    };
    const save = (form: FormData) => saveRaceAction(null, form);
    const at = (code: string) => `/ro/zona-membri/curse?race=${code}#race-outcome`;
    expect(await press(save, { name: "Cursa Exemplu", raceOn: inDays(5), shown: "on" })).toBe(at("saved"));
    // A refused save stays on the page with every box as it was typed (§315).
    expect(await press(save, { name: "", raceOn: inDays(5), place: "Brașov" })).toMatchObject({ error: "VALIDATION_ERROR", fields: ["name"], values: { place: ["Brașov"] } });
    const draft = await clubRace("DRAFT");
    expect(await press(save, { eventId: draft.id })).toMatchObject({ error: "NOT_FOUND" });
    const [race] = await db.select().from(memberRaces);
    expect(race).toMatchObject({ staffUserId: ana.id, shown: true, goalShown: false });
    state.cookie = dan.id;
    expect(await press(deleteRaceAction, { raceId: race.id })).toBe(at("gone"));
    state.cookie = ana.id;
    expect(await press(deleteRaceAction, { raceId: race.id })).toBe(at("deleted"));
    state.cookie = undefined;
    expect(await press(save, { name: "X", raceOn: inDays(5) })).toBe("/ro/autentificare?to=members");
  });
});
