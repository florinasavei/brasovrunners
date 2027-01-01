import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import type { Locale } from "@/i18n/routing";
import { monthGrid, monthParam, shiftMonth, type YearMonth } from "@/modules/events/domain/calendar";
import CalendarSwipe from "@/modules/events/ui/CalendarSwipe";
import { calendarSx, DayPills, Legend, MonthHead, WeekdayHeads } from "@/modules/training/ui/CalendarParts";
import { dayName } from "@/modules/training/ui/WeekNav";
import type { TrainingWords } from "@/modules/training/workout-words";
import { softCard } from "@/theme/surfaces";
import { type CommonRace, raceAnchor } from "../domain/common";
import type { ShownMemberRace } from "../repository";
import { kilometreWords, type RaceWords } from "../words";

/**
 * The common calendar's month (§1192), a day for a day as «Antrenamente» draws it: full orange is a race its reader goes to, an outline one they
 * may. A day leads to its race in the list beside it, on the same page, so it needs no script and no answer from the server.
 */
export default function CommonMonth({ month, today, races, hrefOf, locale, t, tTraining }: { month: YearMonth; today: string; races: readonly CommonRace<ShownMemberRace>[]; hrefOf: (month: string) => string; locale: Locale; t: RaceWords; tTraining: TrainingWords }) {
  const byDay = Map.groupBy(races, (race) => race.raceOn);
  const count = races.filter(({ raceOn }) => raceOn.startsWith(monthParam(month))).length;
  const [before, after] = [-1, 1].map((by) => hrefOf(monthParam(shiftMonth(month, by))));
  return (
    <Card component="section" aria-labelledby="common-month" variant="outlined" sx={{ ...softCard, p: { xs: 1, sm: 2 } }} data-testid="common-month">
      <MonthHead id="common-month" level="h3" month={month} under={count > 0 ? t("common.count", { count }) : t("common.noneInMonth")} before={before} after={after} today={hrefOf(today.slice(0, 7))} locale={locale} t={tTraining} />
      <CalendarSwipe previousHref={before} nextHref={after}>
        <Box component="table" aria-labelledby="common-month" sx={TABLE_SX}>
          <thead>
            <tr>
              <WeekdayHeads locale={locale} />
            </tr>
          </thead>
          <tbody>
            {monthGrid(month).map((week) => (
              <tr key={week[0].key}>
                {week.map(({ key, day, inMonth }) => {
                  const held = byDay.get(key) ?? [];
                  const marked = { "data-today": key === today || undefined, "data-out": !inMonth || undefined };
                  const face = (
                    <>
                      <span data-day="">{day}</span>
                      <DayPills things={held.map((race) => ({ id: race.id, kind: "race", title: race.name, metres: race.lengths.length === 1 ? race.lengths[0] : 0, state: "ahead", others: !race.mine }))} locale={locale} />
                    </>
                  );
                  return (
                    <td key={key}>
                      {held.length > 0 ? (
                        <a href={`#${raceAnchor(held[0])}`} aria-label={`${dayName(key, locale)}: ${held.map((race) => [race.name, ...race.lengths.map((metres) => kilometreWords(metres, locale)), ...(race.mine ? [t("common.you")] : [])].join(", ")).join("; ")}`} {...marked}>
                          {face}
                        </a>
                      ) : (
                        <span data-free="" {...marked}>
                          {face}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </Box>
      </CalendarSwipe>
      <Legend label={tTraining("calendar.legend")} looks={[{ state: "race", word: t("common.you") }, { state: "others", word: t("common.rest") }]} />
    </Card>
  );
}

const TABLE_SX = { ...calendarSx({ xs: 48, sm: 72 }), "& [data-out] > [data-day]": { opacity: 0.5 }, "& td > [data-free] > [data-day]": { color: "text.secondary" } } as const;
