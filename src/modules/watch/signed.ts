import { createTranslator } from "next-intl";
import { catalogueOf } from "@/i18n/catalogue";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { absoluteUrl } from "@/modules/events/share-links";
import { env } from "@/shared/config/env";
import { CLUB_NAME, CLUB_SHORT_NAME } from "@/theme/brand";
import type { WatchWorkout } from "./adapter";

/**
 * A workout as the watch's calendar shows it (§1177): the club's short name before its title and, after the coach's words, where it came
 * from and the way back to its day. Over there it stands among the person's others, and it can be changed only here.
 */
export function signed(workout: WatchWorkout, from: "own" | "plan", locale: Locale): WatchWorkout {
  const t = createTranslator({ locale, messages: catalogueOf(locale), namespace: "Training.watch" });
  const link = absoluteUrl(env.APP_BASE_URL, getPathname({ locale, href: { pathname: "/members-area/training", query: { day: workout.day } } }));
  const origin = t(from === "own" ? "fromYou" : "fromPlan", { club: CLUB_NAME, link });
  return { ...workout, title: `[${CLUB_SHORT_NAME}] ${workout.title}`, note: workout.note ? `${workout.note}\n\n${origin}` : origin };
}
