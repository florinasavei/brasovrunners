import { describe, expect, it } from "vitest";
import { RETENTION_PERIODS } from "@/modules/jobs/domain/retention-periods";
import { RESULTS_LEAD_DAYS, resultsClockInstants, resultsLeadEndsAt, resultsOnShow, resultsShownAt, withoutNames } from "@/modules/results/domain/results-open";

/**
 * §809, race results part 2 (BR-REQ-039-01) — the cheap half of the rule that puts a race's results on its page and its card: a race,
 * the Administrator's tick, the race has started, the public list's period (§421) is not over — and, passed in, the notice and the
 * terms in force describing them. The listing's chip and the page's section ask this one function. After the period (§1153) the ranking
 * stays by race number, with no name, while the notice in force says so, for as long as the results are kept.
 */
const STARTS = new Date("2026-11-21T07:00:00.000Z");
const ENDS = new Date("2026-11-21T12:00:00.000Z");
const DAY = 24 * 60 * 60_000;
const deadlines = { publicListDays: 30 };
/** A notice approved before §1153: it describes the results and says they close with the public list. */
const gates = { noticeDescribes: true, termsDescribe: true, staysByNumber: false };
const race = { type: "RACE", resultsPublished: true, startsAt: STARTS, endsAt: ENDS };
const AFTER = new Date(ENDS.getTime() + DAY);

describe("resultsOnShow", () => {
  it("is on for a published race that has started, inside the period, under a notice and terms that describe it", () => {
    expect(resultsOnShow(race, AFTER, deadlines, gates)).toBe(true);
    // From the gun: the read shows results the moment the race has started (publishing waits for it too).
    expect(resultsOnShow(race, STARTS, deadlines, gates)).toBe(true);
  });

  it("is off before the race starts", () => {
    expect(resultsOnShow(race, new Date(STARTS.getTime() - 1), deadlines, gates)).toBe(false);
  });

  it("is off after the public list's period, counted from the end — and on at the last instant", () => {
    const closes = new Date(ENDS.getTime() + 30 * DAY);
    expect(resultsOnShow(race, closes, deadlines, gates)).toBe(true);
    expect(resultsOnShow(race, new Date(closes.getTime() + 1), deadlines, gates)).toBe(false);
  });

  it("counts the period from the start for a race saved without an end", () => {
    const noEnd = { ...race, endsAt: null };
    expect(resultsOnShow(noEnd, new Date(STARTS.getTime() + 30 * DAY), deadlines, gates)).toBe(true);
    expect(resultsOnShow(noEnd, new Date(STARTS.getTime() + 30 * DAY + 1), deadlines, gates)).toBe(false);
  });

  it("is off until the Administrator publishes, whatever else holds", () => {
    expect(resultsOnShow({ ...race, resultsPublished: false }, AFTER, deadlines, gates)).toBe(false);
  });

  it("is off for every type that takes no results", () => {
    for (const type of ["GROUP_RUN", "HIKE", "COFFEE", "MEETUP", "GEAR_TEST", "EXTERNAL"]) expect(resultsOnShow({ ...race, type }, AFTER, deadlines, gates), type).toBe(false);
  });

  it("is off while the privacy notice or the terms in force do not describe the results", () => {
    expect(resultsOnShow(race, AFTER, deadlines, { ...gates, noticeDescribes: false })).toBe(false);
    expect(resultsOnShow(race, AFTER, deadlines, { ...gates, termsDescribe: false })).toBe(false);
  });

  it("is off for an event whose date is still to be announced: it has no start", () => {
    expect(resultsOnShow({ ...race, startsAt: null, endsAt: null }, AFTER, deadlines, gates)).toBe(false);
  });
});

describe("§1153 after the public list's period: by race number, while the notice in force says so", () => {
  const closes = new Date(ENDS.getTime() + 30 * DAY);
  const justAfter = new Date(closes.getTime() + 1);

  it("shows the names from the start to the last instant of the period, then the numbers alone — or nothing, under an older notice", () => {
    for (const stays of [true, false]) {
      expect(resultsShownAt(race, new Date(STARTS.getTime() - 1), deadlines, stays)).toBeNull();
      expect(resultsShownAt(race, STARTS, deadlines, stays)).toBe("named");
      expect(resultsShownAt(race, closes, deadlines, stays)).toBe("named");
    }
    expect(resultsShownAt(race, justAfter, deadlines, true)).toBe("byNumber");
    expect(resultsShownAt(race, justAfter, deadlines, false)).toBeNull();
  });

  it("stops at the results' own end, three years from the start, whether the sweep has run or not", () => {
    expect(RETENTION_PERIODS.registrationsYearsAfterEvent).toBe(3);
    const threeYears = new Date("2029-11-21T07:00:00.000Z");
    expect(resultsShownAt(race, new Date(threeYears.getTime() - 1), deadlines, true)).toBe("byNumber");
    expect(resultsShownAt(race, threeYears, deadlines, true)).toBeNull();
  });

  it("keeps the section and the chip on, under every other condition as before", () => {
    const stays = { ...gates, staysByNumber: true };
    expect(resultsOnShow(race, justAfter, deadlines, stays)).toBe(true);
    expect(resultsOnShow({ ...race, resultsPublished: false }, justAfter, deadlines, stays)).toBe(false);
    expect(resultsOnShow({ ...race, type: "GROUP_RUN" }, justAfter, deadlines, stays)).toBe(false);
    expect(resultsOnShow(race, justAfter, deadlines, { ...stays, noticeDescribes: false })).toBe(false);
    expect(resultsOnShow(race, justAfter, deadlines, { ...stays, termsDescribe: false })).toBe(false);
  });

  it("takes off a row its name and the two other things that can say who ran, and nothing else", () => {
    const row = { bibNumber: 101, name: "Ana Popescu", stravaActivityUrl: "https://www.strava.com/activities/1", publicNote: "a doua oară pe podium", positionOverall: 1, gunTimeMs: 3_000_000 };
    expect(withoutNames([row])).toEqual([{ ...row, name: null, stravaActivityUrl: null, publicNote: null }]);
    // The row read stays as it was: the cached answer is shared by the requests that still show the names.
    expect(row.name).toBe("Ana Popescu");
  });
});

describe("resultsClockInstants", () => {
  it("names the start and the end of the period — the two moments a static page must be made again", () => {
    expect(resultsClockInstants(race, deadlines).map((date) => date.toISOString())).toEqual([STARTS.toISOString(), new Date(ENDS.getTime() + 30 * DAY).toISOString()]);
  });

  it("names none for an undated event", () => {
    expect(resultsClockInstants({ startsAt: null, endsAt: null }, deadlines)).toEqual([]);
  });
});

describe("resultsLeadEndsAt (§1031, §1092)", () => {
  it("is a week after the race's end: the race leads the listing and the home page until then, and is a past race after", () => {
    expect(RESULTS_LEAD_DAYS).toBe(7);
    expect(resultsLeadEndsAt(race)).toEqual(new Date(ENDS.getTime() + 7 * DAY));
    // The anniversary run of 21 November: no longer first on 9 December, its results still on show.
    const ninthOfDecember = new Date("2026-12-09T10:00:00.000Z");
    expect(ninthOfDecember.getTime() < resultsLeadEndsAt(race).getTime()).toBe(false);
    expect(resultsOnShow(race, ninthOfDecember, deadlines, gates)).toBe(true);
  });

  it("counts from the start when the race has no end", () => {
    expect(resultsLeadEndsAt({ startsAt: STARTS, endsAt: null })).toEqual(new Date(STARTS.getTime() + 7 * DAY));
  });
});
