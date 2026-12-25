import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { emailOutbox } from "@/db/schema/email-outbox";
import { jobRuns } from "@/db/schema/job-runs";
import { platformSettings } from "@/db/schema/platform-settings";
import { staffUsers } from "@/db/schema/staff-users";
import { AZURE_CREDIT_SETTING_KEY, watchAzureCredit } from "@/modules/diagnostics/azure-credit";
import { type AzureCreditRow, azureCreditRowOf } from "@/modules/diagnostics/domain/azure-credit";
import { nextMaintenanceWork } from "@/modules/jobs/next-work";
import { drainRelayAfterResponse } from "@/modules/notifications/drain";
import { runRegistrationMaintenance } from "@/modules/registrations/maintenance";
import { env as siteEnv } from "@/shared/config/env";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";
import { AZURE_ENV, AZURE_IDENTITY, balanceAnswer, costsAnswer, everyDay, fakeAzure, type FakeCost, lotsAnswer } from "../../helpers/fake-azure";

/**
 * §1136 — the look at the club's Azure credit that the maintenance job makes once a day: when it asks, what it keeps, whom it writes to
 * and how often. Azure is `helpers/fake-azure.ts`; every instant is handed to the job.
 */
vi.mock("@/modules/diagnostics/azure-credit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/diagnostics/azure-credit")>();
  return { ...actual, watchAzureCredit: vi.fn(actual.watchAzureCredit) };
});

