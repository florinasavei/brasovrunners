import AddIcon from "@mui/icons-material/Add";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import EditIcon from "@mui/icons-material/Edit";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import Link from "next/link";
import { intlLocale } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import CalendarStepLink from "@/modules/events/ui/CalendarStepLink";
import { addDays, daysBetween, isDay, mondayOf } from "@/modules/training/domain/week";
import { surfaceWord } from "@/modules/training/surface-word";
import KindMark from "@/modules/training/ui/KindMark";
import PutByMark from "@/modules/training/ui/PutBy";
import { dayName, weekDates } from "@/modules/training/ui/WeekNav";
import { distanceWords, doneOfPlanned, type TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import { softCard } from "@/theme/surfaces";
import { sumOfDays } from "../domain/week-sum";
import { type DayEntry, putBy } from "../entries";
import { dayHref, editHref, type TrainingView, viewQuery } from "../views";
import DayCards, { type CardsWith } from "./DayCards";

type WeekOf = { chosen: string; today: string; entries: readonly DayEntry[]; watch: readonly WatchRunRow[]; mayAdd: boolean; locale: Locale; t: TrainingWords };

const daysOf = (chosen: string) => Array.from({ length: 7 }, (_, index) => addDays(mondayOf(chosen), index));

/**
 * Its name, its dates between the weeks either side, and its kilometres as a bar filling up. Under the month the arrows are there too (§1181;
 * the owner, of a phone: «nu pot vedea cum să schimb săptămâna»), and leave the reader where they are.
 */
function WeekHead({ chosen, today, entries, watch, view, locale, t }: Omit<WeekOf, "mayAdd"> & { view: TrainingView }) {
  const days = daysOf(chosen);
  const { done, planned } = sumOfDays(days, entries.flatMap(({ sum }) => (sum ? [sum] : [])), watch.map(({ day, metres }) => ({ day, metres: metres ?? 0 })));
  const total = doneOfPlanned(done, planned, locale, t);
  return (
    <>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 2 }}>
        <Typography id="my-week" variant="h2" sx={{ fontSize: "1.125rem", fontWeight: 700 }}>
          {t("mine.title")}
        </Typography>
        {/* On a phone a row of its own, an arrow at each end. */}
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexGrow: { xs: 1, sm: 0 }, mx: { xs: -1, sm: 0 }, mr: { sm: -1 } }}>
          <CalendarStepLink href={dayHref(addDays(chosen, -7), today, locale, view)} label={t("weekBefore")} direction="previous" scroll={view === "week" ? undefined : false} />
          <Typography variant="body2" color="text.secondary" data-testid="my-week-dates">
            {weekDates(days[0], 0, locale)}
          </Typography>
          <CalendarStepLink href={dayHref(addDays(chosen, 7), today, locale, view)} label={t("weekAfter")} direction="next" scroll={view === "week" ? undefined : false} />
        </Box>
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
    </>
  );
}

/** The way to put a workout on a day, where the day has room for the sign alone. */
function AddOn({ day, view, locale, t }: { day: string; view: TrainingView; locale: Locale; t: TrainingWords }) {
  return (
    <Link href={getPathname({ locale, href: { pathname: "/members-area/training/own", query: { day, ...viewQuery(view) } } })} prefetch={false} aria-label={t("addOn", { day: dayName(day, locale, "inline") })} title={t("addOn", { day: dayName(day, locale, "inline") })} data-add="">
      <AddIcon fontSize="small" aria-hidden="true" />
    </Link>
  );
}

/** The week looked at by itself (§1178): its seven days one under the other, each with all it holds, as the day chosen in the month has. */
export function MyWeekDays({ chosen, entries, watch, mayAdd, ...cards }: Pick<WeekOf, "chosen" | "entries" | "watch" | "mayAdd"> & CardsWith) {
  const { today, view, locale, t } = cards;
  return (
    <Box component="section" aria-labelledby="my-week" sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.5 }} data-testid="my-week">
      <Card variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 } }}>
        <WeekHead chosen={chosen} today={today} entries={entries} watch={watch} view={view} locale={locale} t={t} />
      </Card>
      {daysOf(chosen).map((day) => {
        const ofDay = entries.filter((entry) => entry.day === day);
        return (
          <Box key={day} data-testid="my-week-day" data-today={day === today || undefined}>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 44, gap: 1, "& > a": { display: "grid", placeItems: "center", minWidth: 44, minHeight: 44, color: "primary.main" } }}>
              <Typography variant="h3" sx={{ fontSize: "1rem", fontWeight: day === today || ofDay.length > 0 ? 700 : 400, color: day === today ? "primary.main" : ofDay.length > 0 ? "text.primary" : "text.secondary" }}>
                {day === today ? t("today", { day: dayName(day, locale, "inline") }) : dayName(day, locale)}
              </Typography>
              {mayAdd && <AddOn day={day} view={view} locale={locale} t={t} />}
            </Box>
            {ofDay.length > 0 && <DayCards day={day} entries={ofDay} {...cards} />}
          </Box>
        );
      })}
      <PutLegend coached={entries.some((entry) => putBy(entry) === "coach")} mayAdd={mayAdd} t={t} />
    </Box>
  );
}

