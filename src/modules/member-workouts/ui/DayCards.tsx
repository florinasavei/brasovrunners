import Box from "@mui/material/Box";
import { Suspense } from "react";
import type { Locale } from "@/i18n/routing";
import type { Press } from "@/modules/member-connections/ui/LinkCard";
import StravaOnDay, { type StravaDays } from "@/modules/strava/ui/StravaOnDay";
import { daysBetween } from "@/modules/training/domain/week";
import { coachOf } from "@/modules/training/repository";
import { PlanWorkout, RaceOnDay } from "@/modules/training/ui/OnTheDay";
import SendButton from "@/modules/training/ui/SendButton";
import type { TrainingWords } from "@/modules/training/workout-words";
import { WATCH_DAYS, WATCH_KINDS } from "@/modules/watch/domain/differences";
import SendToWatch, { type Sending } from "@/modules/watch/ui/SendToWatch";
import WatchRunOnDay from "@/modules/watch/ui/WatchRunOnDay";
import { readWorkoutSteps } from "@/modules/training/domain/workout-schema";
import type { DayEntry } from "../entries";
import { sendingOf } from "../sent-workout";
import { type TrainingView, viewQuery } from "../views";
import OwnWorkoutCard from "./OwnWorkoutCard";
import OwnWorkoutEditing from "./OwnWorkoutEditing";

/** What every day's cards are drawn with, whichever view they stand in. */
export type CardsWith = {
  today: string;
  view: TrainingView;
  removeRun: Press;
  /** The workout of their own whose boxes are open in its place (§1181). */
  editing: string | null;
  /** The month alone has the steps unfolded under the week, so its cards do not fold them (§1181). */
  stepsApart: boolean;
  /** Whether the notice in force describes their own workouts, and a workout's link to Strava (§1176). */
  described: boolean;
  linkDescribed: boolean;
  /** Null while no watch takes workouts. */
  sending: Sending | null;
  /** Null while no Strava account is linked. */
  strava: StravaDays | null;
  locale: Locale;
  t: TrainingWords;
};

/**
 * All that one day holds (§1177), the same in the month, the week and the day (§1178): each card with what their watch and Strava say of
 * it, and the one being changed with its boxes in its place (§1181).
 */
export default function DayCards({ day, entries, today, view, removeRun, editing, stepsApart, described, linkDescribed, sending, strava, locale, t }: { day: string; entries: readonly DayEntry[] } & CardsWith) {
  const back = { mine: day, ...viewQuery(view) };
  const tooFar = daysBetween(today, day) >= WATCH_DAYS;
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.5 }}>
      {entries.map((entry) => {
        const { id, from, run } = entry;
        // A plan's own race is none of these: only one written in «Curse» goes to the watch, so only that one has a tick.
        const onWatch = sending && from.by !== "watch" && (from.by === "race" || WATCH_KINDS.some((kind) => kind === entry.kind)) && (
          <SendToWatch source={`${from.by}:${id}`} title={entry.title} ahead={entry.state === "ahead"} far={tooFar} sending={sending} back={back} locale={locale} t={t} />
        );
        if (from.by === "race") {
          return (
            <RaceOnDay key={id} race={from.race} locale={locale} t={t}>
              {onWatch}
            </RaceOnDay>
          );
        }
        if (from.by === "watch") return <WatchRunOnDay key={id} run={from.run} takeOut={removeRun} back={back} locale={locale} t={t} />;
        if (from.by === "own" && id === editing) return <OwnWorkoutEditing key={id} workout={from.workout} title={entry.title} today={today} view={view} described={described} linkDescribed={linkDescribed} locale={locale} t={t} />;
        const { plannedMetres, plannedSeconds, steps } = from.workout;
        const leaving = entry.kind === "rest" ? null : sendingOf({ day, kind: entry.kind, title: entry.title, plannedMetres, plannedSeconds, steps: readWorkoutSteps(steps) }, locale, t);
        const send = leaving && <SendButton sending={leaving} label={t("send.action")} named={`${t("send.action")}: ${entry.title}`} copiedLabel={t("send.copied")} />;
        const linked = from.by === "own" && from.workout.stravaLink !== null;
        const written = from.by === "own" ? from.workout.metres : from.log?.metres;
        const told = (
          <>
            {strava && day <= today && !linked && entry.state !== "skipped" && (
              <Suspense fallback={null}>
                <StravaOnDay strava={strava} workoutId={id} told={run !== null || Boolean(written)} locale={locale} t={t} />
              </Suspense>
            )}
            {onWatch}
          </>
        );
        if (from.by === "own") return <OwnWorkoutCard key={id} workout={from.workout} run={run} takeOut={removeRun} back={back} told={told} send={send} stepsApart={stepsApart} linkDescribed={linkDescribed} locale={locale} t={t} />;
        return (
          <PlanWorkout
            key={id}
            workout={from.workout}
            log={from.log}
            run={run && { ...run, takeOut: removeRun }}
            member={{ planId: from.plan.id, coach: coachOf(from.plan) }}
            plan={locale === "en" ? from.plan.titleEn : from.plan.titleRo}
            back={back}
            told={told}
            send={send}
            stepsApart={stepsApart}
            locale={locale}
            t={t}
          />
        );
      })}
    </Box>
  );
}
