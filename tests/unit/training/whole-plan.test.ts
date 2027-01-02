import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { TrainingLog, TrainingWorkout } from "@/db/schema/training";
import type { RaceAtPlan } from "@/modules/training/plan-race";
import { askedPlanView, askedPlanWeek, planHref } from "@/modules/training/plan-views";
import type { DayRace } from "@/modules/training/ui/OnTheDay";
import type { WholePlan } from "@/modules/training/ui/whole-plan";
import type { TrainingWords } from "@/modules/training/workout-words";
import ro from "../../../messages/ro.json";

vi.mock("@/auth", () => ({ auth: async () => null, signIn: async () => {}, signOut: async () => {} }));
const { onPlanDay, raceOfPlan, racesOnDays, stateOf, writtenOf } = await import("@/modules/training/ui/whole-plan");

/** BR-REQ-060-01 (§1190) — a whole plan, on a calendar or as a tree: which week is asked for, what stands on each day, and the race it leads to. */
const t = createTranslator({ locale: "ro", messages: ro as never, namespace: "Training" as never }) as unknown as TrainingWords;
const workout = (id: string, day: number, over: Partial<TrainingWorkout> = {}) => ({ id, planId: "plan", day, kind: "easy", titleRo: "Ușor", titleEn: "Easy", steps: [], plannedMetres: 8000, plannedSeconds: null, ...over }) as TrainingWorkout;
const race = (raceOn: string, name = "Crosul Exemplu"): DayRace => ({ id: `race-${raceOn}`, name, raceOn, metres: 10_000, goalFinish: false, goalSeconds: null, resultSeconds: null });
/** The one its coach chose (§1199), on the last Saturday of the plan. */
const chosen = (over: Partial<RaceAtPlan> = {}): RaceAtPlan => ({ id: "goal", personId: "coach", eventId: null, name: "Semimaratonul Exemplu", raceOn: "2027-01-23", metres: 21_100, cancelled: false, shown: true, href: "/curse#race-goal", mine: true, alone: false, ...over });
const plan = (over: Partial<WholePlan> = {}): WholePlan => ({ startsOn: "2027-01-04", weeks: 3, workouts: [], logs: new Map(), races: [], followed: false, today: "2027-01-06", locale: "ro", t, ...over });

describe("a plan's week and view, out of the address", () => {
  it.each([[undefined, 0], ["2", 1], ["3", 2], ["4", 0], ["0", 0], ["x", 0], [["2"], 0]])("%j is week %i", (asked, week) => {
    expect(askedPlanWeek(asked, { startsOn: "2027-01-04", weeks: 3 }, "2027-01-06")).toBe(week);
  });

  it("with none asked it is the one the plan is in: the first before it begins, the last once it is over", () => {
    const open = (today: string) => askedPlanWeek(undefined, { startsOn: "2027-01-04", weeks: 3 }, today);
    expect(["2026-12-20", "2027-01-12", "2027-03-01"].map(open)).toEqual([0, 1, 2]);
  });

  it("the calendar needs no saying; the tree is said, and the week always", () => {
    expect([undefined, "calendar", "tree", ["weeks"], "weeks"].map(askedPlanView)).toEqual(["calendar", "calendar", "calendar", "calendar", "weeks"]);
    expect(planHref("/members-area/coach/[planId]", "abc", { week: 1, anchor: "day-9" }, "ro")).toBe("/ro/zona-membri/antrenor/abc?week=2#day-9");
    expect(planHref("/members-area/training/[planId]", "abc", { week: 0, view: "weeks" }, "en")).toBe("/en/members-area/training/abc?view=weeks&week=1");
  });
});

