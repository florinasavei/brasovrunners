import type { Metadata } from "next";
import type { Database } from "@/db/types";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { dayKey } from "@/modules/events/domain/calendar";
import { absoluteUrl } from "@/modules/events/share-links";
import { noticeDescribesRunnerProfile } from "@/modules/legal-documents/repository";
import { resultClock } from "@/modules/member-races/words";
import { env } from "@/shared/config/env";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import { bestsOf } from "./domain/history";
import { findProfile, listProfileRaces, opensFor, type Profile, type ProfileRace } from "./repository";
import { cardVersion, PROFILE_CARD } from "./share-image";
import { latestYear, type ProfileWords, sumWords } from "./words";

/** Whether a page is one anybody may open: what is said of it under its link, and its picture, are only for such a one. */
export const isPublic = (profile: Profile): boolean => opensFor(profile, { id: null, inZone: false, administrator: false });

/** A page anybody may open, with the races on it; null for every other, and for one that is not there. */
export async function publicProfile<T extends Record<string, unknown>>(db: Database<T>, address: string, locale: Locale): Promise<{ name: string; races: ProfileRace[] } | null> {
  const [profile, described] = await Promise.all([findProfile(db, address), noticeDescribesRunnerProfile(db, new Date())]);
  if (!profile || !described || !isPublic(profile)) return null;
  return { name: profile.name, races: await listProfileRaces(db, profile.staffUserId, locale, dayKey(new Date(), CLUB_TIME_ZONE)) };
}

/** What a messenger shows under the page's link (§1180): whose races, what they come to with the bests they named, and the picture. */
export function linkHead({ address, name }: Profile, races: readonly ProfileRace[], locale: Locale, t: ProfileWords): Pick<Metadata, "description" | "openGraph"> {
  const title = `${name} · ${t("portfolio")}`;
  const { year, ran } = latestYear(races);
  const bests = bestsOf(races).flatMap((race) => (race.resultSeconds === null ? [] : [`${race.personalBest}: ${resultClock(race.resultSeconds)}`]));
  const description = year ? [`${year}: ${sumWords(ran, locale, t).join(", ")}`, ...bests].join(". ") : t("runsWith", { short: CLUB_SHORT_NAME });
  return {
    description,
    openGraph: {
      title,
      description,
      type: "profile",
      url: absoluteUrl(env.APP_BASE_URL, getPathname({ locale, href: { pathname: "/runners/[address]", params: { address } } })),
      images: [{ url: absoluteUrl(env.APP_BASE_URL, `/${locale}/runners/${address}/share-image/${cardVersion({ name, races })}`), ...PROFILE_CARD, type: "image/jpeg", alt: title }],
    },
  };
}
