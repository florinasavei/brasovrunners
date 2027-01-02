import { eq } from "drizzle-orm";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { NextRequest } from "next/server";
import { type ComponentProps, createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { memberConnections } from "@/db/schema/member-connections";
import { memberRaces } from "@/db/schema/member-races";
import { memberWatchRuns } from "@/db/schema/member-watch";
import { memberWorkouts } from "@/db/schema/member-workouts";
import { staffUsers } from "@/db/schema/staff-users";
import { trainingEnrolments, trainingLogs, trainingPlans, trainingWorkouts } from "@/db/schema/training";
import { computeContentHash, type LegalDocumentBody } from "@/modules/legal-documents/domain/content-hash";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import { daysBetween, mondayOf } from "@/modules/training/domain/week";
import { whenWords } from "@/modules/training/workout-words";
import { CLUB_NAME, CLUB_SHORT_NAME } from "@/theme/brand";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-053-01, BR-REQ-060-01 (§1172) — a member's own Strava account: linked by them alone, on «Setări» (§1191), under a notice that says
 * so; its runs drawn for them on «Antrenamente» and kept nowhere; its keys sealed, changed by one request at a time, and gone when either
 * side ends it. Strava here is a made-up one, and so is every run.
 */
const messages = { ro, en } as const;
const state = vi.hoisted(() => ({ db: undefined as unknown, cookie: undefined as string | undefined, language: "ro" as "ro" | "en", pair: true }));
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
vi.mock("@/shared/config/env", async (original) => {
  const real = await original<typeof import("@/shared/config/env")>();
  const pair: Record<string, string> = { STRAVA_CLIENT_ID: "12345", STRAVA_CLIENT_SECRET: "a-secret" };
  return { ...real, env: new Proxy(real.env, { get: (target, key, receiver) => (state.pair && pair[key as string]) || Reflect.get(target, key, receiver) }) };
});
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
const { default: SettingsPage } = await import("@/app/[locale]/members-area/settings/page");
const { default: RacesPage } = await import("@/app/[locale]/members-area/races/page");
const { linkStravaAction, unlinkStravaAction, writeOnStravaAction } = await import("@/app/[locale]/members-area/training/strava-actions");
const { GET } = await import("@/app/api/strava/callback/route");
const { openKeys, sealAsk, sealKeys, stravaClient } = await import("@/modules/strava/keys");
const { checkStravaLinks, readStravaRuns } = await import("@/modules/strava/service");
const { insertLegalDocumentVersion } = await import("@/modules/legal-documents/repository");
const { dayKey } = await import("@/modules/events/domain/calendar");

async function html(node: ReactNode): Promise<string> {
  const provider = createElement(NextIntlClientProvider, { locale: state.language, messages: messages[state.language] } as unknown as ComponentProps<typeof NextIntlClientProvider>, node);
  const stream = await renderToReadableStream(provider);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<!--.*?-->/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
}

const now = new Date();
const HOUR = 3_600_000;
const seconds = (at: Date) => Math.floor(at.getTime() / 1000);
const TURN = { id: 1, id_str: "1", name: "Tură de probă", sport_type: "Run", start_date_local: "2026-12-29T07:10:00Z", distance: 8200, moving_time: 2700, device_name: "Garmin Forerunner 265" };

describe("a member's own Strava account (§1172)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  let ana: string;
  let dan: string;
  /** The made-up Strava: what it is asked, in order, and what it answers. */
  let asked: string[];
  let given: number;
  let strava: { ended: boolean; silent: boolean; slow: boolean; runs: object[]; /** What stands under each activity. */ under: Record<string, string> };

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
    const person = async (email: string, displayName: string) => (await db.insert(staffUsers).values({ email, displayName, role: "MEMBER" }).returning())[0].id;
    ana = await person("ana@example.test", "Ana Exemplu");
    dan = await person("dan@example.test", "Dan Exemplu");
    Object.assign(state, { cookie: ana, language: "ro", pair: true });
    asked = [];
    given = 0;
    strava = { ended: false, silent: false, slow: false, runs: [TURN], under: {} };
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const what = new URL(url).pathname;
      asked.push(init.method === "PUT" ? `PUT ${what}` : what);
      if (strava.silent) throw new TypeError("fetch failed");
      if (strava.slow) await new Promise((resolve) => setTimeout(resolve, 20));
      if (what === "/oauth/revoke") return new Response("");
      if (what === "/oauth/token") {
        if (strava.ended) return Response.json({ errors: [{ resource: "RefreshToken", field: "refresh_token", code: "invalid" }] }, { status: 400 });
        given += 1;
        return Response.json({ access_token: `access-${given}`, refresh_token: `refresh-${given}`, expires_at: seconds(new Date(Date.now() + 6 * HOUR)) });
      }
      if (strava.ended || !(init.headers as Record<string, string>).authorization.startsWith("Bearer access-")) return Response.json({}, { status: 401 });
      const one = /^\/api\/v3\/activities\/(\d+)$/.exec(what)?.[1];
      if (one && init.method === "PUT") strava.under[one] = (JSON.parse(init.body as string) as { description: string }).description;
      if (one) return Response.json({ id: Number(one), description: strava.under[one] ?? null });
      return Response.json(strava.runs);
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const page = async (query: object = {}) => html(await TrainingPage({ params: Promise.resolve({ locale: state.language }), searchParams: Promise.resolve(query) }));
  const settings = async (query: object = {}) => html(await SettingsPage({ params: Promise.resolve({ locale: state.language }), searchParams: Promise.resolve(query) }));
  const pressed = () => {
    const form = new FormData();
    form.set("uiLocale", state.language);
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
  const answered = async (query: Record<string, string>) => {
    const response = await GET(new NextRequest(`https://example.test/api/strava/callback?${new URLSearchParams(query)}`));
    expect(response.headers.get("cache-control")).toBe("no-store");
    return response.headers.get("location");
  };
  const yes = (who: string, over: object = {}) => ({ state: sealAsk({ who, locale: "ro" }, now), code: "the-code", scope: "read,activity:read", ...over });
  const landed = (outcome: string) => `/ro/zona-membri/setari?training=${outcome}#training-outcome`;
  const links = () => db.select().from(memberConnections);
  /** A link as it stands `hoursLeft` before its access key dies. */
  const linkOf = (who: string, hoursLeft: number, checkedAt = now, writes = false) =>
    db.insert(memberConnections).values({ staffUserId: who, provider: "strava", sealedKeys: sealKeys({ access: `access-of-${who}`, refresh: "refresh-0", expiresAt: seconds(new Date(now.getTime() + hoursLeft * HOUR)), writes }), checkedAt });

  it("the whole way: asked on «Setări», agreed at Strava, linked, read on «Antrenamente», ended on «Setări»", async () => {
    await approve();
    // «Antrenamente» says it can be linked and leads to where; what is read, how and how it ends stands beside the button itself (§1191).
    const before = await page();
    expect(before).toMatch(/<a [^>]*href="\/ro\/zona-membri\/setari#my-strava"[^>]*>[\s\S]*?Leagă contul de Strava/);
    expect(before).not.toMatch(/Nu le păstrăm|data-testid="strava-unlink"/);
    const offer = await settings();
    expect(offer).toMatch(/id="my-strava"[\s\S]*Activitățile tale din Strava[\s\S]*Leagă contul de Strava/);
    expect(offer).not.toMatch(/data-testid="strava-(?:linked|unlink|settings)"/);
    expect(offer).toMatch(/ziua, felul, numele, distanța, timpul, ceasul și cine o vede pe Strava[\s\S]*Nu le păstrăm[\s\S]*Ce scriem: nimic de la sine[\s\S]*Dezleagă contul[\s\S]*Scrie-ne/);

    const away = new URL(await sentTo(linkStravaAction(pressed())));
    expect(away.origin).toBe("https://www.strava.com");
    expect(asked).toEqual([]);
    expect(await answered({ state: away.searchParams.get("state") as string, code: "the-code", scope: "read,activity:read" })).toBe(landed("stravaLinked"));

    const [link] = await links();
    expect(link).toMatchObject({ staffUserId: ana, provider: "strava" });
    // Nothing of Strava's can be read in the row, and it opens only with the site's secret.
    expect(JSON.stringify(link)).not.toMatch(/access-1|refresh-1/);
    expect(openKeys(link.sealedKeys)).toMatchObject({ access: "access-1", refresh: "refresh-1" });

    // Told where it was linked, with the way to end it; what the site knows by itself, so Strava is asked nothing for it.
    asked.length = 0;
    const standing = await settings({ training: "stravaLinked" });
    expect(standing).toMatch(/id="training-outcome"[\s\S]*contul tău de Strava e legat\. Activitățile sunt la „Antrenamente”\.[\s\S]*data-testid="strava-linked"[\s\S]*Le vezi doar tu\.[\s\S]*href="https:\/\/www\.strava\.com\/settings\/apps"[\s\S]*data-testid="strava-unlink"/);
    expect(standing).not.toMatch(/Leagă contul de Strava|Tură de probă/);
    expect(asked).toEqual([]);

    const read = await page();
    expect(read).toMatch(/<a [^>]*href="\/ro\/zona-membri\/setari#my-strava"[^>]*>[\s\S]*?Setări: conturi legate/);
    expect(read).not.toMatch(/Leagă contul de Strava|data-testid="strava-unlink"/);
    expect(read).toMatch(/29 dec\. 2026[^<]*Tură de probă/);
    expect(read).toContain("8,2 km · 45 min · 5:29/km · Garmin Forerunner 265");
    expect(read).toMatch(/href="https:\/\/www\.strava\.com\/activities\/1"[^>]*>View on Strava</);
    // Never in their own record: Strava's agreement forbids adding its runs to anything.
    expect(read).toContain("Aici se adună kilometrii tăi");

    expect(await sentTo(unlinkStravaAction(pressed()))).toBe(landed("stravaUnlinked"));
    expect(await links()).toEqual([]);
    expect(asked.at(-1)).toBe("/oauth/revoke");
  });

  it("an answer that is not theirs, is old, says no or leaves the runs unticked links nothing", async () => {
    await approve();
    for (const [query, outcome] of [
      [yes(dan), "stravaFailed"],
      [yes(ana, { state: "made-up" }), "stravaFailed"],
      [yes(ana, { state: sealAsk({ who: ana, locale: "ro" }, new Date(now.getTime() - 11 * 60_000)) }), "stravaFailed"],
      [{ state: yes(ana).state, error: "access_denied" }, "stravaDenied"],
      [yes(ana, { scope: "read" }), "stravaUnticked"],
      [{ state: yes(ana).state }, "stravaFailed"],
    ] as const)
      expect(await answered(query as Record<string, string>)).toBe(landed(outcome));
    // Refused before Strava was asked for anything.
    expect(asked).toEqual([]);
    strava.silent = true;
    expect(await answered(yes(ana))).toBe(landed("stravaFailed"));
    state.cookie = undefined;
    expect(await answered(yes(ana))).toBe("/ro/autentificare?to=members");
    expect(await links()).toEqual([]);
  });

  it("without the notice, or without the club's own pair, nothing is offered and nothing linked; what is linked can still be ended", async () => {
    await approve("stravaLink");
    for (const where of [page, settings]) expect(await where()).not.toContain('data-testid="my-strava"');
    await expect(linkStravaAction(pressed())).rejects.toThrow("NOT_FOUND");
    expect(await answered(yes(ana))).toBe(landed("stravaFailed"));
    expect(await links()).toEqual([]);

    await linkOf(ana, 5);
    expect(await page()).toContain("Tură de probă");
    expect(await settings()).toContain('data-testid="strava-unlink"');

    state.pair = false;
    for (const where of [page, settings]) expect(await where()).not.toContain('data-testid="my-strava"');
    expect((await GET(new NextRequest(`https://example.test/api/strava/callback?${new URLSearchParams(yes(ana))}`))).status).toBe(404);
    expect(await sentTo(unlinkStravaAction(pressed()))).toBe(landed("stravaUnlinkedHere"));
    expect(await links()).toEqual([]);
  });

  it("a run of the day tells on its workout how it went, asked once, written nowhere and added to nothing (§1178)", async () => {
    await approve();
    const today = dayKey(now, "Europe/Bucharest");
    const workout = async (over: Partial<typeof memberWorkouts.$inferInsert> = {}) => {
      await db.delete(memberWorkouts);
      await db.insert(memberWorkouts).values({ staffUserId: ana, day: today, kind: "easy", title: "Tempo", plannedMetres: 10_000, ...over });
    };
    /** What the workout's own card says of Strava; the card of the account's runs says the same run in its list. */
    const onTheDay = (read: string) => read.match(/data-testid="strava-on-day"[\s\S]*?View on Strava/)?.[0] ?? null;
    strava.runs = [TURN, { ...TURN, id: 2, id_str: "2", name: "Dimineața", start_date_local: `${today}T07:10:00Z` }];
    await workout();
    expect(onTheDay(await page())).toBeNull();

    await linkOf(ana, 5);
    asked.length = 0;
    const read = await page();
    expect(onTheDay(read)).toMatch(/8,2 km · 45 min · 5:29\/km · Garmin Forerunner 265[\s\S]*href="https:\/\/www\.strava\.com\/activities\/2"/);
    expect(read.match(/data-testid="strava-on-day"/g)).toHaveLength(1);
    expect(asked).toEqual(["/api/v3/athlete/activities"]);
    // Drawn, never kept: the workout stands as it was, the boxes are empty, and no kilometre of it is in a sum.
    expect(await db.select().from(memberWorkouts)).toMatchObject([{ outcome: null, metres: null, stravaLink: null }]);
    expect(read).not.toMatch(/data-testid="log-measured"|value="8,2"/);
    expect(read).toMatch(/data-testid="my-week-total"[^>]*>10 km în plan</);
    expect(read).toContain("Aici se adună kilometrii tăi");
    for (const view of ["week", "day"]) expect(onTheDay(await page({ view }))).toContain("activities/2");

    // What they wrote themselves says how far; Strava is then the way to the run.
    await workout({ outcome: "done", metres: 8000, seconds: 2700 });
    expect(onTheDay(await page())).toMatch(/activities\/2/);
    expect(onTheDay(await page())).not.toContain("Forerunner");
    // A link of theirs is one already, and a workout skipped was not run.
    for (const over of [{ outcome: "done" as const, metres: 8000, stravaLink: "https://www.strava.com/activities/9" }, { outcome: "skipped" as const }]) {
      await workout(over);
      expect(await page()).not.toContain('data-testid="strava-on-day"');
    }
    // Silent, it costs the line alone.
    await workout();
    strava.silent = true;
    const without = await page();
    expect(without).not.toContain('data-testid="strava-on-day"');
    expect(without).toMatch(/data-testid="my-day"[\s\S]*Tempo/);
  });

  it("the run their watch sent is the same run on Strava, whatever it is called there; each says who sees it and leads to both (§1189)", async () => {
    await approve();
    const today = dayKey(now, "Europe/Bucharest");
    const ofToday = { ...TURN, start_date_local: `${today}T07:10:00Z` };
    strava.runs = [
      { ...ofToday, id: 1, id_str: "1", name: "Plimbare", distance: 3100, visibility: "only_me" },
      { ...ofToday, id: 2, id_str: "2", name: "Un nume ales de ea", distance: 8240, visibility: "followers_only" },
      { ...TURN, id: 3, id_str: "3", name: "Lungă", visibility: "everyone" },
      { ...TURN, id: 4, id_str: "4", name: "Fără cuvânt" },
    ];
    await linkOf(ana, 5);
    const [watch] = await db.insert(memberConnections).values({ staffUserId: ana, provider: "garmin", sealedKeys: "", checkedAt: now }).returning();
    await db.insert(memberWatchRuns).values({ connectionId: watch.id, providerRef: "17000000001", day: today, name: "Brașov Alergare", metres: 8300, seconds: 2700, device: "Garmin Forerunner 265" });
    await db.insert(memberWorkouts).values({ staffUserId: ana, day: today, kind: "tempo", title: "Tempo" });

    const read = await page();
    const card = read.split('data-testid="training-workout"')[1].split('data-testid="my-')[0];
    expect(card).toContain('href="https://connect.garmin.com/app/activity/17000000001"');
    // Strava's half is sent when it has answered, so it stands further down in what the server wrote.
    const there = read.match(/data-testid="strava-on-day"[\s\S]*?View on Strava/g) ?? [];
    expect(there).toHaveLength(1);
    expect(there[0]).toContain('href="https://www.strava.com/activities/2"');

    const rows = read.split('data-testid="strava-run"').slice(1);
    const seen = (row: string) => row.match(/data-testid="strava-seen"[\s\S]*?<\/svg>([^<]+)</)?.[1] ?? null;
    expect(rows.map(seen)).toEqual(["Privată", "Doar pentru urmăritorii tăi", "Publică", null]);
    expect(rows.map((row) => row.includes('data-testid="activity-there"'))).toEqual([false, true, false, false]);
    expect(read).toContain("Cele private, pe care le vezi doar tu pe Strava, nu apar aici");
    // And when Strava was asked (§1199).
    expect(read).toMatch(/Citite de la Strava: [^<]* la \d{2}:\d{2}\. Cele private/);
  });

  it("every sport they did stands there under its own name, the road's runs apart from the trail's (§1198), the runs alone ticked at first; what is not a run goes into the calendar by its day and kind, and says when it is there (§1195)", async () => {
    await approve();
    await linkOf(ana, 5);
    // Days before today, whatever today is: the calendar is read as far back as the record goes, no further.
    const [lately, earlier] = [3, 12].map((days) => dayKey(new Date(now.getTime() - days * 24 * HOUR), "Europe/Bucharest"));
    const turn = { ...TURN, start_date_local: `${lately}T07:10:00Z` };
    const gym = { ...turn, id: 3, id_str: "3", name: "Picioare", sport_type: "WeightTraining", distance: 0, moving_time: 2400, device_name: null };
    strava.runs = [
      turn,
      { ...turn, id: 2, id_str: "2", name: "Pe deal", sport_type: "TrailRun" },
      gym,
      { ...turn, id: 4, id_str: "4", name: "Întinderi", sport_type: "Yoga", distance: 0, moving_time: 1800, device_name: null },
      { ...turn, id: 5, id_str: "5", name: "La Râșnov", sport_type: "Ride", distance: 30_000, moving_time: 5400, device_name: null },
      // The card keeps five of a sport; the sixth costs the others nothing, and runs on the road cost the trail's none.
      ...[6, 7, 8, 9, 10].map((id) => ({ ...gym, id, id_str: String(id), name: `Sala ${id}`, start_date_local: `${earlier}T07:10:00Z` })),
      ...[11, 12, 13, 14, 15].map((id) => ({ ...turn, id, id_str: String(id), name: `Tura ${id}`, start_date_local: `${earlier}T07:10:00Z` })),
    ];
    const read = await page();
    expect(asked).toEqual(["/api/v3/athlete/activities"]);
    const boxes = [...read.matchAll(/<input(?=[^>]*name="sport")([^>]*)>[\s\S]*?<\/svg>([^<]+)</g)].map(([, box, words]) => [/value="(\w+)"/.exec(box)?.[1], / checked=""/.test(box), words]);
    expect(boxes).toEqual([["run", true, "Alergare pe asfalt (5)"], ["trail", true, "Alergare trail (1)"], ["gym", false, "Sală, forță (5)"], ["yoga", false, "Yoga, mobilitate (1)"], ["ride", false, "Bicicletă (1)"]]);
    // A list for each, under its name, the latest first in every one of them.
    const lists = (drawn: string) => drawn.split('data-testid="strava-sport"').slice(1).map((list) => ({ name: list.match(/<\/svg>([^<]+)<\/h3>/)?.[1], rows: list.split('data-testid="strava-run"').slice(1) }));
    const theirs = lists(read);
    expect(theirs.map(({ name, rows }) => [name, rows.length])).toEqual([["Alergare pe asfalt", 5], ["Alergare trail", 1], ["Sală, forță", 5], ["Yoga, mobilitate", 1], ["Bicicletă", 1]]);
    expect(theirs[1].rows[0]).toContain("Pe deal");
    // What was not run has no pace.
    expect(theirs[2].rows[0]).toMatch(/Picioare<[\s\S]*>40 min</);
    expect(theirs[4].rows[0]).toMatch(/La Râșnov<[\s\S]*>30 km · 1 h 30 min</);
    const put = (row: string) => row.match(/<a(?=[^>]*data-testid="strava-(?:put|there)")[^>]*href="([^"]+)"/)?.[1].replaceAll("&amp;", "&") ?? null;
    expect(theirs.map(({ rows }) => put(rows[0]))).toEqual([null, null, ...["gym", "yoga", "ride"].map((sport) => `/ro/zona-membri/antrenamente/al-meu?day=${lately}&sport=${sport}`)]);

    // Once it is there, the way is to its day.
    await db.insert(memberWorkouts).values({ staffUserId: ana, day: lately, kind: "strength", outcome: "done" });
    const [, , gyms, yogas] = lists(await page()).map(({ rows }) => rows[0]);
    expect(gyms).toMatch(/data-testid="strava-there"[\s\S]*E în calendar/);
    expect(put(gyms)).toContain(`day=${lately}`);
    expect(yogas).toContain('data-testid="strava-put"');
    // Nothing of Strava's is in it, nor in any sum.
    expect(await db.select().from(memberWorkouts)).toMatchObject([{ title: null, metres: null, seconds: null, note: null, stravaLink: null }]);
  });

  it("under a notice that names the runs alone, the runs alone are there (§1195), with nothing to choose until some were on a trail (§1198)", async () => {
    await approve("stravaSports");
    await linkOf(ana, 5);
    strava.runs = [TURN, { ...TURN, id: 3, id_str: "3", name: "Picioare", sport_type: "WeightTraining" }];
    const read = await page();
    expect(read.match(/data-testid="strava-run"/g)).toHaveLength(1);
    expect(read).not.toMatch(/Picioare|data-testid="strava-(?:sports|put)"/);

    strava.runs.push({ ...TURN, id: 4, id_str: "4", name: "Pe deal", sport_type: "TrailRun" });
    const both = await page();
    expect([...both.matchAll(/<input(?=[^>]*name="sport")[^>]*value="(\w+)"/g)].map(([, sport]) => sport)).toEqual(["run", "trail"]);
    expect(both).not.toContain("Picioare");
  });

  it("at a race, the run of its day stands beside the boxes for its runner to read, and fills none (§1193)", async () => {
    await approve();
    const day = (back: number) => dayKey(new Date(now.getTime() - back * 24 * HOUR), "Europe/Bucharest");
    const race = async (name: string, raceOn: string, metres: number | null = 10_000) => (await db.insert(memberRaces).values({ staffUserId: ana, name, raceOn, metres, shown: true }).returning())[0].id;
    const [ran, older, ahead] = [await race("Crosul Exemplu", day(1)), await race("Tura Exemplu", day(40)), await race("Gerul Exemplu", day(-30))];
    strava.runs = [
      { ...TURN, id: 1, id_str: "1", name: "Încălzire", start_date_local: `${day(1)}T07:10:00Z`, distance: 2100, moving_time: 800 },
      { ...TURN, id: 2, id_str: "2", name: "Crosul", start_date_local: `${day(1)}T09:00:00Z`, distance: 10_080, moving_time: 2940 },
    ];
    const races = async (query: object) => html(await RacesPage({ params: Promise.resolve({ locale: state.language }), searchParams: Promise.resolve(query) }));
    const beside = (drawn: string) => /data-testid="race-day-runs"[\s\S]*/.exec(drawn)?.[0] ?? "";
    const written = (drawn: string) => ["resultTime", "pace", "stravaLink"].flatMap((name) => [...drawn.matchAll(new RegExp(`<input[^>]*name="${name}"[^>]*>`, "g"))].map(([tag]) => / value="([^"]*)"/.exec(tag)?.[1] ?? "")).join("");
    // No account linked, or only looking at the list: nothing is asked of Strava.
    expect(beside(await races({ edit: ran }))).toBe("");
    await linkOf(ana, 5);
    await races({});
    expect(beside(await races({ edit: ahead }))).toBe("");
    expect(asked).toEqual([]);

    const read = await races({ edit: ran });
    expect(asked).toEqual(["/api/v3/athlete/activities"]);
    expect(beside(read)).toMatch(/Le vezi doar tu și nu intră în căsuțe\. Timpul oficial îl scrii tu\./);
    expect(beside(read)).toMatch(/10,08 km · 49:00 · 4:52\/km · Garmin Forerunner 265[\s\S]*href="https:\/\/www\.strava\.com\/activities\/2"/);
    expect(read).not.toContain("activities/1");
    expect(written(read)).toBe("");
    expect(await db.select().from(memberRaces).where(eq(memberRaces.id, ran))).toMatchObject([{ resultSeconds: null, paceSeconds: null, stravaLink: null }]);
    expect(beside(await races({ edit: older }))).toContain("Printre ultimele tale alergări din Strava nu e niciuna din ziua cursei.");

    // Their watch said how far and how long: Strava is then the way to the run alone, and the watch's page stands beside it.
    const [watch] = await db.insert(memberConnections).values({ staffUserId: ana, provider: "garmin", sealedKeys: "", checkedAt: now }).returning();
    await db.insert(memberWatchRuns).values({ connectionId: watch.id, providerRef: "17000000001", day: day(1), name: "Brașov Alergare", metres: 10_050, seconds: 2931, device: "Garmin Forerunner 265" });
    const both = beside(await races({ edit: ran }));
    expect(both).toMatch(/data-testid="race-day-watch"[\s\S]*?10,05 km · 48:51 · 4:52\/km/);
    expect(both).toContain('href="https://connect.garmin.com/app/activity/17000000001"');
    expect(both).toContain('href="https://www.strava.com/activities/2"');
    expect(both).not.toContain("10,08 km");
    // Silent, Strava costs its own line; and the race of one person is no way to the runs of another.
    strava.silent = true;
    expect(beside(await races({ edit: ran }))).toContain("10,05 km");
    Object.assign(strava, { silent: false });
    asked.length = 0;
    state.cookie = dan;
    await linkOf(dan, 5);
    const dans = await races({ edit: ran });
    expect(dans).not.toMatch(/race-day-runs|10,05 km|activities\/2/);
    expect(asked).toEqual([]);
  });

  /** «Scrie și pe Strava» as the page draws it: its words, who sees them, its boxes and its press. */
  const fold = (read: string) => {
    const drawn = read.match(/data-testid="strava-write"[\s\S]*?<\/details>/)?.[0];
    if (!drawn) return null;
    const plain = (text: string | undefined) => text?.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&") ?? null;
    return {
      drawn,
      words: plain(drawn.match(/data-testid="strava-words"[^>]*>([^<]*)</)?.[1]),
      seen: drawn.match(/data-testid="strava-words-seen"[^>]*>([^<]*)</)?.[1] ?? null,
      boxes: Object.fromEntries([...drawn.matchAll(/<input(?=[^>]*type="hidden")(?=[^>]*name="(\w+)")[^>]*value="([^"]*)"/g)].map(([, name, value]) => [name, plain(value) as string])),
    };
  };
  const press = (boxes: Record<string, string>) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(boxes)) form.set(name, value);
    return form;
  };
  const SIGNED = (day: string) => `[${CLUB_SHORT_NAME}-${day.split("-").reverse().join("-")}]`;

  it("a workout's words go under its run there at its runner's press alone, as they were shown, and what they wrote there stays (§1199)", async () => {
    await approve();
    const today = dayKey(now, "Europe/Bucharest");
    const wrote = new Date(now.getTime() - HOUR);
    await db.insert(memberWorkouts).values({ staffUserId: ana, day: today, kind: "tempo", title: "Tempo \"4 × 2\"", outcome: "done", note: "Bine, ultimul mai greu.", updatedAt: wrote });
    strava.runs = [{ ...TURN, id: 2, id_str: "2", name: "Dimineața", start_date_local: `${today}T07:10:00Z`, visibility: "everyone" }];
    strava.under["2"] = "Frig, dar frumos.";
    await linkOf(ana, 5, now, true);

    const shown = fold(await page());
    const words = `${SIGNED(today)} Tempo "4 × 2"\nBine, ultimul mai greu.\nActualizat: ${whenWords(wrote, "ro")} · ${CLUB_NAME}`;
    expect(shown).toMatchObject({ words, seen: "Textul îl vede oricine: alergarea e publică pe Strava.", boxes: { activity: "2", words, mine: today } });
    expect(shown?.drawn).toMatch(/Da, scrie pe Strava/);
    // Drawing it asks Strava for nothing more, and writes nothing.
    expect(asked).toEqual(["/api/v3/athlete/activities"]);

    asked.length = 0;
    // A browser sends a line's end as two characters.
    const back = await sentTo(writeOnStravaAction(press({ ...shown?.boxes, words: words.replaceAll("\n", "\r\n") })));
    expect(back).toMatch(new RegExp(`training=stravaWritten.*day=${today}|day=${today}.*training=stravaWritten`));
    expect(asked).toEqual(["/api/v3/activities/2", "PUT /api/v3/activities/2"]);
    expect(strava.under["2"]).toBe(`Frig, dar frumos.\n\n${words}`);
    expect(await page({ training: "stravaWritten" })).toContain("Gata, textul e în descrierea alergării de pe Strava.");

    // The comment changed: the new words take the place of the old ones, and nothing read there is kept here.
    await db.update(memberWorkouts).set({ note: "De fapt, ușor.", updatedAt: now });
    await sentTo(writeOnStravaAction(press(fold(await page())?.boxes ?? {})));
    expect(strava.under["2"]).toBe(`Frig, dar frumos.\n\n${SIGNED(today)} Tempo "4 × 2"\nDe fapt, ușor.\nActualizat: ${whenWords(now, "ro")} · ${CLUB_NAME}`);
    expect(await db.select().from(memberWorkouts)).toMatchObject([{ note: "De fapt, ușor.", stravaLink: null, metres: null }]);

    // In the week and on the day it is the same; of a day to come, or of a workout skipped, there is none.
    for (const view of ["week", "day"]) expect(fold(await page({ view }))?.boxes).toMatchObject({ activity: "2", view });
    await db.update(memberWorkouts).set({ outcome: "skipped" });
    expect(fold(await page())).toBeNull();
    // A link they put on the workout themselves says which run it is, whatever its day.
    strava.runs.push({ ...TURN, id: 7, id_str: "7", visibility: "followers_only" });
    await db.update(memberWorkouts).set({ outcome: "done", stravaLink: "https://www.strava.com/activities/7" });
    expect(fold(await page())).toMatchObject({ seen: "Textul îl văd urmăritorii tăi de pe Strava.", boxes: { activity: "7" } });
  });

  it("of a plan's workout its name and the runner's own comment go there, never the coach's words (§1199)", async () => {
    await approve();
    const today = dayKey(now, "Europe/Bucharest");
    const monday = mondayOf(today);
    const [plan] = await db.insert(trainingPlans).values({ titleRo: "Plan de probă", titleEn: "A made-up plan", startsOn: monday, weeks: 2, coachStaffUserId: dan, publishedAt: now }).returning();
    const [workout] = await db.insert(trainingWorkouts).values({ planId: plan.id, day: daysBetween(monday, today), kind: "intervals", titleRo: "Intervale", titleEn: "Intervals", noteRo: "Cuvântul antrenorului", noteEn: "The coach's word", updatedAt: new Date(now.getTime() - 3 * HOUR) }).returning();
    await db.insert(trainingEnrolments).values({ planId: plan.id, staffUserId: ana, consentedAt: now, joinedAt: now });
    const said = new Date(now.getTime() - 2 * HOUR);
    await db.insert(trainingLogs).values({ workoutId: workout.id, staffUserId: ana, outcome: "done", note: "Am dus-o.", reply: "Răspunsul antrenorului", repliedByStaffUserId: dan, repliedAt: now, updatedAt: said });
    strava.runs = [{ ...TURN, id: 2, id_str: "2", start_date_local: `${today}T07:10:00Z` }];
    await linkOf(ana, 5, now, true);
    state.language = "en";
    expect(fold(await page())).toMatchObject({ words: `${SIGNED(today)} Intervals\nAm dus-o.\nUpdated: ${whenWords(said, "en")} · ${CLUB_NAME}`, seen: "Whoever sees your run on Strava sees the text." });
  });

  it("whoever linked their account before is asked by Strava first; the permission lasts as long as the link, its new keys included (§1199)", async () => {
    await approve();
    const today = dayKey(now, "Europe/Bucharest");
    await db.insert(memberWorkouts).values({ staffUserId: ana, day: today, kind: "easy", outcome: "done", note: "Bine." });
    strava.runs = [{ ...TURN, id: 2, id_str: "2", start_date_local: `${today}T07:10:00Z` }];
    await linkOf(ana, 5);
    const asks = fold(await page());
    expect(asks?.drawn).toMatch(/Strava îți cere întâi voie pentru asta[\s\S]*Dă voie în Strava/);
    expect(asks?.boxes).toEqual({ uiLocale: "ro" });
    // Pressed by a hand-made form, nothing goes.
    const forged = { uiLocale: "ro", activity: "2", words: "Ceva", mine: today };
    asked.length = 0;
    expect(await sentTo(writeOnStravaAction(press(forged)))).toContain("training=gone");
    expect(asked).toEqual([]);

    const away = new URL(await sentTo(linkStravaAction(pressed())));
    expect(away.searchParams.get("scope")).toBe("activity:read,activity:write");
    // The second box unticked at Strava: linked, and still asked.
    const agreed = { state: away.searchParams.get("state") as string, code: "the-code" };
    expect(await answered({ ...agreed, scope: "read,activity:read" })).toBe(landed("stravaLinked"));
    expect(openKeys((await links())[0].sealedKeys)?.writes).toBe(false);
    expect(await answered({ ...agreed, scope: "read,activity:read,activity:write" })).toBe(landed("stravaLinked"));
    expect(openKeys((await links())[0].sealedKeys)?.writes).toBe(true);
    expect(fold(await page())?.drawn).toContain("Da, scrie pe Strava");

    await db.delete(memberConnections);
    await linkOf(ana, 0, now, true);
    expect(await sentTo(writeOnStravaAction(press(forged)))).toContain("training=stravaWritten");
    expect(asked.slice(-3)).toEqual(["/oauth/token", "/api/v3/activities/2", "PUT /api/v3/activities/2"]);
    expect(openKeys((await links())[0].sealedKeys)?.writes).toBe(true);
    // What is no activity, or no words, is refused before Strava hears of it; a silent Strava is said, and ends nothing.
    asked.length = 0;
    for (const over of [{ activity: "2/../3" }, { words: " " }, { words: "x".repeat(801) }]) expect(await sentTo(writeOnStravaAction(press({ ...forged, ...over })))).toContain("training=wrong");
    expect(asked).toEqual([]);
    strava.silent = true;
    expect(await sentTo(writeOnStravaAction(press(forged)))).toContain("training=stravaSilent");
    expect(await links()).toHaveLength(1);
  });

  it("under a notice that does not name it, Strava is not asked for it, and there is no press (§1199)", async () => {
    await approve("stravaWriting");
    const today = dayKey(now, "Europe/Bucharest");
    await db.insert(memberWorkouts).values({ staffUserId: ana, day: today, kind: "easy", outcome: "done" });
    strava.runs = [{ ...TURN, id: 2, id_str: "2", start_date_local: `${today}T07:10:00Z` }];
    expect(new URL(await sentTo(linkStravaAction(pressed()))).searchParams.get("scope")).toBe("activity:read");
    expect(await settings()).not.toContain("Ce scriem");
    await linkOf(ana, 5, now, true);
    const read = await page();
    expect(read).toContain('data-testid="strava-on-day"');
    expect(fold(read)).toBeNull();
    await expect(writeOnStravaAction(press({ uiLocale: "ro", activity: "2", words: "Ceva" }))).rejects.toThrow("NOT_FOUND");
    expect(strava.under).toEqual({});
  });

  it("the keys are changed only near their end, by one request however many ask at once", async () => {
    await linkOf(ana, 5);
    expect(await readStravaRuns(db, stravaClient(), ana, now)).toMatchObject({ state: "runs", runs: [{ metres: 8200 }] });
    expect(asked).toEqual(["/api/v3/athlete/activities"]);

    await db.delete(memberConnections);
    await linkOf(ana, 0);
    asked.length = 0;
    strava.slow = true;
    const both = await Promise.all([readStravaRuns(db, stravaClient(), ana, now), readStravaRuns(db, stravaClient(), ana, now)]);
    expect(both.map((one) => one.state).toSorted()).toEqual(["away", "runs"]);
    expect(asked.filter((what) => what === "/oauth/token")).toHaveLength(1);
    const [link] = await links();
    expect(openKeys(link.sealedKeys)).toMatchObject({ access: "access-1", refresh: "refresh-1" });
    expect(link.renewingUntil).toBeNull();
  });

  it("ended at Strava, it ends here too; a Strava that does not answer ends nothing", async () => {
    await approve();
    await linkOf(ana, 0);
    strava.silent = true;
    expect(await page()).toContain("Strava nu a răspuns acum");
    expect(await links()).toMatchObject([{ staffUserId: ana, renewingUntil: null }]);

    await db.delete(memberConnections);
    // The access key still had hours: refused, and the refresh key says why.
    await linkOf(ana, 5);
    Object.assign(strava, { silent: false, ended: true });
    expect(await page()).toMatch(/data-testid="strava-ended"[\s\S]*Leagă contul de Strava/);
    expect(await links()).toEqual([]);
  });

  it("a database that goes away while the card is drawn costs the card, not the page", async () => {
    const gone = { select: () => { throw new Error("Connection terminated unexpectedly"); } } as unknown as TestDatabase;
    expect(await readStravaRuns(gone, stravaClient(), ana, now)).toEqual({ state: "away" });
    const wrong = { select: () => { throw new Error("column does not exist"); } } as unknown as TestDatabase;
    await expect(readStravaRuns(wrong, stravaClient(), ana, now)).rejects.toThrow("column does not exist");
  });

  it("ended here while Strava is silent: ours is gone, and the page says where to end the other half", async () => {
    await linkOf(ana, 5);
    strava.silent = true;
    expect(await sentTo(unlinkStravaAction(pressed()))).toBe(landed("stravaUnlinkedHere"));
    expect(await links()).toEqual([]);
    expect(await sentTo(unlinkStravaAction(pressed()))).toBe(landed("stravaUnlinked"));
  });

  it("the job tries a link nobody opened for a week, deletes one its person ended and leaves the rest for the next run", async () => {
    const old = new Date(now.getTime() - 8 * 86_400_000);
    await linkOf(ana, -100, old);
    await linkOf(dan, 5);
    expect(await checkStravaLinks(db, null, now)).toBe(0);
    strava.silent = true;
    expect(await checkStravaLinks(db, stravaClient(), now)).toBe(0);
    expect(await links()).toHaveLength(2);

    Object.assign(strava, { silent: false, ended: true });
    expect(await checkStravaLinks(db, stravaClient(), now)).toBe(1);
    expect(await links()).toMatchObject([{ staffUserId: dan }]);

    await linkOf(ana, -100, old);
    strava.ended = false;
    asked.length = 0;
    expect(await checkStravaLinks(db, stravaClient(), now)).toBe(0);
    expect(await checkStravaLinks(db, stravaClient(), now)).toBe(0);
    expect(asked).toEqual(["/oauth/token"]);
  });

  it("is nobody else's, and goes with the account", async () => {
    await approve();
    await linkOf(ana, 5);
    state.cookie = dan;
    const read = await page();
    expect(read).toContain("Leagă contul de Strava");
    expect(read).not.toContain("Tură de probă");
    expect(await settings()).not.toMatch(/data-testid="strava-(?:linked|unlink)"/);
    await unlinkStravaAction(pressed()).catch(() => {});
    expect(await links()).toHaveLength(1);
    await db.delete(staffUsers).where(eq(staffUsers.id, ana));
    expect(await links()).toEqual([]);
  });

  it("reads in English on the English page", async () => {
    await approve();
    state.language = "en";
    expect(await page()).toMatch(/Your Strava activities[\s\S]*Link my Strava account/);
    expect(await settings()).toMatch(/Linked accounts[\s\S]*Your Strava activities[\s\S]*Link my Strava account/);
    await linkOf(ana, 5);
    expect(await settings()).toMatch(/data-testid="strava-linked"[\s\S]*Only you see them\./);
    const read = await page();
    expect(read).toContain("View on Strava");
    expect(read).toContain("8.2 km");
    expect(read).not.toMatch(/Alergările|Activitățile|Dezleagă|dec\./);
  });
});
