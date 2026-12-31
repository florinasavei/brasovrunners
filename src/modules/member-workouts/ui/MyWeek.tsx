import AddIcon from "@mui/icons-material/Add";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { MemberWorkout } from "@/db/schema/member-workouts";
import type { TrainingLog, TrainingWorkout } from "@/db/schema/training";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { Press } from "@/modules/member-connections/ui/LinkCard";
import { addDays, daysBetween, isDay, mondayOf } from "@/modules/training/domain/week";
import { coachOf, type PlanCard } from "@/modules/training/repository";
import { type DayRace, PlanWorkout, RaceOnDay } from "@/modules/training/ui/OnTheDay";
import { plannedMetres } from "@/modules/training/ui/PlanWeek";
import { dayName, weekDates, WeekSteps } from "@/modules/training/ui/WeekNav";
import { doneOfPlanned, type TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import WatchRunOnDay from "@/modules/watch/ui/WatchRunOnDay";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { measuredOver } from "../domain/record";
import OwnWorkoutCard from "./OwnWorkoutCard";

/** A plan somebody is in, with its workouts and what they wrote at them. */
export type OwnPlan = { plan: PlanCard; workouts: readonly TrainingWorkout[]; logs: ReadonlyMap<string, TrainingLog> };

/**
 * «Săptămâna mea» (§1171): the seven days, each with what its reader has on it — their races, their plans' workouts, the ones they put in
 * themselves and the runs their watch sent (§1175) — and a way to put another on any of them. `mayAdd` is off while the notice in force
 * does not describe their own.
 */
export default function MyWeek({
  monday,
  today,
  own,
  plans,
  races,
  watch,
  removeRun,
  mayAdd,
  linkDescribed = false,
  locale,
  t,
}: {
  monday: string;
  today: string;
  own: readonly MemberWorkout[];
  plans: readonly OwnPlan[];
  races: readonly DayRace[];
  watch: readonly WatchRunRow[];
  removeRun: Press;
  mayAdd: boolean;
  /** Whether the notice in force describes a workout's link to Strava (§1176). */
  linkDescribed?: boolean;
  locale: Locale;
  t: TrainingWords;
}) {
  const weekHref = (on: string) => getPathname({ locale, href: { pathname: "/members-area/training", query: { week: on } } });
  const addHref = (day: string) => ({ pathname: "/members-area/training/own", query: { day } }) as const;
  const isNow = monday === mondayOf(today);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const inPlans = plans.flatMap(({ plan, workouts, logs }) =>
    workouts.filter((workout) => workout.day !== null && days.includes(addDays(plan.startsOn, workout.day))).map((workout) => ({ plan, workout, day: addDays(plan.startsOn, workout.day as number), log: logs.get(workout.id) })),
  );
  const unplanned = own.filter((workout) => workout.outcome !== null && workout.plannedMetres === null);
  const toRun = [...own.filter((workout) => !unplanned.includes(workout)).map((workout) => ({ day: workout.day, metres: plannedMetres(workout) })), ...inPlans.map(({ day, workout }) => ({ day, metres: plannedMetres(workout) }))];
  const planned = sum(toRun);
  const written = [...own, ...inPlans.map(({ day, log }) => ({ day, metres: log?.metres }))].map(({ day, metres }) => ({ day, metres: metres ?? 0 }));
  const over = [...measuredOver(written, watch.filter(({ day }) => days.includes(day)).map(({ day, metres }) => ({ day, metres: metres ?? 0 })))].map(([day, metres]) => ({ day, metres }));
  const total = doneOfPlanned(
    sum(written) + sum(over),
    // Beside a plan, a run nobody planned counts as what it came to: the week's whole is never less than its parts. With none, there is no plan to name.
    planned === 0 ? 0 : planned + unplanned.reduce((all, { metres }) => all + (metres ?? 0), 0) + sum(over.filter(({ day }) => !toRun.some((one) => one.day === day && one.metres > 0))),
    locale,
    t,
  );
  return (
    <Box component="section" aria-labelledby="my-week" data-testid="my-week">
      <Typography id="my-week" variant="h2" sx={{ fontSize: "1.25rem" }}>
        {t("mine.title")}
      </Typography>
      <Box sx={{ ml: -1.5 }}>
        <WeekSteps label={t("mine.title")} before={weekHref(addDays(monday, -7))} after={weekHref(addDays(monday, 7))} t={t}>
          <Typography variant="h3" sx={{ fontSize: "1rem", fontWeight: 700 }} data-testid="my-week-dates">
            {weekDates(monday, 0, locale)}
          </Typography>
          {isNow ? (
            <Typography variant="body2" color="text.secondary">
              {t("mine.now")}
            </Typography>
          ) : (
            <MuiLink href={getPathname({ locale, href: "/members-area/training" })} variant="body2">
              {t("mine.now")}
            </MuiLink>
          )}
        </WeekSteps>
      </Box>
      {total && (
        <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }} data-testid="my-week-total">
          {total}
        </Typography>
      )}
      {mayAdd && (
        <Box sx={{ mt: 1, mb: 1.5 }}>
          <ButtonLink href={addHref(isNow ? today : monday)} variant="contained" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
            <AddIcon aria-hidden="true" sx={glyphSx("medium")} />
            {t("mine.add")}
          </ButtonLink>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t("mine.onlyYou")}
          </Typography>
        </Box>
      )}
      <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0 }}>
        {days.map((day) => {
          const name = day === today ? t("today", { day: dayName(day, locale, "inline") }) : dayName(day, locale);
          const ofRaces = races.filter((race) => race.raceOn === day);
          const ofPlans = inPlans.filter((one) => one.day === day);
          const ofOwn = own.filter((workout) => workout.day === day);
          const ofWatch = watch.filter((run) => run.day === day);
          const empty = ofRaces.length + ofPlans.length + ofOwn.length + ofWatch.length === 0;
          return (
            <Box component="li" key={day} id={`day-${day}`} sx={{ borderTop: 1, borderColor: "divider", scrollMarginTop: 16, pb: empty ? 0 : 1.5 }} data-testid="my-week-day">
              <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 44 }}>
                <Typography variant="body2" sx={{ fontWeight: day === today || !empty ? 700 : 400, color: day === today ? "primary.main" : empty ? "text.secondary" : "text.primary" }}>
                  {name}
                </Typography>
                {mayAdd && (
                  <MuiLink href={getPathname({ locale, href: addHref(day) })} aria-label={t("addOn", { day: dayName(day, locale, "inline") })} sx={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 44, minHeight: 44, mr: -1 }}>
                    <AddIcon fontSize="small" />
                  </MuiLink>
                )}
              </Box>
              {!empty && (
                <Box sx={{ display: "grid", gap: 1 }}>
                  {ofRaces.map((race) => (
                    <RaceOnDay key={race.id} race={race} locale={locale} t={t} />
                  ))}
                  {ofPlans.map(({ plan, workout, log }) => (
                    <PlanWorkout key={workout.id} workout={workout} log={log} member={{ planId: plan.id, coach: coachOf(plan) }} plan={locale === "en" ? plan.titleEn : plan.titleRo} mine={monday} locale={locale} t={t} />
                  ))}
                  {ofOwn.map((workout) => (
                    <OwnWorkoutCard key={workout.id} workout={workout} monday={monday} linkDescribed={linkDescribed} locale={locale} t={t} />
                  ))}
                  {ofWatch.map((run) => (
                    <WatchRunOnDay key={run.id} run={run} takeOut={removeRun} locale={locale} t={t} />
                  ))}
                </Box>
              )}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

const sum = (runs: readonly { metres: number }[]): number => runs.reduce((all, { metres }) => all + metres, 0);

/** The Monday asked for in the address, whatever day of its week it names; this week's when there is none. */
export function askedMonday(asked: string | string[] | undefined, today: string): string {
  return mondayOf(typeof asked === "string" && isDay(asked) && Math.abs(daysBetween(today, asked)) <= WEEKS_EITHER_SIDE * 7 ? asked : today);
}
/** How far the arrows lead: a crawler of links, or a typed address, ends somewhere. */
const WEEKS_EITHER_SIDE = 520;
