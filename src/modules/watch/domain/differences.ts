import { createHash } from "node:crypto";
import type { WatchWorkout } from "../adapter";

/** How far ahead workouts go to the watch's calendar: today and the thirteen days after it. */
export const WATCH_DAYS = 14;
/** What a watch leads somebody through: a run. Strength is not one, a rest is nothing, and a race is run by its own plan. */
export const WATCH_KINDS = ["easy", "intervals", "tempo", "long"] as const;

/** A workout of theirs on one of those days. Not `open`: they wrote how it went, so whatever the watch says of it stays. */
export type DueWorkout = { source: string; open: boolean; workout: WatchWorkout };
/** One the watch's calendar already has, as `member_watch_workouts` keeps it. */
export type WorkoutThere = { id: string; source: string; day: string; workoutRef: string; scheduleRef: string; fingerprint: string };
export type Differences = { send: DueWorkout[]; takeBack: WorkoutThere[]; forget: WorkoutThere[] };

export const fingerprintOf = (workout: WatchWorkout): string => createHash("sha256").update(JSON.stringify(workout)).digest("base64url");

/**
 * What is left to do until the watch's calendar says what the site does (§1175): the soonest sent first; one deleted, moved or changed
 * here taken back, and sent again if it still stands; a day gone by only forgotten here, for it is the person's past over there. Pure.
 */
export function differences(due: readonly DueWorkout[], there: readonly WorkoutThere[], today: string): Differences {
  const ours = new Map(due.map((one) => [one.source, one]));
  const [forget, ahead] = [there.filter(({ day }) => day < today), there.filter(({ day }) => day >= today)];
  const stands = ({ source, fingerprint }: WorkoutThere) => {
    const one = ours.get(source);
    return one !== undefined && (!one.open || fingerprintOf(one.workout) === fingerprint);
  };
  const standing = new Set(ahead.filter(stands).map(({ source }) => source));
  return {
    send: due.filter(({ source, open }) => open && !standing.has(source)).toSorted((a, b) => a.workout.day.localeCompare(b.workout.day)),
    takeBack: ahead.filter((one) => !stands(one)),
    forget,
  };
}
