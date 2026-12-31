import { after } from "next/server";
import { getDb } from "@/db/client";
import { failureKind } from "@/modules/jobs/retention";
import { watchAdapter } from "./keys";
import { AT_WORK_MS, syncWatches } from "./service";

/**
 * After the answer to a press that changed what this person has to run (§1175), their watch's calendar is told, so nobody waits for the
 * maker to answer. What does not go now goes with the maintenance job's next run.
 */
export function tellWatchSoon(personId: string): void {
  const watch = watchAdapter();
  if (!watch) return;
  after(async () => {
    try {
      await syncWatches(getDb(), watch, new Date(), { personId, forMs: AT_WORK_MS.press });
    } catch (error) {
      console.error("[watch] a member's workouts were not sent", failureKind(error));
    }
  });
}
