import { describe, expect, it } from "vitest";
import { type StandingRunCandidate, standingRuns } from "@/modules/events/domain/standing-runs";

/**
 * §1078 — «Când și unde alergăm» on «Despre noi»: the series of group runs that recur every week or every two weeks, recognised as
 * the listing recognises a series (the same type and title), each with its soonest date still going ahead and a date at its
 * usual place; Monday's first. Never a one-off, a race, a weekly coffee, a monthly run or a series whose every date is cancelled.
 */
const ZONE = "Europe/Bucharest";
const TAMPA = "Aleea de sub Tâmpa";
const row = (title: string, startsAt: string, extra: Partial<StandingRunCandidate> = {}): StandingRunCandidate => ({
  type: "GROUP_RUN",
  title,
  startsAt: new Date(startsAt),
  timezone: ZONE,
  eventStatus: "SCHEDULED",
  locationName: TAMPA,
  mapUrl: null,
  ...extra,
});
// 2026-10-12 is a Monday, 2026-10-14 a Wednesday; 16:00 UTC is 19:00 in Brașov before the clocks go back.
const weekly = (title: string, first: string, count: number, extra: Partial<StandingRunCandidate> = {}) =>
  Array.from({ length: count }, (_, index) => row(title, new Date(new Date(first).getTime() + index * 7 * 86_400_000).toISOString(), extra));

describe("§1078 when and where the club runs", () => {
  it("lists every weekly or fortnightly group run, Monday's first, whatever order the rows came in", () => {
    const wednesday = weekly("Alergarea de miercuri", "2026-10-14T16:00:00.000Z", 3);
    const monday = weekly("Alergarea de luni", "2026-10-12T16:00:00.000Z", 3);
    const fortnightly = [row("Tura lungă", "2026-10-17T06:00:00.000Z"), row("Tura lungă", "2026-10-31T06:00:00.000Z")];
    const runs = standingRuns([...wednesday.reverse(), ...fortnightly, ...monday]);
    expect(runs.map((run) => run.next.title)).toEqual(["Alergarea de luni", "Alergarea de miercuri", "Tura lungă"]);
    expect(runs[0].next.startsAt.toISOString()).toBe("2026-10-12T16:00:00.000Z");
    expect(runs[0].members).toHaveLength(3);
    expect(runs[0].place?.locationName).toBe(TAMPA);
  });

  it("is never a one-off, a race, a weekly coffee, a monthly run or a series whose every date is cancelled", () => {
    const rows = [
      row("Ieșire specială", "2026-10-13T05:00:00.000Z"),
      ...weekly("Cursa de probă", "2026-10-12T07:00:00.000Z", 2, { type: "RACE" }),
      ...weekly("Cafeaua de vineri", "2026-10-16T07:00:00.000Z", 3, { type: "COFFEE" }),
      row("Tura lunară", "2026-10-12T05:00:00.000Z"),
      row("Tura lunară", "2026-11-09T06:00:00.000Z"),
      ...weekly("Alergarea anulată", "2026-10-15T16:00:00.000Z", 2, { eventStatus: "CANCELLED" }),
    ];
    expect(standingRuns(rows)).toEqual([]);
    expect(standingRuns([])).toEqual([]);
  });

  it("links the soonest date still going ahead and names the place most dates share, not a date moved elsewhere", () => {
    const [cancelled, moved, ...rest] = weekly("Alergarea de luni", "2026-10-12T16:00:00.000Z", 5);
    const rows = [{ ...cancelled, eventStatus: "CANCELLED" }, { ...moved, locationName: "Parcul Tractorul" }, ...rest];
    const [run] = standingRuns(rows);
    expect(run.next.startsAt.toISOString()).toBe("2026-10-19T16:00:00.000Z");
    expect(run.place?.locationName).toBe(TAMPA);
    expect(run.place?.startsAt.toISOString()).toBe("2026-10-26T16:00:00.000Z");
    // Most dates name no place: none is named.
    const unnamed = weekly("Alergarea de joi", "2026-10-15T16:00:00.000Z", 3, { locationName: null });
    expect(standingRuns(unnamed)[0].place).toBeNull();
  });
});
