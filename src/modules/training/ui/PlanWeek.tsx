import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import type { TrainingLog, TrainingWorkout } from "@/db/schema/training";
import type { Locale } from "@/i18n/routing";
import { addDays } from "../domain/week";
import { workoutTotals } from "../domain/workout";
import { readWorkoutSteps } from "../domain/workout-schema";
import { distanceWords, type TrainingWords } from "../workout-words";
import { type DayRace, type PlanMember, PlanWorkout, RaceOnDay } from "./OnTheDay";
import { dayName } from "./WeekNav";

export function plannedMetres(workout: Pick<TrainingWorkout, "plannedMetres" | "steps">): number {
  return workout.plannedMetres ?? Math.round(workoutTotals(readWorkoutSteps(workout.steps)).metres);
}

/** «11,2 km din 31 km», the plan alone before anything is written, or both told apart once more was run than planned. */
export function doneOfPlanned(done: number, reckoned: number, locale: string, t: TrainingWords): string | null {
  // To the half kilometre: the plan's figure is reckoned, and a sum to the metre would pretend otherwise.
  const planned = Math.round(reckoned / 500) * 500;
  if (planned === 0 && done === 0) return null;
  if (done > 0 && planned >= done) return t("total.both", { done: distanceWords(done, locale), planned: distanceWords(planned, locale) });
  return [...(done > 0 ? [t("total.done", { done: distanceWords(done, locale) })] : []), ...(planned > 0 ? [t("total.planned", { planned: distanceWords(planned, locale) })] : [])].join(" · ");
}

export function weekTotalWords(workouts: readonly TrainingWorkout[], logs: ReadonlyMap<string, TrainingLog>, locale: string, t: TrainingWords): string | null {
  return doneOfPlanned(
    workouts.reduce((sum, workout) => sum + (logs.get(workout.id)?.metres ?? 0), 0),
    workouts.reduce((sum, workout) => sum + plannedMetres(workout), 0),
    locale,
    t,
  );
}

/** A week of a plan as its member reads it: the days that hold something, in order, each with its workouts. */
export default function PlanWeek({
  startsOn,
  week,
  workouts,
  logs,
  races = [],
  member,
  today,
  locale,
  t,
}: {
  startsOn: string;
  week: number;
  workouts: readonly TrainingWorkout[];
  logs: ReadonlyMap<string, TrainingLog>;
  races?: readonly DayRace[];
  /** Set for somebody in the plan: they may write; anyone else reads. `coach` is who reads them, null while the plan has nobody. */
  member: PlanMember | null;
  today: string;
  locale: Locale;
  t: TrainingWords;
}): ReactNode {
  const ofWeek = workouts.filter((workout) => workout.day !== null && Math.floor(workout.day / 7) === week);
  const raceDays = new Map<number, DayRace[]>();
  for (let day = week * 7; day < week * 7 + 7; day += 1) {
    const onDay = races.filter((race) => race.raceOn === addDays(startsOn, day));
    if (onDay.length > 0) raceDays.set(day, onDay);
  }
  const days = [...new Set([...ofWeek.map((workout) => workout.day as number), ...raceDays.keys()])].sort((a, b) => a - b);
  return (
    <Box sx={{ display: "grid", gap: 2 }}>
      {member && !member.coach && (
        <Typography variant="body2" data-testid="training-no-coach">
          {t("noCoachNow")}
        </Typography>
      )}
      {days.length === 0 && (
        <Typography variant="body2" color="text.secondary" data-testid="training-week-empty">
          {t("weekEmpty")}
        </Typography>
      )}
      {days.map((day) => {
        const date = addDays(startsOn, day);
        return (
          <Box key={day} component="section" id={`day-${day}`}>
            <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5, ...(date === today ? { color: "primary.main" } : {}) }}>
              {date === today ? t("today", { day: dayName(date, locale, "inline") }) : dayName(date, locale)}
            </Typography>
            <Box sx={{ display: "grid", gap: 1 }}>
              {raceDays.get(day)?.map((race) => (
                <RaceOnDay key={race.id} race={race} locale={locale} t={t} />
              ))}
              {ofWeek
                .filter((workout) => workout.day === day)
                .map((workout) => (
                  <PlanWorkout key={workout.id} workout={workout} log={logs.get(workout.id)} member={member} locale={locale} t={t} />
                ))}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}
