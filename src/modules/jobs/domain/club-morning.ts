import { CLUB_TIME_ZONE, nextMidnightIn } from "@/i18n/dates";
import { fromWallTimeInput, toWallTimeInput } from "@/modules/events/domain/zoned-time";

/**
 * «Once a day, in the morning» for a step of the maintenance job (§775, §1136): the first run at or after 08:00 on the club's clock
 * makes the day's look, and no other run that day does. Whatever it has to say is then read in the morning and not at 03:00, and a
 * job that may run every fifteen minutes asks one question a day.
 *
 * The step keeps the mark itself, an instant in its own `platform_settings` row, written before the work: a look that fails is
 * tried again the next morning, not at every ping in between (§479).
 */
export const CLUB_MORNING_HOUR = 8;

/** The same hour as a sentence writes it, «08:00»: read from the one constant, never typed twice. */
export const CLUB_MORNING_CLOCK = `${String(CLUB_MORNING_HOUR).padStart(2, "0")}:00`;

/**
 * 08:00 on the club's wall clock, the day `now` falls on there: 05:00Z in summer time, 06:00Z in winter, so the hour holds across
 * the two changes of the clock (the wall clock, never «plus 24 hours»; the changes happen between 03:00 and 04:00, so 08:00 is
 * never in a gap or an overlap).
 */
export function clubMorning(now: Date): Date {
  const today = toWallTimeInput(now, CLUB_TIME_ZONE).slice(0, 10);
  const opens = fromWallTimeInput(`${today}T${CLUB_MORNING_CLOCK}`, CLUB_TIME_ZONE);
  if (!opens) throw new Error(`cannot place ${CLUB_MORNING_CLOCK} on ${today} in ${CLUB_TIME_ZONE}`);
  return opens;
}

/** The first club morning strictly after `now`: what the job's plan waits for (`next-work.ts`), so an idle day still has its look. */
export function nextClubMorning(now: Date): Date {
  const today = clubMorning(now);
  return today.getTime() > now.getTime() ? today : clubMorning(nextMidnightIn(now, CLUB_TIME_ZONE));
}

/** Whether it is the look's turn: today's 08:00 has come and no look was made since. Never looked (`null`) is due from the first morning. */
export function morningLookDue(lookedAt: string | null, now: Date): boolean {
  const opens = clubMorning(now).getTime();
  return now.getTime() >= opens && (lookedAt === null || Date.parse(lookedAt) < opens);
}
