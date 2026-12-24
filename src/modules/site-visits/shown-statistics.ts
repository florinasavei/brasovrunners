import type { Locale } from "@/i18n/routing";
import { cachedSiteVisits, cachedUnreachableStretches } from "@/modules/public-cache/reads";
import { readOrWhileAway } from "@/modules/resilience/optional-read";
import { closuresWithin, type SiteStatistics, siteStatistics, type Stretch } from "./domain/statistics";
import { pageNames } from "./page-names";

/**
 * What «Statistici» draws (§1134), for the page and for its preview in the backoffice, so the two cannot differ: the figures with the
 * moment they were read; or that they could not be read, or that there are none yet.
 */
export type ShownStatistics =
  | { state: "unread" | "empty" }
  | {
      state: "shown";
      at: Date;
      figures: SiteStatistics;
      /** The long stretches without a successful check, in the same days; null while the database cannot say. */
      closures: { count: number; last: Stretch | null } | null;
    };

/** The figures are Azure's, the names and the long stretches the database's: with the database away the page keeps the rest. */
export async function shownStatistics(locale: Locale): Promise<ShownStatistics> {
  const [read, nameOf, stretches] = await Promise.all([
    cachedSiteVisits(),
    readOrWhileAway(() => pageNames(locale), null),
    readOrWhileAway(cachedUnreachableStretches, null),
  ]);
  if (!read) return { state: "unread" };
  const figures = siteStatistics(read.report, nameOf ?? (() => null));
  if (!figures) return { state: "empty" };
  return { state: "shown", at: read.at, figures, closures: stretches && closuresWithin(stretches, figures.from) };
}
