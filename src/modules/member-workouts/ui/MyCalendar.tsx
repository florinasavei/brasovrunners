import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import Link from "next/link";
import { getPathname } from "@/i18n/navigation";
import { capitalizeFirst, formatCalendarDay, intlLocale } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import { type CalendarDay, monthGrid, monthParam, shiftMonth, type YearMonth } from "@/modules/events/domain/calendar";
import CalendarStepLink from "@/modules/events/ui/CalendarStepLink";
import CalendarSwipe from "@/modules/events/ui/CalendarSwipe";
import { daysBetween } from "@/modules/training/domain/week";
import type { DayRace } from "@/modules/training/ui/OnTheDay";
import { calendarSx, DayLegend, DayPills, RaceLink, WeekdayHeads } from "@/modules/training/ui/CalendarParts";
import { dayName } from "@/modules/training/ui/WeekNav";
import { distanceWords, doneOfPlanned, howFarOff, type TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import { softCard } from "@/theme/surfaces";
import { sumOfDays } from "../domain/week-sum";
import { type DayEntry, putBy } from "../entries";
import { dayHref } from "../views";

/** The month beside: the day it opens on is today when today is in it, else its first. */
function besides(month: YearMonth, by: number, today: string): string {
  const other = monthParam(shiftMonth(month, by));
  return today.startsWith(other) ? today : `${other}-01`;
}

/**
 * The month (§1177; the owner: «aici aș vrea să văd și un calendar»): every day with what is on it — on a phone the kilometres alone, from
 * `sm` the workout's name over them and, at the end of each row, what the week comes to. Full is run, faint is still ahead. A day is a
 * link that opens it under the calendar, so the calendar works with no script; a swipe steps the month, as on the club's own (§475).
 * Under it the races they want (`wanted`), whatever month is on (§1188).
 */
export default function MyCalendar({ month, chosen, today, entries, wanted, watch, locale, t }: { month: YearMonth; chosen: string; today: string; entries: readonly DayEntry[]; wanted: readonly DayRace[]; watch: readonly WatchRunRow[]; locale: Locale; t: TrainingWords }) {
  const weeks = monthGrid(month);
  const title = capitalizeFirst(new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(month.year, month.month - 1, 1, 12))), locale);
  const byDay = Map.groupBy(entries, (entry) => entry.day);
  const sums = entries.flatMap(({ sum }) => (sum ? [sum] : []));
  const measured = watch.map(({ day, metres }) => ({ day, metres: metres ?? 0 }));
  const inMonth = sumOfDays(weeks.flat().filter((day) => day.inMonth).map((day) => day.key), sums, measured);
  const [before, after] = [dayHref(besides(month, -1, today), today, locale), dayHref(besides(month, 1, today), today, locale)];
  return (
    <Card component="section" aria-labelledby="my-calendar" variant="outlined" sx={{ ...softCard, p: { xs: 1, sm: 2 } }} data-testid="my-calendar">
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, pl: { xs: 1, sm: 0 }, mb: { xs: 0.5, sm: 1 } }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography id="my-calendar" variant="h2" sx={{ fontSize: { xs: "1.25rem", sm: "1.5rem" }, fontWeight: 700, lineHeight: 1.2 }}>
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary" data-testid="my-month-total">
            {doneOfPlanned(inMonth.done, inMonth.planned, locale, t) ?? t("calendar.nothing")}
          </Typography>
        </Box>
        <Box component="nav" aria-label={t("calendar.steps")} sx={{ display: "flex", alignItems: "center" }}>
          <CalendarStepLink href={before} label={t("calendar.before")} direction="previous" />
          <Box component="span" sx={{ "& > a": TODAY_SX }}>
            <Link href={dayHref(today, today, locale)} prefetch={false} scroll={false}>
              {t("calendar.today")}
            </Link>
          </Box>
          <CalendarStepLink href={after} label={t("calendar.after")} direction="next" />
        </Box>
      </Box>
      <CalendarSwipe previousHref={before} nextHref={after}>
        <Box component="table" aria-labelledby="my-calendar" sx={TABLE_SX}>
          <thead>
            <tr>
              <WeekdayHeads locale={locale} />
              <Box component="th" scope="col" sx={{ ...WIDE_ONLY, textAlign: "right", pr: 1 }}>
                {t("calendar.total")}
              </Box>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => {
              const sum = sumOfDays(week.map(({ key }) => key), sums, measured);
              return (
                <Box component="tr" key={week[0].key} sx={week.some(({ key }) => key === chosen) ? { "& > td": { bgcolor: "action.hover" } } : undefined}>
                  {week.map((day) => (
                    <DayCell key={day.key} day={day} entries={byDay.get(day.key) ?? []} chosen={day.key === chosen} today={today} locale={locale} t={t} />
                  ))}
                  <Box component="td" sx={{ ...WIDE_ONLY, textAlign: "right" }} data-sum="">
                    <WeekSum {...sum} locale={locale} t={t} />
                  </Box>
                </Box>
              );
            })}
          </tbody>
        </Box>
      </CalendarSwipe>
      <DayLegend by={(["coach", "own", "watch"] as const).filter((one) => (one === "watch" ? watch.length > 0 : entries.some((entry) => putBy(entry) === one)))} t={t} />
      <Wanted races={wanted} today={today} locale={locale} t={t} />
    </Card>
  );
}

