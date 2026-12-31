import { isDay } from "@/modules/training/domain/week";
import { CLUB_SHORT_NAME } from "@/theme/brand";

/**
 * A workout's sign over there (§1178; the owner wants it before the workout's name): the club's short name and the day it is for, in
 * brackets. A watch names the run after the workout it led, so the sign comes back with the run and says which one it was, even a day late.
 */
export const workoutSign = (day: string): string => `[${[CLUB_SHORT_NAME, ...day.split("-").reverse()].join("-")}]`;

/** The day a run's name says its workout was for; null when no day is in it. */
export function signedDay(name: string | null): string | null {
  const [, day, month, year] = /(?<!\d)(\d{2})-(\d{2})-(\d{4})(?!\d)/.exec(name ?? "") ?? [];
  const written = `${year}-${month}-${day}`;
  return year && isDay(written) ? written : null;
}
