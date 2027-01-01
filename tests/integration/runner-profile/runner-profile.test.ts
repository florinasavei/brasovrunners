import { eq } from "drizzle-orm";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/db/schema/audit-logs";
import { events, eventTranslations } from "@/db/schema/events";
import { mediaAssets } from "@/db/schema/gallery";
import { memberProfiles } from "@/db/schema/member-profiles";
import { memberRaces } from "@/db/schema/member-races";
import { staffUsers } from "@/db/schema/staff-users";
import { computeContentHash, type LegalDocumentBody } from "@/modules/legal-documents/domain/content-hash";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import { isAzureKeyPrefix } from "@/modules/media/ladder";
import type { StaffRole } from "@/modules/staff-identity/domain/roles";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-038-01, -02, -03, BR-REQ-053-01, BR-REQ-060-01 (§1176, §1178) — a member's own page: made by their first press, at their name, and
 * kept to themselves until they choose who sees it, with the races they ticked, what those come to and the bests they named, and nothing
 * else of theirs; each race's one picture its uploader's alone; stopped by an Administrator with a reason; and nothing at all under a
 * notice that does not describe it. Every person and race is made up.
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
  useRouter: () => ({ push() {} }),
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

const { default: RunnerPage, generateMetadata } = await import("@/app/[locale]/runners/[address]/page");
const { GET: linkPicture } = await import("@/app/[locale]/runners/[address]/share-image/[version]/route");
const { default: RunnerNotFound } = await import("@/app/[locale]/runners/[address]/not-found");
const { restartProfileAction, saveProfileAction, stopProfileAction } = await import("@/app/[locale]/runners/actions");
const { default: RacesPage } = await import("@/app/[locale]/members-area/races/page");
const { saveRaceAction } = await import("@/app/[locale]/members-area/races/actions");
const { POST } = await import("@/app/api/members/race-picture/route");
const { addRace, deleteRace, saveRace } = await import("@/modules/member-races/service");
const { listOwnRaces } = await import("@/modules/member-races/repository");
const { listMediaAssetsForAdmin, MEMBER_PICTURES_WAITING_MAX, ORPHAN_ASSET_DAYS, sweepOrphanAssets } = await import("@/modules/media/references");
const { getStorage, objectKey, readLocalObject } = await import("@/modules/media/storage");
const { opensFor } = await import("@/modules/runner-profile/repository");
const { moderateProfile, saveProfile } = await import("@/modules/runner-profile/service");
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
const typed = (over: object = {}) => ({ name: "Cursa Exemplu", raceOn: inDays(-30), place: "Poiana Exemplu", km: "21,1", link: "", goalTime: "", goalFinish: false, shown: true, goalShown: false, ...over });
const went = { resultTime: "1:52:30", elevation: "1366", kind: "semimaraton, asfalt", pace: "5:20", personalBest: "PB la semimaraton", stravaLink: "https://www.strava.com/activities/123456789" };
const own = { club: null, noticeDescribes: true, profileDescribed: true, now };
const refusal = (code: string, ...fields: string[]) => expect.objectContaining(fields.length > 0 ? { code, fields } : { code });