vi.mock("@/modules/notifications/drain", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/modules/notifications/drain")>()), drainRelayAfterResponse: vi.fn() }));

/** 08:05 on the club's clock; and so many days later. */
const MORNING = new Date("2026-12-25T06:05:00.000Z");
const day = (count: number, hours = 0) => new Date(MORNING.getTime() + (count * 24 + hours) * 3_600_000);
const LIVE = "rg-club-production";
/** A month that heads above 60 €. */
const DEAR: readonly FakeCost[] = everyDay("2026-12-01", "2026-12-24", LIVE, 2);

let db: TestDatabase;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
});
afterAll(async () => close());
beforeEach(async () => {
  await resetTables(db);
  await db.delete(platformSettings);
  for (const [name, value] of Object.entries(AZURE_IDENTITY)) vi.stubEnv(name, value);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await db.insert(staffUsers).values([
    { email: "super@dev.test", displayName: "Ana", role: "SUPERADMIN" },
    { email: "admin@dev.test", displayName: "John", role: "ADMIN", preferredLocale: "en" },
    // None of these opens «Costuri».
    { email: "org@dev.test", displayName: "Org", role: "MODERATOR" },
    { email: "tech@dev.test", displayName: "Tech", role: "DEV" },
    { email: "copy@dev.test", displayName: "Copy", role: "COPYWRITER" },
    { email: "member@dev.test", displayName: "Member", role: "MEMBER" },
    { email: "", displayName: "Nobody", role: "ADMIN" },
  ]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const look = (azure: ReturnType<typeof fakeAzure>, now: Date) => watchAzureCredit(db, now, AZURE_ENV, azure.fetchImpl);
const emails = () => db.select().from(emailOutbox).where(eq(emailOutbox.messageType, "RELAY_NOTICE"));
const keptRow = async (): Promise<AzureCreditRow | null> => {
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, AZURE_CREDIT_SETTING_KEY));
  return azureCreditRowOf(row?.value);
};

describe("§1136 the day's look at the Azure credit", () => {
  it("is made by the first run after 08:00 and by no other that day", async () => {
    const azure = fakeAzure();
    expect(await look(azure, new Date("2026-12-25T05:59:00.000Z"))).toEqual({ looked: false, queued: 0 });
    expect(azure.calls).toEqual([]);
    expect(await keptRow()).toBeNull();

    expect(await look(azure, MORNING)).toEqual({ looked: true, queued: 0 });
    expect(azure.asked()).toBe(3);
    expect(await keptRow()).toMatchObject({ lookedAt: MORNING.toISOString(), since: MORNING.toISOString(), uncoveredSince: null, reading: { balance: { at: MORNING.toISOString() } } });

    for (const hours of [0.25, 4, 15]) expect(await look(azure, day(0, hours)), String(hours)).toEqual({ looked: false, queued: 0 });
    expect(azure.asked()).toBe(3);
    expect(await look(azure, day(1))).toEqual({ looked: true, queued: 0 });
    expect(azure.asked()).toBe(6);
    // The first look ever stays the first.
    expect(await keptRow()).toMatchObject({ lookedAt: day(1).toISOString(), since: MORNING.toISOString() });
    expect(await emails()).toEqual([]);
  });

  it("is written down before Azure is asked, so a run that starts beside it asks nothing", async () => {
    const beside: unknown[] = [];
    const azure = fakeAzure();
    azure.state.grant = async () => {
      beside.push(await look(azure, day(0, 0.01)));
      return Response.json(lotsAnswer());
    };
    expect(await look(azure, MORNING)).toEqual({ looked: true, queued: 0 });
    expect(beside).toEqual([{ looked: false, queued: 0 }]);
    expect(azure.asked()).toBe(3);
  });

  it("asks nothing of the database either on a site that watches no credit", async () => {
    const untouched = new Proxy({}, { get: () => { throw new Error("the database was asked"); } }) as never;
    const azure = fakeAzure();
    expect(await watchAzureCredit(untouched, MORNING, { ...AZURE_ENV, AZURE_BILLING_PROFILE: undefined }, azure.fetchImpl)).toEqual({ looked: false, queued: 0 });
    expect(azure.calls).toEqual([]);
  });

  it("writes to everybody who may open «Costuri», in their own language, once for one thing", async () => {
    const azure = fakeAzure({ costs: costsAnswer(DEAR), balance: balanceAnswer({ pending: 48 / 0.9 }) });
    expect(await look(azure, MORNING)).toEqual({ looked: true, queued: 2 });

    // Sent once the run has answered, not at the next one.
    expect(vi.mocked(drainRelayAfterResponse).mock.lastCall?.[0]).toEqual(expect.arrayContaining((await emails()).map((row) => row.id)));
    const rows = Object.fromEntries((await emails()).map((row) => [row.recipientEmail, row]));
    expect(Object.keys(rows).sort()).toEqual(["admin@dev.test", "super@dev.test"]);
    const [ro, en] = [rows["super@dev.test"], rows["admin@dev.test"]];
    expect([ro.locale, en.locale]).toEqual(["ro", "en"]);
    for (const row of [ro, en]) {
      expect(row).toMatchObject({ status: "PENDING", participantId: null, registrationId: null });
      expect(row.payloadJson).toMatchObject({ noReplyTo: true, notice: true, fallbackAllowed: true });
    }
    const said = (row: typeof ro) => row.payloadJson as { subject: string; text: string; html: string };
    expect(said(ro).subject).toBe("[sistem] Azure: luna aceasta se îndreaptă spre 62,00\u00a0€");
    expect(said(en).subject).toBe("[sistem] Azure: this month is heading for 62.00\u00a0€");
    expect(said(ro).text).toContain("Până acum a costat 48,00\u00a0€");
    expect(said(ro).text).toContain("site-ul live 48,00\u00a0€");
    expect(said(ro).text).toContain("https://club.example.org/ro/admin/settings/costs");
    expect(said(en).text).toContain("https://club.example.org/en/admin/settings/costs");
    expect(said(ro).html).toMatch(/^<p>/);

    // The next mornings it is still true, and said already; in January it is another month's news.
    expect(await look(azure, day(1))).toEqual({ looked: true, queued: 0 });
    azure.state.costs = costsAnswer(everyDay("2027-01-01", "2027-01-09", LIVE, 3));
    azure.state.balance = balanceAnswer({ pending: 27 / 0.9 });
    expect(await look(azure, day(16))).toEqual({ looked: true, queued: 2 });
    expect(await emails()).toHaveLength(4);
  });

  it("speaks of charges the credit does not cover only on the second morning in a row", async () => {
    const uncovered = costsAnswer([["2026-12-24", "rg-club-pictures", 30]]);
    const azure = fakeAzure({ costs: uncovered });
    expect(await look(azure, MORNING)).toEqual({ looked: true, queued: 0 });
    expect((await keptRow())?.uncoveredSince).toBe(MORNING.toISOString());

    // Azure's balance caught up overnight: the count ends, and starts again the day it finds a gap again.
    azure.state.balance = balanceAnswer({ pending: 30 / 0.9 });
    expect(await look(azure, day(1))).toEqual({ looked: true, queued: 0 });
    expect((await keptRow())?.uncoveredSince).toBeNull();
    azure.state.balance = balanceAnswer();
    expect(await look(azure, day(2))).toEqual({ looked: true, queued: 0 });

    // A morning Azure does not answer neither ends the count nor raises it.
    azure.state.balance = () => new Response("{}", { status: 429 });
    expect(await look(azure, day(3))).toEqual({ looked: true, queued: 0 });
    expect((await keptRow())?.uncoveredSince).toBe(day(2).toISOString());

    // Nor does one that answers nothing at all: yesterday's finding read again is not a second one.
    azure.state.balance = balanceAnswer();
    const { token } = azure.state;
    azure.state.token = () => Promise.reject(new DOMException("late", "TimeoutError"));
    expect(await look(azure, day(4))).toEqual({ looked: true, queued: 0 });
    expect((await keptRow())?.uncoveredSince).toBe(day(2).toISOString());

    azure.state.token = token;
    expect(await look(azure, day(5))).toEqual({ looked: true, queued: 2 });
    const [email] = await emails();
    expect((email.payloadJson as { subject: string }).subject).toMatch(/^\[sistem\] Azure: /);
    expect((email.payloadJson as { text: string }).text).toMatch(/Marketplace/);
  });

  it("keeps the figures it had when Azure refuses, and says so after three days, once", async () => {
    const azure = fakeAzure();
    await look(azure, MORNING);
    azure.state.balance = azure.state.grant = azure.state.costs = () => new Response("{}", { status: 403 });
    for (const count of [1, 2, 3]) expect(await look(azure, day(count)), String(count)).toEqual({ looked: true, queued: 0 });
    // A look that was refused was the day's look.
    expect(await look(azure, day(3, 1))).toEqual({ looked: false, queued: 0 });
    expect((await keptRow())?.reading.balance).toMatchObject({ at: MORNING.toISOString(), leftInCredit: { value: 1_940 } });
    expect(await look(azure, day(4))).toEqual({ looked: true, queued: 2 });
    expect(await look(azure, day(5))).toEqual({ looked: true, queued: 0 });
    const text = (await emails()).map((row) => (row.payloadJson as { text: string }).text).join("\n");
    expect(text).toContain("cine are contul Azure al clubului i-l dă din nou");
  });

  it("starts again from a row it cannot read, and from one a person emptied", async () => {
    await db.insert(platformSettings).values({ key: AZURE_CREDIT_SETTING_KEY, value: { lookedAt: "soon" }, updatedAt: MORNING });
    expect(await look(fakeAzure(), MORNING)).toEqual({ looked: true, queued: 0 });
    expect((await keptRow())?.since).toBe(MORNING.toISOString());
  });
});

describe("§1136 its place in the maintenance job", () => {
  it("counts the emails it queued, and its failure is the run's error and never a reason to run again", async () => {
    vi.mocked(watchAzureCredit).mockResolvedValueOnce({ looked: true, queued: 2 });
    const run = await runRegistrationMaintenance(db, MORNING);
    expect(run.azureCreditAlertsQueued).toBe(2);
    expect(run.errorCount).toBe(0);
    expect(await db.select({ items: jobRuns.itemsProcessed }).from(jobRuns)).toEqual([{ items: 2 }]);

    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(watchAzureCredit).mockRejectedValueOnce(new Error("made up"));
    const failed = await runRegistrationMaintenance(db, day(1));
    expect(failed).toMatchObject({ azureCreditAlertsQueued: 0, errorCount: 1, retryableErrorCount: 0 });
  });

  it("asks the job to wake for the next 08:00, only where a credit is watched", async () => {
    expect(await nextMaintenanceWork(db, MORNING)).toBeNull();
    const before = siteEnv.AZURE_BILLING_PROFILE;
    siteEnv.AZURE_BILLING_PROFILE = AZURE_ENV.AZURE_BILLING_PROFILE;
    try {
      expect(await nextMaintenanceWork(db, MORNING)).toEqual(new Date("2026-12-26T06:00:00.000Z"));
      expect(await nextMaintenanceWork(db, new Date("2026-12-25T02:00:00.000Z"))).toEqual(new Date("2026-12-25T06:00:00.000Z"));
    } finally {
      siteEnv.AZURE_BILLING_PROFILE = before;
    }
  });
});
