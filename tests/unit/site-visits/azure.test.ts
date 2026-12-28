import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { envelopeOf, insightsOf, placeEnvelopeOf, sendPlace, sendView } from "@/modules/site-visits/application-insights";
import { type AnswerTable, dayFrom, VISIT_PERIOD_DAYS, VISIT_ROWS, type VisitDays, visitPeriod, visitsQuery, visitsReport } from "@/modules/site-visits/domain/report";
import { readsVisitsByItself, readVisits, readVisitsKept } from "@/modules/site-visits/reader";

/**
 * §1126 — the club's Application Insights: the one message a counted page sends, and the visits read back from it. No request leaves
 * these tests; the shapes were checked against the real resource on 2026-12-22 (`docs/AZURE.md`, Part 7).
 */
const KEY = "11111111-2222-3333-4444-555555555555";
const APP = "66666666-7777-8888-9999-000000000000";
const CONNECTION = `InstrumentationKey=${KEY};IngestionEndpoint=https://region-1.in.example.test/;LiveEndpoint=https://region.live.example.test/;ApplicationId=${APP}`;
const context = { at: new Date("2026-12-22T15:00:00Z"), baseUrl: "https://club.example.org", role: "site-qa" };
const insights = insightsOf(CONNECTION)!;
const NUMBER = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

afterEach(() => vi.restoreAllMocks());

describe("§1126 the resource's connection string", () => {
  it("says where a page view goes and which resource it is", () => {
    expect(insights).toEqual({ key: KEY, track: "https://region-1.in.example.test/v2/track", appId: APP });
    expect(insightsOf(`ApplicationId=${APP}; IngestionEndpoint=https://region-1.in.example.test ;InstrumentationKey=${KEY}`)).toEqual(insights);
    expect(insightsOf(`InstrumentationKey=${KEY};IngestionEndpoint=https://region-1.in.example.test/`)?.appId).toBeNull();
  });

  it("is nothing when it is missing or is not one, so a typo turns the counting off and never the site", () => {
    for (const value of [undefined, "", "abc", `InstrumentationKey=${KEY}`, "InstrumentationKey=x;IngestionEndpoint=https://region-1.in.example.test/", `InstrumentationKey=${KEY};IngestionEndpoint=http://region-1.in.example.test/`, `InstrumentationKey=${KEY};IngestionEndpoint=nowhere`]) {
      expect(insightsOf(value), String(value)).toBeNull();
    }
  });
});

