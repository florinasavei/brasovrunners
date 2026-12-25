import { nextMidnightIn } from "@/i18n/dates";
import { RUN_TYPES } from "./event-type";
import { seriesKey, type SeriesMember } from "./series";

/**
 * The calendar's next-event panel's date (the facelift's phase 4): the soonest date still going
 * ahead among the upcoming rows the listing already reads (`cachedUpcomingEvents`, in any order)
 * that the page's own filters let through — so a calendar narrowed to special events leads with
 * the next special event, as the listing's lead follows its filters (§413). A cancelled date is
 * never the answer; a date already running (the read keeps an event until it ends) is, because it
 * is still on. Null when nothing is ahead, and the page draws no panel.
 *
 * Pure: the filters arrive as the caller's predicate.
 */
export function nextCalendarEvent<T extends { startsAt: Date; eventStatus: string }>(upcoming: readonly T[], passes: (event: T) => boolean): T | null {
  let soonest: T | null = null;
  for (const event of upcoming) {
    if (event.eventStatus === "CANCELLED" || !passes(event)) continue;
    if (!soonest || event.startsAt.getTime() < soonest.startsAt.getTime()) soonest = event;
  }
  return soonest;
}

/**
 * Whether an event has passed, so its page is one somebody reads too late (§1140): the club marked it completed, or its end is
 * behind — with no end typed, the midnight after its day, so a run somebody is only late for has not passed. A cancelled date
 * passes like any other; one whose date or hour is still to be announced (no `startsAt`, §533) only once it is marked completed.
 */
export function hasPassed(event: { eventStatus: string; startsAt: Date | null; endsAt: Date | null; timezone: string }, now: Date): boolean {
  if (event.eventStatus === "COMPLETED") return true;
  if (!event.startsAt) return false;
  return (event.endsAt ?? nextMidnightIn(event.startsAt, event.timezone)).getTime() <= now.getTime();
}

/**
 * What a passed event's page leads to (§1140): the next date of its own series, recognised as the listing recognises one
 * (`seriesKey`, §113), else the club's next run, a group run or a race, as the home page's «Următoarea alergare» reads it (§717).
 * Only a date still going ahead and not started: nobody can come to one that has. Null when nothing is ahead.
 */
export function nextAfter<T extends SeriesMember & { eventStatus: string }>(passed: Pick<SeriesMember, "type" | "title">, upcoming: readonly T[], now: Date): T | null {
  const ahead = upcoming.filter((event) => event.eventStatus === "SCHEDULED" && event.startsAt.getTime() > now.getTime());
  const series = seriesKey(passed);
  return nextCalendarEvent(ahead, (event) => seriesKey(event) === series) ?? nextCalendarEvent(ahead, (event) => RUN_TYPES.has(event.type));
}
