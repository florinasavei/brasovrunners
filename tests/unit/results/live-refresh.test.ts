import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogueOf } from "@/i18n/catalogue";
import { resultsPublishState, resultsShownSince } from "@/modules/results/domain/from-start";
import {
  RESULTS_LIVE_HOURS_WITHOUT_END,
  RESULTS_REFRESH_MS,
  resultsLiveAt,
  resultsLiveInstants,
  resultsLiveRefreshWindow,
  resultsLiveUntil,
} from "@/modules/results/domain/live-window";
import { LIVE_REFRESH_MAX_WAIT_MS, startLiveRefresh } from "@/modules/results/ui/live-refresh";

/**
 * §985, BR-REQ-039-01 — a race's public «Clasament» from the start and live while it runs (the owner, 2026-11-18: «pe site live trebuie
 * sa vad lista de finish»): the window in which the open page refreshes itself (the start until the end, or six hours for a race saved
 * without one), the clock that asks nothing before the start, refreshes every 30 seconds while the page is visible and stops at the
 * window's end, and the two words of «Public de la start» — what «Clasament» says of the tick and the moment the public line names.
 */
const STARTS = new Date("2026-11-21T07:00:00.000Z");
const ENDS = new Date("2026-11-21T11:00:00.000Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe("§985 the live window", () => {
  it("runs from the start until the end", () => {
    const race = { startsAt: STARTS, endsAt: ENDS };
    expect(resultsLiveUntil(race)).toEqual(ENDS);
    expect(resultsLiveAt(race, new Date(STARTS.getTime() - 1))).toBe(false);
    expect(resultsLiveAt(race, STARTS)).toBe(true);
    expect(resultsLiveAt(race, new Date(ENDS.getTime() - 1))).toBe(true);
    expect(resultsLiveAt(race, ENDS)).toBe(false);
  });

  it("runs six hours from the start for a race saved without an end — or with an end at or before its start", () => {
    expect(RESULTS_LIVE_HOURS_WITHOUT_END).toBe(6);
    const sixHours = new Date(STARTS.getTime() + 6 * HOUR);
    expect(resultsLiveUntil({ startsAt: STARTS, endsAt: null })).toEqual(sixHours);
    expect(resultsLiveUntil({ startsAt: STARTS, endsAt: STARTS })).toEqual(sixHours);
    expect(resultsLiveUntil({ startsAt: STARTS, endsAt: new Date(STARTS.getTime() - HOUR) })).toEqual(sixHours);
    expect(resultsLiveAt({ startsAt: STARTS, endsAt: null }, new Date(sixHours.getTime() - 1))).toBe(true);
    expect(resultsLiveAt({ startsAt: STARTS, endsAt: null }, sixHours)).toBe(false);
  });

  it("has no window for an event whose date is to be announced", () => {
    expect(resultsLiveUntil({ startsAt: null, endsAt: null })).toBeNull();
    expect(resultsLiveAt({ startsAt: null, endsAt: ENDS }, ENDS)).toBe(false);
  });

  it("refreshes every 30 seconds, and the public line says the same number", () => {
    expect(RESULTS_REFRESH_MS).toBe(30_000);
    expect(catalogueOf("ro").Event.results.live).toContain(`${RESULTS_REFRESH_MS / 1000} de secunde`);
    expect(catalogueOf("en").Event.results.live).toContain(`${RESULTS_REFRESH_MS / 1000} seconds`);
  });
});

describe("§985 the island from the event's row alone: the tick as saved, a race, the window — never whether a result is stored", () => {
  /** `resultsTicked` is the Administrator's tick as saved; `resultsPublished` on the page's row also needs a stored result, and is not read here. */
  const race = { type: "RACE", resultsTicked: true, startsAt: STARTS, endsAt: ENDS };
  const BEFORE = new Date(STARTS.getTime() - 2 * 24 * HOUR);

  it("refreshes inside the window of a race whose results are ticked — an empty sheet included — and stops at its end", () => {
    expect(resultsLiveRefreshWindow(race, STARTS)).toEqual({ from: STARTS, until: ENDS });
    expect(resultsLiveRefreshWindow(race, new Date(ENDS.getTime() - 1))).toEqual({ from: STARTS, until: ENDS });
    expect(resultsLiveRefreshWindow(race, ENDS)).toBeNull();
    // Saved without an end: six hours from the start.
    expect(resultsLiveRefreshWindow({ ...race, endsAt: null }, STARTS)).toEqual({ from: STARTS, until: new Date(STARTS.getTime() + 6 * HOUR) });
  });

  it("is drawn before the start too — a moment or weeks ahead — armed to the start, from which it refreshes", () => {
    for (const at of [new Date(STARTS.getTime() - 1), BEFORE, new Date(STARTS.getTime() - 40 * DAY)]) {
      expect(resultsLiveRefreshWindow(race, at), at.toISOString()).toEqual({ from: STARTS, until: ENDS });
    }
  });

  it("never refreshes a race whose results are not ticked, an event that takes none, or an event whose date is to be announced", () => {
    for (const at of [BEFORE, STARTS]) {
      expect(resultsLiveRefreshWindow({ ...race, resultsTicked: false }, at), at.toISOString()).toBeNull();
      expect(resultsLiveRefreshWindow({ ...race, type: "GROUP_RUN" }, at), at.toISOString()).toBeNull();
      expect(resultsLiveRefreshWindow({ ...race, startsAt: null }, at), at.toISOString()).toBeNull();
    }
  });

  it("holds the page to the window's start and end still ahead, so a copy made before the race is made again with the island", () => {
    expect(resultsLiveInstants(race, BEFORE)).toEqual([STARTS, ENDS]);
    expect(resultsLiveInstants(race, STARTS)).toEqual([ENDS]);
    expect(resultsLiveInstants(race, ENDS)).toEqual([]);
    expect(resultsLiveInstants({ ...race, endsAt: null }, BEFORE)).toEqual([STARTS, new Date(STARTS.getTime() + 6 * HOUR)]);
    // Nothing to hold for: not ticked, not a race, no date.
    expect(resultsLiveInstants({ ...race, resultsTicked: false }, BEFORE)).toEqual([]);
    expect(resultsLiveInstants({ ...race, type: "GROUP_RUN" }, BEFORE)).toEqual([]);
    expect(resultsLiveInstants({ ...race, startsAt: null }, BEFORE)).toEqual([]);
  });
});

