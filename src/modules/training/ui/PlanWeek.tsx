import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import type { TrainingLog, TrainingWorkout } from "@/db/schema/training";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { addDays } from "../domain/week";
import { workoutTotals } from "../domain/workout";
import { readWorkoutSteps } from "../domain/workout-schema";
import { distanceWords, type TrainingWords } from "../workout-words";
import LogForm from "./LogForm";
import { dayName } from "./WeekNav";
import WorkoutCard from "./WorkoutCard";

export function plannedMetres(workout: TrainingWorkout): number {
  return workout.plannedMetres ?? Math.round(workoutTotals(readWorkoutSteps(workout.steps)).metres);
}

/** «Făcut 11,2 km din 31 km planificați», or the plan alone before anything is written. */
export function weekTotalWords(workouts: readonly TrainingWorkout[], logs: ReadonlyMap<string, TrainingLog>, locale: string, t: TrainingWords): string | null {
  // To the half kilometre: the plan's figure is reckoned, and a sum to the metre would pretend otherwise.
  const planned = Math.round(workouts.reduce((sum, workout) => sum + plannedMetres(workout), 0) / 500) * 500;
  const done = workouts.reduce((sum, workout) => sum + (logs.get(workout.id)?.metres ?? 0), 0);
  if (planned === 0 && done === 0) return null;
  return done > 0 && planned > 0 ? t("total.both", { done: distanceWords(done, locale), planned: distanceWords(planned, locale) }) : done > 0 ? t("total.done", { done: distanceWords(done, locale) }) : t("total.planned", { planned: distanceWords(planned, locale) });
}

/** A race the member wrote in «Curse», on its day of the plan: theirs, read by nobody else here. */
export type PlanRace = { id: string; name: string; raceOn: string; metres: number | null };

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
  races?: readonly PlanRace[];
  /** Set for somebody in the plan: they may write; anyone else reads. `coach` is who reads them, null while the plan has nobody. */
  member: { planId: string; coach: { id: string; name: string } | null } | null;
  today: string;
  locale: Locale;
  t: TrainingWords;
}): ReactNode {
  const ofWeek = workouts.filter((workout) => workout.day !== null && Math.floor(workout.day / 7) === week);
  const raceDays = new Map<number, PlanRace[]>();
  for (let day = week * 7; day < week * 7 + 7; day += 1) {
    const onDay = races.filter((race) => race.raceOn === addDays(startsOn, day));
    if (onDay.length > 0) raceDays.set(day, onDay);
  }
  if (ofWeek.length === 0 && raceDays.size === 0) {
    return (
      <Typography variant="body2" color="text.secondary" data-testid="training-week-empty">
        {t("weekEmpty")}
      </Typography>
    );
  }
  const days = [...new Set([...ofWeek.map((workout) => workout.day as number), ...raceDays.keys()])].sort((a, b) => a - b);
  const coach = member?.coach ?? null;
  return (
    <Box sx={{ display: "grid", gap: 2 }}>
      {member && !coach && (
        <Typography variant="body2" data-testid="training-no-coach">
          {t("noCoachNow")}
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
                <Card key={race.id} variant="outlined" sx={{ px: { xs: 1.5, sm: 2 }, py: 0.5, borderColor: "primary.main", display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1 }} data-testid="training-race">
                  <EmojiEventsIcon aria-hidden="true" color="primary" sx={{ fontSize: 20 }} />
                  <Typography variant="body2">{t("yourRace")}</Typography>
                  <MuiLink href={getPathname({ locale, href: "/members-area/races" })} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontWeight: 700, overflowWrap: "anywhere" }}>
                    {[race.name, ...(race.metres ? [distanceWords(race.metres, locale)] : [])].join(" · ")}
                  </MuiLink>
                </Card>
              ))}
              {ofWeek
                .filter((workout) => workout.day === day)
                .map((workout) => {
                  const log = logs.get(workout.id);
                  return (
                    <WorkoutCard key={workout.id} workout={workout} locale={locale} t={t} outcome={log?.outcome}>
                      {log?.note && (
                        <Typography variant="body2" sx={{ overflowWrap: "anywhere", whiteSpace: "pre-line" }}>
                          <b>{t("log.you")}</b> {log.note}
                        </Typography>
                      )}
                      {log?.reply && (
                        <Typography variant="body2" sx={{ overflowWrap: "anywhere", whiteSpace: "pre-line" }} data-testid="training-reply">
                          {/* Signed by whoever wrote it: an answer from before the plan changed hands never gets the new coach's name. */}
                          <b>{coach && coach.id === log.repliedByStaffUserId ? coach.name : t("coach")}:</b> {log.reply}
                        </Typography>
                      )}
                      {member && workout.kind !== "rest" && <LogForm workoutId={workout.id} planId={member.planId} week={week} log={log} locale={locale} coachName={coach?.name ?? null} t={t} />}
                    </WorkoutCard>
                  );
                })}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}
