import AddIcon from "@mui/icons-material/Add";
import Box from "@mui/material/Box";
import Link from "next/link";
import { intlLocale } from "@/i18n/dates";
import { addDays } from "../domain/week";
import { distanceWords } from "../workout-words";
import { calendarSx, DayPills, Legend, PutLooks, WeekdayHeads } from "./CalendarParts";
import { weekTotalWords } from "./PlanWeek";
import { onPlanDay, type WholePlan } from "./whole-plan";
import { dayName } from "./WeekNav";

/**
 * A plan from its first day to its race on one calendar (§1190): over each week its number and what it comes to, under it its seven days, each
 * workout as «Antrenamente»'s month draws it. A day that holds something opens its week under the calendar (`hrefOf`); a free one takes a
 * workout, for whoever writes the plan (`addHref`). `followed` is a plan its reader is in: then the looks say how each went.
 */
export default function PlanCalendar({ label, week: chosen, hrefOf, addHref, ...plan }: WholePlan & { label: string; week: number; hrefOf: (day: number) => string; addHref?: (day: number) => string }) {
  const { startsOn, weeks, workouts, logs, seen = [], followed, today, locale, t } = plan;
  const monthToo = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", day: "numeric", month: "short" });
  const dayCell = (day: number) => {
    const date = addDays(startsOn, day);
    const number = Number(date.slice(8));
    const things = onPlanDay(day, plan);
    const isToday = date === today;
    const name = isToday ? t("today", { day: dayName(date, locale, "inline") }) : dayName(date, locale);
    // The month is said where it begins, and where the plan does.
    const opens = day === 0 || number === 1;
    const face = (
      <>
        <span data-day="" data-month={opens || undefined}>
          {opens ? monthToo.format(new Date(`${date}T12:00:00Z`)) : number}
        </span>
        <DayPills things={things} locale={locale} t={t} />
      </>
    );
    const marked = { "data-today": isToday || undefined };
    if (things.length > 0) {
      const said = things.map(({ title, metres, kind, state, by }) => [title, ...(metres > 0 ? [distanceWords(metres, locale)] : []), ...(kind === "race" ? [t("kind.race")] : followed && kind !== "rest" ? [t(`state.${state}`)] : []), ...(by === "own" ? [t("by.ownOfRunner")] : [])].join(", "));
      return (
        <Link href={hrefOf(day)} prefetch={false} aria-label={`${name}: ${said.join("; ")}`} {...marked}>
          {face}
        </Link>
      );
    }
    return addHref ? (
      <Link href={addHref(day)} prefetch={false} aria-label={t("addOn", { day: name })} data-add="" {...marked}>
        {face}
        <AddIcon aria-hidden="true" />
      </Link>
    ) : (
      <span data-free="" {...marked}>
        {face}
      </span>
    );
  };
  return (
    <>
      <Legend things={Array.from({ length: weeks * 7 }, (_, day) => onPlanDay(day, plan)).flat()} t={t}>
        {seen.length > 0 && <PutLooks by={["ownOfRunner"]} t={t} />}
      </Legend>
      <Box component="table" aria-label={label} sx={PLAN_SX} data-testid="plan-calendar">
        <thead>
          <tr>
            <WeekdayHeads locale={locale} />
          </tr>
        </thead>
        {Array.from({ length: weeks }, (_, week) => {
          const total = weekTotalWords(workouts.filter(({ day }) => day !== null && Math.floor(day / 7) === week), logs, locale, t);
          return (
            <tbody key={week} data-chosen={week === chosen || undefined}>
              <tr>
                <th colSpan={7} scope="rowgroup">
                  <span>
                    <b>{t("whole.week", { week: week + 1 })}</b>
                    {total && <span>{total}</span>}
                  </span>
                </th>
              </tr>
              <tr>
                {Array.from({ length: 7 }, (_, index) => (
                  <td key={index}>{dayCell(week * 7 + index)}</td>
                ))}
              </tr>
            </tbody>
          );
        })}
      </Box>
    </>
  );
}

const PLAN_SX = {
  ...calendarSx({ xs: 54, sm: 76 }),
  "& tbody th": { p: 0, fontWeight: 400, textAlign: "left" },
  "& tbody th > span": { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 1, mt: 0.5, pt: 0.75, pb: 0.25, px: 0.75, borderTop: 1, borderColor: "divider", fontSize: "0.8125rem", color: "text.secondary" },
  "& tbody:first-of-type th > span": { borderTop: 0, mt: 0, pt: 0.25 },
  "& tbody th b": { fontWeight: 700, color: "text.primary" },
  "& tbody[data-chosen] td": { bgcolor: "action.hover" },
  "& tbody[data-chosen] th b": { color: "primary.main" },
  "& [data-day][data-month]": { width: "auto", minWidth: 26, px: 0.5, borderRadius: "13px", whiteSpace: "nowrap", fontSize: { xs: "0.75rem", sm: "0.875rem" }, fontWeight: 600 },
  "& td > [data-free] > [data-day]": { color: "text.secondary" },
  // A free day's sign is there for a finger and for the eye that looks for it, and never louder than what is planned.
  "& td > [data-add] > [data-day]": { color: "text.secondary" },
  "& td > [data-add] > svg": { alignSelf: "center", fontSize: 18, color: "text.secondary", opacity: 0.55 },
  "& td > [data-add]:hover > svg": { color: "primary.main", opacity: 1 },
} as const;
