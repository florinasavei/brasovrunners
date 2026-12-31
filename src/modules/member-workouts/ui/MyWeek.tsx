import AddIcon from "@mui/icons-material/Add";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import Link from "next/link";
import { intlLocale } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { addDays, daysBetween, isDay, mondayOf } from "@/modules/training/domain/week";
import KindMark from "@/modules/training/ui/KindMark";
import { dayName, weekDates } from "@/modules/training/ui/WeekNav";
import { distanceWords, doneOfPlanned, type TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import { softCard } from "@/theme/surfaces";
import { sumOfDays } from "../domain/week-sum";
import type { DayEntry } from "../entries";
import { dayHref } from "./MyCalendar";

/**
 * «Săptămâna mea» (§1171, amended §1177): the chosen day's week in seven lines — what each day holds, how it went, and the kilometres of
 * the week as a bar filling up. A line opens its day under the calendar; an empty one ahead takes a workout with one press.
 */
export default function MyWeek({ chosen, today, entries, watch, mayAdd, locale, t }: { chosen: string; today: string; entries: readonly DayEntry[]; watch: readonly WatchRunRow[]; mayAdd: boolean; locale: Locale; t: TrainingWords }) {
  const monday = mondayOf(chosen);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const { done, planned } = sumOfDays(days, entries.flatMap(({ sum }) => (sum ? [sum] : [])), watch.map(({ day, metres }) => ({ day, metres: metres ?? 0 })));
  const total = doneOfPlanned(done, planned, locale, t);
  const weekday = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", weekday: "short" });
  return (
    <Card component="section" aria-labelledby="my-week" variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 } }} data-testid="my-week">
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 2 }}>
        <Typography id="my-week" variant="h2" sx={{ fontSize: "1.125rem", fontWeight: 700 }}>
          {t("mine.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary" data-testid="my-week-dates">
          {weekDates(monday, 0, locale)}
        </Typography>
      </Box>
      {total && (
        <Box sx={{ mt: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid="my-week-total">
            {total}
          </Typography>
          {planned > 0 && (
            <Box aria-hidden="true" sx={{ mt: 0.5, height: 8, borderRadius: 4, bgcolor: "action.selected", overflow: "hidden" }}>
              <Box sx={{ height: "100%", width: `${Math.min(100, Math.round((done / planned) * 100))}%`, borderRadius: 4, bgcolor: "primary.main" }} />
            </Box>
          )}
        </Box>
      )}
      <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0, mt: 1, mx: -1 }}>
        {days.map((day) => {
          const ofDay = entries.filter((entry) => entry.day === day);
          const name = day === today ? t("today", { day: dayName(day, locale, "inline") }) : dayName(day, locale);
          return (
            <Box component="li" key={day} data-testid="my-week-day" sx={ROW_SX} data-chosen={day === chosen || undefined} data-today={day === today || undefined}>
              <Link href={dayHref(day, today, locale)} prefetch={false} scroll={false} aria-current={day === chosen ? "true" : undefined}>
                <Box component="span" sx={DATE_SX}>
                  <Box component="span" sx={SR_ONLY_SX}>{`${name}: `}</Box>
                  <span aria-hidden="true">{weekday.format(new Date(`${day}T12:00:00Z`)).replace(".", "")}</span>
                  <b aria-hidden="true">{Number(day.slice(8))}</b>
                </Box>
                {ofDay.length === 0 ? (
                  <Box component="span" sx={{ flexGrow: 1, fontSize: "0.875rem", color: "text.secondary" }}>
                    {t("calendar.free")}
                  </Box>
                ) : (
                  <Box component="span" sx={{ flexGrow: 1, minWidth: 0, display: "grid", gap: 0.75 }}>
                    {ofDay.map((entry) => (
                      <Line key={entry.id} entry={entry} locale={locale} t={t} />
                    ))}
                  </Box>
                )}
                {(ofDay.length > 0 || !mayAdd || day < today) && <ChevronRightIcon aria-hidden="true" sx={{ color: "text.disabled", fontSize: 20 }} />}
              </Link>
              {mayAdd && ofDay.length === 0 && day >= today && (
                <Link href={getPathname({ locale, href: { pathname: "/members-area/training/own", query: { day } } })} prefetch={false} aria-label={t("addOn", { day: dayName(day, locale, "inline") })} data-add="">
                  <AddIcon fontSize="small" aria-hidden="true" />
                </Link>
              )}
            </Box>
          );
        })}
      </Box>
      {mayAdd && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
          {t("mine.onlyYou")}
        </Typography>
      )}
    </Card>
  );
}

function Line({ entry, locale, t }: { entry: DayEntry; locale: Locale; t: TrainingWords }) {
  const over = entry.state === "done" || entry.state === "partly";
  const facts = [...(entry.metres > 0 ? [distanceWords(entry.metres, locale)] : []), ...(entry.state === "ahead" ? [] : [t(`state.${entry.state}`)])].join(" · ");
  return (
    <Box component="span" sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
      <KindMark kind={entry.from.by === "watch" ? "watch" : entry.kind} size={32} />
      <Box component="span" sx={{ minWidth: 0, flexGrow: 1 }}>
        <Box component="span" sx={{ display: "block", fontSize: "0.9375rem", fontWeight: 600, lineHeight: 1.3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", ...(entry.state === "skipped" ? { color: "text.secondary", textDecoration: "line-through" } : {}) }}>
          {entry.title}
        </Box>
        {facts && (
          <Box component="span" sx={{ display: "block", fontSize: "0.8125rem", color: "text.secondary" }}>
            {facts}
          </Box>
        )}
      </Box>
      {over && <CheckCircleIcon aria-hidden="true" color="primary" sx={{ fontSize: 20 }} />}
    </Box>
  );
}

const DATE_SX = { position: "relative", width: 40, flexShrink: 0, display: "grid", justifyItems: "center", fontSize: "0.75rem", lineHeight: 1.15, color: "text.secondary", "& > b": { fontSize: "1.125rem", color: "text.primary", fontVariantNumeric: "tabular-nums" } } as const;

const ROW_SX = {
  display: "flex",
  alignItems: "stretch",
  borderRadius: "12px",
  "&[data-chosen]": { bgcolor: "action.hover" },
  "&[data-today] b": { color: "primary.main" },
  "& > a": { display: "flex", alignItems: "center", gap: 1, minHeight: 52, py: 0.75, px: 1, flexGrow: 1, minWidth: 0, borderRadius: "12px", color: "text.primary", textDecoration: "none", WebkitTapHighlightColor: "transparent" },
  "& > a:hover": { bgcolor: "action.hover" },
  "& > a:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
  "& > a[data-add]": { flexGrow: 0, minWidth: 44, justifyContent: "center", color: "primary.main" },
} as const;

/** The day asked for in the address — or an older link's week, opened on its Monday, this week's on today — and today when there is none. */
export function askedDay(query: { day?: string | string[]; week?: string | string[] } | undefined, today: string): string {
  const near = (asked: string | string[] | undefined): string | null => (typeof asked === "string" && isDay(asked) && Math.abs(daysBetween(today, asked)) <= WEEKS_EITHER_SIDE * 7 ? asked : null);
  const day = near(query?.day);
  if (day) return day;
  const week = near(query?.week);
  return week && mondayOf(week) !== mondayOf(today) ? mondayOf(week) : today;
}
/** How far the calendar leads: a crawler of links, or a typed address, ends somewhere. */
const WEEKS_EITHER_SIDE = 520;
