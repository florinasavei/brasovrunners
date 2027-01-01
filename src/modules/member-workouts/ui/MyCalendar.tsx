import WatchIcon from "@mui/icons-material/Watch";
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
import KindMark, { KindGlyph, TINT } from "@/modules/training/ui/KindMark";
import { dayName } from "@/modules/training/ui/WeekNav";
import { distanceWords, doneOfPlanned, type TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import { softCard } from "@/theme/surfaces";
import { sumOfDays } from "../domain/week-sum";
import type { DayEntry, EntryState } from "../entries";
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
  const intl = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", ...options });
  const title = capitalizeFirst(intl({ month: "long", year: "numeric" }).format(new Date(Date.UTC(month.year, month.month - 1, 1, 12))), locale);
  const weekday = (index: number, style: "narrow" | "short" | "long") => capitalizeFirst(intl({ weekday: style }).format(new Date(Date.UTC(2024, 0, 1 + index, 12))), locale);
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
              {Array.from({ length: 7 }, (_, index) => (
                <th key={index} scope="col" abbr={weekday(index, "long")}>
                  <Box component="span" sx={{ display: { sm: "none" } }}>
                    {weekday(index, "narrow")}
                  </Box>
                  <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
                    {weekday(index, "short")}
                  </Box>
                </th>
              ))}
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
      <Legend watch={watch.length > 0} t={t} />
      <Wanted races={wanted} today={today} locale={locale} t={t} />
    </Card>
  );
}

const howFarOff = (days: number, t: TrainingWords) => (days === 0 ? t("calendar.today") : days === 1 ? t("calendar.tomorrow") : t("calendar.inDays", { count: days }));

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
      <Box component="ul" role="list" sx={WANTED_SX}>
        {races.slice(0, WANTED_SHOWN).map((race) => (
          <li key={race.id}>
            <Link href={dayHref(race.raceOn, today, locale)} prefetch={false} scroll={false}>
              <KindMark kind="race" size={32} />
              <span>
                <b>{race.name}</b>
                <small>
                  {[
                    formatCalendarDay(race.raceOn, { locale, year: race.raceOn.slice(0, 4) !== today.slice(0, 4) }),
                    ...(race.metres ? [distanceWords(race.metres, locale)] : []),
                    howFarOff(daysBetween(today, race.raceOn), t),
                  ].join(" · ")}
                </small>
              </span>
            </Link>
          </li>
        ))}
        {more > 0 && (
          <li>
            <Link href={getPathname({ locale, href: "/members-area/races" })} prefetch={false}>
              {t("calendar.moreWanted", { count: more })}
            </Link>
          </li>
        )}
      </Box>
    </Box>
  );
}

const WANTED_SX = {
  listStyle: "none",
  m: 0,
  p: 0,
  "& a": { display: "flex", alignItems: "center", gap: 1, minHeight: 52, py: 0.5, px: 1, mx: { sm: -1 }, borderRadius: "12px", color: "text.primary", textDecoration: "none", WebkitTapHighlightColor: "transparent" },
  "& a:hover": { bgcolor: "action.hover" },
  "& a:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
  "& a > span": { minWidth: 0 },
  "& b": { display: "block", fontSize: "0.9375rem", fontWeight: 600, lineHeight: 1.3, overflowWrap: "anywhere" },
  "& small": { display: "block", fontSize: "0.8125rem", color: "text.secondary" },
} as const;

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

/** How many of a day's things a cell shows before it counts the rest. */
const SHOWN = 2;

