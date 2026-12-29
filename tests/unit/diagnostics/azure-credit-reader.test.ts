import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { azureCostsQuestion } from "@/modules/diagnostics/domain/azure-credit";
import { envSchema } from "@/shared/config/env";
import { AZURE_ENV, AZURE_IDENTITY, AZURE_PROFILE, balanceAnswer, costsAnswer, fakeAzure, lotsAnswer } from "../../helpers/fake-azure";

/**
 * §1136 — how the site asks Azure about the credit: as the read-only identity it carries, three addresses about amounts and no other,
 * each answered or refused on its own. No request leaves these tests; an address that is not one of the three fails them
 * (`helpers/fake-azure.ts`).
 */
vi.mock("next/cache", async () => (await import("../../helpers/next-cache")).fakeNextCache.module);

const { fakeNextCache } = await import("../../helpers/next-cache");
const { azureCreditForCosts, hasAzure, readAzureCredit, runsOnAzure } = await import("@/modules/diagnostics/azure-credit");

const NOW = new Date("2026-12-25T08:05:00.000Z");
const HOUR = 3_600_000;
const refusal = (status: number) => () => new Response("{}", { status });

/** A database holding one kept row, or none; the page asks it for nothing else. */
const database = (value?: unknown) => ({ select: () => ({ from: () => ({ where: () => ({ limit: async () => (value === undefined ? [] : [{ value }]) }) }) }) }) as never;

beforeEach(() => {
  fakeNextCache.reset();
  for (const [name, value] of Object.entries(AZURE_IDENTITY)) vi.stubEnv(name, value);
  vi.stubEnv("WEBSITE_SITE_NAME", "app-club-production");
});
afterEach(() => vi.unstubAllEnvs());

