/**
 * A phone glides down to what a page is for (§1139; the owner, 2026-12-25: “On mobile, I want the page to scroll down a bit so I
 * can see the runs first”, «Dar vreau gen slow scroll», «Și pe calendar la fel»): «Alergări» to its first card, «Calendar» to
 * its month. What stands above stays there, one swipe up. The decisions, apart from the browser; `ArrivalScroll` does the rest.
 */

/** What each page glides to. */
export const RUNS_ID = "runs";
export const MONTH_ID = "month";

/** Below the theme's `sm`: a phone. */
export const PHONE_QUERY = "(max-width:599.95px)";

/** The page stands still this long first, so what is above is seen, then takes this long to glide. */
export const GLIDE_WAIT_MS = 700;
export const GLIDE_MS = 1600;

/** How far along the way the page is, 0 to 1: slow at both ends. */
export function glideProgress(elapsedMs: number): number {
  const part = Math.min(1, Math.max(0, elapsedMs / GLIDE_MS));
  return (1 - Math.cos(Math.PI * part)) / 2;
}

export type Arrival = {
  phone: boolean;
  /** The address names a place of its own (`#…`). */
  hash: string;
  /** Back or Forward, or a reload: the browser puts the reader where they were. */
  returned: boolean;
  /** The same page a moment ago, under another address: a filter cleared, the month's arrows. */
  samePage: boolean;
};

export function glidesOn({ phone, hash, returned, samePage }: Arrival): boolean {
  return phone && hash === "" && !returned && !samePage;
}
