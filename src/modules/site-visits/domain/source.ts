/**
 * Where a visit came from (§1126; the owner, 2026-12-22: «de unde vin vizitatorii, ce surse de trafic avem»), told from what the
 * browser says as the first page opens: the site or the app the link was on, and whether the address carries the mark Google Ads
 * or Facebook puts on a click. The mark's value is a click's own number and is never read: only that it is there. Pure.
 *
 * The names below are what the reader's `document.referrer` is compared with. None is an address this site opens or loads.
 */
export const VISIT_SOURCES = ["ads", "google", "search", "facebook", "instagram", "youtube", "strava", "whatsapp", "ai", "email", "site", "direct"] as const;
export type VisitSource = (typeof VISIT_SOURCES)[number];

/** How a visit began: its source and, for a site this file has no name for, that site's own name. */
export type VisitStart = { source: VisitSource; site?: string };

/** Google Ads' own marks on a click (auto-tagging, and its two for iOS). */
const AD_CLICK_MARKS = ["gclid", "gbraid", "wbraid", "gad_source"] as const;

/** A domain with every subdomain of it, or an Android app's own name. */
const KNOWN: readonly (readonly [VisitSource, readonly string[]])[] = [
  ["ai", ["chatgpt.com", "openai.com", "perplexity.ai", "claude.ai", "gemini.google.com", "copilot.microsoft.com"]],
  ["email", ["mail.google.com", "com.google.android.gm", "outlook.live.com", "outlook.office.com", "mail.yahoo.com"]],
  ["facebook", ["facebook.com", "messenger.com", "fb.com", "fb.me", "com.facebook.katana", "com.facebook.lite", "com.facebook.orca"]],
  ["instagram", ["instagram.com", "com.instagram.android"]],
  ["youtube", ["youtube.com", "youtu.be", "com.google.android.youtube"]],
  ["strava", ["strava.com", "strava.app.link", "com.strava"]],
  ["whatsapp", ["whatsapp.com", "wa.me", "com.whatsapp"]],
  ["google", ["com.google.android.googlequicksearchbox"]],
  ["search", ["bing.com", "duckduckgo.com", "search.yahoo.com", "ecosia.org", "search.brave.com", "startpage.com", "qwant.com", "yandex.com", "yandex.ru"]],
];

/**
 * Google's search under any country's ending: `google.com`, `google.ro`, `google.co.uk`. What Google keeps under a name of its own —
 * `calendar.google.com`, `docs.google.com` — is no search: it is a site like any other, and is shown by its name.
 */
const GOOGLE = /^google\.[a-z]{2,3}(\.[a-z]{2})?$/;

/** What a campaign link's `utm_source` may say; any other word in it is somebody's own text and is not read further. */
const CAMPAIGNS: ReadonlyMap<string, VisitSource> = new Map([
  ["google", "google"],
  ["facebook", "facebook"],
  ["fb", "facebook"],
  ["instagram", "instagram"],
  ["ig", "instagram"],
  ["youtube", "youtube"],
  ["strava", "strava"],
  ["whatsapp", "whatsapp"],
  ["newsletter", "email"],
  ["email", "email"],
  ["chatgpt.com", "ai"],
  ["perplexity", "ai"],
]);

/** A site's or an app's name: letters, digits, dots and dashes, ending in a word and never in a number, so no IP address is one. */
const SITE_NAME = /^(?=.{4,100}$)[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]*$/;

export function isSiteName(value: string): boolean {
  return SITE_NAME.test(value);
}

/** The site or the app a referrer names, without its `www.`; null for none, for an address with no public name and for anything else. */
export function siteOf(referrer: string): string | null {
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return null;
  }
  if (!["https:", "http:", "android-app:"].includes(url.protocol)) return null;
  const name = url.hostname.toLowerCase().replace(/^www\./, "");
  return isSiteName(name) ? name : null;
}

function knownSource(site: string): VisitSource | null {
  for (const [source, names] of KNOWN) {
    if (names.some((name) => site === name || site.endsWith(`.${name}`))) return source;
  }
  return GOOGLE.test(site) ? "google" : null;
}

/**
 * A visit's beginning: an ad's click first, then the site with the link, then a campaign's own word, then the mark Facebook leaves —
 * in that order, because Instagram puts Facebook's mark on its links too, beside its own word.
 */
export function visitStart(referrer: string, search: string): VisitStart {
  const query = new URLSearchParams(search);
  if (AD_CLICK_MARKS.some((mark) => query.has(mark))) return { source: "ads" };
  const site = siteOf(referrer);
  const known = site ? knownSource(site) : null;
  if (known) return { source: known };
  const campaign = CAMPAIGNS.get(query.get("utm_source")?.trim().toLowerCase() ?? "");
  if (campaign) return { source: campaign };
  if (query.has("fbclid")) return { source: "facebook" };
  return site ? { source: "site", site } : { source: "direct" };
}
