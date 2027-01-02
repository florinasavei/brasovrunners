import type { Locale } from "@/i18n/routing";
import type { OnDay } from "@/modules/training/ui/CalendarParts";
import { ranWords, type TrainingWords } from "@/modules/training/workout-words";
import type { SeenWorkout } from "./repository";

/** What somebody put in alone, as their coach's pages draw it (§1195): a thing on a day, and its figures in words. */
export type SeenOnDay = OnDay & { day: string; personId: string; facts: string };

export function seenOnDays(those: readonly SeenWorkout[], today: string, locale: Locale, t: TrainingWords): SeenOnDay[] {
  return those.map(({ id, personId, day, kind, title, plannedMetres, plannedSeconds, outcome, metres, seconds }) => {
    const state = outcome ?? (kind !== "rest" && day < today ? "open" : "ahead");
    const done = state === "done" || state === "partly";
    const word = t(`kind.${kind}`);
    const figures = done ? { metres: metres ?? plannedMetres, seconds } : { metres: plannedMetres, seconds: plannedSeconds };
    const facts = [title && word, ranWords({ ...figures, paced: false }, locale), kind !== "rest" && t(`state.${state}`)].filter(Boolean).join(" · ");
    return { id, personId, day, kind, title: title ?? word, metres: figures.metres ?? 0, state, by: "own", facts };
  });
}
