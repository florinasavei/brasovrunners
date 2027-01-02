import { describe, expect, it } from "vitest";
import type { WatchWorkout } from "@/modules/watch/adapter";
import { type DueWorkout, differences, fingerprintOf, KEPT_OUT, type WorkoutThere } from "@/modules/watch/domain/differences";

/** BR-REQ-053-01 (§1175) — what is left to do until a watch's calendar says what the site does, and never more than that. */
const today = "2027-01-04";
const run = (day: string, title: string, over: Partial<WatchWorkout> = {}): WatchWorkout => ({ day, title, note: null, steps: [], metres: 8000, seconds: null, ...over });
const due = (source: string, workout: WatchWorkout, open = true): DueWorkout => ({ source, title: workout.title, locale: "ro", open, workout });
const there = (source: string, workout: WatchWorkout): WorkoutThere => ({ id: `row-${source}`, source, day: workout.day, workoutRef: "w", scheduleRef: "s", fingerprint: fingerprintOf(workout), sentAt: new Date(0) });
/** One its person unticked: still over there, or with nothing left to take back. */
const unticked = (source: string, workout: WatchWorkout, still = false): WorkoutThere => ({ ...there(source, workout), ...(still ? {} : { workoutRef: "", scheduleRef: "" }), fingerprint: KEPT_OUT });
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

  it("one unticked is taken back once and never sent, whatever becomes of it while it is to come (§1188)", () => {
    const still = unticked("own:1", easy, true);
    expect(differences([due("own:1", easy), due("plan:2", long)], [still], today)).toEqual({ send: [due("plan:2", long)], takeBack: [still], forget: [] });
    // Nothing of it over there: at rest, as it is or changed, moved, or moved past the days the watch is told of.
    const no = unticked("own:1", easy);
    for (const now of [easy, { ...easy, title: "Altul" }, { ...easy, day: "2027-01-11" }]) expect(differences([due("own:1", now)], [no], today)).toEqual({ send: [], takeBack: [], forget: [] });
    expect(differences([], [no], today)).toEqual({ send: [], takeBack: [], forget: [] });
    // Its first day gone by, the run may have been moved out of sight: kept a year more, and when it comes back into sight.
    const [late, yearLater] = ["2027-01-06", "2028-01-07"];
    for (const now of [[], [due("own:1", { ...easy, day: "2027-01-11" })]]) expect(differences(now, [no], late)).toEqual({ send: [], takeBack: [], forget: [] });
    expect(differences([], [no], yearLater)).toEqual({ send: [], takeBack: [], forget: [no] });
    // Still over there when its day went by, it is the person's past there, as any other.
    expect(differences([], [still], late)).toEqual({ send: [], takeBack: [], forget: [still] });
  });

  it("one they already wrote about is neither sent nor taken back, whatever changed since", () => {
    const old = there("own:1", easy);
    expect(differences([due("own:1", { ...easy, title: "Altul" }, false), due("plan:2", long, false)], [old], today)).toEqual({ send: [], takeBack: [], forget: [] });
  });
});
