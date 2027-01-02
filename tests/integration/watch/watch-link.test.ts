import { eq } from "drizzle-orm";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { NextRequest } from "next/server";
import { type ComponentProps, createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { events, eventTranslations } from "@/db/schema/events";
import { memberConnections } from "@/db/schema/member-connections";
import { memberRaces } from "@/db/schema/member-races";
import { memberWatchRuns, memberWatchWorkouts } from "@/db/schema/member-watch";
import { memberWorkouts } from "@/db/schema/member-workouts";
import { staffUserPermissions } from "@/db/schema/staff-user-permissions";
import { staffUsers } from "@/db/schema/staff-users";
import { trainingLogs, trainingPlans, trainingWorkouts } from "@/db/schema/training";
import { computeContentHash, type LegalDocumentBody } from "@/modules/legal-documents/domain/content-hash";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import { type WatchAdapter, WatchError, type WatchGrants, type WatchKeys, type WatchNews, type WatchRun, type WatchWorkout } from "@/modules/watch/adapter";
import { CLUB_NAME, CLUB_SHORT_NAME } from "@/theme/brand";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-053-01, BR-REQ-060-01 (§1175) — a member's own watch: linked by them alone, on «Setări» (§1191), under a notice that says so and
 * once they agreed to the conditions; their coming runs in its calendar, under the club's sign and their day (§1178), and nothing else of theirs; the runs it sends drawn
 * for them — on the workout they did, when that day has one (§1177) — added up once, and gone with the link. Which of their runs go is theirs to
 * tick, and the races they wrote go with them (§1188). The maker here is a made-up one, and so is every run.
 */
const messages = { ro, en } as const;
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  cookie: undefined as string | undefined,
  language: "ro" as "ro" | "en",
  pair: true,
  maker: null as unknown,
  after: [] as Array<() => Promise<void>>,
}));
vi.mock("@watch/adapter", () => ({ createWatchAdapter: () => state.maker }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (work: () => Promise<void>) => void state.after.push(work) }));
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
  const pair: Record<string, string> = { GARMIN_CLIENT_ID: "a-club", GARMIN_CLIENT_SECRET: "a-secret" };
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
const { chooseForWatchAction, linkWatchAction, removeWatchRunAction, sendToWatchAction, unlinkWatchAction } = await import("@/app/[locale]/members-area/training/watch-actions");
const { deleteRaceAction } = await import("@/app/[locale]/members-area/races/actions");
const { deleteOwnWorkoutAction, logWatchRunAction, saveOwnWorkoutAction } = await import("@/app/[locale]/members-area/training/own/actions");
const { GET } = await import("@/app/api/watch/callback/route");
const { POST } = await import("@/app/api/watch/[door]/route");
const { openKeys, personKey, sealKeys, verifierOf, watchDoor } = await import("@/modules/watch/keys");
const { chooseForWatch, KEYS_CHANGED_EVERY_DAYS, readWatchLink, receiveWatchNews, sendToWatch, syncWatches } = await import("@/modules/watch/service");
const { workoutSign } = await import("@/modules/watch/domain/sign");
const { listWatchRuns } = await import("@/modules/watch/repository");
const { sealAsk } = await import("@/modules/member-connections/ask");
const { joinPlan, leavePlan, writeLog } = await import("@/modules/training/service");
const { whenWords } = await import("@/modules/training/workout-words");
const { insertLegalDocumentVersion } = await import("@/modules/legal-documents/repository");
const { addDays, mondayOf } = await import("@/modules/training/domain/week");
const { dayKey, monthGrid } = await import("@/modules/events/domain/calendar");

async function html(node: ReactNode): Promise<string> {
  const provider = createElement(NextIntlClientProvider, { locale: state.language, messages: messages[state.language] } as unknown as ComponentProps<typeof NextIntlClientProvider>, node);
  const stream = await renderToReadableStream(provider);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<!--.*?-->/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
}

const now = new Date();
const today = dayKey(now, "Europe/Bucharest");
const monday = mondayOf(today);
const DAY = 86_400_000;
const seconds = (at: number) => Math.floor(at / 1000);
const JOB = { forMs: 10_000 };

/**
 * The club's sign and the workout's day before every title that goes out, its distance after it (§1178). One without the sign is refused,
 * so each test below that sends one proves it.
 */
function typed({ day, title }: { day: string; title: string }): string {
  const sign = `[${CLUB_SHORT_NAME}-${day.split("-").reverse().join("-")}] `;
  if (!title.startsWith(sign)) throw new Error(`«${title}» went out without the club's sign`);
  return title.slice(sign.length).replace(/ · (?:\S+ )?[\d.,]+ km$/, "");
}

/** A made-up maker of watches: one person's calendar, and everything it was asked, in order. */
function makeMaker() {
  const calendar = new Map<string, WatchWorkout>();
  const asked: string[] = [];
  let made = 0;
  const is = { silent: false, ended: false, person: "person-of-the-maker", grants: { runs: true, workouts: true } as WatchGrants, takes: Number.POSITIVE_INFINITY, refuses: "", keeps: "", slow: false, given: 0 };
  const keys = (): WatchKeys => {
    is.given += 1;
    return { access: `access-${is.given}`, refresh: `refresh-${is.given}`, expiresAt: seconds(Date.now() + DAY) };
  };
  async function ask(what: string) {
    asked.push(what);
    if (is.slow) await new Promise((resolve) => setTimeout(resolve, 20));
    if (is.silent) throw new WatchError("unavailable", "silent");
    if (is.ended) throw new WatchError("ended", "ended over there");
  }
  const adapter: WatchAdapter = {
    authorizeUrl: ({ state: ours, verifier, callback }) => `https://maker.test/agree?${new URLSearchParams({ state: ours, verifier, callback })}`,
    async exchange({ code }) {
      await ask(`exchange ${code}`);
      return keys();
    },
    async renew(refresh) {
      await ask(`renew ${refresh}`);
      return keys();
    },
    async person() {
      await ask("person");
      return is.person;
    },
    async grants() {
      await ask("grants");
      return is.grants;
    },
    async revoke(access) {
      await ask(`revoke ${access}`);
    },
    async send(_, workout) {
      await ask(`send ${typed(workout)}`);
      if (!is.grants.workouts) throw new WatchError("denied", "the box is unticked");
      if (calendar.size >= is.takes) throw new WatchError("busy", "too many");
      if (typed(workout) === is.refuses) throw new WatchError("refused", "not this one");
      made += 1;
      const workoutRef = `w${made}`;
      calendar.set(workoutRef, workout);
      return { workoutRef, scheduleRef: `s${made}` };
    },
    async takeBack(_, { workoutRef }) {
      const there = calendar.get(workoutRef);
      await ask(`takeBack ${there ? typed(there) : "nothing"}`);
      if (there && typed(there) === is.keeps) throw new WatchError("refused", "not that one");
      calendar.delete(workoutRef);
    },
    news: (headers, body) => (headers.get("x-maker") === "yes" ? (body as WatchNews[]) : null),
  };
  const titles = () =>
    [...calendar.values()]
      .toSorted((a, b) => a.day.localeCompare(b.day))
      .map((workout) => `${workout.day} ${typed(workout)}`);
  return { adapter, asked, is, calendar, titles };
}

