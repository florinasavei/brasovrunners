import { describe, expect, it } from "vitest";
import type { WatchWorkout } from "@/modules/watch/adapter";
import { type DueWorkout, differences, fingerprintOf, type WorkoutThere } from "@/modules/watch/domain/differences";

/** BR-REQ-053-01 (§1175) — what is left to do until a watch's calendar says what the site does, and never more than that. */
const today = "2027-01-04";
const run = (day: string, title: string, over: Partial<WatchWorkout> = {}): WatchWorkout => ({ day, title, note: null, steps: [], metres: 8000, seconds: null, ...over });
const due = (source: string, workout: WatchWorkout, open = true): DueWorkout => ({ source, open, workout });
const there = (source: string, workout: WatchWorkout): WorkoutThere => ({ id: `row-${source}`, source, day: workout.day, workoutRef: "w", scheduleRef: "s", fingerprint: fingerprintOf(workout) });
const easy = run("2027-01-05", "Ușor");
const long = run("2027-01-09", "Lungă");

describe("the watch's calendar against the site's", () => {
  it("asks for nothing when they agree", () => {
    expect(differences([due("own:1", easy), due("plan:2", long)], [there("own:1", easy), there("plan:2", long)], today)).toEqual({ send: [], takeBack: [], forget: [] });
  });

  it("sends what is new, the soonest first", () => {
    const { send, takeBack } = differences([due("plan:2", long), due("own:1", easy)], [], today);
    expect(send.map(({ source }) => source)).toEqual(["own:1", "plan:2"]);
    expect(takeBack).toEqual([]);
  });

  it.each([
    ["moved", { ...easy, day: "2027-01-06" }],
    ["renamed", { ...easy, title: "Foarte ușor" }],
    ["longer", { ...easy, metres: 9000 }],
    ["with a word from the coach", { ...easy, note: "Fără ceas." }],
  ])("one %s is taken back and sent again", (_, now) => {
    const old = there("own:1", easy);
    expect(differences([due("own:1", now)], [old], today)).toEqual({ send: [due("own:1", now)], takeBack: [old], forget: [] });
  });

  it("one deleted is taken back; one of a day gone by is only forgotten", () => {
    const [gone, past] = [there("own:1", easy), there("own:3", run("2027-01-03", "Ieri"))];
    expect(differences([], [gone, past], today)).toEqual({ send: [], takeBack: [gone], forget: [past] });
  });

  it("one they already wrote about is neither sent nor taken back, whatever changed since", () => {
    const old = there("own:1", easy);
    expect(differences([due("own:1", { ...easy, title: "Altul" }, false), due("plan:2", long, false)], [old], today)).toEqual({ send: [], takeBack: [], forget: [] });
  });
});