describe("§1126 one page view, sent", () => {
  it("carries the page, where the visit came from and nothing that says who opened it", () => {
    const envelope = envelopeOf({ page: "/ro/evenimente", start: { source: "site", site: "alergotura.ro" } }, insights, context);
    expect(envelope).toEqual({
      name: "Microsoft.ApplicationInsights.PageView",
      time: "2026-12-22T15:00:00.000Z",
      iKey: KEY,
      // Told outright: left out, Azure would write down where the sender is. The number is the message's own (below).
      tags: { "ai.cloud.role": "site-qa", "ai.location.ip": "0.0.0.0", "ai.session.id": expect.stringMatching(NUMBER) },
      data: {
        baseType: "PageViewData",
        baseData: {
          ver: 2,
          name: "/ro/evenimente",
          url: "https://club.example.org/ro/evenimente",
          properties: { page: "/ro/evenimente", source: "site", site: "alergotura.ro" },
        },
      },
    });
    expect(JSON.stringify(envelope)).not.toMatch(/user|device|operation/i);
  });

  it("§1133 numbers each visit for Azure's own «Sessions», no two alike, and no page opened inside one", () => {
    const begun = Array.from({ length: 200 }, () => envelopeOf({ page: "/ro", start: { source: "direct" } }, insights, context).tags["ai.session.id"]);
    expect(new Set(begun).size).toBe(200);
    for (const number of begun) expect(number).toMatch(NUMBER);
    expect(JSON.stringify(envelopeOf({ page: "/ro" }, insights, context))).not.toMatch(/user|session|device|operation/i);
    // «Vizitatori» goes on counting a visit by where it came from: its figures do not know of the number.
    expect(visitsQuery(28)).not.toMatch(/session/i);
  });

  it("has no source on a page that goes on with a visit: a visit is a page view with one", () => {
    expect(envelopeOf({ page: "/ro" }, insights, context).data.baseData.properties).toEqual({ page: "/ro" });
    expect(envelopeOf({ page: "/ro", start: { source: "direct" } }, insights, context).data.baseData.properties).toEqual({ page: "/ro", source: "direct" });
  });

  it("goes to the resource's own address, and a refusal is one line in the log however often it comes", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const took = vi.fn<typeof fetch>(async () => Response.json({ itemsReceived: 1, itemsAccepted: 1, errors: [] }));
    await sendView({ page: "/ro" }, insights, context, took);
    expect(took).toHaveBeenCalledTimes(1);
    expect(took.mock.calls[0][0]).toBe(insights.track);
    expect(JSON.parse(String(took.mock.calls[0][1]?.body))).toEqual([envelopeOf({ page: "/ro" }, insights, context)]);
    expect(warn).not.toHaveBeenCalled();

    const full = (async () => new Response("", { status: 439 })) as typeof fetch;
    await sendView({ page: "/ro" }, insights, context, full);
    await sendView({ page: "/ro" }, insights, context, full);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("439");
    expect(String(warn.mock.calls[0][0])).not.toContain(KEY);

    await expect(sendView({ page: "/ro" }, insights, context, (async () => { throw new TypeError("network"); }) as typeof fetch)).resolves.toBeUndefined();
  });
});

describe("§1138 the question of a visit's town, sent", () => {
  const ADDRESS = "203.0.113.7";

  it("carries the reader's address and nothing it could be read beside: no page, no source, no number, and the hour alone", () => {
    const envelope = placeEnvelopeOf(ADDRESS, insights, { at: new Date("2026-12-25T15:47:31.123Z"), role: "site-qa" });
    expect(envelope).toEqual({
      name: "Microsoft.ApplicationInsights.Event",
      time: "2026-12-25T15:00:00.000Z",
      iKey: KEY,
      tags: { "ai.cloud.role": "site-qa", "ai.location.ip": ADDRESS },
      data: { baseType: "EventData", baseData: { ver: 2, name: "visit-place" } },
    });
    // …and the message that does say the page still has no address in it.
    expect(envelopeOf({ page: "/ro", start: { source: "direct" }, place: true }, insights, context)).toEqual({
      ...envelopeOf({ page: "/ro", start: { source: "direct" } }, insights, context),
      tags: { "ai.cloud.role": "site-qa", "ai.location.ip": "0.0.0.0", "ai.session.id": expect.stringMatching(NUMBER) },
    });
  });

  it("goes in a request of its own, and a refusal never writes the address in the log", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const took = vi.fn<typeof fetch>(async () => Response.json({ itemsReceived: 1, itemsAccepted: 1, errors: [] }));
    await sendPlace(ADDRESS, insights, context, took);
    expect(took).toHaveBeenCalledTimes(1);
    expect(took.mock.calls[0][0]).toBe(insights.track);
    expect(JSON.parse(String(took.mock.calls[0][1]?.body))).toEqual([placeEnvelopeOf(ADDRESS, insights, context)]);
    await expect(sendPlace(ADDRESS, insights, context, (async () => new Response(`no: ${ADDRESS}`, { status: 418 })) as typeof fetch)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain("418");
    expect(String(warn.mock.calls[0][0])).not.toContain(ADDRESS);
  });

  it("leans on Azure writing zeros over every address it was given, which is on for as long as this line says so", () => {
    const bicep = readFileSync(path.resolve(__dirname, "../../../infra/visits.bicep"), "utf8");
    expect(bicep).toMatch(/^\s*DisableIpMasking: false\b/m);
  });
});