describe("a member's own watch (§1175)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  let ana: string;
  let dan: string;
  let coach: string;
  let maker: ReturnType<typeof makeMaker>;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    state.db = db;
  });
  afterAll(async () => close());

  async function approve(describes: boolean) {
    const body = (from: LegalDocumentBody) => (describes ? from : (JSON.parse(JSON.stringify(from).replaceAll("{{garminLink}}", "")) as LegalDocumentBody));
    const translations = [
      { locale: "ro" as const, title: "C", body: body(privacyNoticeRo) },
      { locale: "en" as const, title: "P", body: body(privacyNoticeEn) },
    ];
    await insertLegalDocumentVersion(db, { key: "PRIVACY_NOTICE", version: 1, effectiveAt: new Date(now.getTime() - DAY), isApproved: true, contentSha256: computeContentHash(translations), translations, now });
  }

  beforeEach(async () => {
    await resetTables(db);
    const person = async (email: string, displayName: string, role: "MEMBER" | "ADMIN" = "MEMBER") => (await db.insert(staffUsers).values({ email, displayName, role }).returning())[0].id;
    ana = await person("ana@example.test", "Ana Exemplu");
    dan = await person("dan@example.test", "Dan Exemplu");
    coach = await person("coach@example.test", "Coach Exemplu", "ADMIN");
    await db.insert(staffUserPermissions).values({ staffUserId: coach, permission: "training.coach", grantedAt: now });
    maker = makeMaker();
    Object.assign(state, { cookie: ana, language: "ro", pair: true, maker: maker.adapter, after: [] });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  const page = async (query: object = {}) => html(await TrainingPage({ params: Promise.resolve({ locale: state.language }), searchParams: Promise.resolve(query) }));
  const settings = async (query: object = {}) => html(await SettingsPage({ params: Promise.resolve({ locale: state.language }), searchParams: Promise.resolve(query) }));
  const formOf = (fields: Record<string, string> = {}) => {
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
  /** What the site does once it has answered. */
  async function afterwards() {
    for (const work of state.after.splice(0)) await work();
  }
  const answered = async (query: Record<string, string>) => {
    const response = await GET(new NextRequest(`https://example.test/api/watch/callback?${new URLSearchParams(query)}`));
    expect(response.headers.get("cache-control")).toBe("no-store");
    return response.headers.get("location");
  };
  const yes = (who: string, over: object = {}) => ({ state: sealAsk("watch", { who, locale: "ro" }, now), code: "the-code", ...over });
  const landed = (outcome: string) => `/ro/zona-membri/setari?training=${outcome}#training-outcome`;
  const links = () => db.select().from(memberConnections);
  const runs = () => db.select().from(memberWatchRuns);
  const there = () => db.select().from(memberWatchWorkouts);

  /** A link as it stands, made `daysAgo`; its access key dies in `hoursLeft`. */
  const linkOf = async (who: string, { daysAgo = 2, hoursLeft = 5, checkedAt = now, grants = { runs: true, workouts: true }, person = maker.is.person }: { daysAgo?: number; hoursLeft?: number; checkedAt?: Date; grants?: WatchGrants; person?: string } = {}) => {
    const sealedKeys = sealKeys({ access: `access-of-${who}`, refresh: "refresh-0", expiresAt: seconds(now.getTime() + hoursLeft * 3_600_000), grants });
    const [link] = await db.insert(memberConnections).values({ staffUserId: who, provider: "garmin", sealedKeys, providerPerson: personKey(person), connectedAt: new Date(now.getTime() - daysAgo * DAY), checkedAt }).returning();
    return link;
  };
  const own = async (who: string, day: string, title: string, over: Partial<typeof memberWorkouts.$inferInsert> = {}) => (await db.insert(memberWorkouts).values({ staffUserId: who, day, kind: "easy", title, plannedMetres: 8000, ...over }).returning())[0].id;
  /** A coach's plan of three weeks from this Monday, with one workout on a day of ours, and Ana in it. */
  async function planWith(day: string, over: Partial<typeof trainingWorkouts.$inferInsert> = {}): Promise<{ planId: string; workoutId: string }> {
    const [plan] = await db.insert(trainingPlans).values({ coachStaffUserId: coach, titleRo: "Primul semimaraton", titleEn: "First half", startsOn: monday, weeks: 3, publishedAt: now }).returning();
    const at = Math.round((Date.parse(day) - Date.parse(monday)) / DAY);
    const [workout] = await db.insert(trainingWorkouts).values({ planId: plan.id, day: at, kind: "intervals", titleRo: "6 × 400 m", titleEn: "6 × 400 m, fast", noteRo: "Pe pistă.", noteEn: "On the track.", ...over }).returning();
    await joinPlan(db, { id: ana, role: "MEMBER" }, plan.id, { consented: true, coachId: coach, noticeDescribes: true }, now);
    return { planId: plan.id, workoutId: workout.id };
  }
  const RUN: WatchRun = { ref: "r-1", day: today, name: "Tură de probă", metres: 8240, seconds: 2700, device: "Garmin Forerunner 255" };
  const bring = async (body: unknown, { door = watchDoor() as string, from = "yes" } = {}) => (await POST(new Request("https://example.test/api/watch/x", { method: "POST", headers: { "x-maker": from }, body: typeof body === "string" ? body : JSON.stringify(body) }), { params: Promise.resolve({ door }) })).status;
  const ran = (over: Partial<WatchRun> = {}, person = maker.is.person): WatchNews[] => [{ person, about: "run", run: { ...RUN, ...over } }];

  describe("linking", () => {
    it("the whole way: the conditions, the maker's page, the link, the calendar filled, the end", async () => {
      await approve(true);
      await own(ana, addDays(today, 1), "Tâmpa, ușor", { note: "M-a durut genunchiul." });
      // «Antrenamente» leads to where it is linked; the facts and the conditions stand there, beside the button (§1191).
      const before = await page();
      expect(before).toMatch(/<a [^>]*href="\/ro\/zona-membri\/setari#my-watch"[^>]*>[\s\S]*?Leagă contul Garmin/);
      expect(before).not.toMatch(/Sunt de acord cu condițiile|data-testid="watch-unlink"/);
      const offer = await settings();
      expect(offer).not.toMatch(/data-testid="watch-(?:linked|unlink|settings)"/);
      expect(offer).toMatch(/Ceasul tău Garmin[\s\S]*ziua, numele, distanța, timpul și modelul ceasului[\s\S]*următoarele 14 zile[\s\S]*Dezleagă contul/);
      expect(offer).toMatch(/fără nicio garanție[\s\S]*Garmin International, Inc\.[\s\S]*href="\/ro\/confidentialitate"[\s\S]*Sunt de acord cu condițiile[\s\S]*Leagă contul Garmin[\s\S]*Scrie-ne/);

      expect(await sentTo(linkWatchAction(formOf()))).toBe(landed("watchTerms"));
      const away = new URL(await sentTo(linkWatchAction(formOf({ agree: "on" }))));
      expect(away.origin).toBe("https://maker.test");
      expect(away.searchParams.get("callback")).toMatch(/\/api\/watch\/callback$/);
      const ours = away.searchParams.get("state") as string;
      // The proof asked back with the code can be reckoned again from the ask alone, and is long enough for any maker.
      expect(away.searchParams.get("verifier")).toBe(verifierOf(ours));
      expect(verifierOf(ours)).toMatch(/^[\w-]{43}$/);
      expect(maker.asked).toEqual([]);

      expect(await answered({ state: ours, code: "the-code" })).toBe(landed("watchLinked"));
      const [link] = await links();
      expect(link).toMatchObject({ staffUserId: ana, provider: "garmin", renewingUntil: null });
      // Nothing of the maker's can be read in the row — not the keys, not who they are over there.
      expect(JSON.stringify(link)).not.toMatch(/access-1|refresh-1|person-of-the-maker/);
      expect(openKeys(link.sealedKeys)).toMatchObject({ access: "access-1", refresh: "refresh-1", grants: { runs: true, workouts: true } });
      expect(await settings({ training: "watchLinked" })).toMatch(/ceasul tău Garmin e legat[\s\S]*data-testid="watch-linked"[\s\S]*Antrenamentele pleacă singure spre ceas\.[\s\S]*Alergările vin singure de la ceas\.[\s\S]*data-testid="watch-unlink"/);
      expect(await page()).toContain("1 alergare e pe drum spre ceas");

      await afterwards();
      expect(maker.titles()).toEqual([`${addDays(today, 1)} Tâmpa, ușor`]);
      const linked = await page();
      expect(linked).toMatch(/data-testid="watch-standing"[\s\S]*Ai 1 alergare în calendarul tău din Garmin Connect pentru următoarele 14 zile\.[\s\S]*sincronizezi/);
      expect(linked).not.toMatch(/pe drum spre ceas|Leagă contul Garmin/);

      await bring(ran());
      expect(await sentTo(unlinkWatchAction(formOf()))).toBe(landed("watchUnlinked"));
      expect([await links(), await runs(), await there()]).toEqual([[], [], []]);
      expect(maker.asked.at(-1)).toBe("revoke access-1");
    });

    it("an answer that is not theirs, is old, says no or allows nothing links nothing", async () => {
      await approve(true);
      for (const [query, outcome] of [
        [yes(dan), "watchFailed"],
        [yes(ana, { state: "made-up" }), "watchFailed"],
        // Asked for the other service: an ask is good for one alone.
        [yes(ana, { state: sealAsk("strava", { who: ana, locale: "ro" }, now) }), "watchFailed"],
        [yes(ana, { state: sealAsk("watch", { who: ana, locale: "ro" }, new Date(now.getTime() - 11 * 60_000)) }), "watchFailed"],
        [{ state: yes(ana).state, error: "access_denied" }, "watchDenied"],
        [{ state: yes(ana).state }, "watchFailed"],
      ] as const)
        expect(await answered(query as Record<string, string>)).toBe(landed(outcome));
      // Refused before the maker was asked for anything.
      expect(maker.asked).toEqual([]);

      maker.is.grants = { runs: false, workouts: false };
      expect(await answered(yes(ana))).toBe(landed("watchUnticked"));
      expect(maker.asked.at(-1)).toBe("revoke access-1");
      maker.is.silent = true;
      expect(await answered(yes(ana))).toBe(landed("watchFailed"));
      state.cookie = undefined;
      expect(await answered(yes(ana))).toBe("/ro/autentificare?to=members");
      expect(await links()).toEqual([]);
      expect(state.after).toEqual([]);
    });

    it("without the notice, the pair or the club's half of the code nothing is offered and nothing linked; what is linked can still be ended", async () => {
      await approve(false);
      for (const where of [page, settings]) expect(await where()).not.toContain('data-testid="my-watch"');
      await expect(linkWatchAction(formOf({ agree: "on" }))).rejects.toThrow("NOT_FOUND");
      expect(await answered(yes(ana))).toBe(landed("watchFailed"));
      expect(await links()).toEqual([]);

      await linkOf(ana);
      expect(await page()).toContain('data-testid="watch-standing"');
      expect(await settings()).toContain('data-testid="watch-unlink"');

      for (const missing of [{ pair: false }, { maker: null }]) {
        Object.assign(state, { pair: true, maker: maker.adapter }, missing);
        expect((await GET(new NextRequest(`https://example.test/api/watch/callback?${new URLSearchParams(yes(ana))}`))).status).toBe(404);
        expect(await syncWatches(db, null, now, JOB)).toBe(0);
        if ((await links()).length === 0) await linkOf(ana);
        expect(await sentTo(unlinkWatchAction(formOf()))).toBe(landed("watchUnlinkedHere"));
        expect(await links()).toEqual([]);
      }
    });

    it("linked again keeps the runs of the same watch, and not those of another's", async () => {
      await approve(true);
      await linkOf(ana);
      await bring(ran());
      expect(await answered(yes(ana))).toBe(landed("watchLinked"));
      expect(await links()).toHaveLength(1);
      expect(await runs()).toHaveLength(1);
      maker.is.person = "somebody-else";
      expect(await answered(yes(ana))).toBe(landed("watchLinked"));
      expect(await links()).toHaveLength(1);
      expect(await runs()).toEqual([]);
    });
  });

  describe("the workouts that go to it", () => {
    it("are the runs still ahead of the next fourteen days, theirs and their plans', in their language, without their own line", async () => {
      await linkOf(ana);
      await own(ana, today, "Azi", { note: "M-a durut genunchiul.", steps: [{ type: "step", kind: "run", length: { by: "time", seconds: 1800 }, pace: null, note: null }] });
      await own(ana, addDays(today, 13), "Ultima zi");
      await own(ana, addDays(today, 14), "Prea departe");
      await own(ana, addDays(today, -1), "Ieri");
      await own(ana, today, "Forță", { kind: "strength" });
      await own(ana, today, "Pauză", { kind: "rest" });
      await own(ana, today, "Făcută", { outcome: "done", metres: 5000 });
      await own(ana, addDays(today, 2), "", { title: null });
      await own(dan, today, "A lui Dan");
      const inPlan = addDays(today, 3);
      const { planId, workoutId } = await planWith(inPlan);
      // The way back is the last of its words; the moment it left is on the line under them (§1199).
      const from = (day: string) => new RegExp(`^https?://[^ ]+/ro/zona-membri/antrenamente\\?day=${day}\nActualizat: [^\n]* la \\d{2}:\\d{2}$`);

      expect(await syncWatches(db, maker.adapter, now, JOB)).toBe(1);
      expect(maker.titles()).toEqual([`${today} Azi`, `${addDays(today, 2)} ${ro.Training.kind.easy}`, `${inPlan} 6 × 400 m`, `${addDays(today, 13)} Ultima zi`]);
      const sent = [...maker.calendar.values()];
      const theirs = sent.find((one) => typed(one) === "Azi");
      expect(theirs).toEqual({ day: today, title: `${workoutSign(today)} Azi · 8 km`, note: expect.any(String), steps: [{ type: "step", kind: "run", length: { by: "time", seconds: 1800 }, pace: null, note: null }], metres: 8000, seconds: null });
      // Where it came from and the way back to its day (§1177); a plan's says so, under its coach's own words.
      const [said, link] = theirs?.note?.split(/ (?=http)/) ?? [];
      expect(said).toBe(`Pus de tine în zona membrilor ${CLUB_NAME}. Îl schimbi acolo și se schimbă singur și aici:`);
      expect(link).toMatch(from(today));
      const [words, origin] = sent.find((one) => typed(one) === "6 × 400 m")?.note?.split("\n\n") ?? [];
      expect(words).toBe("Pe pistă.");
      expect(origin).toMatch(/^Din planul tău de antrenament din zona membrilor/);
      expect(origin.slice(origin.indexOf("http"))).toMatch(from(inPlan));
      expect(JSON.stringify(sent)).not.toMatch(/genunchiul/);

      // Nothing differs: nothing is asked. What was sent says when it was, and the clock alone is no difference (§1199).
      maker.asked.length = 0;
      expect(await syncWatches(db, maker.adapter, now, JOB)).toBe(0);
      expect(maker.asked).toEqual([]);
      const first = (await there()).find(({ day }) => day === today);
      expect(theirs?.note?.split("\n").at(-1)).toBe(`Actualizat: ${whenWords(first?.sentAt ?? new Date(0), "ro")}`);

      await db.update(staffUsers).set({ preferredLocale: "en" }).where(eq(staffUsers.id, ana));
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toContain(`${inPlan} 6 × 400 m, fast`);
      expect([...maker.calendar.values()].find((one) => typed(one) === "Azi")?.note).toMatch(/^Added by you in the [\s\S]*\/en\/[\w-]+\/[\w-]+\?day=\S+\nUpdated: /);

      // A plan hidden since is still theirs to run; one they left is not.
      await db.update(trainingPlans).set({ publishedAt: null }).where(eq(trainingPlans.id, planId));
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles().some((one) => one.includes("400"))).toBe(true);
      await writeLog(db, { id: ana, role: "MEMBER" }, workoutId, { outcome: "skipped", km: "", effort: "", note: "" }, now);
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles().some((one) => one.includes("400"))).toBe(true);
      await leavePlan(db, { id: ana, role: "MEMBER" }, planId, false, now);
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles().some((one) => one.includes("400"))).toBe(false);
    });

    it("follow each press of theirs: put in, moved, deleted", async () => {
      await approve(true);
      await linkOf(ana);
      const typed = { kind: "easy", title: "Tâmpa", state: "ahead", km: "8", time: "", effort: "", note: "", steps: "" };
      await sentTo(saveOwnWorkoutAction(null, formOf({ ...typed, day: addDays(today, 1) })));
      await afterwards();
      expect(maker.titles()).toEqual([`${addDays(today, 1)} Tâmpa`]);
      const [{ id }] = await db.select().from(memberWorkouts);
      await sentTo(saveOwnWorkoutAction(null, formOf({ ...typed, workoutId: id, day: addDays(today, 2) })));
      await afterwards();
      expect(maker.titles()).toEqual([`${addDays(today, 2)} Tâmpa`]);
      expect(maker.asked).toEqual(["send Tâmpa", "takeBack Tâmpa", "send Tâmpa"]);
      await sentTo(deleteOwnWorkoutAction(formOf({ workoutId: id })));
      await afterwards();
      expect(maker.titles()).toEqual([]);
      expect(await there()).toEqual([]);
    });

    it("one taken back that the maker will not let go is not sent beside itself, and goes with the next run", async () => {
      await linkOf(ana);
      const id = await own(ana, addDays(today, 1), "Tâmpa");
      await syncWatches(db, maker.adapter, now, JOB);
      await db.update(memberWorkouts).set({ day: addDays(today, 2) }).where(eq(memberWorkouts.id, id));
      maker.is.keeps = "Tâmpa";
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toEqual([`${addDays(today, 1)} Tâmpa`]);
      maker.is.keeps = "";
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toEqual([`${addDays(today, 2)} Tâmpa`]);
      expect(await there()).toHaveLength(1);
    });

    it("go now at a press on one of them, once more when it was sent already, and later when the maker is silent (§1178)", async () => {
      await approve(true);
      const day = addDays(today, 1);
      const id = await own(ana, day, "Tâmpa");
      await own(ana, addDays(today, 14), "Prea departe");
      await own(ana, day, "Forță", { kind: "strength" });
      // No watch, nothing to press.
      expect(await page({ day })).not.toContain('data-testid="send-to-watch"');
      await linkOf(ana);
      const press = (fields: Record<string, string> = {}) => sentTo(sendToWatchAction(formOf({ source: `own:${id}`, mine: day, ...fields })));
      const before = await page({ day });
      expect(before.match(/data-testid="send-to-watch"/g)).toHaveLength(1);
      expect(before).toMatch(/data-testid="send-to-watch"[\s\S]*Trimite acum/);
      expect(before).not.toContain("Vezi acolo");

      expect(await press({ view: "week" })).toBe(`/ro/zona-membri/antrenamente?training=watchSent&view=week&day=${day}#training-outcome`);
      expect(maker.titles()).toEqual([`${day} Tâmpa`]);
      expect(await page({ day, training: "watchSent" })).toMatch(/Antrenamentul e în Garmin Connect\.[\s\S]*href="https:\/\/connect\.garmin\.com\/app\/calendar"[\s\S]*Vezi acolo[\s\S]*data-testid="send-to-watch"[\s\S]*Trimite din nou/);
      // And since when it is there (§1199).
      const [{ sentAt }] = await there();
      expect(before).not.toContain("Trimis: ");
      expect(await page({ day })).toContain(`Trimis: ${whenWords(sentAt, "ro")}<`);
      // One further than two weeks says when it goes; strength is no run and says nothing.
      const far = await page({ day: addDays(today, 14) });
      expect(far).not.toContain('data-testid="send-to-watch"');
      expect(far).toContain("Ajunge acolo cu 14 zile înainte.");

      // Deleted over there, and sent again: once, never beside itself.
      maker.asked.length = 0;
      expect(await press()).toContain("training=watchSent");
      expect(maker.asked).toEqual(["takeBack Tâmpa", "send Tâmpa"]);
      expect(maker.calendar.size).toBe(1);
      expect(await there()).toHaveLength(1);

      // Silent: said so, and the job sends it by itself.
      maker.is.silent = true;
      expect(await press()).toBe(`/ro/zona-membri/antrenamente?training=watchLater&day=${day}#training-outcome`);
      maker.is.silent = false;
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toEqual([`${day} Tâmpa`]);
      expect(await readWatchLink(db, ana, now)).toMatchObject({ there: [`own:${id}`], sentAt: new Map((await there()).map((row) => [row.source, row.sentAt])), onTheWay: [] });
    });

    it("go at nobody else's press, nor with the box for workouts unticked, nor when the workout is none a watch takes", async () => {
      await approve(true);
      await linkOf(ana);
      const id = await own(ana, today, "Azi");
      const strength = await own(ana, today, "Forță", { kind: "strength" });
      await syncWatches(db, maker.adapter, now, JOB);
      maker.asked.length = 0;
      for (const source of [`own:${strength}`, `plan:${id}`, "", "own:"]) await expect(sendToWatch(db, maker.adapter, ana, source, now)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(sendToWatch(db, maker.adapter, dan, `own:${id}`, now)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await linkOf(dan, { person: "somebody-else" });
      state.cookie = dan;
      expect(await sentTo(sendToWatchAction(formOf({ source: `own:${id}` })))).toBe("/ro/zona-membri/antrenamente?training=gone#training-outcome");
      await db.delete(memberConnections);
      await linkOf(ana, { grants: { runs: true, workouts: false } });
      await expect(sendToWatch(db, maker.adapter, ana, `own:${id}`, now)).rejects.toMatchObject({ code: "NOT_FOUND" });
      state.cookie = ana;
      expect(await page()).not.toContain('data-testid="send-to-watch"');
      expect(maker.asked).toEqual([]);
    });

    it("of a day gone by are forgotten here and left alone there", async () => {
      const link = await linkOf(ana);
      await db.insert(memberWatchWorkouts).values({ connectionId: link.id, source: "own:1", day: addDays(today, -1), workoutRef: "w", scheduleRef: "s", fingerprint: "f" });
      expect(await syncWatches(db, maker.adapter, now, JOB)).toBe(1);
      expect(await there()).toEqual([]);
      expect(maker.asked).toEqual([]);
    });

    it("go once, however many ask at once", async () => {
      await linkOf(ana);
      for (let index = 0; index < 3; index += 1) await own(ana, addDays(today, index), `Tura ${index}`);
      maker.is.slow = true;
      await Promise.all([syncWatches(db, maker.adapter, now, { personId: ana, forMs: 60_000 }), syncWatches(db, maker.adapter, now, JOB)]);
      expect(maker.calendar.size).toBe(3);
      expect(await there()).toHaveLength(3);
      expect((await links())[0].renewingUntil).toBeNull();
    });

    it("stop at the maker's limit and go on with the next run; one it will not take holds back nobody", async () => {
      await linkOf(ana);
      for (let index = 0; index < 4; index += 1) await own(ana, addDays(today, index), `Tura ${index}`);
      Object.assign(maker.is, { takes: 2, refuses: "Tura 0" });
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toEqual([`${addDays(today, 1)} Tura 1`, `${addDays(today, 2)} Tura 2`]);
      maker.is.takes = 10;
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toHaveLength(3);
      maker.is.refuses = "";
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toHaveLength(4);
    });

    it("stop with the box unticked over there, which the page says, and start again with the box", async () => {
      await approve(true);
      await linkOf(ana);
      await own(ana, today, "Azi");
      maker.is.grants = { runs: true, workouts: false };
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toEqual([]);
      for (const where of [page, settings]) expect(await where()).toContain("La Garmin e scoasă bifa pentru antrenamente");
      maker.asked.length = 0;
      expect(await syncWatches(db, maker.adapter, now, JOB)).toBe(0);
      expect(maker.asked).toEqual([]);

      maker.is.grants = { runs: true, workouts: true };
      expect(await bring([{ person: maker.is.person, about: "grants", grants: maker.is.grants }])).toBe(200);
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toEqual([`${today} Azi`]);
    });
  });

  describe("which of them go is theirs to tick (§1188)", () => {
    const tick = (source: string, goes: boolean) => chooseForWatchAction(formOf({ source, ...(goes ? { goes: "on" } : {}) }));
    /** The ticks drawn for one of their runs: on its day, in the watch's card, or in both; null where there is none. */
    function ticks(drawn: string, source: string): boolean[] {
      const forms = drawn.match(/<form[^>]*data-testid="watch-tick"[\s\S]*?<\/form>/g) ?? [];
      return forms.filter((form) => form.includes(`value="${source}"`)).map((form) => / checked=""/.test(/<input[^>]*type="checkbox"[^>]*>/.exec(form)?.[0] ?? ""));
    }
    const race = async (over: Partial<typeof memberRaces.$inferInsert> = {}) => (await db.insert(memberRaces).values({ staffUserId: ana, name: "Crosul Exemplu", raceOn: addDays(today, 5), metres: 10_000, ...over }).returning())[0].id;

    it("unticked it is taken back and stays here, renamed and moved too; ticked again it goes", async () => {
      await approve(true);
      await linkOf(ana);
      const day = addDays(today, 1);
      const id = await own(ana, day, "Tâmpa");
      const source = `own:${id}`;
      const kept = `own:${await own(ana, today, "Azi")}`;
      await syncWatches(db, maker.adapter, now, JOB);
      expect(ticks(await page({ day }), source)).toEqual([true, true]);

      await tick(source, false);
      expect(maker.titles()).toEqual([`${today} Azi`]);
      expect(await readWatchLink(db, ana, now)).toMatchObject({ there: [kept], onTheWay: [], off: [source], leaving: [] });
      const read = await page({ day });
      expect(ticks(read, source)).toEqual([false, false]);
      expect(ticks(read, kept)).toEqual([true]);
      // Nothing of it is over there: no way to it, and nothing to send.
      expect(read).not.toMatch(/Vezi acolo|data-testid="send-to-watch"/);
      await expect(sendToWatch(db, maker.adapter, ana, source, now)).rejects.toMatchObject({ code: "NOT_FOUND" });

      await db.update(memberWorkouts).set({ title: "Tâmpa, tare", day: addDays(today, 3) }).where(eq(memberWorkouts.id, id));
      maker.asked.length = 0;
      expect(await syncWatches(db, maker.adapter, now, JOB)).toBe(0);
      expect(maker.asked).toEqual([]);
      // Unticked twice is unticked once.
      await tick(source, false);
      expect(maker.asked).toEqual([]);
      await tick(source, true);
      expect(maker.titles()).toEqual([`${today} Azi`, `${addDays(today, 3)} Tâmpa, tare`]);
      expect(await there()).toHaveLength(2);
      expect(await readWatchLink(db, ana, now)).toMatchObject({ onTheWay: [], off: [] });
    });

    it("the choice stands while the maker is silent: said so, done by the job; ticked back meanwhile, it stays over there once", async () => {
      await approve(true);
      await linkOf(ana);
      const day = addDays(today, 1);
      const source = `own:${await own(ana, day, "Tâmpa")}`;
      await syncWatches(db, maker.adapter, now, JOB);
      maker.is.silent = true;
      await tick(source, false);
      expect(await readWatchLink(db, ana, now)).toMatchObject({ there: [], off: [source], leaving: [source] });
      const read = await page({ day });
      expect(ticks(read, source)).toEqual([false, false]);
      expect(read).toContain("Garmin n-a răspuns acum. Dispare de acolo în cel mult o oră.");
      maker.is.silent = false;
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toEqual([]);
      expect(await page({ day })).not.toContain("Garmin n-a răspuns acum");

      await tick(source, true);
      maker.is.silent = true;
      await tick(source, false);
      await tick(source, true);
      maker.is.silent = false;
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toEqual([`${day} Tâmpa`]);
      expect(await there()).toHaveLength(1);
    });

    it("unticked while it is on its way, it is taken back as soon as it got there", async () => {
      await linkOf(ana);
      const source = `own:${await own(ana, today, "Tâmpa")}`;
      maker.is.slow = true;
      const going = syncWatches(db, maker.adapter, now, JOB);
      while (!maker.asked.includes("send Tâmpa")) await new Promise((resolve) => setTimeout(resolve, 1));
      await chooseForWatch(db, maker.adapter, ana, source, false, now);
      await going;
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toEqual([]);
      expect(await readWatchLink(db, ana, now)).toMatchObject({ there: [], onTheWay: [], off: [source], leaving: [] });
    });

    it("one further than the fortnight is chosen now and kept to when its days come, moved again too", async () => {
      await approve(true);
      await linkOf(ana);
      const day = addDays(today, 20);
      const id = await own(ana, day, "Departe");
      const source = `own:${id}`;
      const before = await page({ day });
      expect(ticks(before, source)).toEqual([true]);
      expect(before).toContain("Ajunge acolo cu 14 zile înainte.");
      await tick(source, false);
      const after = await page({ day });
      expect(ticks(after, source)).toEqual([false]);
      expect(after).not.toContain("Ajunge acolo");
      const inDays = (days: number) => new Date(now.getTime() + days * DAY);
      const later = inDays(10);
      await syncWatches(db, maker.adapter, later, JOB);
      expect(maker.titles()).toEqual([]);
      await chooseForWatch(db, maker.adapter, ana, source, true, later);
      expect(maker.titles()).toEqual([`${day} Departe`]);
      await chooseForWatch(db, maker.adapter, ana, source, false, later);
      // Moved out of sight, its first day gone by, and come into sight again.
      await db.update(memberWorkouts).set({ day: addDays(today, 50) }).where(eq(memberWorkouts.id, id));
      for (const days of [22, 40]) await syncWatches(db, maker.adapter, inDays(days), JOB);
      expect(maker.titles()).toEqual([]);
      expect(await there()).toHaveLength(1);
      await syncWatches(db, maker.adapter, inDays(400), JOB);
      expect(await there()).toEqual([]);
    });

    it("nobody else's press, and none for what does not go: nothing is written, and the page is only drawn again", async () => {
      await approve(true);
      await linkOf(ana);
      const id = await own(ana, today, "Azi");
      const wrong = [
        `own:${await own(ana, today, "Forță", { kind: "strength" })}`,
        `own:${await own(ana, today, "Făcută", { outcome: "done", metres: 5000 })}`,
        `own:${await own(ana, addDays(today, -1), "Ieri")}`,
        `own:${await own(dan, today, "A lui Dan")}`,
        `plan:${id}`,
        "own:",
        "",
      ];
      for (const source of wrong)
        for (const goes of [false, true]) await expect(chooseForWatch(db, maker.adapter, ana, source, goes, now), source).rejects.toMatchObject({ code: "NOT_FOUND" });
      await tick(wrong[0], false);
      await expect(chooseForWatch(db, maker.adapter, dan, `own:${id}`, false, now)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(chooseForWatch(db, null, ana, `own:${id}`, false, now)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await db.delete(memberConnections);
      await linkOf(ana, { grants: { runs: true, workouts: false } });
      await expect(chooseForWatch(db, maker.adapter, ana, `own:${id}`, false, now)).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(await page()).not.toContain('data-testid="watch-tick"');
      expect(await there()).toEqual([]);
      expect(maker.asked).toEqual([]);
    });

    it("the watch's card has each run of the fortnight with its tick, and says when none is ticked", async () => {
      await approve(true);
      await linkOf(ana);
      const first = `own:${await own(ana, today, "Azi")}`;
      const second = `race:${await race()}`;
      await own(ana, addDays(today, 14), "Prea departe");
      await own(ana, today, "Forță", { kind: "strength" });
      await syncWatches(db, maker.adapter, now, JOB);
      const fold = (drawn: string) => /<details[^>]*data-testid="watch-choose"[\s\S]*?<\/details>/.exec(drawn)?.[0] ?? "";
      const all = fold(await page());
      expect(all).toMatch(/Alege ce pleacă în Garmin Connect[\s\S]*: Azi<[\s\S]*: Crosul Exemplu</);
      expect(all.match(/type="checkbox"/g)).toHaveLength(2);
      await tick(first, false);
      await tick(second, false);
      const none = await page();
      expect([...ticks(fold(none), first), ...ticks(fold(none), second)]).toEqual([false, false]);
      expect(none).toContain("Nicio alergare din următoarele 14 zile nu e bifată să plece.");
      expect(none).not.toContain('data-testid="watch-calendar"');
      expect(maker.titles()).toEqual([]);
    });

    it("a race they wrote goes as well, led at the pace its goal comes to, until it is cancelled or deleted", async () => {
      await approve(true);
      await linkOf(ana);
      const day = addDays(today, 5);
      const id = await race({ goalSeconds: 3000 });
      await race({ name: "Fără obiectiv", raceOn: addDays(today, 6), metres: null });
      await race({ name: "Prea departe", raceOn: addDays(today, 14) });
      await race({ staffUserId: dan, name: "A lui Dan" });
      const [event] = await db.insert(events).values({ type: "RACE", startsAt: new Date(`${addDays(today, 7)}T08:00:00Z`), registrationMode: "NONE", editorialStatus: "PUBLISHED", publishedAt: now, locationName: "Sub Tâmpa", distanceMeters: 10_000 }).returning();
      await db.insert(eventTranslations).values([{ eventId: event.id, locale: "ro", slug: "crosul", title: "Crosul clubului", excerpt: "x" }, { eventId: event.id, locale: "en", slug: "the-cross", title: "The club's cross", excerpt: "x" }]);
      await race({ eventId: event.id, name: "Numele vechi", raceOn: addDays(today, 7) });

      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toEqual([`${day} Crosul Exemplu`, `${addDays(today, 6)} Fără obiectiv`, `${addDays(today, 7)} Crosul clubului`]);
      const sent = [...maker.calendar.values()].find((one) => typed(one) === "Crosul Exemplu");
      expect(sent).toMatchObject({ title: `${workoutSign(day)} Crosul Exemplu · 10 km`, metres: 10_000, seconds: null, steps: [{ type: "step", kind: "run", length: { by: "distance", metres: 10_000 }, pace: { from: 295, to: 305 }, note: null }] });
      expect(sent?.note).toMatch(new RegExp(`^Cursa ta din zona membrilor [\\s\\S]*/ro/zona-membri/antrenamente\\?day=${day}\nActualizat: [^\n]*$`));
      // On its day: what they want of it, its tick, and the way to it over there.
      const read = await page({ day });
      expect(read).toMatch(/data-testid="training-race"[\s\S]*data-testid="training-race-goal"[^>]*>Obiectiv: 50:00 · 5:00\/km<[\s\S]*Vezi acolo/);
      expect(ticks(read, `race:${id}`)).toEqual([true, true]);

      await db.update(staffUsers).set({ preferredLocale: "en" }).where(eq(staffUsers.id, ana));
      await db.update(events).set({ eventStatus: "CANCELLED" }).where(eq(events.id, event.id));
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.titles()).toEqual([`${day} Crosul Exemplu`, `${addDays(today, 6)} Fără obiectiv`]);
      expect([...maker.calendar.values()][0].note).toMatch(/^Your race from the [\s\S]*\/en\//);
      // Its time written, it is run: what the watch says of it stays, and nothing is left to choose.
      await db.update(memberRaces).set({ resultSeconds: 2950 }).where(eq(memberRaces.id, id));
      maker.asked.length = 0;
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.asked).toEqual([]);
      await expect(chooseForWatch(db, maker.adapter, ana, `race:${id}`, false, now)).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(ticks(await page({ day }), `race:${id}`)).toEqual([]);

      await sentTo(deleteRaceAction(formOf({ raceId: id })));
      await afterwards();
      expect(maker.titles()).toEqual([`${addDays(today, 6)} Fără obiectiv`]);
    });
  });

  describe("the runs that come from it", () => {
    it("stand on their day with the watch's name, are added up once, and are nobody else's", async () => {
      await approve(true);
      await linkOf(ana);
      expect(await bring(ran())).toBe(200);
      // Brought again, and renamed since: written over.
      expect(await bring(ran({ name: "Tâmpa, cu Dan" }))).toBe(200);
      expect(await runs()).toMatchObject([{ providerRef: "r-1", name: "Tâmpa, cu Dan", metres: 8240, day: today }]);
      expect(await page()).toMatch(/data-testid="watch-run"[\s\S]*Tâmpa, cu Dan[\s\S]*8,2 km · 45 min · 5:28\/km · Garmin Forerunner 255/);
      // When it came is said under it, there and on the workout it did (§1199).
      const came = async () => `Venit de la ceas: ${whenWords((await runs())[0].receivedAt, "ro")}<`;
      expect(await page()).toContain(await came());

      // Written by hand as well: one run told twice, on one card (§1177), and still added up once.
      await own(ana, today, "Scrisă de mine", { outcome: "done", metres: 8000, plannedMetres: null });
      const read = await page();
      expect(read).toMatch(/data-testid="training-workout"[\s\S]*Scrisă de mine[\s\S]*data-testid="workout-run"[\s\S]*8,2 km · 45 min · 5:28\/km · Garmin Forerunner 255/);
      expect(read).not.toContain('data-testid="watch-run"');
      expect(read).toContain(await came());
      expect(read).toMatch(/data-testid="my-record"[\s\S]*8,2 km[\s\S]*socotim suma mai mare[\s\S]*Insights derived in part from Garmin device-sourced data\./);
      expect(read).toMatch(/data-testid="my-week-total"[^>]*>8,2 km/);

      state.cookie = dan;
      const his = await page();
      expect(his).not.toMatch(/Tâmpa, cu Dan|Forerunner/);
      expect(await listWatchRuns(db, dan, monday)).toEqual([]);
      const [{ id }] = await runs();
      expect(await sentTo(removeWatchRunAction(formOf({ runId: id })))).toContain("training=gone");
      expect(await runs()).toHaveLength(1);

      state.cookie = ana;
      expect(await sentTo(removeWatchRunAction(formOf({ runId: id })))).toBe(`/ro/zona-membri/antrenamente?training=runRemoved&day=${today}#training-outcome`);
      expect(await runs()).toEqual([]);
      expect(await sentTo(removeWatchRunAction(formOf({ runId: "not-an-id" })))).toContain("training=gone");
    });

    it("tell by themselves how the day's workout went: theirs, or a plan's, which the coach is not told", async () => {
      await approve(true);
      await linkOf(ana);
      const mine = await own(ana, today, "Tâmpa, ușor");
      expect(await page()).not.toContain('data-testid="workout-run"');
      await bring(ran());
      const read = await page();
      expect(read).toMatch(/data-testid="workout-run"[\s\S]*8,2 km · 45 min/);
      // The watch has said how far and how long, so those are not asked; how it was and a comment are (§1189).
      expect(read).toMatch(/Scrie un comentariu[\s\S]*data-testid="log-measured"[^>]*>Distanța și timpul au venit de pe ceas\.[\s\S]*name="effort"[\s\S]*Comentariu \(opțional\)/);
      expect(read).not.toMatch(/name="(?:km|timeMinutes)"/);
      // Nothing is written for them: the run goes with the link, and the workout stands as it was.
      expect((await db.select().from(memberWorkouts))[0]).toMatchObject({ outcome: null, metres: null });
      expect(await sentTo(unlinkWatchAction(formOf()))).toBe(landed("watchUnlinked"));
      expect(await page()).not.toMatch(/data-testid="(?:workout|watch)-run"/);

      await db.delete(memberWorkouts).where(eq(memberWorkouts.id, mine));
      const { workoutId } = await planWith(today);
      await linkOf(ana);
      await bring(ran({ name: null }));
      const inPlan = await page();
      expect(inPlan).toMatch(/6 × 400 m[\s\S]*data-testid="workout-run"[\s\S]*8,2 km · 45 min/);
      expect(await db.select().from(trainingLogs).where(eq(trainingLogs.workoutId, workoutId))).toEqual([]);
      // The coach sees only what is written, so the kilometres stay a box there, and the page says why (§1189).
      expect(inPlan).toMatch(/data-testid="log-measured"[^>]*>Distanța și timpul de pe ceas le vezi doar tu\. Scrie kilometrii dacă vrei să-i vadă și Coach Exemplu\.[\s\S]*name="km"/);
    });

    it("lead to their own page at the maker's, and a coming day says they will come by themselves (§1189)", async () => {
      await approve(true);
      const link = await linkOf(ana);
      const wayOf = (read: string) => read.match(/<a[^>]*data-testid="activity-there"[^>]*>/g) ?? [];
      await bring(ran({ ref: "17000000001" }));
      const alone = await page();
      expect(wayOf(alone)).toHaveLength(1);
      expect(wayOf(alone)[0]).toContain('href="https://connect.garmin.com/app/activity/17000000001"');
      expect(alone).toMatch(/Vezi în Garmin Connect<span[^>]*>: Tură de probă</);
      // The same way from the workout it did; a run its maker names otherwise has none, and is said all the same.
      await own(ana, today, "Ușor");
      expect(wayOf(await page())).toHaveLength(1);
      await db.update(memberWatchRuns).set({ providerRef: "a-run/../elsewhere" });
      const unnamed = await page();
      expect(unnamed).toContain('data-testid="workout-run"');
      expect(wayOf(unnamed)).toEqual([]);

      const tomorrow = addDays(today, 1);
      await own(ana, tomorrow, "Lungă");
      const coming = async (over: object = {}) => (await page({ day: tomorrow, ...over })).match(/data-testid="(?:fills-itself|training-log)"/g);
      expect(await coming()).toEqual(['data-testid="fills-itself"']);
      // Not on each of a week's cards, and not when their runs were left unticked there.
      expect((await page({ day: tomorrow, view: "week" })).match(/data-testid="fills-itself"/g)).toBeNull();
      await db.update(memberConnections).set({ sealedKeys: sealKeys({ access: "a", refresh: "r", expiresAt: seconds(now.getTime() + 3_600_000), grants: { runs: false, workouts: true } }) }).where(eq(memberConnections.id, link.id));
      expect(await coming()).toBeNull();
    });

    it("keep the workout they were sent for when their person renames them over there (§1189)", async () => {
      await approve(true);
      await linkOf(ana);
      await own(ana, today, "Tempo");
      await own(ana, today, "Ușor");
      const sent = `${workoutSign(today)} Tempo · 8 km`;
      await bring(ran({ name: sent }));
      await bring(ran({ name: "Seara, pe lângă râu", metres: 8300 }));
      expect(await runs()).toMatchObject([{ name: sent, metres: 8300 }]);
      expect(await page()).toMatch(/Tempo<\/h4>[\s\S]*data-testid="workout-run"[\s\S]*8,3 km[\s\S]*Ușor<\/h4>/);
      // One that never had the sign is called what they call it now, and one signed for another day by the new one.
      await bring(ran({ ref: "r-2", name: "Ieri" }));
      await bring(ran({ ref: "r-2", name: "Azi" }));
      const again = `${workoutSign(addDays(today, -1))} Lungă`;
      await bring(ran({ name: again }));
      expect((await runs()).map(({ name }) => name).toSorted()).toEqual(["Azi", again].toSorted());
    });

    it("take a comment where there was no workout: it becomes one of theirs, done that day, the run standing for it (§1189)", async () => {
      await approve(true);
      await linkOf(ana);
      await bring(ran());
      const [{ id }] = await runs();
      const alone = await page();
      const card = alone.split('data-testid="watch-run"')[1].split('data-testid="my-')[0];
      expect(card).toMatch(/Scrie un comentariu[\s\S]*name="effort"[\s\S]*Comentariu \(opțional\)/);
      // It was run, so nobody is asked whether it was; and nothing it measured is asked.
      expect(card).toMatch(/type="hidden" name="outcome" value="done"/);
      expect(card).not.toMatch(/type="radio"|name="(?:km|timeMinutes)"/);
      const said = { workoutId: id, mine: today, outcome: "done", effort: "2", note: "Cu Dan, pe lângă râu." };

      state.cookie = dan;
      expect(await sentTo(logWatchRunAction(formOf(said)))).toContain("training=gone");
      state.cookie = ana;
      expect(await sentTo(logWatchRunAction(formOf({ ...said, workoutId: "not-an-id" })))).toContain("training=gone");
      expect(await db.select().from(memberWorkouts)).toEqual([]);

      const landed = await sentTo(logWatchRunAction(formOf(said)));
      const [workout] = await db.select().from(memberWorkouts);
      expect(landed).toBe(`/ro/zona-membri/antrenamente?training=logged&day=${today}#workout-${workout.id}`);
      // What the watch measured stays the watch's: it goes with the link, the words stay.
      expect(workout).toMatchObject({ staffUserId: ana, day: today, kind: "easy", title: "Tură de probă", outcome: "done", effort: 2, metres: null, seconds: null, note: "Cu Dan, pe lângă râu." });
      const read = await page();
      expect(read).not.toContain('data-testid="watch-run"');
      expect(read).toMatch(/Tură de probă<\/h4>[\s\S]*data-testid="workout-run"[\s\S]*8,2 km · 45 min[\s\S]*Cu Dan, pe lângă râu\./);
      expect(read).toMatch(/data-testid="my-week-total"[^>]*>8,2 km/);
    });

    it("find their workout by its sign, a day late too, and the card says the day they were run (§1178)", async () => {
      await approve(true);
      await linkOf(ana);
      const yesterday = addDays(today, -1);
      await own(ana, yesterday, "Tempo");
      await own(ana, today, "Ușor");
      await bring(ran({ name: `Brașov - ${workoutSign(yesterday)} Tempo · 8 km` }));
      const read = await page({ day: yesterday });
      expect(read).toMatch(/data-testid="my-day"[\s\S]*Tempo[\s\S]*data-testid="workout-run"[\s\S]*8,2 km · 45 min/);
      const at = new Intl.DateTimeFormat("ro", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${today}T00:00:00Z`));
      expect(read.split('data-testid="workout-run"')[1]).toContain(at);
      // Today's own is not taken for run by it.
      expect(await page()).not.toMatch(/data-testid="(?:workout|watch)-run"/);
    });

    it("find it past the edge of the month shown too: run the day after its last row, or on its first day for the day before (§1187)", async () => {
      await approve(true);
      await linkOf(ana);
      const [year, month] = addDays(`${today.slice(0, 7)}-01`, -40).split("-").map(Number);
      const rows = monthGrid({ year, month }).flat();
      const [first, last] = [rows[0].key, rows[rows.length - 1].key];
      const inMonth = rows.filter((row) => row.inMonth).map(({ key }) => key);
      await own(ana, last, "Tempo");
      await bring(ran({ ref: "after-the-last", day: addDays(last, 1), name: `${workoutSign(last)} Tempo` }));
      expect(await page({ day: inMonth[inMonth.length - 1], view: "week" })).toMatch(/Tempo[\s\S]*data-testid="workout-run"[\s\S]*8,2 km · 45 min/);

      await own(ana, addDays(first, -1), "Lungă");
      await own(ana, first, "Ușor");
      await bring(ran({ ref: "on-the-first", day: first, name: `${workoutSign(addDays(first, -1))} Lungă` }));
      // The first day's own is not taken for run by it, as on any other day.
      const read = await page({ day: inMonth[0], view: "week" });
      expect(read).toContain("Ușor");
      expect(read).not.toMatch(/data-testid="(?:workout|watch)-run"/);
    });

    it("are taken at the secret address alone, from the maker alone, and answered «yes» only once they are written", async () => {
      await linkOf(ana);
      const door = watchDoor() as string;
      expect(door).toMatch(/^[\w-]{43}$/);
      expect(await bring(ran(), { door: "callback" })).toBe(404);
      expect(await bring(ran(), { door: door.replace(/^./, (first) => (first === "A" ? "B" : "A")) })).toBe(404);
      expect(await bring(ran(), { from: "somebody" })).toBe(401);
      expect(await bring("{")).toBe(400);
      expect(await runs()).toEqual([]);
      // Of somebody who unlinked, or was never here: read, and nobody's.
      expect(await bring(ran({}, "a-stranger"))).toBe(200);
      expect(await runs()).toEqual([]);

      state.db = { select: () => { throw new Error("Connection terminated unexpectedly"); } };
      expect(await bring(ran())).toBe(503);
      state.db = db;
      state.maker = null;
      expect(await bring(ran())).toBe(503);
      state.pair = false;
      expect(await bring(ran(), { door })).toBe(404);
    });

    it("reach both accounts of one person, and unlinking one leaves the other's alone", async () => {
      await approve(true);
      await linkOf(ana);
      await linkOf(coach);
      await bring(ran());
      expect(await runs()).toHaveLength(2);
      expect(await sentTo(unlinkWatchAction(formOf()))).toBe(landed("watchUnlinked"));
      expect(await runs()).toHaveLength(1);
      // Ended over there it would have ended for both.
      expect(maker.asked).toEqual([]);
      state.cookie = coach;
      await sentTo(unlinkWatchAction(formOf()));
      expect(maker.asked).toEqual([`revoke access-of-${coach}`]);
    });
  });

  describe("how it ends", () => {
    it("ended at the maker's, everything of it goes; an end told late does not take the link made since", async () => {
      await linkOf(ana, { daysAgo: 2 });
      await bring(ran());
      const end: WatchNews[] = [{ person: maker.is.person, about: "end" }];
      // An old link is not asked about: whoever took their word back is not kept because of an answer out of date.
      expect(await bring(end)).toBe(200);
      expect([await links(), await runs()]).toEqual([[], []]);
      expect(maker.asked).toEqual([]);

      await linkOf(ana, { daysAgo: 0 });
      expect(await bring(end)).toBe(200);
      expect(await links()).toHaveLength(1);
      maker.is.silent = true;
      expect(await bring(end)).toBe(503);
      expect(await links()).toHaveLength(1);
      Object.assign(maker.is, { silent: false, grants: { runs: false, workouts: false } });
      expect(await bring(end)).toBe(200);
      expect(await links()).toEqual([]);

      await linkOf(ana, { daysAgo: 0 });
      maker.is.ended = true;
      expect(await bring(end)).toBe(200);
      expect(await links()).toEqual([]);
    });

    it("keys the maker refuses are thrown away, the runs stay, and the card asks for the link again", async () => {
      await approve(true);
      await linkOf(ana, { hoursLeft: 0 });
      await own(ana, today, "Azi");
      await bring(ran());
      maker.is.silent = true;
      expect(await syncWatches(db, maker.adapter, now, JOB)).toBe(0);
      expect(openKeys((await links())[0].sealedKeys)).not.toBeNull();

      Object.assign(maker.is, { silent: false, ended: true });
      expect(await syncWatches(db, maker.adapter, now, JOB)).toBe(1);
      expect(await readWatchLink(db, ana, now)).toEqual({ state: "lapsed" });
      const read = await page();
      expect(read).toMatch(/data-testid="watch-lapsed"[\s\S]*Leagă contul Garmin/);
      expect(await settings()).toMatch(/data-testid="watch-lapsed"[\s\S]*Leagă contul Garmin[\s\S]*data-testid="watch-unlink"/);
      expect(read).toMatch(/data-testid="workout-run"[\s\S]*8,2 km · 45 min/);
      // Nothing to try with, so nobody is asked again; an end told now takes the rest.
      maker.asked.length = 0;
      expect(await syncWatches(db, maker.adapter, now, JOB)).toBe(0);
      expect(maker.asked).toEqual([]);
      await receiveWatchNews(db, maker.adapter, [{ person: maker.is.person, about: "end" }], now);
      expect([await links(), await runs()]).toEqual([[], []]);
    });

    it("the keys are changed near their end and once a week, and what the person allows outlives the change", async () => {
      const old = new Date(now.getTime() - (KEYS_CHANGED_EVERY_DAYS + 1) * DAY);
      await linkOf(ana, { checkedAt: old, grants: { runs: true, workouts: false } });
      await linkOf(dan, { person: "another" });
      expect(await syncWatches(db, maker.adapter, now, JOB)).toBe(1);
      expect(maker.asked).toEqual(["renew refresh-0"]);
      const mine = (await links()).find((link) => link.staffUserId === ana);
      expect(openKeys(mine?.sealedKeys ?? "")).toMatchObject({ access: "access-1", refresh: "refresh-1", grants: { runs: true, workouts: false } });
      expect(mine?.checkedAt.getTime()).toBe(now.getTime());
      expect(await syncWatches(db, maker.adapter, now, JOB)).toBe(0);

      // A workout to send with a key about to die: a new key first.
      await db.delete(memberConnections);
      await linkOf(ana, { hoursLeft: 0 });
      await own(ana, today, "Azi");
      maker.asked.length = 0;
      await syncWatches(db, maker.adapter, now, JOB);
      expect(maker.asked).toEqual(["renew refresh-0", "send Azi"]);
    });

    it("a maker that is away when they unlink: ours is gone, and the page says where to end the other half", async () => {
      await linkOf(ana);
      maker.is.silent = true;
      expect(await sentTo(unlinkWatchAction(formOf()))).toBe(landed("watchUnlinkedHere"));
      expect(await links()).toEqual([]);
      expect(await sentTo(unlinkWatchAction(formOf()))).toBe(landed("watchUnlinked"));
    });

    it("goes with the account, runs and all", async () => {
      await linkOf(ana);
      await own(ana, today, "Azi");
      await syncWatches(db, maker.adapter, now, JOB);
      await bring(ran());
      await db.delete(staffUsers).where(eq(staffUsers.id, ana));
      expect([await links(), await runs(), await there()]).toEqual([[], [], []]);
    });
  });

  it("reads in English on the English page", async () => {
    await approve(true);
    state.language = "en";
    expect(await page()).toMatch(/Your Garmin watch[\s\S]*Link my Garmin account/);
    expect(await settings()).toMatch(/Your Garmin watch[\s\S]*I agree to the conditions[\s\S]*Link my Garmin account/);
    await linkOf(ana);
    expect(await settings()).toMatch(/data-testid="watch-linked"[\s\S]*Your runs come from the watch by themselves\./);
    await bring(ran({ name: null, device: null }));
    const read = await page();
    expect(read).toMatch(/data-testid="watch-run"[\s\S]*>Run<[\s\S]*8\.2 km · 45 min · 5:28\/km · Garmin</);
    expect(read).toContain("we count the larger sum");
    expect(read).not.toMatch(/Ceasul|Dezleagă|socotim/);
  });
});
