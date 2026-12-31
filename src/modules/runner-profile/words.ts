import type { getTranslations } from "next-intl/server";
import { formatDateInWords } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { kilometreWords, metreWords, paceOf, resultClock } from "@/modules/member-races/words";
import { lastTimeAt } from "./domain/history";
import type { ProfileRace } from "./repository";

export type ProfileWords = Awaited<ReturnType<typeof getTranslations<"RunnerProfile">>>;

/** Where a race stands on the page, for the best that was run at it. */
export const raceAnchor = (race: Pick<ProfileRace, "id">): string => `race-${race.id}`;

/** «29 martie 2026»: whole, for a page that is read years later. */
export const raceDate = (race: Pick<ProfileRace, "raceOn">, locale: Locale): string => formatDateInWords(new Date(`${race.raceOn}T12:00:00Z`), { locale, timeZone: "UTC" });

/** The race's own page: here for one of the club's, else where its runner's link leads. */
export function racePage(race: ProfileRace, locale: Locale): { href: string; away: { target: "_blank"; rel: string } | object } | null {
  if (race.slug) return { href: getPathname({ locale, href: { pathname: "/events/[slug]", params: { slug: race.slug } } }), away: {} };
  return race.link ? { href: race.link, away: { target: "_blank", rel: "noopener noreferrer nofollow ugc" } } : null;
}

/** «21,1 km · 4:42/km» and «1.366 m elevație»: what was written beside the time, on as few lines as a card half a phone wide holds. */
export function raceFacts(race: ProfileRace, locale: Locale, t: ProfileWords): string[] {
  const run = [...(race.metres !== null ? [kilometreWords(race.metres, locale)] : []), ...(race.paceSeconds !== null ? [paceOf(race.paceSeconds)] : [])].join(" · ");
  return [run, race.elevationMetres !== null ? t("elevationOf", { metres: metreWords(race.elevationMetres, locale) }) : ""].filter(Boolean);
}

/** «În 2026: 1:40:28. Acum cu 2:18 mai repede.» — or nothing, the first year at a race. */
export function beforeWords(races: readonly ProfileRace[], race: ProfileRace, t: ProfileWords): string | null {
  const before = lastTimeAt(races, race);
  if (!before || before.resultSeconds === null) return null;
  const said = { year: before.raceOn.slice(0, 4), time: resultClock(before.resultSeconds) };
  const by = (race.resultSeconds ?? before.resultSeconds) - before.resultSeconds;
  return by === 0 ? t("before", said) : t(by < 0 ? "beforeFaster" : "beforeSlower", { ...said, by: resultClock(Math.abs(by)) });
}
