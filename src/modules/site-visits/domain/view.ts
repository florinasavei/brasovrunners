import { countedPage } from "./pages";
import { siteOf, visitStart, type VisitStart } from "./source";

/**
 * One page opened, as the browser tells the site (§1126): its address and, when the page begins a visit, where the visit came
 * from. This is all of it — no number the visitor could be known by on the next page, nothing about the device. `place` is on a visit's
 * first page while the privacy notice in force says that the site has a visit's town looked up (§1138): it says that it may, not where.
 */
export type PageView = { page: string; start?: VisitStart; place?: true };

/** What the browser knows as a page opens, read once by `ui/VisitCounter.tsx`. */
export type OpenedPage = {
  pathname: string;
  /** `location.search`: looked at for an ad's or a campaign's mark and for an email's own secret, never sent. */
  search: string;
  referrer: string;
  /** `location.hostname`, so a page reached from another page of the site is told apart. */
  hostname: string;
  /** `PerformanceNavigationTiming.type`: "navigate", "reload", "back_forward" or "prerender". */
  navigation: string;
  /** Whether this browser tab, since it loaded, has counted no page yet. */
  first: boolean;
  /** `refusesCounting`: the reader said not to count them (GDPR, art. 21(5)). */
  refuses: boolean;
  /** `navigator.webdriver`: a browser a program drives, the end-to-end suite's among them. */
  driven: boolean;
  /** Whether the privacy notice in force says that a visit's town is looked up (`on-site.ts`). */
  places: boolean;
};

/** Whether the reader's browser says not to count them, by either of the two settings one may have. */
export function refusesCounting(browser: { globalPrivacyControl?: boolean; doNotTrack?: string | null }): boolean {
  return browser.globalPrivacyControl === true || browser.doNotTrack === "1";
}

/**
 * The keys under which an email's link brings a secret of its own to a public page (`notifications/render.ts`): the invitation to
 * volunteer, and the declaration somebody signed. Opened with one, the page is that person's and is not counted.
 */
const PERSONAL_KEYS = ["invite", "declaratie"] as const;

/** Where the team signs in (`AGENTS.md` §13). The backoffice is not counted, so the first public page opened from it still names this. */
const TEAM_SIGN_IN = ".zitadel.cloud";

/** Whether the page was opened from another page of this site, or by somebody of the team who has just signed in. */
function fromInside({ referrer, hostname }: OpenedPage): boolean {
  const site = siteOf(referrer);
  return site === hostname.toLowerCase().replace(/^www\./, "") || site?.endsWith(TEAM_SIGN_IN) === true;
}

/**
 * What to tell the site about a page just opened, or null for nothing at all.
 *
 * A visit begins with the first page of a tab reached from outside: from another site, from an app, or by its address alone. A
 * reload, the back button and a page opened from another page of the site go on with the visit they belong to. With nothing kept
 * in the browser that is as near as it gets, and it leans low: a tab left open overnight and used again is still one visit.
 */
export function viewOf(opened: OpenedPage): PageView | null {
  if (opened.driven || opened.refuses) return null;
  const page = countedPage(opened.pathname);
  if (!page) return null;
  const query = new URLSearchParams(opened.search);
  if (PERSONAL_KEYS.some((key) => query.has(key))) return null;
  const goesOn = !opened.first || opened.navigation === "reload" || opened.navigation === "back_forward" || fromInside(opened);
  return goesOn ? { page } : { page, start: visitStart(opened.referrer, opened.search), ...(opened.places ? { place: true } : {}) };
}
