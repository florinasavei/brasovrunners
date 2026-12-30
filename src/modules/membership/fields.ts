/** The boxes of «Vreau să fiu membru» (§1165), as the table's checks bound them. Pure: the page reads the limits. */
export const REQUEST_NAME_MAX = 200;
export const REQUEST_ABOUT_MAX = 500;

/** What a press on the request page says when it is back: one code in the address (`?request=`), never a name. */
export const REQUEST_OUTCOMES = ["sent", "saved", "withdrawn", "wrong", "closed"] as const;
export type RequestOutcome = (typeof REQUEST_OUTCOMES)[number];

export function readRequestOutcome(value: string | string[] | undefined): RequestOutcome | null {
  return typeof value === "string" && (REQUEST_OUTCOMES as readonly string[]).includes(value) ? (value as RequestOutcome) : null;
}
