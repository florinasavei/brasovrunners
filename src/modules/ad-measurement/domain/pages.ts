import { routing } from "@/i18n/routing";
import { isPrivatePath } from "@/shared/security/private-paths";

/**
 * Where the Google Ads tag may load (§1111), and so where the consent banner is asked at all.
 *
 * Never on a page an email's link opens, nor on the pages that follow from one: `AGENTS.md` §12.8 keeps every third party's
 * script off a token page, and a token in the address would reach Google with the page's URL. Never in the backoffice, the
 * members' zone or the sign-in either (`isPrivatePath`): staff and members are not the people the club's ads look for.
 * Everywhere else — the listing, an event's page, its register form and the form's own «Înscriere trimisă» screen, the
 * club's pages — it may, behind the visitor's «Accept».
 *
 * The refused pages are named by their internal routes, each with every route under it, so a new page under one is refused
 * without anybody remembering this list; any internal route with a `[token]` in it is refused wherever it lives.
 */
const NEVER_UNDER = ["/registrations", "/newsletter", "/vin", "/volunteers/agreement", "/volunteers/guardian"] as const;

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|\\]/g, "\\$&");
}

/** One localized route as the start of a path: its `[param]` a segment, its `[...rest]` the rest. */
function routePattern(locale: string, route: string): RegExp {
  const body = route
    .split("/")
    .map((segment) => (/^\[\.\.\.[^\]]+\]$/.test(segment) ? ".+" : /^\[[^\]]+\]$/.test(segment) ? "[^/]+" : escaped(segment)))
    .join("/");
  return new RegExp(`^/${escaped(locale)}${body}(?:/.*)?$`);
}

function refusedRoutes(): RegExp[] {
  const pathnames = routing.pathnames as Record<string, string | Record<string, string>>;
  const internal = new Set<string>([...NEVER_UNDER, ...Object.keys(pathnames).filter((route) => route.includes("[token]"))]);
  for (const route of Object.keys(pathnames)) {
    if (NEVER_UNDER.some((prefix) => route === prefix || route.startsWith(`${prefix}/`))) internal.add(route);
  }
  const patterns: RegExp[] = [];
  for (const route of internal) {
    for (const locale of routing.locales) {
      const localized = pathnames[route];
      const shown = typeof localized === "string" ? localized : localized?.[locale];
      patterns.push(routePattern(locale, route));
      if (shown && shown !== route) patterns.push(routePattern(locale, shown));
    }
  }
  return patterns;
}

const REFUSED = refusedRoutes();

/** Whether the Google Ads tag may load on this path (§1111). Pure. */
export function adTagAllowedOn(pathname: string): boolean {
  if (isPrivatePath(pathname)) return false;
  return !REFUSED.some((pattern) => pattern.test(pathname));
}
