import type { Database } from "@/db/types";
import { noticeDescribesSiteStatistics } from "@/modules/legal-documents/repository";
import { cachedSiteStatisticsDescribed, cachedStatisticsPageStatus } from "@/modules/public-cache/reads";
import { readOrWhileAway } from "@/modules/resilience/optional-read";
import { env } from "@/shared/config/env";
import { readsVisitsByItself } from "./reader";
import { readStatisticsPageStatus } from "./statistics-settings";

/**
 * Whether «Statistici» is on the site (§1134), for the page and for the footer's link to it. Three yeses: the host can read the visits
 * by itself, an Administrator published the page, and the privacy notice in force names it in every language. The last is the one no
 * switch can stand in for: until the club approves such a notice, the one people read says that only its team sees these figures. The
 * database away is a no, as for the counting itself (`on-site.ts`).
 */
export async function statisticsOnSite(): Promise<boolean> {
  if (!readsVisitsByItself(env)) return false;
  return readOrWhileAway(async () => (await cachedStatisticsPageStatus()) === "PUBLISHED" && (await cachedSiteStatisticsDescribed(new Date())), false);
}

/** The same three answers one by one and asked of the database itself, for the backoffice, which says which of them the page waits for. */
export async function statisticsPageState<T extends Record<string, unknown>>(
  db: Database<T>,
  now: Date,
): Promise<{ published: boolean; described: boolean; readable: boolean; onSite: boolean }> {
  const [status, described] = await Promise.all([readStatisticsPageStatus(db), noticeDescribesSiteStatistics(db, now)]);
  const published = status === "PUBLISHED";
  const readable = readsVisitsByItself(env);
  return { published, described, readable, onSite: published && described && readable };
}
