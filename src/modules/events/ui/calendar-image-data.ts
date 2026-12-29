import { getFormatter, getTranslations } from "next-intl/server";
import { CLUB_TIME_ZONE, formatTime } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import { CLUB_NAME, CLUB_HASHTAGS } from "@/theme/brand";
import { calendarTone } from "../domain/calendar-kind";
import type { CalendarImageData } from "../domain/calendar-image";
import { type CalendarImageFormat, calendarImageDetails, calendarImageRows } from "../domain/calendar-image-rows";
import { dayKey, type YearMonth } from "../domain/calendar";
import type { PublicEvent } from "../repository";
import type { CalendarImageDialogWords } from "./CalendarImageDialog";
import { routeWordFormat } from "./calendar-image-words";
import { recurrenceSentence } from "./series-sentence";
import { clubSocialLinks } from "@/shared/ui/club-socials";

/**
 * The calendar picture's data and its dialog's words (§855), made on the server from the month the page
 * already read — no read of its own — and handed to `CalendarImageButton`, which draws in the browser.
 */
export async function calendarImageProps(
  locale: Locale,
  month: YearMonth,
  events: readonly PublicEvent[],
  baseUrl: string,
): Promise<{ data: CalendarImageData; words: CalendarImageDialogWords }> {
  const t = await getTranslations("Events.calendar.image");
  const format = await getFormatter();
  // The hour in the club's zone, and the route's words as the page's pills say them: «8 km», «≈ 350 m D+».
  const formatters: CalendarImageFormat = { time: (event) => formatTime(event.startsAt, { locale, timeZone: event.timezone }), ...(await routeWordFormat()) };
  const { entries, series, singles } = calendarImageRows(month, events, formatters);
  const recurring = await Promise.all(
    series.map(async (members) => ({
      title: members[0].title ?? "",
      sentence: await recurrenceSentence(members, members[0].timezone ?? CLUB_TIME_ZONE, locale),
      tone: calendarTone(members[0]),
      type: members[0].type,
      surface: members[0].surface ?? null,
      ...calendarImageDetails(members[0], formatters),
    })),
  );
  const specials = singles.map((event) => ({
    day: Number(dayKey(event.startsAt, event.timezone).slice(8, 10)),
    title: event.title ?? "",
    tone: calendarTone(event),
    type: event.type,
    surface: event.surface ?? null,
    ...calendarImageDetails(event, formatters),
  }));
  const data: CalendarImageData = {
    month,
    entries,
    recurring,
    specials,
    host: new URL(baseUrl).host,
    socials: (await clubSocialLinks()).map((link) => link.network),
    clubName: CLUB_NAME,
    words: {
      heading: t("heading"),
      monthTitle: format.dateTime(new Date(Date.UTC(month.year, month.month - 1, 1, 12)), { timeZone: "UTC", month: "long", year: "numeric" }),
      weekdays: Array.from({ length: 7 }, (_, i) => format.dateTime(new Date(Date.UTC(2024, 0, 1 + i, 12)), { timeZone: "UTC", weekday: "short" })),
      weekdaysLong: Array.from({ length: 7 }, (_, i) => format.dateTime(new Date(Date.UTC(2024, 0, 1 + i, 12)), { timeZone: "UTC", weekday: "long" })),
      monthName: format.dateTime(new Date(Date.UTC(month.year, month.month - 1, 1, 12)), { timeZone: "UTC", month: "long" }),
      at: t.raw("at") as string,
      // The club's hashtags from its own file (§887), never a catalogue's sentence.
      hashtags: CLUB_HASHTAGS.join(" "),
      recurringTitle: t("recurringTitle"),
      specialTitle: t("specialTitle"),
      cancelled: t("cancelled"),
      tba: t("tba"),
      follow: t("follow"),
      more: t.raw("more") as string,
      emptyMonth: t("emptyMonth"),
      emptyWeek: t("emptyWeek"),
    },
  };
  const dialogWords: CalendarImageDialogWords = {
    open: t("open"),
    title: t("title"),
    theme: t("theme"),
    themes: { poster: t("themes.poster"), club: t("themes.club"), light: t("themes.light"), dark: t("themes.dark"), season: t("themes.season"), mono: t("themes.mono"), warm: t("themes.warm") },
    ratio: t("ratio"),
    ratios: { portrait: t("ratios.portrait"), square: t("ratios.square"), story: t("ratios.story"), landscape: t("ratios.landscape") },
    layout: t("layout"),
    layouts: { heads: t("layouts.heads"), cells: t("layouts.cells"), formats: t("layouts.formats") },
    period: t("period"),
    periods: { month: t("periods.month"), week: t("periods.week") },
    week: t("week"),
    legend: t("legend"),
    logo: t("logo"),
    download: t("download"),
    share: t("share"),
    close: t("close"),
    preview: t("preview"),
    details: t("details"),
    detailsPlace: t("detailsPlace"),
    detailsDistance: t("detailsDistance"),
    detailsElevation: t("detailsElevation"),
    detailsPlaceNone: t("detailsPlaceNone"),
  };
  return { data, words: dialogWords };
}
