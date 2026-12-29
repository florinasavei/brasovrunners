import { publicListClosesAt, publicListStillOpen } from "@/modules/deadlines/domain/deadlines";
import type { Deadlines } from "@/modules/deadlines/domain/deadlines";
import { RETENTION_PERIODS } from "@/modules/jobs/domain/retention-periods";
import { eventTakesResults } from "./event-type";

/**
 * The event facts the cheap test reads — all of them on the listing's row (`PublicEvent`) and on the event page's.
 * `startsAt` is null while the event's date is to be announced (§533): such an event has no results to show.
 */
export type ResultsOpenEvent = {
  type: string;
  resultsPublished: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
};

/** What a published ranking shows at a moment: its rows with the names the rule gives them, its rows by race number alone, or nothing. */
export type ResultsShown = "named" | "byNumber" | null;

/**
 * What the clock leaves of a published ranking (§1153; the owner, 2026-12-28, the anniversary run's gone from its page: «de ce ai scos
 * clasamentul de aici boss??»). Nothing before the race starts. From then to the end of the public list's period (§421) the rows with
 * their names. After it the names are gone and, **only while the notice in force says the ranking stays** (`{{resultsByNumber}}`,
 * `staysByNumber`), the same rows by race number, for as long as the club keeps the results at all: until the day the sweep may take them
 * (`RETENTION_PERIODS.registrationsYearsAfterEvent`, the notice's section 7), whether it has run or not — so the one row a held
 * registration keeps longer (§556) is never left alone on the page. Under any other notice, nothing after the period, as before.
 */
export function resultsShownAt(event: { startsAt: Date; endsAt: Date | null }, now: Date, deadlines: Pick<Deadlines, "publicListDays">, staysByNumber: boolean): ResultsShown {
  if (now.getTime() < event.startsAt.getTime()) return null;
  if (publicListStillOpen(event, now, deadlines)) return "named";
  const keptUntil = new Date(event.startsAt.getTime());
  keptUntil.setUTCFullYear(keptUntil.getUTCFullYear() + RETENTION_PERIODS.registrationsYearsAfterEvent);
  return staysByNumber && now.getTime() < keptUntil.getTime() ? "byNumber" : null;
}

/**
 * A ranking's rows once the names have left (§1153): the place, the number, the time and the category stay. Gone with the name are the two
 * other things on a row that can say who ran — the Strava link and «Comentariu public», which the club writes in its own words.
 */
export function withoutNames<Row extends { name: string | null; stravaActivityUrl: string | null; publicNote: string | null }>(rows: readonly Row[]): Row[] {
  return rows.map((row) => ({ ...row, name: null, stravaActivityUrl: null, publicNote: null }));
}

/**
 * Whether an event's published results are **on show** at `now` (§809, race results part 2), with names or by number: the cheap half
 * of the rule `readPublicEventResults` applies — a race, the Administrator's tick, and what the clock leaves (`resultsShownAt`).
 * Pure, so the listing's «Clasament» chip and the page's holds read the very test the page's section does, never a second opinion.
 *
 * It does **not** know what the privacy notice and the terms in force say of the results, because those are cached reads the caller
 * makes once for a whole page (`readResultsGates`); the chip and the section both ask for them and pass `gates` here. An event whose
 * date is to be announced has no start, so no results.
 */
export function resultsOnShow(event: ResultsOpenEvent, now: Date, deadlines: Pick<Deadlines, "publicListDays">, gates: { noticeDescribes: boolean; termsDescribe: boolean; staysByNumber: boolean }): boolean {
  if (!gates.noticeDescribes || !gates.termsDescribe) return false;
  if (!event.resultsPublished || !eventTakesResults(event.type)) return false;
  if (event.startsAt === null) return false;
  return resultsShownAt({ startsAt: event.startsAt, endsAt: event.endsAt }, now, deadlines, gates.staysByNumber) !== null;
}

/**
 * How long an ended race leads the site with its results (§1031: the listing's first card, the home page's «Vezi clasamentul»):
 * a week from its end, then it is a past race like any other, in «Alergări trecute» with its «Clasament» chip, and its results
 * stay public for the whole period (§1092 — the owner, 2026-12-09, the anniversary run still first 18 days after it: «modifică
 * să nu mai fie asta primul»).
 */
export const RESULTS_LEAD_DAYS = 7;

/** The instant an ended race stops leading the site: `RESULTS_LEAD_DAYS` after its end, or its start when it has none. */
export function resultsLeadEndsAt(event: { startsAt: Date; endsAt: Date | null }): Date {
  return new Date((event.endsAt ?? event.startsAt).getTime() + RESULTS_LEAD_DAYS * 24 * 60 * 60_000);
}

/**
 * The instants at which an event's results page changes by the clock alone — when the race starts (a page made before it
 * would hold no section) and when the public list's period ends (the names go, and the section with them unless the ranking
 * stays by number, §421, §1153). The page and the listing hold themselves until the first of these still ahead (`holdPageUntil`),
 * so a static copy is made again then. The end of the third year is no instant here: a page is never kept longer than a day.
 */
export function resultsClockInstants(event: Pick<ResultsOpenEvent, "startsAt" | "endsAt">, deadlines: Pick<Deadlines, "publicListDays">): Date[] {
  if (event.startsAt === null) return [];
  return [event.startsAt, publicListClosesAt({ startsAt: event.startsAt, endsAt: event.endsAt }, deadlines)];
}
