import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import type { Locale } from "@/i18n/routing";
import { monthGrid, monthParam, shiftMonth, type YearMonth } from "@/modules/events/domain/calendar";
import CalendarSwipe from "@/modules/events/ui/CalendarSwipe";
import { calendarSx, DayPills, Legend, MonthHead, type OnDay, WeekdayHeads } from "@/modules/training/ui/CalendarParts";
import { dayName } from "@/modules/training/ui/WeekNav";
import type { TrainingWords } from "@/modules/training/workout-words";
import { softCard } from "@/theme/surfaces";
import type { OnMonth } from "../domain/common";
import { kilometreWords, type RaceWords } from "../words";

/**
 * The month of «Curse» (§1192, amended §1193; the owner: «și un calendar, man!»), a day for a day as «Antrenamente» draws it: full orange is a race
 * of its reader's, run or ahead, an outline one of the others'. A day leads to its race's line on the same page, which opens
 * (`OpenFoldFromHash`): no answer from the server is waited for. `hrefOf` is another month's address, `lineOf` a race's.
 */
export default function RaceMonth({ month, today, races, hrefOf, lineOf, locale, t, tTraining }: { month: YearMonth; today: string; races: readonly OnMonth[]; hrefOf: (month: string) => string; lineOf: (at: string) => string; locale: Locale; t: RaceWords; tTraining: TrainingWords }) {
  const byDay = Map.groupBy(races, (race) => race.raceOn);
  const weeks = monthGrid(month);
  const count = races.filter(({ raceOn }) => raceOn.startsWith(monthParam(month))).length;
  const [before, after] = [-1, 1].map((by) => hrefOf(monthParam(shiftMonth(month, by))));
  return (
    <Card component="section" aria-labelledby="races-month" variant="outlined" sx={{ ...softCard, p: { xs: 1, sm: 2 } }} data-testid="races-month">
      <MonthHead id="races-month" month={month} under={count > 0 ? t("month.count", { count }) : t("month.none")} before={before} after={after} today={hrefOf(today.slice(0, 7))} locale={locale} t={tTraining} />
      <Legend things={weeks.flat().flatMap(({ key }) => byDay.get(key) ?? []).map(onDay)} words={{ race: t("month.yours"), others: t("month.others") }} t={tTraining} />
      <CalendarSwipe previousHref={before} nextHref={after}>
        <Box component="table" aria-labelledby="races-month" sx={TABLE_SX}>
          <thead>
            <tr>
              <WeekdayHeads locale={locale} />
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0].key}>
                {week.map(({ key, day, inMonth }) => {
                  const held = byDay.get(key) ?? [];
                  const marked = { "data-today": key === today || undefined, "data-out": !inMonth || undefined };
                  const face = (
                    <>
                      <span data-day="">{day}</span>
                      <DayPills things={held.map(onDay)} locale={locale} t={tTraining} />
                    </>
                  );
                  return (
                    <td key={key}>
                      {held.length > 0 ? (
                        <a href={lineOf(held[0].at)} aria-label={`${dayName(key, locale)}: ${held.map((race) => [race.name, ...race.lengths.map((metres) => kilometreWords(metres, locale)), t(race.mine ? "month.yours" : "month.others")].join(", ")).join("; ")}`} {...marked}>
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
    </Card>
  );
}

const onDay = (race: OnMonth): OnDay => ({ id: race.at, kind: "race", title: race.name, metres: race.lengths.length === 1 ? race.lengths[0] : 0, state: "ahead", others: !race.mine });

const TABLE_SX = { ...calendarSx({ xs: 48, sm: 72 }), "& [data-out] > [data-day]": { opacity: 0.5 }, "& td > [data-free] > [data-day]": { color: "text.secondary" } } as const;
