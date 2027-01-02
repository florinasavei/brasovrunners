import { formatCalendarDay } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { absoluteUrl } from "@/modules/events/share-links";
import { env } from "@/shared/config/env";
import { daysBetween, weekOfPlan } from "./domain/week";
import type { PlanCard } from "./repository";
import type { Sending } from "./ui/SendButton";
import { distanceWords, howFarOff, type TrainingWords } from "./workout-words";

/** «Antrenor: … · 6 săptămâni · începe luni, 4 ian. 2027»; a plan already under way says which week it is in, not the day it began. */
export function planLine(plan: PlanCard, locale: Locale, t: TrainingWords, today: string): string {
  const when =
    plan.startsOn <= today
      ? t("week", { week: weekOfPlan(plan.startsOn, plan.weeks, today) + 1, weeks: plan.weeks })
      : [t("weeksCount", { count: plan.weeks }), t("starts", { day: formatCalendarDay(plan.startsOn, { locale, position: "inline" }) })].join(" · ");
  return [...(plan.coachName ? [t("ledBy", { coach: plan.coachName })] : []), when].join(" · ");
}

/** What is said after the name of the race a plan leads to: its day — with the year, where it is not the one we are in —, its length, how far off it is or that it is off; `alone`, that nobody else reads it here (§1199). */
export function raceFactsOf(race: { raceOn: string; metres: number | null; cancelled?: boolean; alone?: boolean }, { today, position, locale, t }: { today: string; position: "start" | "inline"; locale: Locale; t: TrainingWords }): string[] {
  const { raceOn, metres, cancelled, alone } = race;
  const far = cancelled ? t("race.cancelled") : raceOn >= today && howFarOff(daysBetween(today, raceOn), t);
  return [formatCalendarDay(raceOn, { locale, year: raceOn.slice(0, 4) !== today.slice(0, 4), position }), metres && distanceWords(metres, locale), far, alone && t("by.ownSeen")].filter((fact) => typeof fact === "string");
}

/** What leaves with a press on «Distribuie» (§1182): the plan in two lines and its own address, which opens it to any member, in their list or not. */
export function sendingOfPlan(plan: PlanCard, locale: Locale, t: TrainingWords, today: string): Sending {
  const title = locale === "en" ? plan.titleEn : plan.titleRo;
  return { title, text: [title, planLine(plan, locale, t, today), "", t("send.plan")].join("\n"), url: absoluteUrl(env.APP_BASE_URL, getPathname({ locale, href: { pathname: "/members-area/training/[planId]", params: { planId: plan.id } } })) };
}
