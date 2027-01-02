import type { MemberWorkout } from "@/db/schema/member-workouts";
import type { TrainingLog, TrainingWorkout } from "@/db/schema/training";
import { addDays } from "@/modules/training/domain/week";
import { isRunKind, type LogOutcome, type WorkoutKind } from "@/modules/training/fields";
import { coachOf, type PlanCard } from "@/modules/training/repository";
import type { DayState } from "@/modules/training/ui/CalendarParts";
import type { DayRace } from "@/modules/training/ui/OnTheDay";
import { plannedMetres } from "@/modules/training/ui/PlanWeek";
import type { PutBy } from "@/modules/training/ui/PutBy";
import type { TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import { pairRuns, type Planned } from "./domain/pairs";
import type { DaySum } from "./domain/week-sum";

/** A plan somebody is in, with its workouts and what they wrote at them. */
export type OwnPlan = { plan: PlanCard; workouts: readonly TrainingWorkout[]; logs: ReadonlyMap<string, TrainingLog> };

/**
 * One thing on one day of «Antrenamente», in one shape whoever put it there (§1177): the calendar, the day and the week draw the same list.
 * `metres` is what was run once it was, and what is planned until then; `run` is the watch's own telling of it.
 */
export type DayEntry = {
  id: string;
  day: string;
  kind: WorkoutKind;
  title: string;
  state: DayState;
  metres: number;
  run: WatchRunRow | null;
  sum: DaySum | null;
  from: { by: "race"; race: DayRace } | { by: "plan"; plan: PlanCard; workout: TrainingWorkout; log: TrainingLog | undefined } | { by: "own"; workout: MemberWorkout } | { by: "watch"; run: WatchRunRow };
};

/** Who put it there (§1190): a plan's is its coach's, for as long as the plan has one. */
export const putBy = ({ from }: DayEntry): PutBy => (from.by === "plan" && coachOf(from.plan) ? "coach" : from.by);

/**
 * What a run from elsewhere may be (`pairToldTwice`): the workouts, one they say they skipped being nobody's run, and the runs only the watch
 * knows, each found by its own distance alone.
 */
export const plannedAmong = (entries: readonly DayEntry[]): Planned[] =>
  entries.flatMap(({ id, day, title, kind, state, run, from }) => (from.by === "race" ? [] : [{ id, day, title, runs: from.by !== "watch" && isRunKind(kind) && state !== "skipped", run }]));

/** Everything between two days, in the order a day shows it: their races, their plans' workouts, their own, then the runs only the watch knows. */
export function dayEntries({
  from,
  to,
  today,
  own,
  plans,
  races,
  watch,
  locale,
  t,
}: {
  from: string;
  to: string;
  today: string;
  own: readonly MemberWorkout[];
  plans: readonly OwnPlan[];
  races: readonly DayRace[];
  watch: readonly WatchRunRow[];
  locale: string;
  t: TrainingWords;
}): DayEntry[] {
  const within = (day: string) => day >= from && day <= to;
  const measured = watch.filter((run) => within(run.day));
  const inPlans = plans.flatMap(({ plan, workouts, logs }) =>
    workouts
      .filter((workout) => workout.day !== null)
      .map((workout) => ({ plan, workout, day: addDays(plan.startsOn, workout.day as number), log: logs.get(workout.id), title: locale === "en" ? workout.titleEn : workout.titleRo }))
      .filter(({ day }) => within(day)),
  );
  const theirs = own.filter((workout) => within(workout.day)).map((workout) => ({ workout, title: workout.title ?? t(`kind.${workout.kind}`) }));
  // One they say they skipped is not what the watch measured that day.
  const pairs = pairRuns(
    [
      ...inPlans.map(({ workout, day, title, log }) => ({ id: workout.id, day, title, runs: isRunKind(workout.kind) && log?.outcome !== "skipped" })),
      ...theirs.map(({ workout, title }) => ({ id: workout.id, day: workout.day, title, runs: isRunKind(workout.kind) && workout.outcome !== "skipped" })),
    ],
    measured,
  );
  const runOf = (id: string) => measured.find((run) => run.id === pairs.get(id)) ?? null;
  const taken = new Set(pairs.values());
  // A ride's kilometres stand on its own line and in no sum of the run ones (§1195).
  const sumOf = (kind: WorkoutKind, sum: DaySum) => (isRunKind(kind) ? sum : null);
  // Nobody is asked how a rest went.
  const stateOf = (kind: WorkoutKind, outcome: LogOutcome | null | undefined, day: string, run: WatchRunRow | null): DayState => outcome ?? (run ? "done" : kind !== "rest" && day < today ? "open" : "ahead");
  const metresOf = (state: DayState, written: number | null | undefined, planned: number, run: WatchRunRow | null) => (state === "done" || state === "partly" ? Math.max(written ?? 0, run?.metres ?? 0) || planned : planned);
  return [
    ...races.filter((race) => within(race.raceOn)).map((race): DayEntry => ({ id: race.id, day: race.raceOn, kind: "race", title: race.name, state: race.raceOn < today || race.resultSeconds !== null ? "done" : "ahead", metres: race.metres ?? 0, run: null, sum: null, from: { by: "race", race } })),
    ...inPlans.map(({ plan, workout, day, log, title }): DayEntry => {
      const run = runOf(workout.id);
      const state = stateOf(workout.kind, log?.outcome, day, run);
      const planned = plannedMetres(workout);
      return { id: workout.id, day, kind: workout.kind, title, state, metres: metresOf(state, log?.metres, planned, run), run, sum: sumOf(workout.kind, { day, planned, written: log?.metres ?? 0 }), from: { by: "plan", plan, workout, log } };
    }),
    ...theirs.map(({ workout, title }): DayEntry => {
      const run = runOf(workout.id);
      const state = stateOf(workout.kind, workout.outcome, workout.day, run);
      // Written as already done: there was no plan to keep to.
      const planned = workout.outcome !== null && workout.plannedMetres === null ? null : plannedMetres(workout);
      return { id: workout.id, day: workout.day, kind: workout.kind, title, state, metres: metresOf(state, workout.metres, planned ?? 0, run), run, sum: sumOf(workout.kind, { day: workout.day, planned, written: workout.metres ?? 0 }), from: { by: "own", workout } };
    }),
    ...measured.filter((run) => !taken.has(run.id)).map((run): DayEntry => ({ id: run.id, day: run.day, kind: "easy", title: run.name ?? t("watch.run"), state: "done", metres: run.metres ?? 0, run, sum: null, from: { by: "watch", run } })),
  ];
}
