import { describe, expect, it } from "vitest";
import { hasPassed, nextAfter } from "@/modules/events/domain/next-event";

/**
 * §1140 (BR-REQ-020-01) — the owner, 2026-12-25, choosing «Următoarea alergare» for the page of a run that has passed: which event has
 * passed, and which one its page leads to.
 */
const NOW = new Date("2026-12-25T12:00:00.000Z");
const ZONE = "Europe/Bucharest";
let counter = 0;
const row = (title: string, startsAt: string, over: { type?: string; eventStatus?: string } = {}) => ({
  id: `row-${(counter += 1)}`,
  type: "GROUP_RUN",
  title,
  startsAt: new Date(startsAt),
  eventStatus: "SCHEDULED",
  ...over,
});
const HILL = { type: "GROUP_RUN", title: "Alergare pe deal" };

describe("§1140 which event has passed", () => {
  const event = (over: Partial<Parameters<typeof hasPassed>[0]> = {}) => ({
    eventStatus: "SCHEDULED",
    startsAt: new Date("2026-12-23T17:00:00.000Z"),
    endsAt: new Date("2026-12-23T19:00:00.000Z"),
    timezone: ZONE,
    ...over,
  });

  it("one whose end is behind, to the second; not one still running", () => {
    expect(hasPassed(event(), new Date("2026-12-23T18:59:59.000Z"))).toBe(false);
    expect(hasPassed(event(), new Date("2026-12-23T19:00:00.000Z"))).toBe(true);
  });

  it("with no end typed, only after the midnight of its own zone: whoever is late is not told it is over", () => {
    const open = event({ endsAt: null });
    expect(hasPassed(open, new Date("2026-12-23T17:05:00.000Z"))).toBe(false);
    // Midnight in Bucharest is 22:00 UTC in winter.
    expect(hasPassed(open, new Date("2026-12-23T21:59:00.000Z"))).toBe(false);
    expect(hasPassed(open, new Date("2026-12-23T22:00:00.000Z"))).toBe(true);
  });

  it("one marked completed, whatever its hours; a cancelled date once its day is behind; one with no date or hour yet only when marked", () => {
    expect(hasPassed(event({ eventStatus: "COMPLETED", endsAt: new Date("2027-01-01T00:00:00.000Z") }), NOW)).toBe(true);
    expect(hasPassed(event({ eventStatus: "CANCELLED" }), NOW)).toBe(true);
    expect(hasPassed(event({ eventStatus: "CANCELLED", startsAt: new Date("2026-12-30T17:00:00.000Z"), endsAt: null }), NOW)).toBe(false);
    expect(hasPassed(event({ startsAt: null, endsAt: null }), NOW)).toBe(false);
    expect(hasPassed(event({ startsAt: null, endsAt: null, eventStatus: "COMPLETED" }), NOW)).toBe(true);
  });
});

describe("§1140 what a passed event's page leads to", () => {
  it("the next date of its own series, though another run is sooner, whatever order the rows come in", () => {
    const monday = row("Alergare de luni", "2026-12-28T16:30:00.000Z");
    const later = row("Alergare pe deal", "2027-01-06T17:00:00.000Z");
    const next = row(" alergare  PE deal", "2026-12-30T17:00:00.000Z");
    expect(nextAfter(HILL, [later, monday, next], NOW)).toBe(next);
  });

  it("skips a cancelled date and one that has already started", () => {
    const running = row("Alergare pe deal", "2026-12-25T11:30:00.000Z");
    const cancelled = row("Alergare pe deal", "2026-12-30T17:00:00.000Z", { eventStatus: "CANCELLED" });
    const next = row("Alergare pe deal", "2027-01-06T17:00:00.000Z");
    expect(nextAfter(HILL, [running, cancelled, next], NOW)).toBe(next);
  });

  it("the club's next run when its series has no date ahead: a group run or a race, never a coffee", () => {
    const coffee = row("Cafea", "2026-12-26T08:00:00.000Z", { type: "COFFEE" });
    const monday = row("Alergare de luni", "2026-12-28T16:30:00.000Z");
    const race = row("Cursa de iarnă", "2027-01-16T08:00:00.000Z", { type: "RACE" });
    expect(nextAfter({ type: "RACE", title: "Cursa de toamnă" }, [race, coffee, monday], NOW)).toBe(monday);
    expect(nextAfter({ type: "RACE", title: "Cursa de toamnă" }, [race, coffee], NOW)).toBe(race);
    // A coffee's own next date is still its own series', and the same title of another kind is another event.
    expect(nextAfter({ type: "COFFEE", title: "Cafea" }, [coffee, monday], NOW)).toBe(coffee);
    expect(nextAfter({ type: "HIKE", title: "Cafea" }, [coffee], NOW)).toBeNull();
  });

  it("nothing when nothing is ahead", () => {
    expect(nextAfter(HILL, [], NOW)).toBeNull();
  });
});
