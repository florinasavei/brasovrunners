import { describe, expect, it } from "vitest";
import { CLUB_MORNING_CLOCK, clubMorning, morningLookDue, nextClubMorning } from "@/modules/jobs/domain/club-morning";

/**
 * §775, §1136 — «once a day, in the morning»: the hour two steps of the maintenance job share, the digest of the legal templates and
 * the look at the Azure credit. Every instant below is handed to the function; nothing reads the real clock.
 */
const at = (iso: string) => new Date(iso);

describe("§775 the club's morning is 08:00 on the wall clock, across both changes of the clock", () => {
  it("is 05:00Z in summer time and 06:00Z in winter time", () => {
    expect(CLUB_MORNING_CLOCK).toBe("08:00");
    expect(clubMorning(at("2026-07-15T12:00:00Z")).toISOString()).toBe("2026-07-15T05:00:00.000Z");
    expect(clubMorning(at("2026-12-15T12:00:00Z")).toISOString()).toBe("2026-12-15T06:00:00.000Z");
  });

  it("moves with the clock on the day of each change: the last Sundays of October and March", () => {
    // 2026-10-25: summer time ends at 04:00 local (01:00Z); 08:00 that day is winter time, 06:00Z.
    expect(clubMorning(at("2026-10-24T12:00:00Z")).toISOString()).toBe("2026-10-24T05:00:00.000Z");
    expect(clubMorning(at("2026-10-25T12:00:00Z")).toISOString()).toBe("2026-10-25T06:00:00.000Z");
    // 2026-03-29: summer time starts at 03:00 local (01:00Z); 08:00 that day is summer time, 05:00Z.
    expect(clubMorning(at("2026-03-28T12:00:00Z")).toISOString()).toBe("2026-03-28T06:00:00.000Z");
    expect(clubMorning(at("2026-03-29T12:00:00Z")).toISOString()).toBe("2026-03-29T05:00:00.000Z");
  });

  it("reads the club's day, not the UTC day: 00:30 in Brașov is already the next day", () => {
    // 2026-10-02T21:30Z is 00:30 on 3 October in Brașov.
    expect(clubMorning(at("2026-10-02T21:30:00Z")).toISOString()).toBe("2026-10-03T05:00:00.000Z");
  });
});

describe("§1136 the next morning, which the job's plan waits for", () => {
  it("is today's before 08:00 and tomorrow's from 08:00 on: never the instant itself", () => {
    expect(nextClubMorning(at("2026-12-25T02:00:00Z")).toISOString()).toBe("2026-12-25T06:00:00.000Z");
    expect(nextClubMorning(at("2026-12-25T05:59:59Z")).toISOString()).toBe("2026-12-25T06:00:00.000Z");
    expect(nextClubMorning(at("2026-12-25T06:00:00Z")).toISOString()).toBe("2026-12-26T06:00:00.000Z");
    expect(nextClubMorning(at("2026-12-25T21:59:00Z")).toISOString()).toBe("2026-12-26T06:00:00.000Z");
    // 00:30 on the 26th in Brașov: that day's own morning.
    expect(nextClubMorning(at("2026-12-25T22:30:00Z")).toISOString()).toBe("2026-12-26T06:00:00.000Z");
  });

  it("is 23 hours on when the clock goes forward and 25 when it goes back", () => {
    expect(nextClubMorning(at("2026-03-28T06:00:00Z")).toISOString()).toBe("2026-03-29T05:00:00.000Z");
    expect(nextClubMorning(at("2026-10-24T05:00:00Z")).toISOString()).toBe("2026-10-25T06:00:00.000Z");
  });
});

describe("§1136 the day's one look", () => {
  it("is due from 08:00 when none was made since, and once a club day", () => {
    expect(morningLookDue(null, at("2026-12-25T05:59:59Z"))).toBe(false);
    expect(morningLookDue(null, at("2026-12-25T06:00:00Z"))).toBe(true);
    expect(morningLookDue("2026-12-24T06:05:00.000Z", at("2026-12-25T06:00:00Z"))).toBe(true);
    // A look made at 08:00 sharp is today's, and an evening does not open another.
    for (const later of ["2026-12-25T06:00:00Z", "2026-12-25T09:00:00Z", "2026-12-25T21:30:00Z", "2026-12-26T05:59:59Z"]) {
      expect(morningLookDue("2026-12-25T06:00:00.000Z", at(later)), later).toBe(false);
    }
    expect(morningLookDue("2026-12-25T06:00:00.000Z", at("2026-12-26T06:00:00Z"))).toBe(true);
  });

  it("does not count a look made before 08:00 as the day's", () => {
    expect(morningLookDue("2026-12-25T03:00:00.000Z", at("2026-12-25T06:00:00Z"))).toBe(true);
  });
});
