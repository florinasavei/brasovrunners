import { cachedSiteVisitsDescribed, cachedVisitPlacesDescribed } from "@/modules/public-cache/reads";
import { readOrWhileAway } from "@/modules/resilience/optional-read";
import { env } from "@/shared/config/env";
import { insightsOf } from "./application-insights";

/**
 * Whether this site counts its visits (§1126): the club's Application Insights is set on the host and the privacy notice in force
 * describes the counting, in every language. No otherwise, and with nothing set nothing is read. The database away is a no:
 * a page that cannot tell what the club approved counts nobody.
 */
export async function visitsCountedOnSite(): Promise<boolean> {
  if (!insightsOf(env.APPLICATIONINSIGHTS_CONNECTION_STRING)) return false;
  return readOrWhileAway(() => cachedSiteVisitsDescribed(new Date()), false);
}

/** Whether a counted visit's town is looked up too (§1138): only once the privacy notice in force says so, in every language, and what it says of the address. */
export async function visitPlacesOnSite(): Promise<boolean> {
  return readOrWhileAway(() => cachedVisitPlacesDescribed(new Date()), false);
}
