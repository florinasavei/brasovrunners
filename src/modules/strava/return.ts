import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { TRAINING_OUTCOME_ANCHOR, type TrainingOutcome } from "@/modules/training/outcome";

/** Back on «Antrenamente», at the sentence that says how it went: from a press, or from Strava (`api/strava/callback`). */
export function stravaReturn(locale: Locale, training: TrainingOutcome): string {
  return `${getPathname({ locale, href: { pathname: "/members-area/training", query: { training } } })}#${TRAINING_OUTCOME_ANCHOR}`;
}
