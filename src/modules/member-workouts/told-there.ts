import type { ToldThere } from "@/modules/strava/described";
import type { DayEntry } from "./entries";

/**
 * What of a day's workout goes under its run on Strava (§1199): its name and what its runner wrote of it, never the coach's words or answer. Null for
 * what is no workout: a race, and a run only the watch knows.
 */
export function toldThere({ day, title, from }: Pick<DayEntry, "day" | "title" | "from">): ToldThere | null {
  if (from.by === "own") return { day, title, note: from.workout.note, at: from.workout.updatedAt };
  if (from.by !== "plan") return null;
  const { workout, log } = from;
  return { day, title, note: log?.note ?? null, at: log && log.updatedAt > workout.updatedAt ? log.updatedAt : workout.updatedAt };
}
