import { desc, eq } from "drizzle-orm";
import { jobRuns } from "@/db/schema/job-runs";
import type { Database } from "@/db/types";
import { readJobCadence } from "./cadence";
import { jobStalenessThresholdMs } from "./quiet-hours";
import { RETENTION_ERROR_PREFIX } from "./retention";
import { isJobName, SAFETY_LOOK_MAX_MINUTES, SLOT_MINUTES } from "./schedule";
import { plannedCadenceMinutes, readLastPing } from "./schedule-cache";

/**
 * Job liveness (AGENTS.md §12.12, §16.2): "the health check reports degraded when the last
 * successful run of a job is older than its agreed threshold." The threshold follows the
 * monitor cadence in force — fifteen minutes by day, hourly at night, club time
 * (`quiet-hours.ts`, `DECISIONS.md` §68) — as twice the cadence plus a run, so one slow run
 * never flips the check before the next has had a chance. Both jobs share it.
 *
 * Since §334 a ping with nothing to do answers from the cache and writes no `job_runs` row, so
 * "alive" is two questions, and the check must not cry wolf on either:
 *
 * - **Is the pinger still calling?** Measured against the last *ping*, skipped or real — read
 *   from the same cache the skip uses (`readLastPing`), or the last real run when that is newer —
 *   with the threshold it always had. No ping at all for twice the cadence plus five minutes is
 *   `stale`, exactly as before; pings every fifteen minutes that all skip are `ok`.
 * - **Does a real run still happen?** Measured against the last `job_runs` row, with the longest
 *   quiet a run may promise added to the same threshold: the daily window at its furthest
 *   (`SAFETY_LOOK_MAX_MINUTES`, since §577; an hour before it), or the Administrator's minimum
 *   interval when that is longer (`cadence.ts`). An idle platform sees one real run a day, at
 *   04:00, and reads `ok`, rather than being paged for sleeping.
 *
 * Since §355 both end on the pinger's slots rather than a fixed time after the run, and neither
 * threshold moved. The cap ends on the latest top of the hour within sixty minutes of the run —
 * never later than before. A minimum interval ends on a boundary of its own length, up to
 * `ALIGN_STRETCH_MINUTES` — one pinger period — past the interval while it gets there, so the
 * stretch, one missed call after it and the grace (32 minutes) still fit inside twice the fastest
 * pinger plus five, and one slow run still never flips the check;
 * `tests/unit/jobs/schedule-alignment.test.ts` walks a day of runs, by day and by night, with and
 * without a dropped call, against this very threshold.
 *
 * When the cache answers nothing for the pings — a caller outside a request, a cache this
 * function cannot reach, or ping slots evicted on their own — the last real run stands in for the
 * last ping. That is not the check as it was before §334: real runs are now up to a day apart
 * (§577), so a run hours old against the day's 35-minute threshold reads `stale` although the
 * pinger may be calling every quarter of an hour. The daily deep check the monitor makes (04:02,
 * `SETUP.md` §40) follows the window's own 04:00 run, so it reads `ok` even from an empty cache. It is left that way on purpose. Trusting
 * some other slot instead — "the plan is still cached, so the scheduler must be alive" — would
 * read `ok` for up to the cap after a pinger that died right after a run, and a dead scheduler
 * read as healthy is the one answer this check exists to refuse; an evicted ping slot costs one
 * false `stale`, which the next ping's slot clears.
 *
 * On a server of its own that would be a false `stale` after every release and restart, so there
 * the silence is counted from the server's start (`listeningSince`, §1132).
 *
 * ## `failing` (§322)
 *
 * A job can run on time and still not do its work. The one piece of work whose silent failure
 * breaks a promise to the public is the retention sweep: it is what makes the privacy notice's
 * windows true. So when the **two most recent** runs both counted errors and both wrote a
 * retention failure into `last_error` (`retention:<steps>`, `maintenance.ts`), the job is
 * `failing` — not `ok` — and `/api/health` answers 503 as it does for anything but `ok`, which
 * is what the monitor emails on. Two, not one: a single lock timeout on a busy minute is
 * retried by the next run, and an alarm for it would be an alarm people learn to ignore.
 *
 * "The next run" is the next *ping* since §334, not the next hour: a retention failure is
 * counted as retryable (`retryableErrorCount`, `maintenance.ts`), so the run that hit it promises
 * the pings no quiet and the next one — fifteen minutes later by day, an hour at night — runs for
 * real. Only the Administrator's minimum interval, when one is set, holds that retry back, and
 * then by the interval they chose.
 */

