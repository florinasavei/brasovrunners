import { createTranslator } from "next-intl";
import { catalogueOf } from "@/i18n/catalogue";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { absoluteUrl } from "@/modules/events/share-links";
import { workoutTotals } from "@/modules/training/domain/workout";
import { totalWords, type TrainingWords, whenWords } from "@/modules/training/workout-words";
import { env } from "@/shared/config/env";
import { CLUB_NAME } from "@/theme/brand";
import type { WatchWorkout } from "./adapter";
import { workoutSign } from "./domain/sign";

const wordsIn = (locale: Locale) => createTranslator({ locale, messages: catalogueOf(locale), namespace: "Training" });

/**
 * A workout as the watch's calendar shows it (§1177, amended §1178): its sign before its title, how far it is after it — the list over
 * there says the time alone — and, after the coach's words, where it came from and the way back to its day. Over there it stands among
 * the person's others, and it can be changed only here.
 */
export function signed(workout: WatchWorkout, from: "own" | "plan" | "race", locale: Locale): WatchWorkout {
  const t = wordsIn(locale);
  const link = absoluteUrl(env.APP_BASE_URL, getPathname({ locale, href: { pathname: "/members-area/training", query: { day: workout.day } } }));
  const origin = t(({ own: "watch.fromYou", plan: "watch.fromPlan", race: "watch.fromRace" } as const)[from], { club: CLUB_NAME, link });
  // A title that says its kilometres says them once.
  const far = /\d\s?km\b/i.test(workout.title) ? null : totalWords({ plannedMetres: workout.metres, plannedSeconds: null }, { metres: workoutTotals(workout.steps).metres, seconds: 0 }, locale, t as unknown as TrainingWords);
  return { ...workout, title: [`${workoutSign(workout.day)} ${workout.title}`, ...(far ? [far] : [])].join(" · "), note: workout.note ? `${workout.note}\n\n${origin}` : origin };
}

/**
 * The same, with the moment it leaves under its words (§1199; the owner: «timestamps … on Garmin»): one changed here is taken back and sent anew, so it is
 * when what stands there was last changed.
 */
export function stamped(workout: WatchWorkout, locale: Locale, at: Date): WatchWorkout {
  return { ...workout, note: [workout.note, wordsIn(locale)("when.changed", { when: whenWords(at, locale) })].filter(Boolean).join("\n") };
}
