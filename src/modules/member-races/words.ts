import type { getTranslations } from "next-intl/server";
import { formatGoalTime } from "./domain/races";

export type RaceWords = Awaited<ReturnType<typeof getTranslations<"Races">>>;

export function kilometreWords(metres: number, locale: string): string {
  return `${new Intl.NumberFormat(locale === "en" ? "en-GB" : "ro-RO", { maximumFractionDigits: 3 }).format(metres / 1000)} km`;
}

/** «Obiectiv: 1:55», «Vrea s-o termine» — or nothing, when there is no goal or it is not shown. */
export function goalWords(race: { goalFinish: boolean; goalSeconds: number | null }, t: RaceWords): string | null {
  if (race.goalSeconds !== null) return t("goalTime", { time: formatGoalTime(race.goalSeconds) });
  return race.goalFinish ? t("goalFinish") : null;
}
