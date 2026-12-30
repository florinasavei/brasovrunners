import { intlLocale } from "@/i18n/dates";
import { toWallTimeInput, wallClockWeekday } from "./zoned-time";

const DAY_MS = 86_400_000;

/** The Monday of the instant's week on the wall clock of `timeZone`, as days since the epoch: two instants of one week share it. */
export function mondayOf(instant: Date, timeZone: string): number {
  const [year, month, day] = toWallTimeInput(instant, timeZone).slice(0, 10).split("-").map(Number);
  return Date.UTC(year, month - 1, day) / DAY_MS - (wallClockWeekday(instant, timeZone) - 1);
}

export type RunWeek<T> = { monday: number; when: "this" | "next" | "later"; runs: T[] };

/** The list cut where the week changes, Monday to Sunday, its order kept (§1159; the owner, 2026-12-30: «Aici vreau un separator pe saptamani»). */
export function cutByWeek<T extends { startsAt: Date; timezone: string }>(runs: readonly T[], now: Date): RunWeek<T>[] {
  const weeks: RunWeek<T>[] = [];
  for (const run of runs) {
    const monday = mondayOf(run.startsAt, run.timezone);
    const last = weeks.at(-1);
    if (last?.monday === monday) {
      last.runs.push(run);
      continue;
    }
    const ahead = monday - mondayOf(now, run.timezone);
    weeks.push({ monday, when: ahead <= 0 ? "this" : ahead === 7 ? "next" : "later", runs: [run] });
  }
  return weeks;
}

/** The week's days in words, Monday to Sunday: «4–10 ianuarie», «28 decembrie – 3 ianuarie». */
export function weekDays(monday: number, locale: string): string {
  const words = new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", timeZone: "UTC" });
  const [from, until] = [new Date(monday * DAY_MS), new Date((monday + 6) * DAY_MS)];
  // `formatRange` writes both years when the week crosses New Year, too long for a phone's line.
  return from.getUTCMonth() === until.getUTCMonth() ? words.formatRange(from, until) : `${words.format(from)} – ${words.format(until)}`;
}
