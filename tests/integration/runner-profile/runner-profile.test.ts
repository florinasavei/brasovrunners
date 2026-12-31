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
import type { StaffRole } from "@/modules/staff-identity/domain/roles";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-038-01, -02, -03, BR-REQ-053-01, BR-REQ-060-01 (§1176) — a member's own page: made by their first press and kept to themselves
 * until they choose who sees it, with the races they ticked and nothing else of theirs; each race's one picture its uploader's alone;
 * stopped by an Administrator with a reason; and nothing at all under a notice that does not describe it. Every person and race is made up.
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

const { default: RunnerPage, generateMetadata } = await import("@/app/[locale]/runners/[address]/page");
const { restartProfileAction, saveProfileAction, stopProfileAction } = await import("@/app/[locale]/runners/actions");
const { default: RacesPage } = await import("@/app/[locale]/members-area/races/page");
const { saveRaceAction } = await import("@/app/[locale]/members-area/races/actions");
const { POST } = await import("@/app/api/members/race-picture/route");
const { addRace, deleteRace, saveRace } = await import("@/modules/member-races/service");
const { listOwnRaces } = await import("@/modules/member-races/repository");
const { listMediaAssetsForAdmin, MEMBER_PICTURES_WAITING_MAX, ORPHAN_ASSET_DAYS, sweepOrphanAssets } = await import("@/modules/media/references");
const { objectKey, readLocalObject } = await import("@/modules/media/storage");
const { profileDoor } = await import("@/modules/runner-profile/repository");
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

  async function approve(describes: boolean) {
    const body = (from: LegalDocumentBody) => (describes ? from : (JSON.parse(JSON.stringify(from).replaceAll("{{runnerProfile}}", "")) as LegalDocumentBody));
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
  const page = async (address: string, query: object = {}) => html(await RunnerPage({ params: Promise.resolve({ locale: state.language, address }), searchParams: Promise.resolve(query) }));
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
    expect(address).toMatch(/^ana-exemplu-[a-z0-9]{5}$/);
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
    // Signed out, they may be one of the members: told to sign in, and not whose page it is.
    as(null);
    const door = await page(address);
    expect(door).toContain("/ro/autentificare?to=members");
    expect(door).not.toMatch(/Ana|Cursa Exemplu/);
    expect(await headOf(address)).toEqual({ robots: { index: false, follow: false } });

    as(ana);
    expect(await sentTo(saveProfileAction(formOf({ shownTo: "anyone" })))).toContain(address);
    as(null);
    expect(await page(address)).toContain("Ana Exemplu");
    // Read by anybody with the link, and still in no search engine (BR-REQ-038-01 criterion 3).
    expect(await headOf(address)).toEqual({ title: "Ana Exemplu", robots: { index: false, follow: false } });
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
      profileDoor({ staffUserId: "ana", shownTo, stoppedAt: stopped ? now : null }, { inZone: false, administrator: false, ...reader });
    const readers = { ana: { id: "ana", inZone: true }, dan: { id: "dan", inZone: true }, admin: { id: "admin", inZone: true, administrator: true }, outside: { id: "tehnic" }, visitor: { id: null } };
    const answers = (shownTo: "nobody" | "members" | "anyone", stopped = false) => Object.fromEntries(Object.entries(readers).map(([who, reader]) => [who, at(shownTo, stopped, reader)]));
    expect(answers("nobody")).toEqual({ ana: "open", dan: "closed", admin: "closed", outside: "closed", visitor: "closed" });
    expect(answers("members")).toEqual({ ana: "open", dan: "open", admin: "open", outside: "closed", visitor: "signIn" });
    expect(answers("anyone")).toEqual({ ana: "open", dan: "open", admin: "open", outside: "open", visitor: "open" });
    expect(answers("nobody", true)).toEqual({ ana: "open", dan: "closed", admin: "closed", outside: "closed", visitor: "closed" });
    for (const shownTo of ["members", "anyone"] as const) expect(answers(shownTo, true)).toEqual({ ana: "open", dan: "closed", admin: "open", outside: "closed", visitor: "closed" });
  });

  it("shows the ticked races already run, the latest first, with what was written of each — and never a goal, an address or what is not ticked", async () => {
    await approve(true);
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
    const named = [...drawn.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)].map(([, name]) => name);
    // Today's waits for its time: at the start line nobody has run it yet.
    expect(named).toEqual(["Cursa de Ieri", "Crosul clubului", "Cursa Exemplu"]);
    for (const words of ["1:52:30", "24:10", "21,1 km", "1.366 m", "5:20/km", "semimaraton, asfalt", "PB la semimaraton", "Poiana Exemplu", 'href="https://www.strava.com/activities/123456789"', "View on Strava", 'href="https://example.test/cursa"', 'href="/ro/evenimente/crosul"']) expect(drawn).toContain(words);
    expect(drawn).not.toMatch(/1:40|Obiectiv|ana@example\.test|Tainuita|Viitoare|Cursa de Azi|Cursa lui Dan/);
    // One run told in years, and the count is of the ones shown.
    expect(drawn).toMatch(/<h2[^>]*>\d{4} · (3 curse|2 curse|1 cursă)<\/h2>/);

    // Called off, the club's race was not run; today's own, once it has a time, was.
    await db.update(events).set({ eventStatus: "CANCELLED" }).where(eq(events.id, event.id));
    const [today] = (await listOwnRaces(db, ana.id, "ro")).filter((race) => race.name === "Cursa de Azi");
    await saveRace(db, ana, today.id, typed({ name: "Cursa de Azi", raceOn: inDays(0), resultTime: "44:00" }), own);
    const later = await page(address);
    expect(later).toContain("Cursa de Azi");
    expect(later).not.toContain("Crosul clubului");

    state.language = "en";
    const english = await page(address);
    expect(english).toMatch(/Elevation[\s\S]*1,366 m/);
    expect(english).toContain('aria-label="The page of Cursa Exemplu"');
    expect(english).not.toMatch(/Elevație|Ritm|Pagina cursei/);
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
    expect(await racesPage()).toMatch(new RegExp(`href="/ro/alergatori/${address}"[^>]*>Ana Exemplu<`));
    await saveProfile(db, ana, "nobody", { noticeDescribes: true, now });
    const hidden = await racesPage();
    expect(hidden).toContain("Ana Exemplu");
    expect(hidden).not.toContain(address);
  });
});