describe("a member's own page (§1176)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  let ana: Person;
  let dan: Person;
  let admin: Person;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    state.db = db;
  });
  afterAll(async () => close());

  /** The notice in force: whether it describes the page, and whether the races still ahead on it (§1183). */
  async function approve(describes: boolean, wanted = describes) {
    const without = [...(describes ? [] : ["{{runnerProfile}}"]), ...(wanted ? [] : ["{{wantedRaces}}"])];
    const body = (from: LegalDocumentBody) => JSON.parse(without.reduce((text, marker) => text.replaceAll(marker, ""), JSON.stringify(from))) as LegalDocumentBody;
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
    admin = await person("admin@example.test", "Admin Exemplu", "ADMIN");
    state.cookie = ana.id;
    state.language = "ro";
  });

  const as = (person: Person | null) => {
    state.cookie = person?.id;
  };
  const page = async (address: string, query: Record<string, string> = {}) => html(await RunnerPage({ params: Promise.resolve({ locale: state.language, address }), searchParams: Promise.resolve(query) }));
  const headOf = (address: string) => generateMetadata({ params: Promise.resolve({ locale: state.language, address }) });
  const racesPage = async (query: object = {}) => html(await RacesPage({ params: Promise.resolve({ locale: state.language }), searchParams: Promise.resolve(query) }));
  const formOf = (fields: Record<string, string>) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({ uiLocale: "ro", ...fields })) form.set(name, value);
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
  /** What is drawn: the races by name, the years with whether each stands open, the filters' words. */
  const named = (drawn: string) => [...drawn.matchAll(/<h4[^>]*>(?:<a [^>]*>)?([^<]*)</g)].map(([, name]) => name);
  const years = (drawn: string) => [...drawn.matchAll(/<details([^>]*data-testid="profile-year"[^>]*)>[\s\S]*?<h3[^>]*>([^<]*)<\/h3>/g)].map(([, attributes, words]) => [words, / open=""/.test(attributes)]);
  const chips = (drawn: string) => [...(/data-testid="profile-filters"[\s\S]*?(?=<details)/.exec(drawn)?.[0] ?? "").matchAll(/MuiChip-label[^>]*>([^<]*)</g)].map(([, words]) => words);
  const profileOf = async (person: Person) => (await db.select().from(memberProfiles).where(eq(memberProfiles.staffUserId, person.id)))[0];

  const picture = () => sharp({ create: { width: 800, height: 1000, channels: 3, background: "#336699" } }).png().toBuffer();
  async function upload(headers: Record<string, string> = {}): Promise<Response> {
    const body = new FormData();
    body.set("file", new File([new Uint8Array(await picture())], "Ana la sosire.png", { type: "image/png" }));
    return POST(new Request("http://localhost/api/members/race-picture", { method: "POST", body, headers }));
  }
  const uploaded = async () => ((await (await upload()).json()) as { assetId: string }).assetId;
  const prefixOf = async (assetId: string) => (await db.select().from(mediaAssets).where(eq(mediaAssets.id, assetId)))[0]?.keyPrefix;

  it("is made by its owner's first press, kept to themselves, and keeps its address whoever they open it to", async () => {
    await approve(true);
    await addRace(db, ana, typed(went), own);
    expect(await profileOf(ana)).toBeUndefined();
    const landed = await sentTo(saveProfileAction(formOf({ shownTo: "nobody" })));
    const { address } = await profileOf(ana);
    expect(address).toBe("ana-exemplu");
    expect(landed).toBe(`/ro/alergatori/${address}?profile=saved`);
    expect(await page(address, { profile: "saved" })).toMatch(/Am salvat\.[\s\S]*Profilul tău îl vezi doar tu/);
    // Kept to oneself it is nobody's, the Administrators' included, and says nothing of whose it is.
    for (const other of [null, dan, admin]) {
      as(other);
      await expect(page(address)).rejects.toThrow("NOT_FOUND");
      expect(await headOf(address)).toEqual({ robots: { index: false, follow: false } });
    }

    as(ana);
    await sentTo(saveProfileAction(formOf({ shownTo: "members" })));
    as(dan);
    expect(await page(address)).toContain("Cursa Exemplu");
    // Signed out, the same answer as at a name nobody has here: a member is told to sign in, and nobody learns that Ana has a page (§1178).
    as(null);
    for (const name of [address, "nimeni-cu-numele-asta"]) {
      await expect(page(name)).rejects.toThrow("NOT_FOUND");
      expect(await headOf(name)).toEqual({ robots: { index: false, follow: false } });
    }
    expect(await html(await RunnerNotFound())).toMatch(/Nu găsim profilul\.[\s\S]*href="\/ro\/autentificare\?to=members"/);
    // Somebody signed in has nothing to gain by signing in: the site's own page of a page that is not there.
    as(dan);
    expect(await html(await RunnerNotFound())).not.toContain("autentificare");

    as(ana);
    expect(await sentTo(saveProfileAction(formOf({ shownTo: "anyone" })))).toContain(address);
    as(null);
    expect(await page(address)).toContain("Ana Exemplu");
    // Read by anybody with the link, and still in no search engine (BR-REQ-038-01 criterion 3).
    expect(await headOf(address)).toMatchObject({ title: "Ana Exemplu", robots: { index: false, follow: false } });
    // What the owner is told and may press is the owner's.
    expect(await page(address, { profile: "saved" })).not.toMatch(/data-testid="profile-(state|outcome|moderation)"|members-area\/races|zona-membri\/curse/);
    expect(await db.select().from(memberProfiles)).toHaveLength(1);

    // An answer the radios never gave changes nothing, and a press from nobody makes nobody a page.
    as(ana);
    expect(await sentTo(saveProfileAction(formOf({ shownTo: "everybody" })))).toBe("/ro/zona-membri/curse");
    expect(await profileOf(ana)).toMatchObject({ address, shownTo: "anyone" });
    as(null);
    expect(await sentTo(saveProfileAction(formOf({ shownTo: "anyone" })))).toBe("/ro/autentificare?to=members");
    for (const none of ["x".repeat(200), "Ana Exemplu", "../admin", `${address}x`]) await expect(page(none)).rejects.toThrow("NOT_FOUND");
  });

  it("the door, for everybody who may knock", () => {
    const at = (shownTo: "nobody" | "members" | "anyone", stopped: boolean, reader: { id: string | null; inZone?: boolean; administrator?: boolean }) =>
      opensFor({ staffUserId: "ana", shownTo, stoppedAt: stopped ? now : null }, { inZone: false, administrator: false, ...reader });
    const readers = { ana: { id: "ana", inZone: true }, dan: { id: "dan", inZone: true }, admin: { id: "admin", inZone: true, administrator: true }, outside: { id: "tehnic" }, visitor: { id: null } };
    const answers = (shownTo: "nobody" | "members" | "anyone", stopped = false) => Object.fromEntries(Object.entries(readers).map(([who, reader]) => [who, at(shownTo, stopped, reader)]));
    expect(answers("nobody")).toEqual({ ana: true, dan: false, admin: false, outside: false, visitor: false });
    expect(answers("members")).toEqual({ ana: true, dan: true, admin: true, outside: false, visitor: false });
    expect(answers("anyone")).toEqual({ ana: true, dan: true, admin: true, outside: true, visitor: true });
    expect(answers("nobody", true)).toEqual({ ana: true, dan: false, admin: false, outside: false, visitor: false });
    for (const shownTo of ["members", "anyone"] as const) expect(answers(shownTo, true)).toEqual({ ana: true, dan: false, admin: true, outside: false, visitor: false });
  });

  it("is at its owner's name alone, the next of the same name at a number; a link from its first day still leads there (§1178)", async () => {
    await approve(true);
    const [other] = await db.insert(staffUsers).values({ email: "ana2@example.test", displayName: "Ana  Exemplu", role: "MEMBER" }).returning();
    expect(await saveProfile(db, ana, "anyone", { noticeDescribes: true, now })).toBe("ana-exemplu");
    expect(await saveProfile(db, { id: other.id, role: "MEMBER", displayName: "Ana  Exemplu" }, "anyone", { noticeDescribes: true, now })).toBe("ana-exemplu-2");
    // Saved again, or renamed since: the address people were sent does not change.
    expect(await saveProfile(db, { ...ana, displayName: "Ana Altnume" }, "anyone", { noticeDescribes: true, now })).toBe("ana-exemplu");

    // Made while an address ended in five drawn letters (§1176): opened as it is, and the name alone from its owner's next save.
    await db.insert(memberProfiles).values({ staffUserId: dan.id, address: "dan-exemplu-k3f9t", shownTo: "anyone" });
    as(null);
    expect(await page("dan-exemplu-k3f9t")).toContain("Dan Exemplu");
    expect(await saveProfile(db, dan, "anyone", { noticeDescribes: true, now })).toBe("dan-exemplu");
    expect(await sentTo(page("dan-exemplu-k3f9t"))).toBe("/ro/alergatori/dan-exemplu");
    expect(await page("dan-exemplu")).toContain("Dan Exemplu");
    // Closed, the old link says no more than any other.
    await saveProfile(db, dan, "nobody", { noticeDescribes: true, now });
    await expect(page("dan-exemplu-k3f9t")).rejects.toThrow("NOT_FOUND");
  });

  it("opens with a name and the bests their runner named, each a press away from its race; what the races come to is said at their year (§1180)", async () => {
    await approve(true);
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    await addRace(db, ana, typed({ ...went, name: "Semimaratonul Exemplu", raceOn: "2026-05-10" }), own);
    const five = await addRace(db, ana, typed({ name: "Crosul Exemplu", raceOn: "2026-06-14", km: "5", resultTime: "21:40", elevation: "15", personalBest: "PB la 5 km" }), own);
    await addRace(db, ana, typed({ name: "Cursa de Seară", raceOn: "2026-09-20", km: "10", elevation: "" }), own);
    // Beaten since, in another year; and one nobody else sees, which adds nothing.
    await addRace(db, ana, typed({ name: "Crosul Vechi", raceOn: "2025-06-15", km: "5", resultTime: "23:10", elevation: "", personalBest: "PB la 5 km" }), own);
    await addRace(db, ana, typed({ name: "Cursa Tainuita", raceOn: "2025-07-15", km: "42,2", resultTime: "3:40:00", personalBest: "PB la maraton", shown: false }), own);
    as(null);
    const drawn = await page(address);
    const head = drawn.slice(drawn.indexOf('data-testid="profile-head"'), drawn.indexOf('data-testid="profile-bests"'));
    expect(head).toMatch(new RegExp(`Ana Exemplu[\\s\\S]*Aleargă cu ${CLUB_SHORT_NAME}`));
    // A sum with no year beside it says nothing of when (the owner, 2026-12-31: «e pe an sau pe ce e?»).
    expect(head).not.toMatch(/ km| min| m\b/);
    const bests = drawn.slice(drawn.indexOf('data-testid="profile-bests"'), drawn.indexOf('id="year-2026"'));
    expect(bests).toMatch(new RegExp(`href="/ro/alergatori/ana-exemplu#race-${five}"[\\s\\S]*PB la 5 km[\\s\\S]*21:40[\\s\\S]*4:20/km[\\s\\S]*Crosul Exemplu[\\s\\S]*PB la semimaraton[\\s\\S]*1:52:30`));
    expect(bests).not.toMatch(/23:10|maraton Exemplu|3:40:00/);
    expect(drawn).toContain(`id="race-${five}"`);
    expect([...drawn.matchAll(/data-testid="profile-year-sum"[^>]*>([^<]*)</g)].map(([, words]) => words)).toEqual(["3 curse · 36,1 km · 2 h 14 min · 1.381 m elevație", "1 cursă · 5 km · 23:10 min"]);
    expect(drawn).not.toContain("Cursa Tainuita");
    // A year is a fold, and the latest stands open.
    expect(years(drawn)).toEqual([["2026", true], ["2025", false]]);
  });

  it("its link shows whose it is, their latest year, the bests and a picture, only while anybody may open it (§1180)", async () => {
    await approve(true);
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    const photo = { keyPrefix: "00000000-0000-8000-8000-0000000000aa", width: 1080, height: 1350 };
    const [asset] = await db.insert(mediaAssets).values({ ...photo, originalFilename: "member-race", byteSize: 1, createdByStaffUserId: ana.id }).returning();
    await getStorage().put(objectKey(photo.keyPrefix, "web"), await sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#00aa00" } }).webp().toBuffer(), "image/webp");
    await addRace(db, ana, typed({ ...went, raceOn: "2026-05-10", pictureAssetId: asset.id }), own);
    await addRace(db, ana, typed({ name: "Crosul Vechi", raceOn: "2025-06-15", km: "5", resultTime: "23:10", elevation: "", personalBest: "PB la 5 km" }), own);
    // A best run on the way of a longer race is said with its own time, not with the race's (§1184).
    await addRace(db, ana, typed({ name: "Cursa Lunga", raceOn: "2025-05-15", km: "20,4", resultTime: "1:45:00", personalBest: "PB la 10 km: 48:20" }), own);
    await addRace(db, ana, typed({ name: "Cursa Tainuita", raceOn: "2026-07-15", km: "42,2", resultTime: "3:40:00", personalBest: "PB la maraton", shown: false }), own);
    as(null);
    const head = await headOf(address);
    const said = "2026: 1 cursă, 21,1 km, 1 h 53 min, 1.366 m elevație. PB la 5 km: 23:10. PB la 10 km: 48:20. PB la semimaraton: 1:52:30";
    expect(head).toMatchObject({ title: "Ana Exemplu", description: said, robots: { index: false }, openGraph: { title: "Ana Exemplu · Portofoliu de curse", description: said } });
    const { url, images } = head.openGraph as { url: string; images: { url: string; type: string }[] };
    expect(new URL(url).pathname).toBe("/ro/alergatori/ana-exemplu");
    const [, , , , , version] = new URL(images[0].url).pathname.split("/");
    expect(new URL(images[0].url).pathname).toBe(`/ro/runners/ana-exemplu/share-image/${version}`);

    // The picture is a light JPEG, with the race's own photograph beside the words.
    const pictureOf = (locale = "ro") => linkPicture(new Request("http://localhost/"), { params: Promise.resolve({ locale, address, version }) });
    const drawn = await pictureOf();
    expect([drawn.status, drawn.headers.get("Content-Type")]).toEqual([200, "image/jpeg"]);
    const bytes = Buffer.from(await drawn.arrayBuffer());
    expect(bytes.length).toBeLessThan(300_000);
    expect(await sharp(bytes).metadata()).toMatchObject({ format: "jpeg", width: 1200, height: 630 });
    const { data } = await sharp(bytes).extract({ left: 900, top: 300, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    expect([data[0] < 40, data[1] > 140, data[2] < 40]).toEqual([true, true, true]);
    expect((await pictureOf("fr")).status).toBe(404);
    // Another race on the page is another picture, so a messenger that kept the first asks again.
    await addRace(db, ana, typed({ name: "Cursa de Seară", raceOn: "2026-09-20", km: "10" }), own);
    const again = (await headOf(address)).openGraph as { images: { url: string }[] };
    expect(again.images[0].url).not.toBe(images[0].url);

    // The members', its owner's own and a stopped one: a stranger learns nothing, and the picture is not there even for those who read the page.
    for (const audience of ["members", "nobody"] as const) {
      await saveProfile(db, ana, audience, { noticeDescribes: true, now });
      as(null);
      expect(await headOf(address), audience).toEqual({ robots: { index: false, follow: false } });
      as(ana);
      expect(await headOf(address), audience).toEqual({ title: "Ana Exemplu", robots: { index: false, follow: false } });
      expect((await pictureOf()).status, audience).toBe(404);
    }
    await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    await moderateProfile(db, admin, ana.id, { reason: "o poză a altcuiva" }, now);
    as(null);
    expect(await headOf(address)).toEqual({ robots: { index: false, follow: false } });
    expect((await pictureOf()).status).toBe(404);
  });

  it("the portfolio is narrowed and read as a list from its address, and a race is set beside its last year (§1178)", async () => {
    await approve(true);
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    const add = (name: string, raceOn: string, km: string, resultTime: string, kind: string, more: object = {}) => addRace(db, ana, typed({ name, raceOn, km, resultTime, kind, ...more }), own);
    await add("Semimaratonul Exemplu", "2026-03-29", "21,35", "1:40:28", "semimaraton, asfalt", { personalBest: "PB la semimaraton" });
    await add("Tura Exemplu", "2026-07-04", "23,4", "3:10:00", "Trail");
    await add("Crosul de Munte", "2026-10-24", "7,15", "53:13", "trail", { link: "https://example.test/cros" });
    await add("Semimaratonul Exemplu 2025", "2025-03-30", "21,1", "1:49:30", "semimaraton, asfalt");
    as(null);
    const drawn = await page(address);
    expect(named(drawn)).toEqual(["Crosul de Munte", "Tura Exemplu", "Semimaratonul Exemplu", "Semimaratonul Exemplu 2025"]);
    // Each choice with what it leaves, as its runner wrote it; a word of one race alone is not offered, nor is anything to take off.
    expect(chips(drawn)).toEqual(["Trail · 2", "Semimaraton · 2", "Asfalt · 2", "Cu record · 1", "5–10 km · 1", "10–21 km · 2", "Peste 21 km · 1"]);
    expect(drawn).toContain('data-testid="profile-race-before">În 2025: 1:49:30. Acum cu 9:02 mai repede.<');
    // A race's page and its whole date stand on its card, for the next year's.
    expect(drawn).toMatch(/24 octombrie 2026[\s\S]*href="https:\/\/example\.test\/cros"[^>]*aria-label="Pagina cursei Crosul de Munte"|aria-label="Pagina cursei Crosul de Munte"[^>]*href="https:\/\/example\.test\/cros"/);

    const trail = await page(address, { kind: "TRAIL" });
    expect(named(trail)).toEqual(["Crosul de Munte", "Tura Exemplu"]);
    expect(years(trail)).toEqual([["2026", true]]);
    expect(trail).toMatch(/data-testid="profile-year-sum"[^>]*>2 curse · /);
    // Another word in its place, what is left to choose beside it, and the way back: the chip itself, and all of them at once.
    expect(chips(trail)).toEqual(["Trail · 2", "Semimaraton · 2", "Asfalt · 2", "5–10 km · 1", "Peste 21 km · 1", "Șterge filtrele"]);
    expect(trail).toMatch(/aria-label="Scoate filtrul: Trail"/);
    // Every year with a race left stands open.
    const half = await page(address, { distance: "FROM_10_TO_21" });
    expect(years(half)).toEqual([["2026", true], ["2025", true]]);
    expect(named(await page(address, { best: "1", view: "list" }))).toEqual(["Semimaratonul Exemplu"]);
    // A word nobody wrote, or a second answer, asks nothing; two that no race answers say so.
    expect(named(await page(address, { kind: "<script>", distance: "constructor" }))).toHaveLength(4);
    expect(await page(address, { kind: "trail", best: "1" })).toContain("Nicio cursă pe filtrele alese.");

    const list = await page(address, { view: "list" });
    expect(named(list)).toHaveLength(4);
    expect(list).not.toContain('data-testid="profile-race"');
    expect(list).toMatch(/53:13[\s\S]*7,15 km[\s\S]*1:40:28[\s\S]*21,35 km/);
    // The choice of pictures or list is kept by every filter, and the other way round.
    expect(list).toContain(`href="/ro/alergatori/${address}?view=list&amp;kind=trail"`);
  });

  it("shows the ticked races already run, the latest first, with what was written of each — and never a goal, an address, what is not ticked or, under a notice that does not say so, a race still ahead", async () => {
    await approve(true, false);
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    await addRace(db, ana, typed({ ...went, goalTime: "1:40", goalShown: true, link: "https://example.test/cursa" }), own);
    await addRace(db, ana, typed({ name: "Cursa Tainuita", shown: false }), own);
    await addRace(db, ana, typed({ name: "Cursa Viitoare", raceOn: inDays(20) }), own);
    await addRace(db, ana, typed({ name: "Cursa de Azi", raceOn: inDays(0) }), own);
    await addRace(db, ana, typed({ name: "Cursa de Ieri", raceOn: inDays(-1), resultTime: "24:10", place: "", km: "" }), own);
    await addRace(db, dan, typed({ name: "Cursa lui Dan" }), own);
    const [event] = await db.insert(events).values({ type: "RACE", startsAt: new Date(now.getTime() - 5 * 86_400_000), registrationMode: "NONE", editorialStatus: "PUBLISHED", publishedAt: now, locationName: "Sub Tâmpa", distanceMeters: 10_000 }).returning();
    await db.insert(eventTranslations).values([{ eventId: event.id, locale: "ro", slug: "crosul", title: "Crosul clubului", excerpt: "x" }, { eventId: event.id, locale: "en", slug: "the-cross", title: "The club's cross", excerpt: "x" }]);
    await addRace(db, ana, typed(), { ...own, club: { id: event.id, name: "Crosul clubului", raceOn: inDays(-5), place: "Sub Tâmpa", metres: 10_000 } });

    as(null);
    const drawn = await page(address);
    // Today's waits for its time: at the start line nobody has run it yet.
    expect(named(drawn)).toEqual(["Cursa de Ieri", "Crosul clubului", "Cursa Exemplu"]);
    for (const words of ["1:52:30", "24:10", "21,1 km", "1.366 m", "5:20/km", "semimaraton, asfalt", "PB la semimaraton", "Poiana Exemplu", 'href="https://www.strava.com/activities/123456789"', "View on Strava", 'href="https://example.test/cursa"', 'href="/ro/evenimente/crosul"']) expect(drawn).toContain(words);
    expect(drawn).not.toMatch(/1:40|Obiectiv|ana@example\.test|Tainuita|Viitoare|Cursa de Azi|Cursa lui Dan/);
    // One run told in years, and the count is of the ones shown.
    expect(years(drawn)[0]).toEqual([expect.stringMatching(/^\d{4}$/), true]);
    expect(/data-testid="profile-year-sum"[^>]*>([^<]*)</.exec(drawn)?.[1]).toMatch(/^(3 curse|2 curse|1 cursă)( ·|$)/);

    // Called off, the club's race was not run; today's own, once it has a time, was.
    await db.update(events).set({ eventStatus: "CANCELLED" }).where(eq(events.id, event.id));
    const [today] = (await listOwnRaces(db, ana.id, "ro")).filter((race) => race.name === "Cursa de Azi");
    await saveRace(db, ana, today.id, typed({ name: "Cursa de Azi", raceOn: inDays(0), resultTime: "44:00" }), own);
    const later = await page(address);
    expect(later).toContain("Cursa de Azi");
    expect(later).not.toContain("Crosul clubului");

    state.language = "en";
    const english = await page(address);
    expect(english).toContain("1,366 m elevation");
    expect(english).toContain('aria-label="The page of Cursa Exemplu"');
    expect(english).not.toMatch(/Elevație|Ritm|Pagina cursei/);
  });

  it("the ticked races still ahead stand under «Curse planificate», the nearest first and in figures, with what is wanted of one only by its own tick (§1183)", async () => {
    await approve(true);
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    await addRace(db, ana, typed({ name: "Cursa Departe", raceOn: inDays(60), km: "10", place: "", goalTime: "0:45", link: "https://example.test/departe" }), own);
    const near = await addRace(db, ana, typed({ name: "Cursa Aproape", raceOn: inDays(20), kind: "șosea, pe echipe", elevation: "43", goalTime: "1:40", goalShown: true }), own);
    await addRace(db, ana, typed({ name: "Cursa Tainuita", raceOn: inDays(25), shown: false }), own);
    await addRace(db, dan, typed({ name: "Cursa lui Dan", raceOn: inDays(10) }), own);
    const [event] = await db.insert(events).values({ type: "RACE", startsAt: new Date(now.getTime() + 5 * 86_400_000), registrationMode: "NONE", editorialStatus: "PUBLISHED", publishedAt: now, eventStatus: "CANCELLED", locationName: "Sub Tâmpa", distanceMeters: 10_000 }).returning();
    await db.insert(eventTranslations).values([{ eventId: event.id, locale: "ro", slug: "crosul", title: "Crosul anulat", excerpt: "x" }, { eventId: event.id, locale: "en", slug: "the-cross", title: "The cancelled cross", excerpt: "x" }]);
    await addRace(db, ana, typed(), { ...own, club: { id: event.id, name: "Crosul anulat", raceOn: inDays(5), place: "Sub Tâmpa", metres: 10_000 } });

    as(null);
    const wantedOf = (drawn: string) => /<section[^>]*data-testid="profile-wanted"[\s\S]*?<\/section>/.exec(drawn)?.[0] ?? "";
    const wantedNames = (drawn: string) => [...wantedOf(drawn).matchAll(/<h3[^>]*>([^<]*)</g)].map(([, name]) => name);
    const drawn = await page(address);
    expect(wantedNames(drawn)).toEqual(["Cursa Aproape", "Cursa Departe"]);
    for (const words of ["Curse planificate", "21,1 km", "43 m", "4:44/km", "1:40:00", "șosea, pe echipe", "Poiana Exemplu", " · 10 km", 'href="https://example.test/departe"']) expect(wantedOf(drawn)).toContain(words);
    expect(drawn).not.toMatch(/45:00|4:30\/km|Tainuita|Cursa lui Dan|Crosul anulat|ana@example\.test/);
    // Nothing run yet is no empty page, and the pen is its owner's alone.
    expect(drawn).not.toMatch(/profile-portfolio|profile-empty|Schimbă Cursa Aproape/);
    as(ana);
    expect(await page(address)).toContain('aria-label="Schimbă Cursa Aproape"');
    const zone = await racesPage();
    // The page is open to anyone here, so a ticked race is anyone's to see.
    expect(zone.match(/O vede oricine, pe profilul tău\./g)?.length).toBeGreaterThanOrEqual(2);
    expect(zone).toContain("O vezi doar tu.");

    // One of today's waits here until its time is written; then it is among the ones run, once.
    await saveRace(db, ana, near, typed({ name: "Cursa Aproape", raceOn: inDays(0) }), own);
    as(null);
    expect(wantedNames(await page(address))).toEqual(["Cursa Aproape", "Cursa Departe"]);
    await saveRace(db, ana, near, typed({ name: "Cursa Aproape", raceOn: inDays(0), resultTime: "1:39:58" }), own);
    const run = await page(address);
    expect(wantedNames(run)).toEqual(["Cursa Departe"]);
    expect(named(run)).toEqual(["Cursa Aproape"]);
    state.language = "en";
    expect(wantedOf(await page(address))).toContain("Planned races");
  });

  it("a race they were at in more years than one is read year beside year under «Ediții», of what the page shows alone (§1193)", async () => {
    await approve(true);
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    const add = (name: string, raceOn: string, over: object = {}) => addRace(db, ana, typed({ name, raceOn, km: "10", ...over }), own);
    await add("Crosul Exemplu", inDays(-430), { resultTime: "50:10" });
    const last = await add("Crosul Exemplu, ediția a 9-a", inDays(-60), { resultTime: "48:30", shown: false });
    const next = await add("Crosul Exemplu", inDays(310), { goalTime: "0:47" });
    as(null);
    const editions = (drawn: string) => /<section[^>]*data-testid="profile-editions"[\s\S]*?<\/section>/.exec(drawn)?.[0] ?? "";
    const before = (drawn: string) => /data-testid="profile-wanted-before"[^>]*>([^<]*)</.exec(drawn)?.[1] ?? null;
    const [first, then] = [inDays(-430).slice(0, 4), inDays(-60).slice(0, 4)];
    const drawn = await page(address);
    // The one kept to themselves is neither told nor counted with, and a goal without its own tick is not either.
    expect(editions(drawn)).toMatch(/50:10/);
    expect(drawn).not.toMatch(/48:30|47:00|Timp dorit/);
    expect(before(drawn)).toBe(`În ${first}: 50:10`);

    await saveRace(db, ana, last, typed({ name: "Crosul Exemplu, ediția a 9-a", raceOn: inDays(-60), km: "10", resultTime: "48:30" }), own);
    await saveRace(db, ana, next, typed({ name: "Crosul Exemplu", raceOn: inDays(310), km: "10", goalTime: "0:47", goalShown: true }), own);
    const whole = await page(address);
    for (const words of ["Ediții", "47:00", "−1:30", "48:30", "−1:40", "50:10", `cu 1:40 mai repede decât în ${first}`]) expect(editions(whole), words).toContain(words);
    expect(before(whole)).toBe(`În ${then}: 48:30. Obiectiv: cu 1:30 mai repede.`);
    state.language = "en";
    expect(editions(await page(address))).toContain(`1:40 faster than in ${first}`);
  });

  it("a notice that does not describe it: no page for anybody, no boxes, no picture — and what was shown can still be hidden", async () => {
    const id = await addRace(db, ana, typed(went), own);
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    await approve(false);
    for (const reader of [null, dan, ana, admin]) {
      as(reader);
      await expect(page(address)).rejects.toThrow("NOT_FOUND");
    }
    as(ana);
    const zone = await racesPage({ edit: id });
    expect(zone).toContain('data-testid="race-form"');
    expect(zone).not.toMatch(/data-testid="race-result"|alergatori|Profilul meu de alergător/);
    expect((await upload()).status).toBe(403);
    expect(await db.select().from(mediaAssets)).toEqual([]);
    const off = { noticeDescribes: false, now };
    await expect(saveProfile(db, ana, "anyone", off)).rejects.toEqual(refusal("FORBIDDEN"));
    await expect(saveProfile(db, dan, "members", off)).rejects.toEqual(refusal("FORBIDDEN"));
    await saveProfile(db, ana, "nobody", off);
    expect(await profileOf(ana)).toMatchObject({ shownTo: "nobody", address });
    // The race itself is still theirs to change; how it went stays as it was written.
    await saveRace(db, ana, id, typed({ name: "Cursa Redenumita", resultTime: "9:59:59" }), { noticeDescribes: true, now });
    expect(await listOwnRaces(db, ana.id, "ro")).toMatchObject([{ name: "Cursa Redenumita", resultSeconds: 6750, elevationMetres: 1366, personalBest: "PB la semimaraton" }]);
  });

  it("an Administrator stops a page with a reason its owner reads, and lets it go again; nobody else can, and the trail keeps no words", async () => {
    await approve(true);
    await addRace(db, ana, typed(went), own);
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    for (const other of [ana, dan]) await expect(moderateProfile(db, other, ana.id, { reason: "x" }, now)).rejects.toEqual(refusal("FORBIDDEN"));
    as(dan);
    expect(await sentTo(stopProfileAction(formOf({ address, reason: "x" })))).toBeUndefined();
    expect(await profileOf(ana)).toMatchObject({ stoppedAt: null });

    as(admin);
    expect(await page(address)).toContain('data-testid="profile-moderation"');
    expect(await sentTo(stopProfileAction(formOf({ address, reason: "  " })))).toBe(`/ro/alergatori/${address}?profile=wrong`);
    expect(await sentTo(stopProfileAction(formOf({ address, reason: " O poză  fără acord. " })))).toBe(`/ro/alergatori/${address}?profile=stopped`);
    expect(await page(address)).toContain("Oprit: O poză fără acord.");
    for (const other of [null, dan]) {
      as(other);
      await expect(page(address)).rejects.toThrow("NOT_FOUND");
    }
    as(ana);
    const told = await page(address);
    expect(told).toContain("Un administrator a oprit profilul: O poză fără acord. Până îl repornește, ceilalți nu îl văd.");
    // Nothing the owner chooses starts it again.
    await sentTo(saveProfileAction(formOf({ shownTo: "anyone" })));
    as(null);
    await expect(page(address)).rejects.toThrow("NOT_FOUND");
    as(admin);
    expect(await sentTo(restartProfileAction(formOf({ address })))).toBe(`/ro/alergatori/${address}?profile=restarted`);
    as(null);
    expect(await page(address)).toContain("Cursa Exemplu");

    const trail = await db.select().from(auditLogs).where(eq(auditLogs.entityType, "member_profile")).orderBy(auditLogs.createdAt);
    expect(trail.map(({ action, actorStaffUserId, entityId }) => ({ action, actorStaffUserId, entityId })).sort((a, b) => a.action.localeCompare(b.action))).toEqual([
      { action: "member_profile.restarted", actorStaffUserId: admin.id, entityId: ana.id },
      { action: "member_profile.stopped", actorStaffUserId: admin.id, entityId: ana.id },
    ]);
    expect(JSON.stringify(trail)).not.toMatch(/poză|Ana/);
  });

  it("each box is read as a runner types it, and a refusal names the box and gives everything back", async () => {
    await approve(true);
    const id = await addRace(db, ana, typed({ ...went, pace: "5.20", stravaLink: "https://www.strava.com/activities/123456789?share_sig=x" }), own);
    expect(await listOwnRaces(db, ana.id, "ro")).toMatchObject([{ resultSeconds: 6750, elevationMetres: 1366, kind: "semimaraton, asfalt", paceSeconds: 320, personalBest: "PB la semimaraton", stravaLink: "https://www.strava.com/activities/123456789" }]);
    for (const [box, wrong] of [
      ["resultTime", "repede"],
      ["elevation", "20001"],
      ["elevation", "-3"],
      ["pace", "5:75"],
      ["stravaLink", "https://strava.app.link/abc"],
      ["stravaLink", "https://example.test/activities/1"],
      ["kind", "x".repeat(61)],
      ["pictureAssetId", "nu-e-un-id"],
    ] as const) await expect(saveRace(db, ana, id, typed({ ...went, [box]: wrong }), own), `${box}: ${wrong}`).rejects.toEqual(refusal("VALIDATION_ERROR", box));
    const back = await saveRaceAction(null, formOf({ raceId: id, name: "Cursa Exemplu", raceOn: inDays(-30), resultTime: "repede", kind: "cros" }));
    expect(back).toMatchObject({ error: "VALIDATION_ERROR", fields: ["resultTime"], values: { kind: ["cros"], resultTime: ["repede"] } });
    // Every box emptied, the race says nothing of how it went.
    await saveRace(db, ana, id, typed(), own);
    expect(await listOwnRaces(db, ana.id, "ro")).toMatchObject([{ resultSeconds: null, elevationMetres: null, kind: null, paceSeconds: null, personalBest: null, stravaLink: null }]);
  });

  it("a race of the club's added twice is one race, and keeps what was written of it the first time", async () => {
    const [event] = await db.insert(events).values({ type: "RACE", startsAt: now, registrationMode: "NONE", editorialStatus: "PUBLISHED", publishedAt: now, locationName: "Sub Tâmpa" }).returning();
    const club = { id: event.id, name: "Crosul clubului", raceOn: inDays(0), place: "Sub Tâmpa", metres: 10_000 };
    const first = await addRace(db, ana, typed({ ...went, goalTime: "2:00" }), { ...own, club });
    expect(await addRace(db, ana, typed({ resultTime: "1:50:00" }), { ...own, club })).toBe(first);
    expect(await db.select().from(memberRaces)).toMatchObject([{ resultSeconds: 6600, elevationMetres: 1366, goalSeconds: null, stravaLink: went.stravaLink }]);
  });

  it("a picture is put on a race by whoever sent it, goes with the race, and is never the club's to browse", async () => {
    await approve(true);
    const first = await uploaded();
    const [asset] = await db.select().from(mediaAssets);
    // The file's own name is not kept: it may say who is in it.
    expect(asset).toMatchObject({ createdByStaffUserId: ana.id, originalFilename: "member-race" });
    expect(await listMediaAssetsForAdmin(db, "ro")).toEqual([]);
    const id = await addRace(db, ana, typed({ ...went, pictureAssetId: first }), own);
    const address = await saveProfile(db, ana, "anyone", { noticeDescribes: true, now });
    const drawn = await page(address);
    expect(drawn).toContain(asset.keyPrefix);
    expect(drawn).toContain('alt="Poza de la Cursa Exemplu"');
    expect(await racesPage({ edit: id })).toContain(`name="pictureAssetId" value="${first}"`);

    // Somebody else's picture is nobody's to put on a race of theirs, by any id.
    as(dan);
    const dans = await uploaded();
    await expect(addRace(db, dan, typed({ pictureAssetId: first }), own)).rejects.toEqual(refusal("VALIDATION_ERROR", "pictureAssetId"));
    await expect(saveRace(db, ana, id, typed({ pictureAssetId: dans }), own)).rejects.toEqual(refusal("VALIDATION_ERROR", "pictureAssetId"));

    // Another in its place: the first one's row and files are gone at once.
    as(ana);
    const second = await uploaded();
    await saveRace(db, ana, id, typed({ ...went, pictureAssetId: second }), own);
    expect(await prefixOf(first)).toBeUndefined();
    expect(await readLocalObject(objectKey(asset.keyPrefix, "web"))).toBeNull();
    const kept = (await prefixOf(second)) as string;
    expect(await readLocalObject(objectKey(kept, "web"))).not.toBeNull();
    // Shown, it is swept by nobody; the one never put on a race is.
    const later = new Date(now.getTime() + (ORPHAN_ASSET_DAYS + 1) * 86_400_000);
    await sweepOrphanAssets(db, later);
    await sweepOrphanAssets(db, new Date(later.getTime() + (ORPHAN_ASSET_DAYS + 1) * 86_400_000));
    expect(await prefixOf(second)).toBe(kept);
    expect(await prefixOf(dans)).toBeUndefined();

    await deleteRace(db, ana, id);
    expect(await db.select().from(mediaAssets)).toEqual([]);
    expect(await readLocalObject(objectKey(kept, "web"))).toBeNull();
  });

  it("the upload answers an account of the club's, from this site, a few pictures at a time", async () => {
    await approve(true);
    as(null);
    expect((await upload()).status).toBe(401);
    as(ana);
    expect((await upload({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await POST(new Request("http://localhost/api/members/race-picture", { method: "POST", body: new FormData() }))).status).toBe(400);
    const notAPicture = new FormData();
    notAPicture.set("file", new File(["nu e o poză"], "poza.png", { type: "image/png" }));
    expect((await POST(new Request("http://localhost/api/members/race-picture", { method: "POST", body: notAPicture }))).status).toBe(400);
    expect(await db.select().from(mediaAssets)).toEqual([]);
    expect((await upload({ "sec-fetch-site": "same-origin" })).status).toBe(201);
    const [one] = await db.select().from(mediaAssets);
    // Kept on Azure wherever there is a place for it (§1180), which its address says.
    expect(isAzureKeyPrefix(one.keyPrefix)).toBe(true);
    await db.insert(mediaAssets).values(Array.from({ length: MEMBER_PICTURES_WAITING_MAX - 1 }, (_, index) => ({ ...one, id: undefined, keyPrefix: `waiting-${index}` })));
    expect((await upload()).status).toBe(429);
    as(dan);
    expect((await upload()).status).toBe(201);
  });

  it("the zone: one link to it on every tab, the choice of who sees it, and a name that leads there only for whoever may open it", async () => {
    await approve(true);
    // Before the first press there is nothing to open: the link goes to the choice itself.
    const before = await racesPage();
    expect(before).toMatch(/href="\/ro\/zona-membri\/curse#profile"/);
    expect(before).toContain('data-testid="profile-audience"');
    expect(before).toMatch(/<input[^>]*checked=""[^>]*value="nobody"|<input[^>]*value="nobody"[^>]*checked=""/);
    const address = await saveProfile(db, ana, "members", { noticeDescribes: true, now });
    await addRace(db, ana, typed({ name: "Cursa Comuna", raceOn: inDays(20) }), own);
    const mine = await racesPage();
    expect(mine).toContain(`href="/ro/alergatori/${address}"`);
    expect(mine).toContain('data-testid="profile-state"');
    as(dan);
    expect(await racesPage({ view: "all" })).toMatch(new RegExp(`href="/ro/alergatori/${address}"[^>]*><span>Ana Exemplu<`));
    await saveProfile(db, ana, "nobody", { noticeDescribes: true, now });
    const hidden = await racesPage({ view: "all" });
    expect(hidden).toContain("Ana Exemplu");
    expect(hidden).not.toContain(address);
  });
});