describe("§985 «Public de la start»", () => {
  const ticked = { resultsPublished: true, startsAt: STARTS, endsAt: ENDS };
  const deadlines = { publicListDays: 30 };

  it("says the tick is off, on and waiting for the start, or on and showing", () => {
    expect(resultsPublishState({ ...ticked, resultsPublished: false }, new Date(STARTS.getTime() - HOUR), deadlines, true)).toBe("off");
    expect(resultsPublishState({ ...ticked, resultsPublished: false }, ENDS, deadlines, true)).toBe("off");
    expect(resultsPublishState(ticked, new Date(STARTS.getTime() - 1), deadlines, true)).toBe("fromStart");
    expect(resultsPublishState(ticked, STARTS, deadlines, true)).toBe("on");
  });

  it("says, once the public list's period is over (§1153), that the ranking is there by number alone, or no longer on the site", () => {
    const closes = new Date(ENDS.getTime() + 30 * 24 * HOUR);
    for (const stays of [true, false]) expect(resultsPublishState(ticked, closes, deadlines, stays)).toBe("on");
    const after = new Date(closes.getTime() + 1);
    expect(resultsPublishState(ticked, after, deadlines, true)).toBe("byNumber");
    expect(resultsPublishState(ticked, after, deadlines, false)).toBe("over");
    expect(resultsPublishState({ ...ticked, resultsPublished: false }, after, deadlines, true)).toBe("off");
    // Three years from the start the results themselves end, under any notice.
    expect(resultsPublishState(ticked, new Date("2029-11-21T07:00:00.000Z"), deadlines, true)).toBe("over");
  });

  it("names the start as the moment the results have been on the page since, when the tick came before it", () => {
    const before = new Date(STARTS.getTime() - 2 * 24 * HOUR);
    const after = new Date(ENDS.getTime() + HOUR);
    expect(resultsShownSince(before, STARTS)).toEqual(STARTS);
    expect(resultsShownSince(after, STARTS)).toEqual(after);
    expect(resultsShownSince(STARTS, STARTS)).toEqual(STARTS);
    expect(resultsShownSince(null, STARTS)).toBeNull();
    expect(resultsShownSince(after, null)).toEqual(after);
  });
});

