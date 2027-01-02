/**
 * The plan's calendar (§1162): a plan starts on a Monday and a workout sits on a day counted from it (0 = the first Monday).
 * Days are `YYYY-MM-DD` strings, the club's local days, moved in UTC so no clock change shifts one. Pure.
 */
export const PLAN_WEEKS_MAX = 30;
const DAY_MS = 86_400_000;

function asUtc(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

export function isDay(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(asUtc(value)) && new Date(asUtc(value)).toISOString().startsWith(value);
}

/** The days a box takes (§1174): a year typed as «0027» is a slip, not a day. */
export const FIRST_DAY = "2000-01-01";
export const LAST_DAY = "2099-12-31";

export function addDays(day: string, count: number): string {
  return new Date(asUtc(day) + count * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((asUtc(to) - asUtc(from)) / DAY_MS);
}

/** The Monday of a day's week: a coach picks any day, the plan starts on its Monday. */
export function mondayOf(day: string): string {
  return addDays(day, -((new Date(asUtc(day)).getUTCDay() + 6) % 7));
}

/** Which week of the plan a day is in, from 0; before the start it is the first, after the end the last. */
export function weekOfPlan(startsOn: string, weeks: number, today: string): number {
  return Math.min(Math.max(Math.floor(daysBetween(startsOn, today) / 7), 0), weeks - 1);
}

/** What of a week goes in the next one too (§1194): all but its race, on the days with nothing on them there. */
export function toRepeat<W extends { day: number | null; kind: string }>(workouts: readonly W[], week: number): (W & { day: number })[] {
  const taken = new Set(workouts.map(({ day }) => day));
  return workouts.filter((workout): workout is W & { day: number } => workout.day !== null && workout.kind !== "race" && Math.floor(workout.day / 7) === week && !taken.has(workout.day + 7));
}

export type PlanPhase = "ahead" | "running" | "ended";

export function planPhase(startsOn: string, weeks: number, today: string): PlanPhase {
  const day = daysBetween(startsOn, today);
  return day < 0 ? "ahead" : day < weeks * 7 ? "running" : "ended";
}
