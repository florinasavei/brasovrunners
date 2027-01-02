import { describe, expect, it } from "vitest";
import { whyAWord, whyAWordNow } from "@/modules/training/domain/attention";
import { addDays, isDay, mondayOf, planPhase, toRepeat, weekOfPlan } from "@/modules/training/domain/week";
import { formatPace, looksLikeSteps, parsePace, stepShade, workoutBand, type WorkoutItem, workoutTotals } from "@/modules/training/domain/workout";
import { readWorkoutSteps, workoutStepsSchema } from "@/modules/training/domain/workout-schema";
import { workoutFieldsSchema } from "@/modules/training/fields";

/** BR-REQ-060-01 (§1162) — a training plan's pure rules: the steps and what they come to, the weeks, who is worth a word. */

const step = (kind: string, length: object, pace: object | null = null) => ({ type: "step", kind, length, pace, note: null }) as WorkoutItem;
const metres = (value: number) => ({ by: "distance", metres: value });
const seconds = (value: number) => ({ by: "time", seconds: value });

/** The coach's own example (2026-11-30): 15 min, a walk until the button, 2 × (6 × (400 m + 200 m) + 2 min), 10 min. */
const INTERVALS: WorkoutItem[] = [
  step("warmup", seconds(900)),
  step("walk", { by: "button" }),
  { type: "repeat", times: 2, items: [{ type: "repeat", times: 6, items: [step("run", metres(400), { from: 270, to: 285 }), step("rest", metres(200))] }, step("cooldown", seconds(120))] },
  step("cooldown", seconds(600)),
];

