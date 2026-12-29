import { NextRequest } from "next/server";
import { env } from "@/shared/config/env";

/**
 * The address the team is signing in at, for Auth.js on Azure App Service (§1133, `docs/AZURE.md` Part 3): the club's, or the server's
 * own, which still answers when the club's name does not.
 *
 * A server of our own knows itself as `0.0.0.0` (§1127), and there Auth.js would send whoever comes back from Zitadel. Where the
 * visitor is stands in the request's headers, and a header is anybody's to write, so here it only chooses between two addresses:
 * the server's own, which Azure names to the process, and the site's public one for everything else. It is read as Auth.js reads it for
 * the sign-in button, so that the way back is the one Zitadel was told, letter for letter.
 *
 * Anywhere else the request goes on as it came: Vercel's and a local server's already say the right address. And while `AUTH_URL` is
 * set, Auth.js writes that one over whatever it is handed, and the sign-in works at that address alone.
 */
export function atTheVisitorsAddress(request: NextRequest): NextRequest {
  const own = process.env.WEBSITE_HOSTNAME;
  if (!own) return request;
  const asked = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const address = asked?.toLowerCase() === own.toLowerCase() ? `https://${own}` : env.APP_BASE_URL;
  const { href, origin } = request.nextUrl;
  return new NextRequest(href.replace(origin, new URL(address).origin), request);
}
