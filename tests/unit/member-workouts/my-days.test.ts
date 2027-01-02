import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { MemberWorkout } from "@/db/schema/member-workouts";
import type { TrainingLog, TrainingWorkout } from "@/db/schema/training";
import { type Measured, pairRuns, pairToldTwice, type Planned, sameRuns, type Told } from "@/modules/member-workouts/domain/pairs";
import { sumOfDays } from "@/modules/member-workouts/domain/week-sum";
import type { PlanCard } from "@/modules/training/repository";
import type { TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import ro from "../../../messages/ro.json";

vi.mock("@/auth", () => ({ auth: async () => null, signIn: async () => {}, signOut: async () => {} }));
const { dayEntries, putBy } = await import("@/modules/member-workouts/entries");
const { askedDay } = await import("@/modules/member-workouts/ui/MyWeek");

/** BR-REQ-053-01 (§1177) — a member's days: which run did which workout, what some days come to, and which day the page opens on. */
const today = "2027-01-06";
const workout = (id: string, title: string, over: Partial<Planned> = {}): Planned => ({ id, day: today, title, runs: true, ...over });
const run = (id: string, name: string | null, day = today): Measured => ({ id, day, name });

describe("a run from the watch and the workout it did", () => {
  it.each<[string, Planned[], Measured[], [string, string][]]>([
    ["the day's only one, whatever each is called", [workout("a", "Tempo")], [run("1", "Alergare de seară")], [["a", "1"]]],
    ["a run with no name", [workout("a", "Tempo")], [run("1", null)], [["a", "1"]]],
    ["told apart by title, the longer one first", [workout("a", "Tempo"), workout("b", "Tempo lung")], [run("1", "Tempo lung"), run("2", "Tempo")], [["a", "2"], ["b", "1"]]],
    ["one named, the other left for the one that is left", [workout("a", "Ușor"), workout("b", "Lungă")], [run("1", "Dimineața"), run("2", "Lungă")], [["a", "1"], ["b", "2"]]],
    ["the title as a watch may write it back", [workout("a", "Tâmpa, ușor"), workout("b", "Pistă")], [run("1", "[ABC] tampa usor"), run("2", "Alta"), run("3", "Alta")], [["a", "1"]]],
    ["two runs and one workout, none by name: nobody can say which", [workout("a", "Tempo")], [run("1", "Dimineața"), run("2", "Seara")], []],
    ["a part of a word is not its title", [workout("a", "Tempo"), workout("b", "Ușor")], [run("1", "Contratempo")], []],
    ["strength and a rest are no watch's run", [workout("a", "Forță", { runs: false })], [run("1", "Forță")], []],
    ["another day's is another day's", [workout("a", "Tempo")], [run("1", "Tempo", "2027-01-07")], []],
    ["run a day late under its sign: still that workout's (§1178)", [workout("a", "Tempo"), workout("b", "Ușor", { day: "2027-01-07" })], [run("1", "[ABC-06-01-2027] Tempo · 10 km", "2027-01-07"), run("2", null, "2027-01-07")], [["a", "1"], ["b", "2"]]],
    ["a sign whose workout is gone: the run is its own day's", [workout("a", "Ușor")], [run("1", "[ABC-05-01-2027] Tempo")], [["a", "1"]]],
    ["a sign of a day of rest alone: the same", [workout("rest", "Pauză", { day: "2027-01-05", runs: false }), workout("a", "Ușor")], [run("1", "[ABC-05-01-2027] Tempo")], [["a", "1"]]],
  ])("%s", (_, workouts, runs, pairs) => {
    expect([...pairRuns(workouts, runs)].toSorted()).toEqual(pairs);
  });
});

describe("a run two services both tell of (§1189)", () => {
  const told = (id: string, metres: number | null, day = today): Told => ({ id, day, metres });
  it.each<[string, Told[], Told[], [string, string][]]>([
    ["the same day and nearly as far", [told("w", 9400)], [told("s", 9310)], [["w", "s"]]],
    ["a short one within two hundred metres, a long one within a twentieth", [told("a", 2000), told("b", 30_000, "2027-01-07")], [told("1", 2190), told("2", 31_400, "2027-01-07")], [["a", "1"], ["b", "2"]]],
    ["further apart than that, two runs", [told("a", 9400)], [told("1", 8700)], []],
    ["another day's", [told("a", 9400)], [told("1", 9400, "2027-01-07")], []],
    ["two of one day: the nearest first, each once", [told("a", 5000), told("b", 5150)], [told("1", 5140), told("2", 5020)], [["a", "2"], ["b", "1"]]],
    ["one told once and another twice", [told("a", 5000)], [told("1", 5100), told("2", 5010)], [["a", "2"]]],
    ["one nobody measured is nobody's", [told("a", null)], [told("1", null)], []],
  ])("%s", (_, ones, others, pairs) => {
    expect([...sameRuns(ones, others)].toSorted()).toEqual(pairs);
  });

  it("finds on Strava the run their watch measured whatever it is called there now, and the rest as before", () => {
    const strava = [
      { ...run("1", "Seara, cu câinele"), metres: 3100 },
      { ...run("2", "Un nume ales de el"), metres: 8240 },
      { ...run("3", "Lungă", "2027-01-08"), metres: 18_000 },
    ];
    const days = [workout("a", "Tempo", { run: told("", 8300) }), workout("b", "Lungă", { day: "2027-01-08" }), workout("alone", "Alergare", { runs: false, run: told("", 3050) })];
    expect([...pairToldTwice(days, strava)].toSorted()).toEqual([["a", "2"], ["alone", "1"], ["b", "3"]]);
    // The watch's run is not on Strava: another of that day is not said to be it.
    expect([...pairToldTwice([workout("a", "Tempo", { run: told("", 8300) })], strava.slice(0, 1))]).toEqual([]);
    // One the watch could not measure is found by its name or as the day's only one.
    expect([...pairToldTwice([workout("a", "Tempo", { run: told("", null) })], strava.slice(0, 1))]).toEqual([["a", "1"]]);
  });
});

describe("what some days come to", () => {
  const day = (at: number) => `2027-01-0${at}`;
  const week = [4, 5, 6, 7, 8].map(day);
  it("a run told twice counts once, by the larger of the two", () => {
    expect(sumOfDays(week, [{ day: day(4), planned: 10_000, written: 8000 }], [{ day: day(4), metres: 8240 }])).toEqual({ done: 8240, planned: 10_000 });
    expect(sumOfDays(week, [{ day: day(4), planned: 10_000, written: 9000 }], [{ day: day(4), metres: 8240 }])).toEqual({ done: 9000, planned: 10_000 });
  });

  it("beside a plan, a run nobody planned counts as what it came to, so the whole is never less than its parts", () => {
    const planned = { day: day(5), planned: 10_000, written: 0 };
    expect(sumOfDays(week, [planned, { day: day(6), planned: null, written: 5000 }], [{ day: day(7), metres: 6000 }])).toEqual({ done: 11_000, planned: 21_000 });
  });

  it("with no plan there is none to name, and another week's days are not this one's", () => {
    expect(sumOfDays(week, [{ day: day(6), planned: null, written: 5000 }], [{ day: day(7), metres: 6000 }])).toEqual({ done: 11_000, planned: 0 });
    expect(sumOfDays(week, [{ day: "2027-01-12", planned: 5000, written: 5000 }], [{ day: "2027-01-13", metres: 6000 }])).toEqual({ done: 0, planned: 0 });
  });
});

describe("the day the page opens on", () => {
  it.each<[string, Parameters<typeof askedDay>[0], string]>([
    ["today, asked nothing", undefined, today],
    ["the day in the address", { day: "2026-12-31" }, "2026-12-31"],
    ["today, for what is no day", { day: "2027-02-31" }, today],
    ["today, for a day said twice", { day: ["2027-01-01", "2027-01-02"] }, today],
    ["today, for a day out of reach", { day: "2199-01-01" }, today],
    ["an older link's week, on its Monday", { week: "2026-12-30" }, "2026-12-28"],
    ["an older link's own week, on today", { week: "2027-01-04" }, today],
  ])("%s", (_, query, day) => {
    expect(askedDay(query, today)).toBe(day);
  });
});

describe("everything between two days, in one shape", () => {
  const t = createTranslator({ locale: "ro", messages: ro as never, namespace: "Training" as never }) as unknown as TrainingWords;
  const own = (id: string, day: string, over: Partial<MemberWorkout> = {}): MemberWorkout => ({
    id,
    staffUserId: "ana",
    day,
    kind: "easy",
    surface: null,
    title: null,
    steps: [],
    plannedMetres: 8000,
    plannedSeconds: null,
    outcome: null,
    metres: null,
    seconds: null,
    effort: null,
    note: null,
    stravaLink: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...over,
  });
  const ran = (id: string, day: string, metres: number, name: string | null = null): WatchRunRow => ({ id, providerRef: `ref-${id}`, day, name, metres, seconds: 2700, device: null, receivedAt: new Date(0) });
  const plan = { id: "plan", startsOn: "2027-01-04", weeks: 2 } as PlanCard;
  const planned = (id: string, day: number | null, over: Partial<TrainingWorkout> = {}) => ({ id, planId: "plan", day, kind: "tempo", titleRo: "Tempo", titleEn: "Tempo run", steps: [], plannedMetres: 10_000, plannedSeconds: null, ...over }) as TrainingWorkout;
  const drawn = (over: Partial<Parameters<typeof dayEntries>[0]>) => dayEntries({ from: "2026-12-28", to: "2027-01-31", today, own: [], plans: [], races: [], watch: [], locale: "ro", t, ...over });
  const said = (over: Partial<Parameters<typeof dayEntries>[0]>) => drawn(over).map(({ id, title, state, metres }) => [id, title, state, metres]);

  it("a day gone by with nothing said is open, one ahead is ahead; a run from the watch does its workout, the larger distance shown", () => {
    expect(said({ own: [own("a", "2027-01-04"), own("b", "2027-01-08", { title: "Lungă", kind: "long" }), own("c", today)], watch: [ran("r", today, 8240)] })).toEqual([
      ["a", ro.Training.kind.easy, "open", 8000],
      ["b", "Lungă", "ahead", 8000],
      ["c", ro.Training.kind.easy, "done", 8240],
    ]);
  });

  it("what they said of it stands over the watch, and one they skipped is not what it measured", () => {
    expect(said({ own: [own("a", today, { outcome: "partly", metres: 9000 })], watch: [ran("r", today, 8240)] })).toEqual([["a", ro.Training.kind.easy, "partly", 9000]]);
    expect(said({ own: [own("a", today, { outcome: "skipped" })], watch: [ran("r", today, 8240)] })).toEqual([
      ["a", ro.Training.kind.easy, "skipped", 8000],
      ["r", ro.Training.watch.run, "done", 8240],
    ]);
  });

  it("their race first, then their plans' workouts in the page's language, then their own; none in the plan's drawer, nor out of the days", () => {
    const logs = new Map([["p", { workoutId: "p", outcome: "done", metres: 9500 } as TrainingLog]]);
    const plans = [{ plan, workouts: [planned("p", 2), planned("drawer", null), planned("far", 400)], logs }];
    const noGoal = { goalFinish: false, goalSeconds: null, resultSeconds: null };
    const races = [{ id: "race", name: "Crosul", raceOn: today, metres: 10_000, ...noGoal }, { id: "later", name: "Alta", raceOn: "2027-05-01", metres: null, ...noGoal }];
    const all = { plans, races, own: [own("a", today)] };
    expect(said(all)).toEqual([
      ["race", "Crosul", "ahead", 10_000],
      ["p", "Tempo", "done", 9500],
      ["a", ro.Training.kind.easy, "ahead", 8000],
    ]);
    expect(drawn({ ...all, locale: "en" })[1].title).toBe("Tempo run");
    // Its time written, a race of today is run (§1188).
    expect(said({ races: [{ ...races[0], resultSeconds: 2950 }] })).toEqual([["race", "Crosul", "done", 10_000]]);
  });

  it("each says who put it there: a plan's coach while the plan has one, they themselves, their watch, their «Curse» (§1190)", () => {
    const coached = { ...plan, coachStaffUserId: "coach", coachName: "Coach Exemplu" } as PlanCard;
    const of = (over: Partial<Parameters<typeof dayEntries>[0]>) => drawn(over).map((entry) => [entry.id, putBy(entry)]);
    const inPlan = (one: PlanCard) => [{ plan: one, workouts: [planned("p", 2)], logs: new Map() }];
    const race = { id: "race", name: "Crosul", raceOn: today, metres: 10_000, goalFinish: false, goalSeconds: null, resultSeconds: null };
    expect(of({ plans: inPlan(coached), races: [race], own: [own("a", "2027-01-08")], watch: [ran("r", "2027-01-05", 8240)] }).toSorted()).toEqual([["a", "own"], ["p", "coach"], ["r", "watch"], ["race", "race"]]);
    // Nobody leads it any more: it is the plan's, and no coach is named.
    expect(of({ plans: inPlan({ ...coached, coachStaffUserId: null, coachName: null } as PlanCard) })).toEqual([["p", "plan"]]);
  });

  it("one written as already done had no plan to keep to", () => {
    const [done, kept] = drawn({ own: [own("a", today, { outcome: "done", metres: 5000, plannedMetres: null }), own("b", today, { outcome: "done", metres: 5000 })] });
    expect([done.sum, kept.sum]).toEqual([
      { day: today, planned: null, written: 5000 },
      { day: today, planned: 8000, written: 5000 },
    ]);
  });
});
