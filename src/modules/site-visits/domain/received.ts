import { z } from "zod";
import { countedPage } from "./pages";
import { isSiteName, VISIT_SOURCES } from "./source";
import type { PageView } from "./view";

/**
 * What the site accepts of a page view it is sent (§1126). The address is open to anybody, so nothing in a message is taken on
 * trust: the page has to be one of the site's own public addresses, written exactly as the site counts it, the source one of
 * ours, and another site's name a name and nothing longer. The server's half of `view.ts`, in a file of its own because a
 * visitor's browser has no use for it.
 */
const start = z.union([
  z.strictObject({ source: z.literal("site"), site: z.string().refine(isSiteName) }),
  z.strictObject({ source: z.enum(VISIT_SOURCES).exclude(["site"]) }),
]);
const page = z.string().max(300).refine((address) => countedPage(address) === address);
// A place is asked for a visit, so only with where it began.
const view = z.union([z.strictObject({ page, start: start.optional() }), z.strictObject({ page, start, place: z.literal(true) })]);

/** The longest message a page can send: its address, a source and a site's name. */
export const VIEW_MAX_LENGTH = 600;

export function parseView(text: string): PageView | null {
  if (text.length > VIEW_MAX_LENGTH) return null;
  try {
    return view.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Lets so many through in each minute of the clock and no more, counted by whoever holds it alone. */
export function minuteGate(most: number): (now: number) => boolean {
  let minute = 0;
  let passed = 0;
  return (now) => {
    const current = Math.floor(now / 60_000);
    if (current !== minute) [minute, passed] = [current, 0];
    passed += 1;
    return passed <= most;
  };
}

/**
 * A reader that says it is a program: a search engine's crawler, a link's preview, a monitor. Read where the request arrives and
 * kept nowhere. «Cubot» makes phones.
 */
const PROGRAM = /(?<!cu)bot\b|crawl|spider|slurp|headless|lighthouse|externalhit|preview|monitor|pingdom|curl|wget|python|java\/|axios|node/i;

export function isProgram(userAgent: string | null): boolean {
  return !userAgent || PROGRAM.test(userAgent);
}
