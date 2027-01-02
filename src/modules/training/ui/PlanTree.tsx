import AddIcon from "@mui/icons-material/Add";
import CalendarViewWeekIcon from "@mui/icons-material/CalendarViewWeek";
import EditIcon from "@mui/icons-material/Edit";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { TrainingWorkout } from "@/db/schema/training";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import RoundLink from "@/shared/ui/RoundLink";
import { addDays, daysBetween } from "../domain/week";
import { workoutTotals } from "../domain/workout";
import { readWorkoutSteps } from "../domain/workout-schema";
import { totalWords } from "../workout-words";
import KindMark, { KindGlyph } from "./KindMark";
import PlanRaceLine from "./PlanRaceLine";
import { weekTotalWords } from "./PlanWeek";
import { titleOf, type WholePlan } from "./whole-plan";
import { dayName, weekDates } from "./WeekNav";
import { WhenLine } from "./When";
import { LOG_LOOK } from "./WorkoutCard";
import WorkoutSteps, { WorkoutBand } from "./WorkoutSteps";

type Presses = { changeHref?: (workoutId: string) => string; addHref?: (day: number) => string };

/**
 * A plan as a tree (§1190): its weeks, in each its workouts, in each what the coach wrote and its steps. The asked week stands open, the rest
 * say what they come to on their own line. Whoever writes the plan has a pen beside each workout (`changeHref`) and a place for one more at the
 * end of each week (`addHref`).
 */
export default function PlanTree({ week: asked, changeHref, addHref, ...plan }: WholePlan & Presses & { week: number }) {
  const { startsOn, weeks, workouts, logs, race, today, locale, t } = plan;
  return (
    <Box data-testid="plan-tree">
      {Array.from({ length: weeks }, (_, week) => {
        const ofWeek = workouts.filter(({ day }) => day !== null && Math.floor(day / 7) === week);
        const count = ofWeek.filter(({ kind }) => kind !== "rest").length;
        const total = weekTotalWords(ofWeek, logs, locale, t);
        // The race its coach chose, in its week, unless they put a race workout there (§1199).
        const raced = ofWeek.some(({ kind }) => kind === "race");
        const chosen = !raced && race && !race.cancelled && Math.floor(daysBetween(startsOn, race.raceOn) / 7) === week ? race : undefined;
        const free = Array.from({ length: 7 }, (_, index) => week * 7 + index).find((day) => !ofWeek.some((workout) => workout.day === day)) ?? week * 7;
        return (
          <Box component="details" key={week} open={week === asked} sx={{ ...DISCLOSURE_SX, "&:not(:first-of-type)": { borderTop: 1, borderColor: "divider" } }} data-testid="plan-tree-week">
            <Box component="summary">
              <CalendarViewWeekIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
              <Box sx={{ minWidth: 0 }}>
                <Typography component="h3" sx={{ display: "flex", alignItems: "center", gap: 0.75, fontWeight: 700 }}>
                  {t("whole.week", { week: week + 1 })}
                  {(raced || chosen) && (
                    <Box component="span" sx={{ display: "flex", color: "secondary.main" }}>
                      <KindGlyph kind="race" size={18} />
                    </Box>
                  )}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {[weekDates(startsOn, week, locale), ...(count > 0 ? [t("record.workouts", { count })] : []), ...(total ? [total] : [])].join(" · ")}
                </Typography>
              </Box>
            </Box>
            <Box component="ul" role="list" sx={{ listStyle: "none", m: 0, mb: 1.5, ml: 0.5, p: 0, pl: { xs: 1, sm: 2.5 }, borderLeft: 2, borderColor: "divider", maxWidth: 860 }}>
              {ofWeek.length === 0 && !chosen && (
                <Typography component="li" variant="body2" color="text.secondary" sx={{ py: 1 }}>
                  {t("weekEmpty")}
                </Typography>
              )}
              {ofWeek.map((workout) => (
                <Leaf key={workout.id} workout={workout} changeHref={changeHref} {...plan} />
              ))}
              {chosen && (
                <Box component="li" sx={{ py: 1 }}>
                  <PlanRaceLine race={chosen} today={today} locale={locale} t={t} />
                </Box>
              )}
              {addHref && (
                <Box component="li" sx={{ display: "flex", alignItems: "center", color: "primary.main" }}>
                  <RoundLink href={addHref(free)} label={`${t("mine.add")}: ${t("whole.week", { week: week + 1 })}`}>
                    <AddIcon aria-hidden="true" />
                  </RoundLink>
                </Box>
              )}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

/** One workout of the tree: its line, and under it, once opened, the coach's words and the steps; with neither there is nothing to open. */
function Leaf({ workout, changeHref, startsOn, logs, locale, t }: Pick<Presses, "changeHref"> & WholePlan & { workout: TrainingWorkout }) {
  const steps = readWorkoutSteps(workout.steps);
  const note = locale === "en" ? workout.noteEn : workout.noteRo;
  const title = titleOf(workout, locale);
  const kind = t(`kind.${workout.kind}`);
  const total = workout.kind === "rest" ? null : totalWords(workout, workoutTotals(steps), locale, t);
  const outcome = logs.get(workout.id)?.outcome;
  const line = (
    <Box sx={{ minWidth: 0 }}>
      <Typography component="h4" sx={{ fontSize: "0.9375rem", fontWeight: 600, lineHeight: 1.3, overflowWrap: "anywhere" }}>
        {title}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {[dayName(addDays(startsOn, workout.day ?? 0), locale), ...(kind === title ? [] : [kind]), ...(total ? [total] : [])].join(" · ")}
      </Typography>
      {outcome && <GlyphChip {...LOG_LOOK[outcome]} label={t(`log.${outcome}`)} />}
    </Box>
  );
  return (
    <Box component="li" sx={{ display: "flex", alignItems: "flex-start", "&:not(:first-of-type)": { borderTop: 1, borderColor: "divider" } }} data-testid="plan-tree-workout">
      {steps.length > 0 || note ? (
        <Box component="details" sx={{ ...DISCLOSURE_SX, flexGrow: 1, minWidth: 0 }}>
          <Box component="summary">
            <KindMark kind={workout.kind} size={32} />
            {line}
          </Box>
          <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.25, pb: 1.5, pl: { sm: 7 } }}>
            <WorkoutBand steps={steps} label={t("steps.band")} />
            {note && (
              <Typography variant="body2" sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
                {note}
              </Typography>
            )}
            <WorkoutSteps steps={steps} locale={locale} t={t} />
            <WhenLine of={workout} locale={locale} t={t} />
          </Box>
        </Box>
      ) : (
        // As far in as the lines that open, whose arrow stands before their mark.
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexGrow: 1, minWidth: 0, minHeight: 44, py: 1.25, pl: "calc(0.5em + 8px)" }}>
          <KindMark kind={workout.kind} size={32} />
          {line}
        </Box>
      )}
      {changeHref && (
        <Box sx={{ pt: 1 }}>
          <RoundLink href={changeHref(workout.id)} label={`${t("change")}: ${title}`}>
            <EditIcon aria-hidden="true" fontSize="small" />
          </RoundLink>
        </Box>
      )}
    </Box>
  );
}