function DayCell({ day, entries, chosen, today, locale, t }: { day: CalendarDay; entries: readonly DayEntry[]; chosen: boolean; today: string; locale: Locale; t: TrainingWords }) {
  const isToday = day.key === today;
  const name = isToday ? t("today", { day: dayName(day.key, locale, "inline") }) : dayName(day.key, locale);
  const said = entries.map((entry) => [entry.title, ...(entry.metres > 0 ? [distanceWords(entry.metres, locale)] : []), t(entry.kind === "race" ? "kind.race" : `state.${entry.state}`)].join(", "));
  return (
    <td>
      <Link href={dayHref(day.key, today, locale)} prefetch={false} scroll={false} aria-label={`${name}: ${said.length > 0 ? said.join("; ") : t("calendar.free")}`} aria-current={chosen ? "true" : undefined} data-today={isToday || undefined} data-out={!day.inMonth || undefined}>
        <span data-day="">{day.day}</span>
        {entries.slice(0, SHOWN).map((entry) => (
          <Pill key={entry.id} entry={entry} locale={locale} />
        ))}
        {entries.length > SHOWN && <span data-more="">+{entries.length - SHOWN}</span>}
      </Link>
    </td>
  );
}

const figure = (metres: number, locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: metres >= 100_000 ? 0 : 1 }).format(metres / 1000);

