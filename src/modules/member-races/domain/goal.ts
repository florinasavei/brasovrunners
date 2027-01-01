/**
 * What a runner aims for at a race (§1180; the owner, of Gerar: «vreau să am 1:40 la semi, dar Gerarul e mai lung, deci trebuie să pot pune
 * și pace, și distanță»): a time, over the whole race or over a road distance in it, or a pace. One figure is kept, the time over the whole
 * race; the others are reckoned from it and the race's kilometres. Pure: the boxes in the browser, the save and the pages read the same.
 */

import { PACE_MAX, PACE_MIN, type WorkoutItem } from "@/modules/training/domain/workout";

/** The distances a road time is said at, in metres: «1:40 la semimaraton». */
export const ROAD_DISTANCES = { km5: 5_000, km10: 10_000, half: 21_097.5, marathon: 42_195 } as const;
export type RoadDistance = keyof typeof ROAD_DISTANCES;
export const ROAD_DISTANCE_NAMES = Object.keys(ROAD_DISTANCES) as RoadDistance[];

/** «21,6» or «21.6» kilometres as metres; null for anything else, an empty box too. */
export function metresTyped(typed: string): number | null {
  const km = typed.trim().replace(",", ".");
  const metres = /^\d{1,3}(\.\d{1,3})?$/.test(km) ? Math.round(Number(km) * 1000) : 0;
  return metres > 0 ? metres : null;
}

/** The time over `metres` at the pace that takes `seconds` over `over` metres. */
export const atThatPace = (seconds: number, over: number, metres: number): number => Math.round((seconds * metres) / over);

export type TypedGoal = { time: number | null; over: RoadDistance | null; pace: number | null; by: "time" | "pace" };

/** The time over the whole race that was typed: by the time or by the pace, whichever was written last. «km»: it cannot be told without the race's kilometres. */
export function goalFrom({ time, over, pace, by }: TypedGoal, metres: number | null): number | "km" | null {
  if (pace !== null && (time === null || by === "pace")) return metres === null ? "km" : atThatPace(pace, 1000, metres);
  if (time === null || over === null) return time;
  return metres === null ? "km" : atThatPace(time, ROAD_DISTANCES[over], metres);
}

/**
 * A kept goal, said back as a runner says it: over the road distance the race is about, when that is the round figure and the race's own is
 * not («1:40 la semimaraton», of 1:42:23 over 21.6 km); else over the whole race.
 */
export function goalAsSaid(seconds: number, metres: number | null): { seconds: number; over: RoadDistance | null } {
  const over = metres === null ? undefined : ROAD_DISTANCE_NAMES.find((name) => metres > ROAD_DISTANCES[name] * 0.9 && metres < ROAD_DISTANCES[name] * 1.15);
  if (metres === null || !over || seconds % 60 === 0) return { seconds, over: null };
  // The whole minute nearest to it, if that is what comes to the time kept: asked that way round, no second is lost between the two.
  const there = Math.round(atThatPace(seconds, metres, ROAD_DISTANCES[over]) / 60) * 60;
  return atThatPace(there, ROAD_DISTANCES[over], metres) === seconds ? { seconds: there, over } : { seconds, over: null };
}

/** How far either side of the pace wanted a watch stays quiet: one told a single pace would beep the whole way. */
const EITHER_SIDE = 5;

/** The race as a watch leads it (§1188): one run of its whole length at the pace its goal comes to. None without both, or where that is no runner's pace: then its kilometres go alone. */
export function raceStep(seconds: number | null, metres: number | null): WorkoutItem[] {
  if (seconds === null || metres === null) return [];
  const pace = atThatPace(seconds, metres, 1000);
  if (pace < PACE_MIN || pace > PACE_MAX) return [];
  return [{ type: "step", kind: "run", length: { by: "distance", metres }, pace: { from: Math.max(PACE_MIN, pace - EITHER_SIDE), to: Math.min(PACE_MAX, pace + EITHER_SIDE) }, note: null }];
}

export type Passing = { metres: number; seconds: number; at: "half" | "marathon" | "finish" | null };

/** The clock along the race at an even pace: every five kilometres (every one in a race of up to ten, every ten past fifty), the half and the marathon on the way, the finish. */
export function passingTimes(seconds: number, metres: number): Passing[] {
  const step = metres <= 10_000 ? 1000 : metres <= 50_000 ? 5000 : 10_000;
  const marks: Omit<Passing, "seconds">[] = Array.from({ length: Math.ceil(metres / step) - 1 }, (_, mark) => ({ metres: (mark + 1) * step, at: null }));
  // Not where the finish stands anyway: a race of 21.1 km is the half itself.
  for (const at of ["half", "marathon"] as const) if (metres - ROAD_DISTANCES[at] > 100) marks.push({ metres: ROAD_DISTANCES[at], at });
  marks.sort((one, other) => one.metres - other.metres);
  return [...marks, { metres, at: "finish" as const }].map((mark) => ({ ...mark, seconds: atThatPace(seconds, metres, mark.metres) }));
}