describe("§1136 the three questions", () => {
  it("signs in once, as the site's own identity, and asks for three amounts", async () => {
    const azure = fakeAzure({ costs: costsAnswer([["2026-12-24", "rg-club-production", 0.8]]) });
    const { reading, reasons } = await readAzureCredit(AZURE_ENV, NOW, azure.fetchImpl);
    expect(reasons).toEqual({});
    expect(reading).toMatchObject({
      balance: { at: NOW.toISOString(), leftInCredit: { value: 1_940, currency: "USD" } },
      grant: { expiresAt: "2027-11-04T15:14:33.000Z" },
      costs: { currency: "EUR", days: [{ day: "2026-12-24", place: "live", cost: 0.8 }] },
    });

    const [signIn, ...questions] = azure.calls;
    const { origin, pathname, searchParams } = new URL(signIn.url);
    expect(origin + pathname).toBe(AZURE_IDENTITY.IDENTITY_ENDPOINT);
    // The slash at the end is part of the name: without it Azure Resource Manager refuses the token.
    expect(Object.fromEntries(searchParams)).toEqual({ resource: "https://management.azure.com/", "api-version": "2019-08-01", client_id: AZURE_ENV.AZURE_VISITS_READER_CLIENT_ID });
    expect(signIn.headers).toEqual({ "x-identity-header": AZURE_IDENTITY.IDENTITY_HEADER });

    const base = `https://management.azure.com${AZURE_PROFILE}/providers`;
    expect(questions.map(({ method, url }) => `${method} ${url}`).sort()).toEqual([
      `GET ${base}/Microsoft.Consumption/credits/balanceSummary?api-version=2023-05-01`,
      `GET ${base}/Microsoft.Consumption/lots?api-version=2023-05-01`,
      `POST ${base}/Microsoft.CostManagement/query?api-version=2023-11-01`,
    ]);
    // Asked under a name of its own: a question without one shares its limit with every customer of Azure who gives none.
    for (const question of questions) expect(question.headers).toMatchObject({ authorization: "Bearer a-token", clienttype: "br-azure-credit" });
    expect(questions.find((question) => question.method === "POST")?.body).toEqual(azureCostsQuestion(NOW));
  });

  it("keeps what was answered when one part is refused, and says which was and why", async () => {
    const limited = fakeAzure({ costs: refusal(429) });
    const some = await readAzureCredit(AZURE_ENV, NOW, limited.fetchImpl);
    expect(some.reasons).toEqual({ costs: "Azure 429" });
    expect(some.reading.balance).not.toBeNull();
    expect(some.reading.grant).not.toBeNull();
    expect(some.reading.costs).toBeNull();

    const forbidden = await readAzureCredit(AZURE_ENV, NOW, fakeAzure({ balance: refusal(403), grant: refusal(401), costs: { properties: {} } }).fetchImpl);
    expect(forbidden).toEqual({
      reading: { balance: null, grant: null, costs: null },
      reasons: { balance: "not-allowed", grant: "not-allowed", costs: "unexpected answer" },
    });
  });

  it("says why nothing was read when the sign-in is refused, asked for once and never answered", async () => {
    const all = (reason: string) => ({ reading: { balance: null, grant: null, costs: null }, reasons: { balance: reason, grant: reason, costs: reason } });
    const refused = fakeAzure({ token: () => Response.json({ error: "invalid_client", error_description: "AADSTS700016: made up" }, { status: 400 }) });
    expect(await readAzureCredit(AZURE_ENV, NOW, refused.fetchImpl)).toEqual(all("AADSTS700016"));
    expect(refused.calls).toHaveLength(1);
    const late = fakeAzure({ token: () => Promise.reject(new DOMException("late", "TimeoutError")) });
    expect(await readAzureCredit(AZURE_ENV, NOW, late.fetchImpl)).toEqual(all("TimeoutError"));
    const down = fakeAzure({ balance: () => Promise.reject(new TypeError("fetch failed")) });
    expect((await readAzureCredit(AZURE_ENV, NOW, down.fetchImpl)).reasons).toEqual({ balance: "TypeError" });
  });

  it("lets Azure take twenty seconds: on the page only the card waits, and nobody for the morning's look", async () => {
    const patience = vi.spyOn(AbortSignal, "timeout");
    await azureCreditForCosts(database(), NOW, AZURE_ENV, fakeAzure().fetchImpl);
    await readAzureCredit(AZURE_ENV, NOW, fakeAzure().fetchImpl);
    expect(patience.mock.calls).toEqual([[20_000], [20_000]]);
    patience.mockRestore();
  });

  it("asks nobody away from Azure or without its settings", async () => {
    const azure = fakeAzure();
    for (const missing of ["AZURE_BILLING_PROFILE", "AZURE_TENANT_ID", "AZURE_VISITS_READER_CLIENT_ID"] as const) {
      expect((await readAzureCredit({ ...AZURE_ENV, [missing]: undefined }, NOW, azure.fetchImpl)).reasons.balance, missing).toBe("unconfigured");
    }
    vi.stubEnv("IDENTITY_ENDPOINT", "");
    expect((await readAzureCredit(AZURE_ENV, NOW, azure.fetchImpl)).reasons.balance).toBe("no-identity");
    expect(azure.calls).toEqual([]);
  });

  it("builds an address only from a billing profile's id: anything after it, or anything else, counts as unset", () => {
    const read = (AZURE_BILLING_PROFILE: string) => envSchema.parse({ AZURE_BILLING_PROFILE }).AZURE_BILLING_PROFILE;
    expect(read(AZURE_PROFILE)).toBe(AZURE_PROFILE);
    expect(read(` ${AZURE_PROFILE} `)).toBe(AZURE_PROFILE);
    for (const other of ["", "AAAA-BBBB-CCC-DDD", AZURE_PROFILE.slice(1), `${AZURE_PROFILE}/invoices`, `${AZURE_PROFILE}/`, `${AZURE_PROFILE}?x=1`, `https://example.test${AZURE_PROFILE}`, AZURE_PROFILE.replace("billingProfiles", "invoiceSections")]) {
      expect(read(other), other).toBeUndefined();
    }
  });
});

describe("§1149 which host this is", () => {
  it("is Azure's where App Service names the site, and only there: a billing profile alone is a laptop that can read the credit", () => {
    expect([runsOnAzure(), hasAzure({})]).toEqual([true, true]);
    vi.stubEnv("WEBSITE_SITE_NAME", "");
    expect([runsOnAzure(), hasAzure({}), hasAzure(AZURE_ENV)]).toEqual([false, false, true]);
  });
});