/** One thing on a day: the kilometres on a phone — its glyph when it has none, and for a race its cup, which says more — and its name over them from `sm`. */
function Pill({ entry, locale }: { entry: DayEntry; locale: string }) {
  const km = entry.metres > 0 ? figure(entry.metres, locale) : null;
  const race = entry.kind === "race";
  return (
    <Box component="span" data-state={race ? "race" : entry.state} sx={PILL_SX}>
      <Box component="span" sx={{ display: { xs: "none", sm: "block" }, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
        {entry.title}
      </Box>
      <Box component="span" sx={{ display: "flex", alignItems: "center", justifyContent: { xs: "center", sm: "flex-start" }, gap: 0.375 }}>
        {(km === null || race) && (
          <Box component="span" sx={{ display: "flex", "& > svg": { fontSize: { xs: race ? 16 : 12, sm: 12 } } }}>
            <KindGlyph kind={entry.kind} size={12} />
          </Box>
        )}
        {km && (
          <Box component="span" sx={race ? { display: { xs: "none", sm: "inline" } } : undefined}>
            {km}
            <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
              {" km"}
            </Box>
          </Box>
        )}
        {entry.run && <WatchIcon aria-hidden="true" sx={{ display: { xs: "none", sm: "block" }, fontSize: 12, ml: "auto" }} />}
      </Box>
    </Box>
  );
}

/** What the looks mean, for whoever sees them the first time. */
function Legend({ watch, t }: { watch: boolean; t: TrainingWords }) {
  const sample = (state: EntryState | "race") => <Box component="span" data-state={state} sx={{ ...PILL_SX, display: "inline-block", width: 18, height: 10, minHeight: 0, m: 0, p: 0 }} />;
  return (
    <Box component="ul" role="list" aria-label={t("calendar.legend")} sx={{ listStyle: "none", m: 0, mt: 1, p: 0, px: { xs: 1, sm: 0 }, display: "flex", flexWrap: "wrap", columnGap: 2, rowGap: 0.5, "& > li": { display: "inline-flex", alignItems: "center", gap: 0.75, fontSize: "0.75rem", color: "text.secondary" } }}>
      <li>
        {sample("done")} {t("state.done")}
      </li>
      <li>
        {sample("ahead")} {t("state.ahead")}
      </li>
      <li>
        {sample("race")} {t("kind.race")}
      </li>
      {watch && (
        <Box component="li" sx={WIDE_ONLY_FLEX}>
          <WatchIcon aria-hidden="true" sx={{ fontSize: 14 }} /> {t("calendar.byWatch")}
        </Box>
      )}
    </Box>
  );
}

const WIDE_ONLY = { display: { xs: "none", sm: "table-cell" } } as const;
const WIDE_ONLY_FLEX = { display: { xs: "none !important", sm: "inline-flex !important" } } as const;

const TODAY_SX = { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 44, minHeight: 44, px: 1, borderRadius: 5, color: "primary.main", fontWeight: 600, fontSize: "0.875rem", textDecoration: "none", "&:hover": { bgcolor: "action.hover" } } as const;

/** A full pill is run; a faint one is ahead; a dashed one is a day gone by with nothing said of it; a struck one was skipped. */
const PILL_SX = {
  position: "relative",
  display: "flex",
  flexDirection: { xs: "row", sm: "column" },
  alignItems: { xs: "center", sm: "flex-start" },
  justifyContent: "center",
  gap: { xs: 0.25, sm: 0 },
  minHeight: 20,
  boxSizing: "border-box",
  px: { xs: 0.25, sm: 0.75 },
  py: { xs: 0, sm: 0.375 },
  borderRadius: { xs: 2.5, sm: 1.5 },
  border: 1,
  borderColor: "transparent",
  fontSize: { xs: "0.75rem", sm: "0.6875rem" },
  fontWeight: { xs: 700, sm: 500 },
  lineHeight: 1.3,
  whiteSpace: "nowrap",
  overflow: "hidden",
  maxWidth: "100%",
  textAlign: "left",
  "& > span": { maxWidth: "100%", width: { sm: "100%" } },
  "&[data-state=done]": { bgcolor: "primary.main", color: "primary.contrastText" },
  "&[data-state=partly]": { bgcolor: "primary.main", color: "primary.contrastText", opacity: 0.75 },
  "&[data-state=ahead]": { bgcolor: TINT.blue, borderColor: TINT.blueEdge, color: "text.primary" },
  "&[data-state=open]": { borderColor: "text.disabled", borderStyle: "dashed", color: "text.secondary" },
  "&[data-state=skipped]": { borderColor: "divider", color: "text.secondary", textDecoration: "line-through" },
  "&[data-state=race]": { bgcolor: "secondary.main", color: "secondary.contrastText" },
} as const;

const TABLE_SX = {
  width: "100%",
  tableLayout: "fixed",
  borderCollapse: "separate",
  borderSpacing: 0,
  "& th": { fontSize: "0.75rem", fontWeight: 600, color: "text.secondary", py: 0.75, textTransform: { sm: "capitalize" } },
  "& td": { p: 0, height: { xs: 60, sm: 92 }, verticalAlign: "top" },
  // The chosen week is one soft band, end to end.
  "& td:first-of-type": { borderRadius: "14px 0 0 14px" },
  "& td:last-of-type": { borderRadius: "0 14px 14px 0" },
  "@media (max-width:599.95px)": { "& td:nth-last-of-type(2)": { borderRadius: "0 14px 14px 0" } },
  "& a": {
    display: "flex",
    flexDirection: "column",
    alignItems: { xs: "stretch" },
    gap: "2px",
    height: "100%",
    minHeight: { xs: 60, sm: 92 },
    boxSizing: "border-box",
    p: { xs: "2px", sm: "4px" },
    borderRadius: "14px",
    border: "2px solid transparent",
    color: "text.primary",
    textDecoration: "none",
    WebkitTapHighlightColor: "transparent",
  },
  "& a:hover": { bgcolor: "action.hover" },
  "& a[aria-current]": { borderColor: "primary.main", bgcolor: "background.paper" },
  "& a:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 1 },
  // Another month's day is told by its number: what stands on it is as real as the rest.
  "& a[data-out] > [data-day]": { opacity: 0.5 },
  "& td[data-sum]": { verticalAlign: "middle", pr: 1 },
  "& [data-day]": { alignSelf: "center", display: "grid", placeItems: "center", width: 26, height: 26, borderRadius: "50%", fontSize: "0.875rem", fontVariantNumeric: "tabular-nums" },
  "& a[data-today] [data-day]": { bgcolor: "primary.main", color: "primary.contrastText", fontWeight: 700 },
  "& [data-more]": { alignSelf: "center", fontSize: "0.6875rem", color: "text.secondary", lineHeight: 1.1 },
} as const;