export type JobHealth = {
  jobName: string;
  status: "ok" | "stale" | "never_run" | "failing";
  lastFinishedAt: string | null;
  /** The newest ping the cache remembers, skipped or real; null when it remembers none. */
  lastPingAt: string | null;
};

/**
 * Since when this server could have heard the pinger (§1132), where the site has a server of its own: Azure App Service,
 * which names its site to the process. The cache that remembers the pings is that server's alone there and starts empty
 * at every release and restart, so a call from before its start is forgotten, not missing; a pinger that has died still
 * shows, one threshold after the start. Anywhere else 0, no bound: Vercel's cache outlives its functions, whose own
 * start says nothing.
 */
function listeningSince(now: Date): number {
  return process.env.WEBSITE_SITE_NAME ? now.getTime() - process.uptime() * 1000 : 0;
}

/** Whether a finished run wrote a retention failure (§322). */
function retentionFailed(run: { errorCount: number; lastError: string | null }): boolean {
  return run.errorCount > 0 && (run.lastError ?? "").startsWith(RETENTION_ERROR_PREFIX);
}

/**
 * `governorFloorMinutes` is the budget governor's minimum interval in force now (§447,
 * `diagnostics/domain/neon-budget.ts`), which the caller read once for every check it makes. A
 * real run is allowed that long too, exactly like the Administrator's own interval — and so is the
 * interval the last run actually planned under, which its cached slot remembers: a level that
 * dropped since (a new billing period, a slower pace) shortens the next plan, not the one the
 * pings are still honouring, and the check must not call that quiet stale.
 */
export async function checkJobHealth<T extends Record<string, unknown>>(
  db: Database<T>,
  jobName: string,
  now: Date,
  governorFloorMinutes = 0,
): Promise<JobHealth> {
  const recent = await db
    .select({
      finishedAt: jobRuns.finishedAt,
      startedAt: jobRuns.startedAt,
      errorCount: jobRuns.errorCount,
      lastError: jobRuns.lastError,
    })
    .from(jobRuns)
    .where(eq(jobRuns.jobName, jobName))
    .orderBy(desc(jobRuns.startedAt))
    .limit(2);
  const [latest] = recent;

  const pingThresholdMs = jobStalenessThresholdMs(now);
  const ping = isJobName(jobName) ? await readLastPing(jobName, now, pingThresholdMs + SLOT_MINUTES * 60_000) : null;
  const lastPingAt = ping ? ping.at : null;

  if (!latest?.finishedAt) {
    return { jobName, status: "never_run", lastFinishedAt: null, lastPingAt };
  }

  const lastRun = latest.finishedAt.getTime();
  const lastSeen = Math.max(lastRun, ping ? Date.parse(ping.at) : 0, listeningSince(now));
  const { minutes: cadenceMinutes } = await readJobCadence(db);
  const planned = isJobName(jobName) ? await plannedCadenceMinutes(jobName, now) : 0;
  const realRunThresholdMs = Math.max(SAFETY_LOOK_MAX_MINUTES, cadenceMinutes, governorFloorMinutes, planned) * 60_000 + pingThresholdMs;

  const stale = now.getTime() - lastSeen > pingThresholdMs || now.getTime() - lastRun > realRunThresholdMs;
  const failing = recent.length === 2 && recent.every((run) => run.finishedAt !== null && retentionFailed(run));

  return {
    jobName,
    status: stale ? "stale" : failing ? "failing" : "ok",
    lastFinishedAt: latest.finishedAt.toISOString(),
    lastPingAt,
  };
}
