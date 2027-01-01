import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { formatCalendarDay, formatDayRange } from "@/i18n/dates";
import type { GlyphName } from "@/modules/events/ui/glyphs";
import ChipLink from "@/shared/ui/ChipLink";
import { addDays, daysBetween } from "../domain/week";
import { PLAN_VIEWS, type PlanView } from "../plan-views";
import { distanceWords, howFarOff } from "../workout-words";
import { RaceLink } from "./CalendarParts";
import { weekTotalWords } from "./PlanWeek";
import { raceOfPlan, type WholePlan } from "./whole-plan";

const VIEW_GLYPH: Record<PlanView, GlyphName> = { calendar: "view:month", weeks: "view:tree" };

/** What a whole plan comes to, the race it leads to with how far off it is, and the two ways to look at it (§1190). */
export default function PlanHead({ view, viewHref, hrefOf, ...plan }: WholePlan & { view: PlanView; viewHref: (view: PlanView) => string; hrefOf: (day: number) => string }) {
  const { startsOn, weeks, workouts, logs, today, locale, t } = plan;
  const last = addDays(startsOn, weeks * 7 - 1);
  const [from, to] = [new Date(`${startsOn}T12:00:00Z`), new Date(`${last}T12:00:00Z`)];
  // A year is said where it is not the one we are in.
  const year = (day: string) => day.slice(0, 4) !== today.slice(0, 4);
  const count = workouts.filter(({ kind }) => kind !== "rest").length;
  const total = weekTotalWords(workouts, logs, locale, t);
  const race = raceOfPlan(plan);
  const raceOn = addDays(startsOn, race?.day ?? 0);
  return (
    <Box sx={{ mb: 1 }} data-testid="plan-head">
      <Typography variant="body2" color="text.secondary">
        {[formatDayRange(from, to, { locale, timeZone: "UTC", style: "short", year: year(startsOn) || year(last) }), t("weeksCount", { count: weeks }), ...(count > 0 ? [t("record.workouts", { count })] : []), ...(total ? [total] : [])].join(" · ")}
      </Typography>
      {race && (
        <Box data-testid="plan-race">
          <RaceLink
            href={hrefOf(race.day)}
            name={race.name}
            facts={[formatCalendarDay(raceOn, { locale, year: year(raceOn) }), ...(race.metres > 0 ? [distanceWords(race.metres, locale)] : []), ...(raceOn >= today ? [howFarOff(daysBetween(today, raceOn), t)] : [])]}
          />
        </Box>
      )}
      <Box role="group" aria-label={t("whole.views")} sx={{ display: "flex", flexWrap: "wrap", columnGap: 0.75 }} data-testid="plan-views">
        {PLAN_VIEWS.map((one) => (
          <ChipLink key={one} href={viewHref(one)} label={t(`whole.${one}`)} glyph={VIEW_GLYPH[one]} active={one === view} current={one === view ? "page" : undefined} keepScroll />
        ))}
      </Box>
    </Box>
  );
}
