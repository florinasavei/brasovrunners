import type { TrainingLog, TrainingWorkout } from "@/db/schema/training";
import type { Locale } from "@/i18n/routing";
import type { SeenOnDay } from "@/modules/member-workouts/seen";
import { addDays, daysBetween } from "../domain/week";
import type { TrainingWords } from "../workout-words";
import type { DayState, OnDay } from "./CalendarParts";
import type { DayRace } from "./OnTheDay";
import { plannedMetres } from "./PlanWeek";

/**
 * What a whole plan is drawn from, as a calendar or as a tree (§1190): `logs` are its reader's own words in it, `races` their own races, and
 * `followed` says they are in it. Read by its coach, the words are those of whoever is followed, and `seen` what that person put in alone (§1195).
 */
export type WholePlan = { startsOn: string; weeks: number; workouts: readonly TrainingWorkout[]; logs: ReadonlyMap<string, TrainingLog>; races?: readonly DayRace[]; seen?: readonly SeenOnDay[]; followed: boolean; today: string; locale: Locale; t: TrainingWords };

export const titleOf = (workout: Pick<TrainingWorkout, "titleRo" | "titleEn">, locale: Locale): string => (locale === "en" ? workout.titleEn : workout.titleRo);

/** How a workout stands for whoever follows the plan; for anybody else it is only planned. */
export function stateOf(workout: TrainingWorkout, { startsOn, logs, followed, today }: Pick<WholePlan, "startsOn" | "logs" | "followed" | "today">): DayState {
  const outcome = logs.get(workout.id)?.outcome;
  return outcome ?? (followed && workout.kind !== "rest" && addDays(startsOn, workout.day ?? 0) < today ? "open" : "ahead");
}

/** What stands on one of the plan's days: what was run of it once it was, what is planned until then; a race of the reader's own where the plan has none. */
export function onPlanDay(day: number, plan: Omit<WholePlan, "t">): OnDay[] {
  const ofDay = plan.workouts.filter((workout) => workout.day === day);
  const own = ofDay.some(({ kind }) => kind === "race") ? [] : (plan.races ?? []).filter((race) => race.raceOn === addDays(plan.startsOn, day));
  return [
    ...own.map((race): OnDay => ({ id: race.id, kind: "race", title: race.name, metres: race.metres ?? 0, state: "ahead" })),
    ...ofDay.map((workout): OnDay => {
      const state = stateOf(workout, plan);
      const ran = state === "done" || state === "partly" ? plan.logs.get(workout.id)?.metres : null;
      return { id: workout.id, kind: workout.kind, title: titleOf(workout, plan.locale), metres: ran || plannedMetres(workout), state };
    }),
    ...(plan.seen ?? []).filter((one) => one.day === addDays(plan.startsOn, day)),
  ];
}

/** The race a plan leads to: the last one its coach put in it, else the last of the reader's own on its days. */
export function raceOfPlan({ startsOn, weeks, workouts, races = [], locale }: Omit<WholePlan, "t">): { day: number; name: string; metres: number } | null {
  const planned = workouts.findLast(({ kind }) => kind === "race");
  if (planned) return { day: planned.day ?? 0, name: titleOf(planned, locale), metres: plannedMetres(planned) };
  const own = races.map((race) => ({ day: daysBetween(startsOn, race.raceOn), name: race.name, metres: race.metres ?? 0 })).filter(({ day }) => day >= 0 && day < weeks * 7);
  return own.reduce<(typeof own)[number] | null>((last, race) => (last && last.day > race.day ? last : race), null);
}
