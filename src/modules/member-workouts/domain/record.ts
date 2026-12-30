import { addDays, mondayOf } from "@/modules/training/domain/week";

/**
 * «Evidența mea» (§1171): the kilometres somebody ran — in the workouts they put in themselves and in their plans' — by the week,
 * the month and the year of a day. A workout with no distance (strength, a run nobody measured) is counted, at nothing. Pure.
 */
export type Run = { day: string; metres: number };
export type RecordSum = { metres: number; workouts: number };
export type RecordWeek = RecordSum & { monday: string };
export type TrainingRecord = { week: RecordSum; month: RecordSum; year: RecordSum; weeks: RecordWeek[] };

export const RECORD_WEEKS = 12;

/** The first day the record needs: the oldest of its twelve weeks, or the first of January. */
export function recordSince(today: string): string {
  const oldest = addDays(mondayOf(today), -7 * (RECORD_WEEKS - 1));
  const january = `${today.slice(0, 4)}-01-01`;
  return oldest < january ? oldest : january;
}

function sumOf(runs: readonly Run[], counts: (day: string) => boolean): RecordSum {
  const counted = runs.filter((run) => counts(run.day));
  return { metres: counted.reduce((sum, run) => sum + run.metres, 0), workouts: counted.length };
}

export function trainingRecord(runs: readonly Run[], today: string): TrainingRecord {
  const thisMonday = mondayOf(today);
  const inWeek = (monday: string) => sumOf(runs, (day) => day >= monday && day <= addDays(monday, 6));
  return {
    week: inWeek(thisMonday),
    month: sumOf(runs, (day) => day.startsWith(today.slice(0, 7))),
    year: sumOf(runs, (day) => day.startsWith(today.slice(0, 4))),
    weeks: Array.from({ length: RECORD_WEEKS }, (_, index) => {
      const monday = addDays(thisMonday, -7 * (RECORD_WEEKS - 1 - index));
      return { monday, ...inWeek(monday) };
    }),
  };
}