/** How many of the races they want stand under the calendar before the rest is only counted. */
const WANTED_SHOWN = 3;

/**
 * «Curse dorite» under the month (§1188; the owner: «și să am cursele dorite în calendar»): the nearest first, each with its day and how far off it
 * is, and each the way to that day — a race of April is in the calendar in January too.
 */
function Wanted({ races, today, locale, t }: { races: readonly DayRace[]; today: string; locale: Locale; t: TrainingWords }) {
  if (races.length === 0) return null;
  const more = races.length - WANTED_SHOWN;
  return (
    <Box component="section" aria-labelledby="my-wanted" sx={{ mt: 1.5, pt: 1, borderTop: 1, borderColor: "divider" }} data-testid="my-wanted">
      <Typography id="my-wanted" variant="h3" sx={{ fontSize: "0.9375rem", fontWeight: 700, px: { xs: 1, sm: 0 } }}>
        {t("calendar.wanted")}
      </Typography>
      <Box component="ul" role="list" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {races.slice(0, WANTED_SHOWN).map((race) => (
          <li key={race.id}>
            <RaceLink
              href={dayHref(race.raceOn, today, locale)}
              name={race.name}
              facts={[formatCalendarDay(race.raceOn, { locale, year: race.raceOn.slice(0, 4) !== today.slice(0, 4) }), ...(race.metres ? [distanceWords(race.metres, locale)] : []), howFarOff(daysBetween(today, race.raceOn), t)]}
            />
          </li>
        ))}
        {more > 0 && (
          <Box component="li" sx={MORE_SX}>
            <Link href={getPathname({ locale, href: "/members-area/races" })} prefetch={false}>
              {t("calendar.moreWanted", { count: more })}
            </Link>
          </Box>
        )}
      </Box>
    </Box>
  );
}

const MORE_SX = { "& > a": { display: "flex", alignItems: "center", minHeight: 52, px: 1, mx: { sm: -1 }, borderRadius: "12px", color: "text.primary", textDecoration: "none", "&:hover": { bgcolor: "action.hover" } } } as const;

/** What the week comes to: run, and under it what was planned. */
function WeekSum({ done, planned, locale, t }: { done: number; planned: number; locale: Locale; t: TrainingWords }) {
  if (done === 0 && planned === 0) return null;
  return (
    <>
      <Box component="span" sx={{ display: "block", fontWeight: 700, fontSize: "0.875rem", color: done > 0 ? "text.primary" : "text.secondary", whiteSpace: "nowrap" }}>{distanceWords(done > 0 ? done : planned, locale)}</Box>
      {(done === 0 || planned > done) && (
        <Box component="span" sx={{ display: "block", fontSize: "0.75rem", color: "text.secondary", whiteSpace: "nowrap" }}>
          {done > 0 ? t("calendar.of", { planned: distanceWords(Math.round(planned / 500) * 500, locale) }) : t("calendar.planned")}
        </Box>
      )}
    </>
  );
}

function DayCell({ day, entries, chosen, today, locale, t }: { day: CalendarDay; entries: readonly DayEntry[]; chosen: boolean; today: string; locale: Locale; t: TrainingWords }) {
  const isToday = day.key === today;
  const name = isToday ? t("today", { day: dayName(day.key, locale, "inline") }) : dayName(day.key, locale);
  const said = entries.map((entry) => [entry.title, ...(entry.metres > 0 ? [distanceWords(entry.metres, locale)] : []), t(entry.kind === "race" ? "kind.race" : `state.${entry.state}`), t(`by.${putBy(entry)}`)].join(", "));
  return (
    <td>
      <Link href={dayHref(day.key, today, locale)} prefetch={false} scroll={false} aria-label={`${name}: ${said.length > 0 ? said.join("; ") : t("calendar.free")}`} aria-current={chosen ? "true" : undefined} data-today={isToday || undefined} data-out={!day.inMonth || undefined}>
        <span data-day="">{day.day}</span>
        <DayPills things={entries.map((entry) => ({ ...entry, byWatch: entry.run !== null, by: putBy(entry) }))} locale={locale} />
      </Link>
    </td>
  );
}

const WIDE_ONLY = { display: { xs: "none", sm: "table-cell" } } as const;

const TODAY_SX = { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 44, minHeight: 44, px: 1, borderRadius: 5, color: "primary.main", fontWeight: 600, fontSize: "0.875rem", textDecoration: "none", "&:hover": { bgcolor: "action.hover" } } as const;

/** The month's own beside the shared look: the week's sum at the end of its row, and another month's day told by its number, what stands on it being as real as the rest. */
const TABLE_SX = {
  ...calendarSx({ xs: 60, sm: 92 }),
  "@media (max-width:599.95px)": { "& td:nth-last-of-type(2)": { borderRadius: "0 14px 14px 0" } },
  "& a[data-out] > [data-day]": { opacity: 0.5 },
  "& td[data-sum]": { verticalAlign: "middle", pr: 1 },
} as const;
