import { toWallTimeInput, wallClockWeekday } from "./zoned-time";

/** The Monday of the instant's week on the wall clock of `timeZone`, as days since the epoch: two instants of one week share it. */
function mondayOf(instant: Date, timeZone: string): number {
  const [year, month, day] = toWallTimeInput(instant, timeZone).slice(0, 10).split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000 - (wallClockWeekday(instant, timeZone) - 1);
}

/**
 * The runs of a standing series (§122) left in the current week, Monday to Sunday (§1161; the owner, 2026-12-29: «ar trebui sa apra doar cele
 * pe saptamana in curs»); once the week has none left, those of the first week that has one, `later` saying so. Soonest first.
 */
export function recurringRunsThisWeek<T extends { startsAt: Date; timezone: string; seriesCadence: string | null }>(upcoming: readonly T[], now: Date): { runs: T[]; later: boolean } {
  const recurring = upcoming.filter((event) => event.seriesCadence !== null).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const [first] = recurring;
  if (!first) return { runs: [], later: false };
  const week = mondayOf(first.startsAt, first.timezone);
  return { runs: recurring.filter((event) => mondayOf(event.startsAt, event.timezone) === week), later: week > mondayOf(now, first.timezone) };
}
