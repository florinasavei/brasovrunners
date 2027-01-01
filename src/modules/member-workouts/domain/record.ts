import { addDays, mondayOf } from "@/modules/training/domain/week";

/**
 * «Evidența mea» (§1171): the kilometres somebody ran — in the workouts they put in themselves and in their plans' — by the week,
 * the month and the year of a day. A workout with no distance (the gym, a run nobody measured) is counted, at nothing. Pure.
 */
export type Run = { day: string; metres: number; /** Trained and not run (the gym, yoga, a ride): a watch's runs never take its place. */ aside?: boolean };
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

function byDay(runs: readonly Run[]): Map<string, number> {
  const sums = new Map<string, number>();
  for (const { day, metres } of runs) sums.set(day, (sums.get(day) ?? 0) + metres);
  return sums;
}

/** By day, the metres a watch measured over what its owner wrote (§1175). A run both of them tell of is one run: a day is worth the larger of the two sums, never both. */
export function measuredOver(written: readonly Run[], watch: readonly Run[]): Map<string, number> {
  const wrote = byDay(written);
  return new Map([...byDay(watch)].map(([day, metres]) => [day, Math.max(0, metres - (wrote.get(day) ?? 0))]));
}

/** What was trained, told by both: on a day the watch says more, its runs stand in for the written ones. */
export function withWatch(written: readonly Run[], watch: readonly Run[]): Run[] {
  const over = measuredOver(written, watch);
  const ran = new Set(written.filter((run) => !run.aside).map(({ day }) => day));
  const byWatch = (day: string) => over.has(day) && ((over.get(day) as number) > 0 || !ran.has(day));
  return [...written.filter((run) => run.aside || !byWatch(run.day)), ...watch.filter((run) => byWatch(run.day))];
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