describe("a structured workout (§1162)", () => {
  it("holds the coach's example as it is, two levels of repeats", () => {
    expect(workoutStepsSchema.parse(INTERVALS)).toEqual(INTERVALS);
  });

  it("comes to the written distances and times, the repeats multiplied and the button's step counted as nothing", () => {
    const written = workoutTotals([{ type: "repeat", times: 6, items: [step("run", metres(400), { from: 300, to: 300 }), step("rest", metres(200), { from: 600, to: 600 })] }, step("walk", { by: "button" })]);
    expect(written).toEqual({ metres: 3600, seconds: 6 * (120 + 120) });
    // A time at a pace comes to a distance: 15 minutes at 6:00 is 2.5 km.
    expect(workoutTotals([step("warmup", seconds(900))])).toEqual({ seconds: 900, metres: 2500 });
  });

  it("refuses a third level, an empty repeat, once, a zero and a kind nobody knows", () => {
    const run = step("run", metres(400));
    const repeat = (times: number, items: WorkoutItem[]) => ({ type: "repeat", times, items });
    for (const wrong of [[repeat(2, [repeat(2, [repeat(2, [run]) as WorkoutItem]) as WorkoutItem])], [repeat(2, [])], [repeat(1, [run])], [step("run", metres(0))], [step("sprint", metres(400))], [step("run", { by: "distance", metres: null })]]) {
      expect(workoutStepsSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    }
    expect(workoutStepsSchema.safeParse(Array.from({ length: 41 }, () => run)).success).toBe(false);
    expect(readWorkoutSteps({ not: "steps" })).toEqual([]);
    // The form's own check, with no schema library in the browser (§489): the same shape, and nothing half-typed.
    expect(looksLikeSteps(JSON.parse(JSON.stringify([run, { type: "repeat", times: 2, items: [run] }])))).toBe(true);
    for (const broken of [{ not: "steps" }, [null], [{ ...run, length: { by: "distance", metres: null } }], [{ type: "repeat", times: null, items: [] }]]) expect(looksLikeSteps(broken)).toBe(false);
  });

  it("puts the faster pace first however it was typed", () => {
    expect(workoutStepsSchema.parse([step("run", metres(400), { from: 285, to: 270 })])).toEqual([step("run", metres(400), { from: 270, to: 285 })]);
  });

  it("reads and writes a pace", () => {
    expect(["4:30", "4.30", " 12:05 ", "4:75", "0:30", "30", ""].map(parsePace)).toEqual([270, 270, 725, null, null, null, null]);
    expect(formatPace(270)).toBe("4:30");
  });

  it("draws the band unrolled, darker where it is faster", () => {
    expect(workoutBand(INTERVALS)).toHaveLength(1 + 1 + 2 * (6 * 2 + 1) + 1);
    expect(stepShade(step("run", metres(400), { from: 270, to: 285 }) as never)).toBe(3);
    expect([step("run", metres(400)), step("warmup", seconds(60)), step("rest", metres(200))].map((item) => stepShade(item as never))).toEqual([2, 1, 0]);
  });

  it("the form's boxes: kilometres with a comma, minutes, an explanation in both languages or neither", () => {
    const typed = { kind: "easy", titleRo: "Ușor", titleEn: "Easy", noteRo: "", noteEn: "", steps: "", plannedKm: "12,5", plannedMinutes: "70" };
    expect(workoutFieldsSchema.parse(typed)).toMatchObject({ plannedKm: 12500, plannedMinutes: 4200, noteRo: null, steps: [] });
    expect(workoutFieldsSchema.safeParse({ ...typed, noteRo: "Doar română" }).error?.issues[0].path).toEqual(["noteEn"]);
    expect(workoutFieldsSchema.safeParse({ ...typed, plannedKm: "mult" }).success).toBe(false);
    expect(workoutFieldsSchema.safeParse({ ...typed, steps: "{" }).success).toBe(false);
  });
});

describe("a plan's weeks (§1162)", () => {
  it("starts on the Monday of any day picked, and no clock change moves a day", () => {
    expect(["2027-01-04", "2027-01-07", "2027-01-10"].map(mondayOf)).toEqual(["2027-01-04", "2027-01-04", "2027-01-04"]);
    expect(addDays("2027-03-27", 2)).toBe("2027-03-29");
    expect([isDay("2027-02-30"), isDay("2027-02-28"), isDay("azi")]).toEqual([false, true, false]);
  });

  it("knows the week a day is in, the first before the start and the last after the end", () => {
    expect(["2026-12-29", "2027-01-04", "2027-01-11", "2027-06-01"].map((day) => weekOfPlan("2027-01-04", 8, day))).toEqual([0, 0, 1, 7]);
    expect(["2026-12-29", "2027-02-28", "2027-03-01"].map((day) => planPhase("2027-01-04", 8, day))).toEqual(["ahead", "running", "ended"]);
  });
});

describe("a week in the next one too (§1194)", () => {
  it("takes what stands on that week, on the days still free in the next one, and never its race", () => {
    const week = [{ day: 0, kind: "easy" }, { day: 2, kind: "intervals" }, { day: 2, kind: "strength" }, { day: 5, kind: "rest" }, { day: 6, kind: "race" }, { day: 9, kind: "long" }, { day: null, kind: "easy" }];
    expect(toRepeat(week, 0).map(({ day, kind }) => `${day} ${kind}`)).toEqual(["0 easy", "5 rest"]);
    expect(toRepeat(week, 1).map(({ day }) => day)).toEqual([9]);
    expect(toRepeat(week, 2)).toEqual([]);
  });
});

describe("who is worth a word (§1162)", () => {
  const log = (over: object) => ({ outcome: "done" as const, effort: null, note: null, reply: null, ...over });
  it("something skipped, very hard or written and not answered; two past workouts with nothing; never a plain «Făcut»", () => {
    expect(whyAWord([{ past: true, log: log({}) }])).toBeNull();
    for (const [over, why] of [[{ outcome: "skipped" }, "skipped"], [{ outcome: "partly" }, "partly"], [{ effort: 5 }, "hard"], [{ note: "genunchiul" }, "wrote"]] as const) expect(whyAWord([{ past: true, log: log(over) }]), JSON.stringify(over)).toBe(why);
    expect(whyAWord([{ past: true, log: log({ outcome: "skipped", reply: "Odihnește-te." }) }])).toBeNull();
    expect(whyAWord([{ past: true, log: undefined }, { past: false, log: undefined }])).toBeNull();
    expect(whyAWord([{ past: true, log: undefined }, { past: true, log: undefined }])).toBe("silent");
  });

  it("says the reason that matters most, a line they wrote before a tick (§1194)", () => {
    expect(whyAWord([{ past: true, log: log({ outcome: "skipped" }) }, { past: true, log: log({ note: "Mă doare gamba." }) }])).toBe("wrote");
  });

  it("over everybody a coach has, the silence of the last seven days and a line unanswered for two weeks, whatever the day of the week (§1194)", () => {
    const today = "2027-01-11";
    const at = (day: string, over?: object) => ({ day, log: over && log(over) });
    expect(whyAWordNow([at("2027-01-03", { note: "Mă doare gamba." })], today)).toBe("wrote");
    expect(whyAWordNow([at("2026-12-28", { note: "Mă doare gamba." })], today)).toBeNull();
    expect(whyAWordNow([at("2027-01-07"), at("2027-01-09")], today)).toBe("silent");
    expect(whyAWordNow([at("2027-01-02"), at("2027-01-04"), at("2027-01-11"), at("2027-01-13")], today)).toBeNull();
  });
});
