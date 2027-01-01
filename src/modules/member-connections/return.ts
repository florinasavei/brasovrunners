import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { TRAINING_OUTCOME_ANCHOR, type TrainingOutcome } from "@/modules/training/outcome";

/** Back on «Setări» (§1191), at the sentence that says how it went: from a press, or from the service itself (`api/strava/callback`, `api/watch/callback`). */
export function linkReturn(locale: Locale, training: TrainingOutcome): string {
  return `${getPathname({ locale, href: { pathname: "/members-area/settings", query: { training } } })}#${TRAINING_OUTCOME_ANCHOR}`;
}
