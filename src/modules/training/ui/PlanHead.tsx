import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { formatDayRange } from "@/i18n/dates";
import type { GlyphName } from "@/modules/events/ui/glyphs";
import ChipLink from "@/shared/ui/ChipLink";
import { addDays } from "../domain/week";
import { PLAN_VIEWS, type PlanView } from "../plan-views";
import { raceFactsOf } from "../plan-words";
import { RaceLink } from "./CalendarParts";
import { weekTotalWords } from "./PlanWeek";
import { WhenLine, type Written } from "./When";
import { raceOfPlan, type WholePlan } from "./whole-plan";

const VIEW_GLYPH: Record<PlanView, GlyphName> = { calendar: "view:month", weeks: "view:tree" };

/**
 * What a whole plan comes to, when it last changed (§1199), the race it leads to with how far off it is, and the two ways to look at it (§1190). The
 * race its coach chose (§1199) leads to where it stands at «Curse»; one found on the plan's days, to its day.
 */
export default function PlanHead({ written, view, viewHref, hrefOf, ...plan }: WholePlan & { written: Written; view: PlanView; viewHref: (view: PlanView) => string; hrefOf: (day: number) => string }) {
  const { startsOn, weeks, workouts, logs, race: chosen, today, locale, t } = plan;
  const last = addDays(startsOn, weeks * 7 - 1);
  const [from, to] = [new Date(`${startsOn}T12:00:00Z`), new Date(`${last}T12:00:00Z`)];
  // A year is said where it is not the one we are in.
  const year = (day: string) => day.slice(0, 4) !== today.slice(0, 4);
  const count = workouts.filter(({ kind }) => kind !== "rest").length;
  const total = weekTotalWords(workouts, logs, locale, t);
  const race = raceOfPlan(plan);
  return (
    <Box sx={{ mb: 1 }} data-testid="plan-head">
      <Typography variant="body2" color="text.secondary">
        {[formatDayRange(from, to, { locale, timeZone: "UTC", style: "short", year: year(startsOn) || year(last) }), t("weeksCount", { count: weeks }), ...(count > 0 ? [t("record.workouts", { count })] : []), ...(total ? [total] : [])].join(" · ")}
      </Typography>
      <WhenLine of={written} locale={locale} t={t} />
      {race && (
        <Box data-testid="plan-race">
          <RaceLink
            href={chosen?.href ?? hrefOf(Math.max(0, Math.min(race.day, weeks * 7 - 1)))}
            name={race.name}
            facts={raceFactsOf(chosen ?? { raceOn: addDays(startsOn, race.day), metres: race.metres }, { today, position: "start", locale, t })}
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
