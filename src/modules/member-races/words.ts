import type { getTranslations } from "next-intl/server";
import { formatPace } from "@/modules/training/domain/workout";
import { formatGoalTime } from "./domain/races";

export type RaceWords = Awaited<ReturnType<typeof getTranslations<"Races">>>;

export function kilometreWords(metres: number, locale: string): string {
  return `${new Intl.NumberFormat(locale === "en" ? "en-GB" : "ro-RO", { maximumFractionDigits: 3 }).format(metres / 1000)} km`;
}

/** `1:40:28`, `53:13`: a result as a results sheet writes it. */
export function resultClock(seconds: number): string {
  const two = (value: number) => String(value).padStart(2, "0");
  const [hours, minutes, rest] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
  return hours > 0 ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`;
}

export const metreWords = (metres: number, locale: string): string => `${new Intl.NumberFormat(locale === "en" ? "en-GB" : "ro-RO", { useGrouping: "always" }).format(metres)} m`;
export const paceOf = (seconds: number): string => `${formatPace(seconds)}/km`;

/** «Obiectiv: 1:55», «Vrea s-o termine» — or nothing, when there is no goal or it is not shown. */
export function goalWords(race: { goalFinish: boolean; goalSeconds: number | null }, t: RaceWords): string | null {
  if (race.goalSeconds !== null) return t("goalTime", { time: formatGoalTime(race.goalSeconds) });
  return race.goalFinish ? t("goalFinish") : null;
}