describe("what stands on a day of it", () => {
  it("is what was run once it was, and what is planned until then; gone by with nothing said, only for whoever follows it", () => {
    const logs = new Map([["a", { workoutId: "a", outcome: "done", metres: 9500 } as TrainingLog]]);
    const workouts = [workout("a", 0), workout("b", 1), workout("c", 4), workout("rest", 1, { kind: "rest", plannedMetres: null })];
    const states = (followed: boolean) => workouts.map((one) => stateOf(one, plan({ workouts, logs, followed })));
    expect(states(true)).toEqual(["done", "open", "ahead", "ahead"]);
    expect(states(false)).toEqual(["done", "ahead", "ahead", "ahead"]);
    expect(onPlanDay(0, plan({ workouts, logs, followed: true }))).toMatchObject([{ title: "Ușor", metres: 9500, state: "done" }]);
    expect(onPlanDay(1, plan({ workouts, logs, followed: true, locale: "en" }))).toMatchObject([{ id: "b", title: "Easy", metres: 8000 }, { id: "rest" }]);
  });

  it("a race of the reader's own stands on its day, unless the plan has its own race there", () => {
    const races = [race("2027-01-09")];
    expect(onPlanDay(5, plan({ races }))).toMatchObject([{ kind: "race", title: "Crosul Exemplu", metres: 10_000 }]);
    expect(onPlanDay(5, plan({ races, workouts: [workout("r", 5, { kind: "race", titleRo: "Cursa planului" })] }))).toMatchObject([{ id: "r" }]);
    expect(onPlanDay(4, plan({ races }))).toEqual([]);
  });
});

describe("the race it leads to", () => {
  it("is the last one its coach put in it", () => {
    const workouts = [workout("one", 5, { kind: "race", titleRo: "Test" }), workout("two", 20, { kind: "race", titleRo: "Ținta", plannedMetres: 21_100 })];
    expect(raceOfPlan(plan({ workouts, races: [race("2027-01-24")] }))).toEqual({ day: 20, name: "Ținta", metres: 21_100 });
  });

  it("else the last of the reader's own on its days, and none of another month's", () => {
    expect(raceOfPlan(plan({ races: [race("2027-01-17", "A doua"), race("2027-01-09", "Prima"), race("2027-02-20", "Prea târziu"), race("2026-12-31", "Trecută")] }))).toEqual({ day: 13, name: "A doua", metres: 10_000 });
    expect(raceOfPlan(plan())).toBeNull();
  });

  it("is the one its coach chose before any other, on the plan's days or after them (§1199)", () => {
    const others = { workouts: [workout("test", 5, { kind: "race", titleRo: "Test" })], races: [race("2027-01-24")] };
    expect(raceOfPlan(plan({ ...others, race: chosen() }))).toEqual({ day: 19, name: "Semimaratonul Exemplu", metres: 21_100 });
    expect(raceOfPlan(plan({ ...others, race: chosen({ raceOn: "2027-02-14", metres: null }) }))).toEqual({ day: 41, name: "Semimaratonul Exemplu", metres: 0 });
  });

  it("chosen, it stands on its day once: not beside the reader's own line of it, nor beside the coach's race workout of that day, and not once it is off (§1199)", () => {
    const days = plan();
    const own = (over: object = {}) => ({ ...race("2027-01-23", "semimaratonul  exemplu"), eventId: null, ...over });
    expect(racesOnDays([], null, days)).toEqual([]);
    expect(racesOnDays([], chosen(), days)).toMatchObject([{ id: "goal", raceOn: "2027-01-23", metres: 21_100, goalSeconds: null, ofPlan: { href: "/curse#race-goal" } }]);
    expect(racesOnDays([own()], chosen(), days).map(({ id, ofPlan }) => [id, ofPlan])).toEqual([["race-2027-01-23", undefined]]);
    expect(racesOnDays([own({ name: "Alta" })], chosen(), days).map(({ id }) => id)).toEqual(["race-2027-01-23", "goal"]);
    expect(racesOnDays([], chosen(), plan({ workouts: [workout("r", 19, { kind: "race" })] }))).toEqual([]);
    expect(racesOnDays([], chosen(), plan({ workouts: [workout("r", 19)] }))).toHaveLength(1);
    expect(racesOnDays([], chosen({ cancelled: true }), days)).toEqual([]);
  });
});

describe("when it last changed (§1199)", () => {
  it("is the last of its own change and its workouts', and it was put there when the plan was", () => {
    const at = (hour: number) => new Date(Date.UTC(2027, 0, 2, hour));
    const written = (from: number, to: number) => ({ createdAt: at(from), updatedAt: at(to) });
    expect(writtenOf(written(8, 9), [])).toEqual(written(8, 9));
    expect(writtenOf(written(8, 9), [written(8, 12), written(10, 10)])).toEqual(written(8, 12));
    expect(writtenOf(written(8, 14), [written(8, 12)])).toEqual(written(8, 14));
  });
});