/** What the two marks mean and who reads each (§1190), under the week. */
function PutLegend({ coached, mayAdd, t }: { coached: boolean; mayAdd: boolean; t: TrainingWords }) {
  if (!coached && !mayAdd) return null;
  return (
    <Box component="ul" role="list" aria-label={t("by.legend")} sx={{ listStyle: "none", m: 0, mt: 1.5, p: 0, display: "flex", flexWrap: "wrap", columnGap: 2, rowGap: 0.75, "& > li": { display: "inline-flex", flexWrap: "wrap", alignItems: "center", columnGap: 0.75, fontSize: "0.75rem", color: "text.secondary" } }} data-testid="put-legend">
      {coached && (
        <li>
          <PutByMark by="coach">{t("by.coach")}</PutByMark>
          {t("by.coachSeen")}
        </li>
      )}
      {mayAdd && (
        <li>
          <PutByMark by="own">{t("by.own")}</PutByMark>
          {t("by.ownSeen")}
        </li>
      )}
    </Box>
  );
}

/**
 * «Săptămâna mea» (§1171, amended §1177), beside the month: the chosen day's week in seven lines — what each day holds, how it went, and the kilometres of
 * the week as a bar filling up. A line opens its day under the week (§1189); an empty one ahead takes a workout with one press, and the pen
 * beside one of their own opens its boxes in its place on its day (§1181; the owner: «aș vrea un pen icon ca să editez de aici»).
 */
export default function MyWeek({ chosen, today, entries, watch, mayAdd, editing, locale, t }: WeekOf & { editing: string | null }) {
  const weekday = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", weekday: "short" });
  return (
    <Card component="section" aria-labelledby="my-week" variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 } }} data-testid="my-week">
      <WeekHead chosen={chosen} today={today} entries={entries} watch={watch} view="month" locale={locale} t={t} />
      <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0, mt: 1, mx: -1 }}>
        {daysOf(chosen).map((day) => {
          const ofDay = entries.filter((entry) => entry.day === day);
          const pens = ofDay.some(({ from }) => from.by === "own");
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
                  <Box component="span" sx={{ flexGrow: 1, minWidth: 0, display: "grid", gridAutoRows: "1fr", gap: 0.75 }}>
                    {ofDay.map((entry) => (
                      <Line key={entry.id} entry={entry} locale={locale} t={t} />
                    ))}
                  </Box>
                )}
                {!pens && (ofDay.length > 0 || !mayAdd || day < today) && <ChevronRightIcon aria-hidden="true" sx={{ color: "text.disabled", fontSize: 20 }} />}
              </Link>
              {mayAdd && ofDay.length === 0 && day >= today && <AddOn day={day} view="month" locale={locale} t={t} />}
              {pens && (
                <Box component="span" sx={PENS_SX}>
                  {ofDay.map((entry) =>
                    entry.from.by === "own" ? (
                      <Link key={entry.id} href={editHref(entry, locale)} prefetch={false} aria-label={`${t("change")}: ${entry.title}`} title={t("change")} aria-current={entry.id === editing ? "true" : undefined}>
                        <EditIcon fontSize="small" aria-hidden="true" />
                      </Link>
                    ) : (
                      <span key={entry.id} />
                    ),
                  )}
                </Box>
              )}
            </Box>
          );
        })}
      </Box>
      <PutLegend coached={entries.some((entry) => putBy(entry) === "coach")} mayAdd={mayAdd} t={t} />
    </Card>
  );
}

function Line({ entry, locale, t }: { entry: DayEntry; locale: Locale; t: TrainingWords }) {
  const over = entry.state === "done" || entry.state === "partly";
  const by = putBy(entry);
  const surface = entry.from.by === "own" ? entry.from.workout.surface : null;
  const facts = [...(surface ? [surfaceWord(surface, locale)] : []), ...(entry.metres > 0 ? [distanceWords(entry.metres, locale)] : []), ...(entry.state === "ahead" ? [] : [t(`state.${entry.state}`)])].join(" · ");
  return (
    <Box component="span" sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
      <KindMark kind={entry.from.by === "watch" ? "watch" : entry.kind} size={32} />
      <Box component="span" sx={{ minWidth: 0, flexGrow: 1 }}>
        <Box component="span" sx={{ ...TWO_LINES_SX, fontSize: "0.9375rem", fontWeight: 600, lineHeight: 1.3, ...(entry.state === "skipped" ? { color: "text.secondary", textDecoration: "line-through" } : {}) }}>
          {entry.title}
        </Box>
        <Box component="span" sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 0.75, rowGap: 0.25, mt: 0.25, fontSize: "0.8125rem", color: "text.secondary" }}>
          <PutByMark by={by}>{t(`by.${by}`)}</PutByMark>
          {facts && <span>{facts}</span>}
        </Box>
      </Box>
      {over && <CheckCircleIcon aria-hidden="true" color="primary" sx={{ fontSize: 20 }} />}
    </Box>
  );
}

/** A name takes a second line where the first is a phone's, and only past that the «…». */
const TWO_LINES_SX = { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden", overflowWrap: "anywhere" } as const;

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

/** A pen beside each of the day's own: as many rows as the day has lines, as tall as each other there and here, so a pen never stands at a coach's. */
const PENS_SX = {
  display: "grid",
  gridAutoRows: "1fr",
  alignItems: "center",
  flexShrink: 0,
  "& > a": { display: "grid", placeItems: "center", minWidth: 44, minHeight: 44, borderRadius: "22px", color: "primary.main", WebkitTapHighlightColor: "transparent" },
  "& > a:hover, & > a[aria-current]": { bgcolor: "action.selected" },
  "& > a:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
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
