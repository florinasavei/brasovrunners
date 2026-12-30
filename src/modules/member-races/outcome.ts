/** What a press on «Curse» says when the page is back (§1162): one code in the address (`?race=`), never a name or a date. */
export const RACE_OUTCOMES = ["saved", "deleted", "wrong", "tooMany", "gone"] as const;
export type RaceOutcome = (typeof RACE_OUTCOMES)[number];
export const RACE_OUTCOME_ANCHOR = "race-outcome";

export function readRaceOutcome(value: string | string[] | undefined): RaceOutcome | null {
  return typeof value === "string" && (RACE_OUTCOMES as readonly string[]).includes(value) ? (value as RaceOutcome) : null;
}
