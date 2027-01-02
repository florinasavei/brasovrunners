import { setOwnSeenAction } from "@/app/[locale]/members-area/training/actions";
import type { Locale } from "@/i18n/routing";
import SavedTick from "@/shared/ui/SavedTick";
import type { TrainingWords } from "../workout-words";

/**
 * «{coach} vede și ce îmi pun eu în calendar» (§1195; the owner: «și vreau să-mi pun în calendar și astea de la sală, ca să le vadă antrenorul meu»):
 * whoever is in a plan shows its coach the workouts they put in alone, or takes that back. What the coach sees then, and what never, is said under it.
 */
export default function OwnSeenTick({ planId, coach, on, locale, t }: { planId: string; coach: string; on: boolean; locale: Locale; t: TrainingWords }) {
  return (
    <SavedTick action={setOwnSeenAction} fields={{ uiLocale: locale, planId }} name="on" on={on} lines={{ on: t("ownSeen.on", { coach }), off: t("ownSeen.off", { coach }) }} words={{ saving: t("saving"), unsent: t("watch.unsent"), save: t("watch.save") }} data-testid="own-seen">
      {t("ownSeen.label", { coach })}
    </SavedTick>
  );
}
