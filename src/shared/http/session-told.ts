/**
 * Whether somebody is signed in, told to the page's own script (§1177).
 *
 * The public pages are static, one copy for everybody, and Auth.js's cookie is closed to scripts, so the header cannot know by itself
 * that its reader has an account. The proxy knows, from the cookie's name alone, and says it beside every page it answers, in
 * `Server-Timing`: the one response header a browser hands to the page's script. Nothing is stored on the reader's device and nothing
 * more is asked of the server. A word for drawing a link and never a right: every page behind it asks who it is on the server
 * (BR-REQ-060-01).
 *
 * Said both ways, «in» and «out»: a page the browser kept and asks again about (a 304) keeps its old headers unless new ones come.
 */
export const SESSION_TOLD_HEADER = "Server-Timing";
const METRIC = "session";

export const sessionTold = (signedIn: boolean): string => `${METRIC};desc=${signedIn ? "in" : "out"}`;

/** What one answer said, or null for an answer that said nothing: a picture, a file, a browser that hands no such list. */
export function sessionHeard(told: readonly { name: string; description: string }[] | undefined): boolean | null {
  const said = told?.find(({ name }) => name === METRIC);
  return said ? said.description === "in" : null;
}
