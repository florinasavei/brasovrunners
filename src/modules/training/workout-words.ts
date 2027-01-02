import type { getTranslations } from "next-intl/server";
import { CLUB_TIME_ZONE, formatDay } from "@/i18n/dates";
import { formatPace, type WorkoutItem, type WorkoutStep, type WorkoutTotals } from "./domain/workout";

/**
 * A workout's steps in the reader's language (§1162): the coach writes numbers, the site writes the sentence, so a workout
 * reads in Romanian and English with nothing to translate. «2 × (6 × 400 m + 200 m pauză)» is the short form of a repeat.
 */
export type TrainingWords = Awaited<ReturnType<typeof getTranslations<"Training">>>;

export function distanceWords(metres: number, locale: string): string {
  const format = (value: number, digits: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
  return metres < 1000 ? `${format(metres, 0)} m` : `${format(metres / 1000, 1)} km`;
}

export function timeWords(seconds: number): string {
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} s`;
  if (whole < 3600) return whole % 60 === 0 ? `${whole / 60} min` : `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")} min`;
  const minutes = Math.round((whole % 3600) / 60);
  return minutes === 0 ? `${Math.floor(whole / 3600)} h` : `${Math.floor(whole / 3600)} h ${minutes} min`;
}

/** «azi», «mâine», «peste 28 de zile»: how far off a race is, counted in days. */
export const howFarOff = (days: number, t: TrainingWords): string => (days === 0 ? t("calendar.today") : days === 1 ? t("calendar.tomorrow") : t("calendar.inDays", { count: days }));

/** «11,2 km din 31 km», the plan alone before anything is written, or both told apart once more was run than planned. */
export function doneOfPlanned(done: number, reckoned: number, locale: string, t: TrainingWords): string | null {
  // To the half kilometre: the plan's figure is reckoned, and a sum to the metre would pretend otherwise. Never rounded under what
  // was run of it: a plan done to the metre would read as more than planned.
  const rounded = Math.round(reckoned / 500) * 500;
  const planned = reckoned >= done ? Math.max(rounded, done) : rounded;
  if (planned === 0 && done === 0) return null;
  if (done > 0 && planned >= done) return t("total.both", { done: distanceWords(done, locale), planned: distanceWords(planned, locale) });
  return [...(done > 0 ? [t("total.done", { done: distanceWords(done, locale) })] : []), ...(planned > 0 ? [t("total.planned", { planned: distanceWords(planned, locale) })] : [])].join(" · ");
}

/** «8,2 km · 45 min · 5:29/km» (§1171): what was run, the pace reckoned from it — of a run alone (`paced`, §1195) —; null when nothing was measured. How it felt is a line of its own (`EffortLine`, §1190). */
export function ranWords({ metres, seconds = null, paced = true }: { metres: number | null; seconds?: number | null; paced?: boolean }, locale: string): string | null {
  const parts = [
    ...(metres ? [distanceWords(metres, locale)] : []),
    ...(seconds ? [timeWords(seconds)] : []),
    ...(paced && metres && seconds ? [`${formatPace(seconds / (metres / 1000))}/km`] : []),
  ];
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** «sâm., 2 ian. 2027, la 12:45»: when something was written or sent (§1199), by the club's clock; `apart`, on a line of its own. */
export const whenWords = (at: Date, locale: string, { apart = false }: { apart?: boolean } = {}): string => formatDay(at, { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true, position: apart ? "start" : "inline" });

export const effortWord = (effort: number, t: TrainingWords): string => t(`log.efforts.${effort as 1 | 2 | 3 | 4 | 5}`);

export function lengthWords(step: WorkoutStep, locale: string, t: TrainingWords): string {
  const { length } = step;
  if (length.by === "button") return t("steps.untilButton");
  return length.by === "time" ? timeWords(length.seconds) : distanceWords(length.metres, locale);
}

export function paceWords(step: WorkoutStep): string | null {
  if (!step.pace) return null;
  const { from, to } = step.pace;
  return from === to ? `${formatPace(from)}/km` : `${formatPace(from)}–${formatPace(to)}/km`;
}

/** «6 × (400 m + 200 m pauză)», «2 × (6 × (…) + 2 min)»: a repeat on one line. */
export function repeatWords(items: readonly WorkoutItem[], locale: string, t: TrainingWords): string {
  return items
    .map((item) => {
      if (item.type === "repeat") return `${item.times} × (${repeatWords(item.items, locale, t)})`;
      const length = lengthWords(item, locale, t);
      return item.kind === "run" ? length : `${length} ${t(`steps.short.${item.kind}`)}`;
    })
    .join(" + ");
}

/** «cam 51 min · 10,9 km», from what the coach wrote or else reckoned from the steps; null when there is nothing to say. */
export function totalWords(workout: { plannedMetres: number | null; plannedSeconds: number | null }, reckoned: WorkoutTotals, locale: string, t: TrainingWords): string | null {
  const metres = workout.plannedMetres ?? Math.round(reckoned.metres / 100) * 100;
  const seconds = workout.plannedSeconds ?? Math.round(reckoned.seconds / 60) * 60;
  const parts = [...(metres > 0 ? [distanceWords(metres, locale)] : []), ...(seconds > 0 ? [timeWords(seconds)] : [])];
  if (parts.length === 0) return null;
  const estimated = (metres > 0 && workout.plannedMetres === null) || (seconds > 0 && workout.plannedSeconds === null);
  return estimated ? t("steps.about", { total: parts.join(" · ") }) : parts.join(" · ");
}
