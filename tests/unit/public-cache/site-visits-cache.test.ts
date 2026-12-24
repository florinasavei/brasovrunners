import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VisitsReport } from "@/modules/site-visits/domain/report";
import type { VisitsAnswer } from "@/modules/site-visits/reader";

/**
 * §1134 — `cachedSiteVisits()`: «Statistici»'s figures, asked of Azure at most once an hour and kept with the moment they were read; a
 * refusal is never kept and holds the page a minute, not an hour; and Azure's bad minute stays out of the database's breaker, as the
 * database's stays out of Azure's.
 */
const cacheState = vi.hoisted(() => ({
  entries: new Map<string, string>(),
  calls: [] as Array<{ keyParts: string[]; tags?: string[]; revalidate?: number | false }>,
}));
vi.mock("next/cache", () => ({
  unstable_cache: vi.fn((fn: () => Promise<unknown>, keyParts: string[], options: { tags?: string[]; revalidate?: number | false }) => {
    cacheState.calls.push({ keyParts, tags: options.tags, revalidate: options.revalidate });
    return async () => {
      const key = keyParts.join("|");
      const hit = cacheState.entries.get(key);
      if (hit !== undefined) return JSON.parse(hit);
      const result = await fn();
      cacheState.entries.set(key, JSON.stringify(result));
      return result;
    };
  }),
  revalidateTag: vi.fn(),
}));

const lifetime = vi.hoisted(() => ({ holds: [] as number[] }));
vi.mock("@/modules/public-cache/page-lifetime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/public-cache/page-lifetime")>()),
  holdPageFor: async (seconds: number) => {
    lifetime.holds.push(seconds);
  },
}));

const azure = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@/modules/site-visits/reader", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/site-visits/reader")>()),
  readVisits: azure.ask,
}));

/** The database is never asked for them: a visitor must not wake it for a chart. */
const database = vi.hoisted(() => ({ asked: 0 }));
vi.mock("@/db/client", () => ({
  getDb: () => {
    database.asked += 1;
    return {};
  },
}));

const { cachedSiteVisits, SITE_STATISTICS_SECONDS } = await import("@/modules/public-cache/reads");
const { DEGRADED_PAGE_SECONDS } = await import("@/modules/public-cache/page-lifetime");
const { breakerOpen, noteReadFailure, resetBreaker } = await import("@/modules/resilience/breaker");

const REPORT = { since: "2026-12-23", from: "2026-11-27", to: "2026-12-24", period: { views: 76, visits: 29 } } as VisitsReport;
const read: VisitsAnswer = { ok: true, value: REPORT };

beforeEach(() => {
  cacheState.entries.clear();
  cacheState.calls.length = 0;
  lifetime.holds.length = 0;
  database.asked = 0;
  azure.ask.mockReset();
  azure.ask.mockResolvedValue(read);
  resetBreaker();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T14:00:00Z") });
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("NODE_ENV", "production");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("§1134 the visits «Statistici» shows, kept for an hour", () => {
  it("asks Azure for four weeks with nothing from a request, and not for longer than a reader waits", async () => {
    await cachedSiteVisits();
    expect(azure.ask).toHaveBeenCalledTimes(1);
    const [, days, hostToken, , patienceMs] = azure.ask.mock.calls[0];
    expect({ days, hostToken }).toEqual({ days: 28, hostToken: null });
    expect(patienceMs).toBeLessThanOrEqual(6_000);
  });

  it("keeps the answer an hour for everybody, under no tag a write expires, and says when it was read, not when it is shown", async () => {
    const first = await cachedSiteVisits();
    vi.setSystemTime(new Date("2026-12-24T14:40:00Z"));
    const second = await cachedSiteVisits();
    expect(azure.ask).toHaveBeenCalledTimes(1);
    expect(first).toEqual({ report: REPORT, at: new Date("2026-12-24T14:00:00Z") });
    expect(second).toEqual(first);
    expect(second?.at).toBeInstanceOf(Date);
    expect(SITE_STATISTICS_SECONDS).toBe(3_600);
    expect(cacheState.calls[0]).toMatchObject({ tags: [], revalidate: SITE_STATISTICS_SECONDS });
    expect(cacheState.calls[0].keyParts).toEqual(expect.arrayContaining(["site.visits", "28"]));
    expect(lifetime.holds).toEqual([]);
  });

  it("does not keep a refusal: the page is held a minute, and the next one made asks again", async () => {
    azure.ask.mockResolvedValueOnce({ ok: false, reason: "not-allowed" } satisfies VisitsAnswer);
    expect(await cachedSiteVisits()).toBeNull();
    expect(lifetime.holds).toEqual([DEGRADED_PAGE_SECONDS]);
    expect(cacheState.entries.size).toBe(0);
    expect(await cachedSiteVisits()).toMatchObject({ report: REPORT });
    expect(azure.ask).toHaveBeenCalledTimes(2);
  });

  it("never asks the database, answers while it is away, and is no news of it either way", async () => {
    noteReadFailure(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }));
    expect(breakerOpen()).toBe(true);
    expect(await cachedSiteVisits()).not.toBeNull();
    expect(breakerOpen()).toBe(true);
    expect(database.asked).toBe(0);

    resetBreaker();
    cacheState.entries.clear();
    azure.ask.mockResolvedValueOnce({ ok: false, reason: "TimeoutError" } satisfies VisitsAnswer);
    expect(await cachedSiteVisits()).toBeNull();
    expect(breakerOpen()).toBe(false);
  });

  it("passes on what is not a refusal: a fault of ours is not «cannot be read just now»", async () => {
    azure.ask.mockRejectedValueOnce(new TypeError("a fault of ours"));
    await expect(cachedSiteVisits()).rejects.toThrow("a fault of ours");
  });
});