const COLUMNS = ["part", "name", "more", "opened", "begun", "begunBefore", "country"].map((name) => ({ name }));
const table = (rows: unknown[][]): AnswerTable => ({ columns: COLUMNS, rows });

describe("§1126 the question and its answer", () => {
  it("asks for whole days of the club's time, today among them, and as many before up to the same hour", () => {
    const week = visitsQuery(7);
    expect(week).toContain('datetime_utc_to_local(now(), "Europe/Bucharest")');
    expect(week).toContain("let periodEnd = clubToday + 1d;");
    expect(week).toContain("let periodStart = periodEnd - 7d;");
    expect(week).toContain("let beforeStart = periodStart - 7d;");
    expect(week).toContain("let beforeEnd = min_of(clubNow, periodEnd) - 7d;");
    expect(visitsQuery(1)).toContain("let periodStart = periodEnd - 1d;");
    // The last half hour is the world's: the club's clock has one hour twice in autumn and one missing in spring.
    expect(week).toContain("where timestamp > now() - 30m");
    // Anybody may post a page's address: every list stops where it is made.
    expect(week.match(new RegExp(`take ${VISIT_ROWS}\\b`, "g"))).toHaveLength(5);
  });

  it("§1152 asks for yesterday from midnight to midnight, and every figure of the period stops there", () => {
    const yesterday = visitsQuery("yesterday");
    expect(yesterday).toContain("let periodEnd = clubToday + 0d;");
    expect(yesterday).toContain("let periodStart = periodEnd - 1d;");
    // Beyond that midnight it is the same question as today's.
    expect(yesterday.replace("clubToday + 0d", "clubToday + 1d")).toBe(visitsQuery(1));
    // The period, its sources, its pages, its towns and its counties: none is asked for without its end.
    expect(yesterday.match(/where[^\n]*at >= periodStart\b/g)).toHaveLength(5);
    expect(yesterday.match(/at >= periodStart and at < periodEnd/g)).toHaveLength(5);
  });

  it("§1138 asks for the towns on their own, by the message's name, and never for an address or beside a page", () => {
    const week = visitsQuery(7);
    const placed = week.slice(week.indexOf("let placed ="), week.indexOf("let placedAsked"));
    expect(placed).toContain('customEvents\n  | where name == "visit-place" and isnotempty(client_CountryOrRegion)');
    expect(placed).toMatch(/town = client_City, county = client_StateOrProvince, country = client_CountryOrRegion/);
    expect(week).not.toMatch(/client_IP/i);
    expect(week).not.toMatch(/\bjoin\b/);
    expect(week.slice(0, week.indexOf("let placed ="))).not.toMatch(/client_/);
    expect(week).toContain('placed | where at >= periodStart and at < periodEnd and country == "Romania" and isnotempty(county) | summarize begun = sum(begun) by name = county');
  });

  it("reads the figures whatever order the rows come in, most first", () => {
    const report = visitsReport(
      table([
        ["page", "/ro", "", 3, 2, null],
        ["page", "/ro/evenimente", "", 9, 1, null],
        ["source", "facebook", "", null, 2, 6],
        ["source", "site", "alergotura.ro", null, 5, 0],
        ["source", "something-else", "", null, 50, 0],
        ["day", "2026-12-21", "", 7, 3, null],
        ["day", "2026-12-20", "", 4, 2, null],
        ["now", "", "", 2, 1, null],
        ["today", "", "", 5, 2, null],
        ["yesterday", "", "", 7, 3, null],
        ["period", "", "", 16, 7, null],
        ["before", "", "", 10, 6, null],
        ["clock", "2026-12-22", "2026-11-01", null, null, null],
      ]),
      7,
    );
    expect(report).toEqual({
      since: "2026-11-01",
      readOn: "2026-12-22",
      from: "2026-12-16",
      to: "2026-12-22",
      beforeFrom: "2026-12-09",
      now: { views: 2, visits: 1 },
      today: { views: 5, visits: 2 },
      yesterday: { views: 7, visits: 3 },
      period: { views: 16, visits: 7 },
      before: { views: 10, visits: 6 },
      days: [
        { key: "2026-12-20", views: 4, visits: 2 },
        { key: "2026-12-21", views: 7, visits: 3 },
      ],
      sources: [
        { source: "site", site: "alergotura.ro", visits: 5, before: 0 },
        { source: "facebook", site: "", visits: 2, before: 6 },
      ],
      pages: [
        { page: "/ro/evenimente", views: 9, visits: 1 },
        { page: "/ro", views: 3, visits: 2 },
      ],
      places: null,
    });
  });

  it("§1138 reads the towns and the countries most first, each with the days before, from the first day one was looked up", () => {
    const rows = (since: string) => [
      ["clock", "2026-12-22", "2026-11-01", null, null, null, ""],
      ["placed", since, "", null, null, null, ""],
      ["town", "Brasov", "Brasov", null, 9, 12, "Romania"],
      ["town", "", "Bayern", null, 1, 0, "Germany"],
      ["town", "Codlea", "Brasov", null, 9, 2, "Romania"],
      ["town", "Bucuresti", "Bucuresti", null, 14, 3, "Romania"],
      ["country", "", "", null, 1, 0, "Germany"],
      ["country", "", "", null, 32, 17, "Romania"],
      ["county", "Bucuresti", "", null, 14, null, ""],
      ["county", "Brasov", "", null, 18, null, ""],
    ];
    const places = visitsReport(table(rows("2026-12-01")), 7)?.places;
    expect(places).toEqual({
      since: "2026-12-01",
      compared: true,
      countries: [
        { country: "Romania", visits: 32, before: 17 },
        { country: "Germany", visits: 1, before: 0 },
      ],
      // Of the country that has a map, counted by Azure and not here: the towns' list may stop before its end (§1155).
      counties: [
        { county: "Brasov", visits: 18 },
        { county: "Bucuresti", visits: 14 },
      ],
      towns: [
        { town: "Bucuresti", county: "Bucuresti", country: "Romania", visits: 14, before: 3 },
        { town: "Brasov", county: "Brasov", country: "Romania", visits: 9, before: 12 },
        { town: "Codlea", county: "Brasov", country: "Romania", visits: 9, before: 2 },
        { town: "", county: "Bayern", country: "Germany", visits: 1, before: 0 },
      ],
    });
    // The towns began later than the counting: the days before are compared only once every one of them had its towns looked up.
    expect(visitsReport(table(rows("2026-12-08")), 7)?.places?.compared).toBe(true);
    expect(visitsReport(table(rows("2026-12-09")), 7)?.places?.compared).toBe(false);
    // Today is compared up to the same minute, and a town's message says only its hour: yesterday's would hold visits today has not had yet.
    expect(visitsReport(table(rows("2026-12-01")), 1)?.places?.compared).toBe(false);
    // Yesterday is over: the whole of it against the whole of the day before.
    expect(visitsReport(table(rows("2026-12-19")), "yesterday")?.places?.compared).toBe(true);
    expect(visitsReport(table(rows("2026-12-20")), "yesterday")?.places?.compared).toBe(false);
    // Nobody's town was ever looked up.
    expect(visitsReport(table([["clock", "2026-12-22", "2026-11-01", null, null, null, ""], ["placed", "", "", null, null, null, ""]]), 7)?.places).toBeNull();
  });

  it("compares with the days before only once all of them were counted", () => {
    const asked = (since: string, days: VisitDays) => visitsReport(table([["clock", "2026-12-22", since, null, null, null], ["before", "", "", 4, 2, null]]), days)?.before;
    expect(asked("2026-12-08", 7)).toEqual({ views: 4, visits: 2 });
    // The counting began on the first of those days, at some hour of it.
    expect(asked("2026-12-09", 7)).toBeNull();
    expect(asked("2026-12-20", 1)).toEqual({ views: 4, visits: 2 });
    expect(asked("2026-12-21", 1)).toBeNull();
    expect(asked("2026-12-19", "yesterday")).toEqual({ views: 4, visits: 2 });
    expect(asked("2026-12-20", "yesterday")).toBeNull();
    // Azure keeps ninety days: the ninety before them are never whole.
    expect(asked("2026-09-24", VISIT_PERIOD_DAYS["90d"])).toBeNull();
    expect(asked("", 7)).toBeNull();
  });

  it("§1152 dates yesterday as one day, the day before the reading, and what it is compared with as the one before that", () => {
    const report = (days: VisitDays) => visitsReport(table([["clock", "2027-01-01", "2026-11-01", null, null, null]]), days);
    expect(report("yesterday")).toMatchObject({ readOn: "2027-01-01", from: "2026-12-31", to: "2026-12-31", beforeFrom: "2026-12-30" });
    expect(report(1)).toMatchObject({ readOn: "2027-01-01", from: "2027-01-01", to: "2027-01-01", beforeFrom: "2026-12-31" });
  });

  it("is no report without the answer's own clock", () => {
    expect(visitsReport(table([]), 7)).toBeNull();
    expect(visitsReport({ columns: [], rows: [[1]] }, 7)).toBeNull();
  });

  it("opens on seven days whatever the address says", () => {
    expect(visitPeriod(undefined)).toBe("7d");
    expect(visitPeriod("28d")).toBe("28d");
    expect(visitPeriod("yesterday")).toBe("yesterday");
    expect(visitPeriod("1000d")).toBe("7d");
    expect(visitPeriod(["28d", "90d"])).toBe("7d");
    expect(dayFrom("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("§1126 reading the visits with no password", () => {
  const env = { APPLICATIONINSIGHTS_CONNECTION_STRING: CONNECTION, AZURE_TENANT_ID: "aaaaaaaa-0000-0000-0000-000000000000", AZURE_VISITS_READER_CLIENT_ID: "bbbbbbbb-0000-0000-0000-000000000000" };
  const answers = (...given: Response[]) => {
    const asked: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string | URL | Request, init?: RequestInit) => {
      asked.push({ url: String(url), init: init ?? {} });
      return given.shift() ?? new Response("", { status: 500 });
    }) as typeof fetch;
    return { asked, fake };
  };
  const signedIn = () => Response.json({ access_token: "azure-token", expires_in: 3600 });

  it("trades the host's own statement for a token that reads, then asks one question", async () => {
    const { asked, fake } = answers(signedIn(), Response.json({ tables: [table([["clock", "2026-12-22", "", null, null, null]])] }));
    const answer = await readVisits(env, 28, "host-statement", fake);
    expect(answer).toMatchObject({ ok: true, value: { since: null, from: "2026-11-25", to: "2026-12-22" } });
    expect(asked).toHaveLength(2);
    expect(asked[0].url).toBe(`https://login.microsoftonline.com/${env.AZURE_TENANT_ID}/oauth2/v2.0/token`);
    expect(Object.fromEntries(asked[0].init.body as URLSearchParams)).toEqual({
      client_id: env.AZURE_VISITS_READER_CLIENT_ID,
      client_assertion: "host-statement",
      client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
      grant_type: "client_credentials",
      scope: "https://api.applicationinsights.io/.default",
    });
    expect(asked[1].url).toBe(`https://api.applicationinsights.io/v1/apps/${APP}/query`);
    expect(asked[1].init.headers).toMatchObject({ authorization: "Bearer azure-token" });
    expect(JSON.parse(String(asked[1].init.body))).toEqual({ query: visitsQuery(28) });
  });

  it("asks nobody without its three settings or without the host's statement", async () => {
    const { asked, fake } = answers();
    for (const missing of ["APPLICATIONINSIGHTS_CONNECTION_STRING", "AZURE_TENANT_ID", "AZURE_VISITS_READER_CLIENT_ID"] as const) {
      expect(await readVisits({ ...env, [missing]: undefined }, 7, "host-statement", fake), missing).toEqual({ ok: false, reason: "unconfigured" });
    }
    expect(await readVisits(env, 7, null, fake)).toEqual({ ok: false, reason: "no-identity" });
    expect(asked).toHaveLength(0);
  });

  it("on Azure App Service asks with the identity the site carries, and only there (§1127)", async () => {
    vi.stubEnv("IDENTITY_ENDPOINT", "http://169.254.129.5:8081/msi/token");
    vi.stubEnv("IDENTITY_HEADER", "the-hosts-key");
    try {
      const { asked, fake } = answers(signedIn(), Response.json({ tables: [table([["clock", "2026-12-22", "", null, null, null]])] }));
      expect(await readVisits(env, 7, null, fake)).toMatchObject({ ok: true });
      const { origin, pathname, searchParams } = new URL(asked[0].url);
      expect(origin + pathname).toBe("http://169.254.129.5:8081/msi/token");
      expect(Object.fromEntries(searchParams)).toEqual({ resource: "https://api.applicationinsights.io", "api-version": "2019-08-01", client_id: env.AZURE_VISITS_READER_CLIENT_ID });
      expect(asked[0].init.headers).toEqual({ "x-identity-header": "the-hosts-key" });
      expect(asked[1].init.headers).toMatchObject({ authorization: "Bearer azure-token" });
      // There Vercel's header is anybody's to send: it is not even looked at.
      const forged = answers(signedIn(), Response.json({}));
      await readVisits(env, 7, "somebodys-own-statement", forged.fake);
      expect(new URL(forged.asked[0].url).pathname).toBe("/msi/token");
      // Half of the pair is no identity.
      vi.stubEnv("IDENTITY_HEADER", "");
      expect(await readVisits(env, 7, null, answers().fake)).toEqual({ ok: false, reason: "no-identity" });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("§1134 names no cache mode in either request: «Statistici» is a static page, where one that forbids keeping is refused", async () => {
    vi.stubEnv("IDENTITY_ENDPOINT", "http://169.254.129.5:8081/msi/token");
    vi.stubEnv("IDENTITY_HEADER", "the-hosts-key");
    try {
      const answer = () => Response.json({ tables: [table([["clock", "2026-12-22", "", null, null, null]])] });
      const own = answers(signedIn(), answer());
      expect(await readVisits(env, 28, null, own.fake)).toMatchObject({ ok: true });
      vi.stubEnv("IDENTITY_ENDPOINT", "");
      const stated = answers(signedIn(), answer());
      expect(await readVisits(env, 28, "host-statement", stated.fake)).toMatchObject({ ok: true });
      for (const { init, url } of [...own.asked, ...stated.asked]) {
        expect(init, url).not.toHaveProperty("cache");
        expect(init, url).not.toHaveProperty("next");
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("§1134 waits as long as it is told and no longer: a page's reader is waiting with it", async () => {
    const never = ((_url: string | URL | Request, init?: RequestInit) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)))) as typeof fetch;
    const began = performance.now();
    expect(await readVisits(env, 28, "host-statement", never, 30)).toEqual({ ok: false, reason: "TimeoutError" });
    expect(performance.now() - began).toBeLessThan(5_000);
  });

  it("§1151 keeps an answer two minutes and joins a question still on its way, a period at a time, and never keeps a refusal", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const answer = () => Response.json({ tables: [table([["clock", "2026-12-22", "", null, null, null]])] });
      const first = answers(signedIn(), answer());
      const both = [readVisitsKept(env, 28, "host-statement", first.fake), readVisitsKept(env, 28, "host-statement", first.fake)];
      expect(await Promise.all(both)).toMatchObject([{ ok: true }, { ok: true }]);
      vi.advanceTimersByTime(119_000);
      expect(await readVisitsKept(env, 28, "host-statement", first.fake)).toMatchObject({ ok: true });
      // The token and the question, once.
      expect(first.asked).toHaveLength(2);

      const week = answers(signedIn(), answer());
      expect(await readVisitsKept(env, 7, "host-statement", week.fake)).toMatchObject({ ok: true, value: { from: "2026-12-16" } });
      expect(week.asked).toHaveLength(2);
      // Today and yesterday are one day each, and two questions.
      expect(await readVisitsKept(env, 1, "host-statement", answers(signedIn(), answer()).fake)).toMatchObject({ value: { from: "2026-12-22", to: "2026-12-22" } });
      expect(await readVisitsKept(env, "yesterday", "host-statement", answers(signedIn(), answer()).fake)).toMatchObject({ value: { from: "2026-12-21", to: "2026-12-21" } });

      vi.advanceTimersByTime(1_000);
      const later = answers(signedIn(), Response.json({ error: { code: "InsufficientAccessError" } }, { status: 403 }));
      expect(await readVisitsKept(env, 28, "host-statement", later.fake)).toEqual({ ok: false, reason: "not-allowed" });
      const again = answers(signedIn(), answer());
      expect(await readVisitsKept(env, 28, "host-statement", again.fake)).toMatchObject({ ok: true });
      expect(again.asked).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("§1134 knows whether the host can ask with nothing from a request: its own identity and all three settings", () => {
    // On Vercel the statement comes with each request, and a page that is the same for everybody has none to read.
    vi.stubEnv("IDENTITY_ENDPOINT", "");
    vi.stubEnv("IDENTITY_HEADER", "");
    try {
      expect(readsVisitsByItself(env)).toBe(false);
      vi.stubEnv("IDENTITY_ENDPOINT", "http://169.254.129.5:8081/msi/token");
      expect(readsVisitsByItself(env)).toBe(false);
      vi.stubEnv("IDENTITY_HEADER", "the-hosts-key");
      expect(readsVisitsByItself(env)).toBe(true);
      for (const missing of ["APPLICATIONINSIGHTS_CONNECTION_STRING", "AZURE_TENANT_ID", "AZURE_VISITS_READER_CLIENT_ID"] as const) {
        expect(readsVisitsByItself({ ...env, [missing]: undefined }), missing).toBe(false);
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("answers a refusal with its reason, never with the message around it, and never throws", async () => {
    const told = async (...given: Response[]) => {
      const answer = await readVisits(env, 7, "host-statement", answers(...given).fake);
      return answer.ok ? null : answer.reason;
    };
    expect(await told(Response.json({ error: "invalid_client", error_description: "AADSTS700213: No matching federated identity record found for presented assertion subject 'owner:club'." }, { status: 401 }))).toBe("AADSTS700213");
    expect(await told(Response.json({ error: "unauthorized_client" }, { status: 400 }))).toBe("unauthorized_client");
    expect(await told(signedIn(), Response.json({ error: { code: "InsufficientAccessError" } }, { status: 403 }))).toBe("not-allowed");
    expect(await told(signedIn(), Response.json({ error: { code: "BadArgumentError" } }, { status: 400 }))).toBe("Azure 400, BadArgumentError");
    expect(await told(signedIn(), Response.json({}))).toBe("unexpected answer");
    // Azure's answer to a question it could only answer in part: a 200, some rows, and the reason. Its missing rows are no zeros.
    const inPart = { tables: [table([["clock", "2026-12-22", "2026-12-01", null, null, null]])], error: { code: "PartialError" } };
    expect(await told(signedIn(), Response.json(inPart))).toBe("Azure 200, PartialError");
    const thrown = await readVisits(env, 7, "host-statement", (async () => { throw new DOMException("late", "TimeoutError"); }) as typeof fetch);
    expect(thrown).toEqual({ ok: false, reason: "TimeoutError" });
  });
});