describe("§1136 what the page is given", () => {
  const page = (azure: ReturnType<typeof fakeAzure>, row?: unknown, now = NOW) => azureCreditForCosts(database(row), now, AZURE_ENV, azure.fetchImpl);
  const kept = (when: Date, parts: { balance?: unknown } = {}) => {
    const azure = fakeAzure(parts);
    return readAzureCredit(AZURE_ENV, when, azure.fetchImpl).then(({ reading }) => ({ lookedAt: when.toISOString(), since: when.toISOString(), uncoveredSince: null, reading }));
  };

  it("asks Azure once an hour however often the page is opened, and never keeps a refusal", async () => {
    const azure = fakeAzure({ costs: refusal(429) });
    expect(await page(azure)).toMatchObject({ reasons: { costs: "Azure 429" }, alerts: [] });
    expect(azure.asked()).toBe(3);
    // The two answers are kept, the refused one is asked again.
    azure.state.costs = costsAnswer([]);
    expect(await page(azure)).toMatchObject({ reasons: {}, reading: { balance: { at: NOW.toISOString() } } });
    expect(azure.asked()).toBe(4);
    expect(await page(azure)).toMatchObject({ reasons: {} });
    expect(azure.asked()).toBe(4);
    // Neither the token nor the key to it is in what is kept.
    expect(JSON.stringify([...fakeNextCache.entries])).not.toMatch(/a-token|the-host-key/);
  });

  it("asks again after the hour and waits for the answer, so a site that may no longer read says so and not only the server's log", async () => {
    const azure = fakeAzure();
    await page(azure);
    fakeNextCache.age(59 * 60);
    await page(azure, undefined, new Date(NOW.getTime() + 59 * 60_000));
    expect(azure.asked()).toBe(3);
    const later = new Date(NOW.getTime() + HOUR);
    fakeNextCache.age(60);
    azure.state.balance = balanceAnswer({ left: 1_900 });
    expect(await page(azure, undefined, later)).toMatchObject({ reasons: {}, reading: { balance: { at: later.toISOString(), leftInCredit: { value: 1_900 } } } });
    expect(azure.asked()).toBe(6);

    fakeNextCache.age(60 * 60);
    azure.state.balance = azure.state.grant = azure.state.costs = refusal(403);
    const row = await kept(NOW);
    const refused = await page(azure, row, new Date(later.getTime() + HOUR));
    expect(refused).toMatchObject({ reasons: { balance: "not-allowed", grant: "not-allowed", costs: "not-allowed" }, reading: { balance: { at: NOW.toISOString() } } });
  });

  it("shows what the job read last where Azure refuses, with the day it was read", async () => {
    const yesterday = new Date(NOW.getTime() - 26 * HOUR);
    const row = await kept(yesterday, { balance: balanceAnswer({ left: 1_500 }) });
    const answer = await page(fakeAzure({ balance: refusal(429) }), row);
    expect(answer).toMatchObject({ reasons: { balance: "Azure 429" }, reading: { balance: { at: yesterday.toISOString(), leftInCredit: { value: 1_500 } }, grant: { at: NOW.toISOString() } } });
  });

  it("shows the job's figure when the page's own is the older", async () => {
    const azure = fakeAzure();
    await page(azure, undefined, new Date(NOW.getTime() - 72 * HOUR));
    const row = await kept(NOW, { balance: balanceAnswer({ left: 1_111 }) });
    expect(await page(azure, row)).toMatchObject({ reading: { balance: { at: NOW.toISOString(), leftInCredit: { value: 1_111 } } } });
  });

  it("carries the alerts that are true now", async () => {
    const spent = await page(fakeAzure({ balance: balanceAnswer({ left: 0 }) }));
    expect(spent).toMatchObject({ alerts: [{ kind: "card", reason: "spent" }] });
    const renewed = await page(fakeAzure({ grant: lotsAnswer([{ from: "2025-12-30T10:00:00", until: "2026-12-30T10:00:00" }]) }), undefined, new Date(NOW.getTime() + HOUR));
    // The first answer is the one kept: the credit's last day does not change within the hour.
    expect(renewed).toMatchObject({ reading: { grant: { expiresAt: "2027-11-04T15:14:33.000Z" } } });
  });

  it("is «off» on Azure with no billing profile to read, and nothing at all elsewhere, asking neither Azure nor the database", async () => {
    const untouched = new Proxy({}, { get: () => { throw new Error("the database was asked"); } }) as never;
    const azure = fakeAzure();
    const env = { ...AZURE_ENV, AZURE_BILLING_PROFILE: undefined };
    expect(await azureCreditForCosts(untouched, NOW, env, azure.fetchImpl)).toBe("off");
    vi.stubEnv("WEBSITE_SITE_NAME", "");
    expect(await azureCreditForCosts(untouched, NOW, env, azure.fetchImpl)).toBeNull();
    expect(azure.calls).toEqual([]);
  });
});
