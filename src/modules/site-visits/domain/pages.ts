import { type Locale, routing } from "@/i18n/routing";
import { adTagAllowedOn } from "@/modules/ad-measurement/domain/pages";

/**
 * Which page a visit is counted on, and the one address it is counted under (§1126).
 *
 * **An allow-list.** Only an address the routing table knows as a public page is counted. A link with a letter missing — an
 * email's own link cut short, its secret still in it — is a 404 like any other, and its address never leaves the browser.
 * Never on a personal page an email's link opens, on the pages of a person's registrations, in the members' zone, at the sign-in or
 * in the backoffice: the Google Ads tag's own refusals (`adTagAllowedOn`, §1111), asked here so the two never drift.
 *
 * The browser asks before it sends and the server asks again before it forwards, so what is kept is one of the site's own
 * addresses whatever a stranger posts. The query is never part of it.
 */

/** A slug as the platform writes one. */
const SLUG = /^[a-z0-9-]{1,200}$/;

type PublicPage = { route: string; locale: Locale; segments: string[]; /** Whether an address may go on after it: the calendar's periods, `/ro/calendar/2026-10/list` (§574). */ goesOn: boolean };

function publicPages(): PublicPage[] {
  const pathnames = routing.pathnames as Record<string, string | Record<string, string>>;
  return Object.entries(pathnames).flatMap(([route, shown]) =>
    routing.locales
      .map((locale) => ({ locale, address: `/${locale}${typeof shown === "string" ? shown : shown[locale]}` }))
      // A parameter that is not a slug is a token, a code or a row's id: never a public page's.
      .filter(({ address }) => !/\[(?!slug\])/.test(address) && adTagAllowedOn(address))
      .map(({ locale, address }) => ({ route, locale, segments: address.split("/").filter(Boolean), goesOn: route === "/calendar" })),
  );
}

const PUBLIC_PAGES = publicPages();

/** One of the site's public pages: the address it is counted under, its internal route, its language and, where it has one, its slug. */
export type CountedPage = { address: string; route: string; locale: Locale; slug: string | null };

/**
 * The public page an address is, or null when it is none and is not counted. A calendar's month, year and list are the calendar's
 * own page: one row on «Vizitatori», never one a month.
 */
export function publicPageOf(pathname: string): CountedPage | null {
  const asked = pathname.split("/").filter(Boolean);
  const found = PUBLIC_PAGES.find(
    ({ segments, goesOn }) =>
      (goesOn ? asked.length >= segments.length : asked.length === segments.length) &&
      segments.every((segment, index) => (segment === "[slug]" ? SLUG.test(asked[index]) : segment === asked[index])),
  );
  if (!found) return null;
  const slugAt = found.segments.indexOf("[slug]");
  return { address: `/${asked.slice(0, found.segments.length).join("/")}`, route: found.route, locale: found.locale, slug: slugAt === -1 ? null : asked[slugAt] };
}

/** The address this page is counted under, or null when it is not counted. */
export function countedPage(pathname: string): string | null {
  return publicPageOf(pathname)?.address ?? null;
}