describe("§985 the refresh clock", () => {
  let visible = true;
  let refreshes = 0;
  let ended = 0;
  const clock = () => ({
    now: () => Date.now(),
    visible: () => visible,
    refresh: () => {
      refreshes += 1;
    },
    setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms),
    clearTimeout: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(STARTS);
    visible = true;
    refreshes = 0;
    ended = 0;
  });
  afterEach(() => vi.useRealTimers());

  const start = ({ from, until = ENDS.getTime() }: { from?: number; until?: number } = {}) =>
    startLiveRefresh(clock(), { from, until, everyMs: RESULTS_REFRESH_MS, onEnd: () => (ended += 1) });

  it("refreshes every 30 seconds while the page is visible — not before the first period", () => {
    start();
    vi.advanceTimersByTime(29_999);
    expect(refreshes).toBe(0);
    vi.advanceTimersByTime(1);
    expect(refreshes).toBe(1);
    vi.advanceTimersByTime(30_000 * 4);
    expect(refreshes).toBe(5);
  });

  it("refreshes nothing while the page is hidden, then at once on becoming visible again with a refresh due — and the period from there", () => {
    const live = start();
    vi.advanceTimersByTime(30_000);
    expect(refreshes).toBe(1);
    visible = false;
    vi.advanceTimersByTime(5 * 60_000);
    expect(refreshes).toBe(1);
    visible = true;
    live.onVisibilityChange();
    expect(refreshes).toBe(2);
    vi.advanceTimersByTime(29_999);
    expect(refreshes).toBe(2);
    vi.advanceTimersByTime(1);
    expect(refreshes).toBe(3);
  });

  it("waits for the rest of the period when the page comes back before a refresh is due", () => {
    const live = start();
    vi.advanceTimersByTime(10_000);
    visible = false;
    live.onVisibilityChange();
    vi.advanceTimersByTime(5_000);
    visible = true;
    live.onVisibilityChange();
    expect(refreshes).toBe(0);
    vi.advanceTimersByTime(14_999);
    expect(refreshes).toBe(0);
    vi.advanceTimersByTime(1);
    expect(refreshes).toBe(1);
  });

  it("stops at the window's end — no refresh, no timer, the end said once — and becoming visible after it does nothing", () => {
    const until = STARTS.getTime() + 75_000;
    const live = start({ until });
    vi.advanceTimersByTime(60_000);
    expect(refreshes).toBe(2);
    expect(ended).toBe(0);
    vi.advanceTimersByTime(15_000);
    expect(ended).toBe(1);
    vi.advanceTimersByTime(10 * 60_000);
    expect(refreshes).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
    live.onVisibilityChange();
    expect(refreshes).toBe(2);
    expect(ended).toBe(1);
  });

  it("does nothing at all when started after the window — and stops for good when the island goes", () => {
    start({ until: STARTS.getTime() - 1 });
    expect(ended).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(refreshes).toBe(0);

    ended = 0;
    const live = start();
    live.stop();
    vi.advanceTimersByTime(10 * 60_000);
    live.onVisibilityChange();
    expect(refreshes).toBe(0);
    expect(ended).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("§985 the refresh clock on a page drawn before the start (`from`): one timer to the start, nothing asked before it", () => {
  let visible = true;
  let refreshes = 0;
  /** Every wait the clock asked the browser for, in milliseconds. */
  let waits: number[] = [];
  const clock = () => ({
    now: () => Date.now(),
    visible: () => visible,
    refresh: () => {
      refreshes += 1;
    },
    setTimeout: (callback: () => void, ms: number) => {
      waits.push(ms);
      return setTimeout(callback, ms);
    },
    clearTimeout: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  });
  const start = (from: number) => startLiveRefresh(clock(), { from, until: ENDS.getTime(), everyMs: RESULTS_REFRESH_MS });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    visible = true;
    refreshes = 0;
    waits = [];
  });
  afterEach(() => vi.useRealTimers());

  it("asks nothing before the start — not on its timer, not on becoming visible — then refreshes at the start and every 30 seconds", () => {
    // Drawn two days before the race: one timer, armed to the start.
    vi.setSystemTime(STARTS.getTime() - 2 * DAY);
    const live = start(STARTS.getTime());
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(2 * DAY - 1);
    expect(refreshes).toBe(0);
    // Hidden and shown again before the start: still nothing, and still the one timer to the start.
    visible = false;
    live.onVisibilityChange();
    visible = true;
    live.onVisibilityChange();
    expect(refreshes).toBe(0);
    expect(vi.getTimerCount()).toBe(1);
    // The start: the page was drawn long before it, so it refreshes at once — then every period.
    vi.advanceTimersByTime(1);
    expect(refreshes).toBe(1);
    vi.advanceTimersByTime(29_999);
    expect(refreshes).toBe(1);
    vi.advanceTimersByTime(1);
    expect(refreshes).toBe(2);
  });

  it("never sleeps longer than a day: a start weeks away — past the browser's 2^31-millisecond timer — wakes once a day and asks nothing", () => {
    expect(LIVE_REFRESH_MAX_WAIT_MS).toBe(DAY);
    expect(LIVE_REFRESH_MAX_WAIT_MS).toBeLessThan(2 ** 31 - 1);
    const ahead = 40 * DAY;
    expect(ahead).toBeGreaterThan(2 ** 31 - 1);
    vi.setSystemTime(STARTS.getTime() - ahead);
    start(STARTS.getTime());
    vi.advanceTimersByTime(ahead - 1);
    expect(refreshes).toBe(0);
    // One wait a day — each at most a day — and no more than one timer at a time.
    expect(waits).toHaveLength(40);
    expect(Math.max(...waits)).toBeLessThanOrEqual(LIVE_REFRESH_MAX_WAIT_MS);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(1);
    expect(refreshes).toBe(1);
  });

  it("drawn less than a period before the start, refreshes a period after it was drawn; hidden at the start, at once on coming back", () => {
    vi.setSystemTime(STARTS.getTime() - 10_000);
    const late = start(STARTS.getTime());
    vi.advanceTimersByTime(29_999);
    expect(refreshes).toBe(0);
    vi.advanceTimersByTime(1);
    expect(refreshes).toBe(1);
    late.stop();

    refreshes = 0;
    vi.setSystemTime(STARTS.getTime() - HOUR);
    const live = start(STARTS.getTime());
    visible = false;
    vi.advanceTimersByTime(HOUR + 60_000);
    // Hidden at the start: nothing asked, and no timer left — coming back decides.
    expect(refreshes).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    visible = true;
    live.onVisibilityChange();
    expect(refreshes).toBe(1);
  });
});
