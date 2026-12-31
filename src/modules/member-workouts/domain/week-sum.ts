import { measuredOver } from "./record";

/** What one thing on a day adds up to: `written` as its owner typed it, `planned` — null for a run nobody planned. */
export type DaySum = { day: string; planned: number | null; written: number };

/**
 * What some days come to (§1171, §1175): what was run — written, or measured by the watch, a day worth the larger of the two — of what was
 * planned. Beside a plan, a run nobody planned counts as what it came to, so the whole is never less than its parts; with none, there is
 * no plan to name and `planned` is 0. Pure.
 */
export function sumOfDays(days: readonly string[], entries: readonly DaySum[], measured: readonly { day: string; metres: number }[]): { done: number; planned: number } {
  const on = new Set(days);
  const ours = entries.filter(({ day }) => on.has(day));
  const written = ours.map(({ day, written: metres }) => ({ day, metres }));
  const over = [...measuredOver(written, measured.filter(({ day }) => on.has(day)))].map(([day, metres]) => ({ day, metres }));
  const planned = ours.reduce((all, one) => all + (one.planned ?? 0), 0);
  const unplanned = ours.filter((one) => one.planned === null).reduce((all, one) => all + one.written, 0);
  const toRun = new Set(ours.filter((one) => (one.planned ?? 0) > 0).map(({ day }) => day));
  return {
    done: sum(written) + sum(over),
    planned: planned === 0 ? 0 : planned + unplanned + sum(over.filter(({ day }) => !toRun.has(day))),
  };
}

const sum = (runs: readonly { metres: number }[]): number => runs.reduce((all, { metres }) => all + metres, 0);
