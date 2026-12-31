/** What a press about a profile says when its page is back (§1176): one code in the address (`?profile=`), never a name. */
export const PROFILE_OUTCOMES = ["saved", "stopped", "restarted", "wrong"] as const;
export type ProfileOutcome = (typeof PROFILE_OUTCOMES)[number];

export function readProfileOutcome(value: string | string[] | undefined): ProfileOutcome | null {
  return typeof value === "string" && (PROFILE_OUTCOMES as readonly string[]).includes(value) ? (value as ProfileOutcome) : null;
}
