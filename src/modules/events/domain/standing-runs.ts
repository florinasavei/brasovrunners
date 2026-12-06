import { isAtPlace } from "./same-place";
import { groupSeries, recurrenceOf, type SeriesMember, usualOf } from "./series";
import { toWallTimeInput } from "./zoned-time";

/**
 * When and where the club runs, for «Despre noi»'s «Când și unde alergăm» (§1078; the owner, 2026-12-06, choosing it: «vrem să
 * arate și informații utile»): every series of group runs among the upcoming dates that recurs every week or every two weeks
 * (`recurrenceOf`, §113), recognised as the listing recognises it (`groupSeries`), so the page and the calendar never disagree.
 * Each with the date to link — the soonest still going ahead — and the date that names its usual place (`usualOf`, §122): the
 * place most of its dates share, not a date moved elsewhere. A series whose coming dates are all cancelled is not running; a
 * one-off, a race, a monthly run or a weekly coffee is never one. Monday's first, then by the hour.
 *
 * Pure: the caller hands it the upcoming events it already reads (the listing's cached read), in any order.
 */
export type StandingRunCandidate = SeriesMember & { timezone: string; eventStatus: string; locationName: string | null; mapUrl: string | null };

export type StandingRun<T> = {
  /** Every date ahead, soonest first: what the rhythm is read from. */
  members: readonly T[];
  /** The soonest date still going ahead. */
  next: T;
  /** A date at the usual place, for its name and its map; null when most dates name none. */
  place: T | null;
};

export function standingRuns<T extends StandingRunCandidate>(upcoming: readonly T[]): StandingRun<T>[] {
  const runs: { run: StandingRun<T>; order: string }[] = [];
  for (const series of groupSeries(upcoming)) {
    if (!series.members.every((member) => member.type === "GROUP_RUN")) continue;
    const going = series.members.filter((member) => member.eventStatus !== "CANCELLED");
    if (going.length === 0) continue;
    const recurrence = recurrenceOf(series.members, going[0].timezone);
    if (recurrence.kind !== "weekly" && recurrence.kind !== "fortnightly") continue;
    const usual = usualOf(series.members);
    const place = usual.place ? (going.find((member) => member.locationName && isAtPlace(member, usual.place!)) ?? null) : null;
    const time = recurrence.time ?? toWallTimeInput(going[0].startsAt, going[0].timezone).slice(11, 16);
    runs.push({ run: { members: series.members, next: going[0], place }, order: `${recurrence.weekdays[0]} ${time}` });
  }
  return runs.sort((a, b) => a.order.localeCompare(b.order)).map(({ run }) => run);
}
