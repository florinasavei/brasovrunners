"use client";

import { useSyncExternalStore } from "react";
import { type CalendarDayWords, CLUB_TIME_ZONE, calendarDayIn, capitalizeFirst, composeCalendarDay } from "@/i18n/dates";

/**
 * The words of «Cronologie» that depend on the day (§1081): «Azi»'s date and each year's «acum N ani». The page is static, kept by
 * the CDN up to a day (§549), so the server's day may be yesterday's by the time somebody reads it: here the browser says which
 * day it is in the club's zone. While the page hydrates, the server's day and words, so nothing jumps; after it, the browser's.
 * The words come from the server: the island formats no date itself (`composeCalendarDay`), and of the years it only picks.
 * Nothing changes at midnight under an open page: the next one reads the new day.
 */
const unchanging = () => () => {};

/** The club's day, `YYYY-MM-DD`: never before the server's, which a browser's clock set in the past cannot move back. */
function useClubDay(serverDay: string): string {
  const day = useSyncExternalStore(
    unchanging,
    () => calendarDayIn(new Date(), CLUB_TIME_ZONE),
    () => serverDay,
  );
  return day > serverDay ? day : serverDay;
}

/** Today's date, «Luni, 7 dec. 2026»: the server's words on its own day, else composed from its day words. */
export function TimelineToday({ serverDay, serverWords, dayWords, locale }: { serverDay: string; serverWords: string; dayWords: CalendarDayWords; locale: string }) {
  const day = useClubDay(serverDay);
  const words = day === serverDay ? serverWords : capitalizeFirst(composeCalendarDay(day, dayWords), locale);
  return <time dateTime={day}>{words || serverWords}</time>;
}

/** A year's «acum N ani» as of the server's year, or as of the next once the browser is in it: a page kept over New Year's night. */
export function TimelineYearsAgo({ serverDay, words }: { serverDay: string; words: readonly [thisYear: string, nextYear: string] }) {
  const day = useClubDay(serverDay);
  return <>{day.slice(0, 4) > serverDay.slice(0, 4) ? words[1] : words[0]}</>;
}
