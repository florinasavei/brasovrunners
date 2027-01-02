import { createHash } from "node:crypto";
import type { Locale } from "@/i18n/routing";
import { addDays } from "@/modules/training/domain/week";
import type { WatchWorkout } from "../adapter";

/** How far ahead workouts go to the watch's calendar: today and the thirteen days after it. */
export const WATCH_DAYS = 14;
/** What a watch leads somebody through: a run. Strength is not one and a rest is nothing; a race goes from «Curse», where its runner wrote it (§1188), never from a plan. */
export const WATCH_KINDS = ["easy", "intervals", "tempo", "long"] as const;

/** In place of the digest: its person unticked this one (§1188), so it does not go. The two names of what is over there are empty once nothing is. */
export const KEPT_OUT = "off";
/** How long a «no» outlives the day it was said for: the run may have been moved weeks ahead, where it is out of sight here until its days come. */
const KEPT_OUT_DAYS = 366;

/** A workout of theirs on one of those days, by its own `title` here and in their `locale`. Not `open`: they wrote how it went, so whatever the watch says of it stays. */
export type DueWorkout = { source: string; title: string; locale: Locale; open: boolean; workout: WatchWorkout };
/** One the watch's calendar already has, or one kept out of it, as `member_watch_workouts` keeps it. */
export type WorkoutThere = { id: string; source: string; day: string; workoutRef: string; scheduleRef: string; fingerprint: string; sentAt: Date };
export type Differences = { send: DueWorkout[]; takeBack: WorkoutThere[]; forget: WorkoutThere[] };

/** What is added to every workout as it leaves (`stamped`, §1199) is no part of what it says, so it is counted here: one more, and all that is ahead goes once again. */
const STAMPS = 1;
export const fingerprintOf = (workout: WatchWorkout): string => createHash("sha256").update(`${STAMPS}${JSON.stringify(workout)}`).digest("base64url");

/**
 * What is left to do until the watch's calendar says what the site does (§1175): the soonest sent first; one deleted, moved or changed
 * here taken back, and sent again if it still stands; a day gone by only forgotten here, for it is the person's past over there. One its
 * person unticked is taken back and never sent, moved or not (§1188). Pure.
 */
export function differences(due: readonly DueWorkout[], there: readonly WorkoutThere[], today: string): Differences {
  const ours = new Map(due.map((one) => [one.source, one]));
  const keptOut = ({ fingerprint }: WorkoutThere) => fingerprint === KEPT_OUT;
  const keptStill = (one: WorkoutThere) => keptOut(one) && (ours.has(one.source) || (one.workoutRef === "" && one.day >= addDays(today, -KEPT_OUT_DAYS)));
  const over = (one: WorkoutThere) => one.day < today && !keptStill(one);
  const ahead = there.filter((one) => !over(one));
  const stands = (one: WorkoutThere) => {
    if (keptOut(one)) return one.workoutRef === "";
    const now = ours.get(one.source);
    return now !== undefined && (!now.open || fingerprintOf(now.workout) === one.fingerprint);
  };
  const settled = new Set(ahead.filter((one) => keptOut(one) || stands(one)).map(({ source }) => source));
  return {
    send: due.filter(({ source, open }) => open && !settled.has(source)).toSorted((a, b) => a.workout.day.localeCompare(b.workout.day)),
    takeBack: ahead.filter((one) => !stands(one)),
    forget: there.filter(over),
  };
}
