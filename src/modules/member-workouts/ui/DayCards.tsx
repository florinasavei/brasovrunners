import AutorenewIcon from "@mui/icons-material/Autorenew";
import Box from "@mui/material/Box";
import { Suspense } from "react";
import { logWatchRunAction } from "@/app/[locale]/members-area/training/own/actions";
import type { Locale } from "@/i18n/routing";
import type { Press } from "@/modules/member-connections/ui/LinkCard";
import { wordsThere } from "@/modules/strava/described";
import StravaOnDay, { type StravaDays } from "@/modules/strava/ui/StravaOnDay";
import ViewOnStrava from "@/modules/strava/ui/ViewOnStrava";
import WriteOnStrava from "@/modules/strava/ui/WriteOnStrava";
import { daysBetween } from "@/modules/training/domain/week";
import { coachOf } from "@/modules/training/repository";
import FactLine from "@/modules/training/ui/FactLine";
import LogForm from "@/modules/training/ui/LogForm";
import { PlanWorkout, RaceOnDay } from "@/modules/training/ui/OnTheDay";
import PutByMark from "@/modules/training/ui/PutBy";
import SendButton from "@/modules/training/ui/SendButton";
import type { TrainingWords } from "@/modules/training/workout-words";
import { WATCH_DAYS, WATCH_KINDS } from "@/modules/watch/domain/differences";
import SendToWatch, { type Sending } from "@/modules/watch/ui/SendToWatch";
import WatchRunOnDay, { SeeActivity } from "@/modules/watch/ui/WatchRunOnDay";
import { readWorkoutSteps } from "@/modules/training/domain/workout-schema";
import { type DayEntry, putBy } from "../entries";
import { sendingOf } from "../sent-workout";
import { toldThere } from "../told-there";
import { type TrainingView, viewQuery } from "../views";
import OwnWorkoutCard from "./OwnWorkoutCard";
import OwnWorkoutEditing from "./OwnWorkoutEditing";

/** What every day's cards are drawn with, whichever view they stand in. */
export type CardsWith = {
  today: string;
  /** Whose page it is: a coach who runs their own plan is told «tu». */
  reader: string;
  view: TrainingView;
  removeRun: Press;
  /** The workout of their own whose boxes are open in its place (§1181). */
  editing: string | null;
  /** A day looked at has its workouts' steps unfolded on their cards; seven days under each other have them folded (§1190). */
  stepsOpen: boolean;
  /** Whether the notice in force describes their own workouts, and a workout's link to Strava (§1176). */
  described: boolean;
  linkDescribed: boolean;
  /** Null while no watch takes workouts. */
  sending: Sending | null;
  /** Their watch's runs come here by themselves. */
  runsCome: boolean;
  /** Null while no Strava account is linked. */
  strava: StravaDays | null;
  locale: Locale;
  t: TrainingWords;
};

/**
 * All that one day holds (§1177), the same in the month, the week and the day (§1178): each card with what their watch and Strava say of
 * it, and the one being changed with its boxes in its place (§1181).
 */
export default function DayCards({ day, entries, today, reader, view, removeRun, editing, stepsOpen, described, linkDescribed, sending, runsCome, strava, locale, t }: { day: string; entries: readonly DayEntry[] } & CardsWith) {
  const back = { mine: day, ...viewQuery(view) };
  const tooFar = daysBetween(today, day) >= WATCH_DAYS;
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.5 }}>
      {entries.map((entry) => {
        const { id, from, run } = entry;
        const led = WATCH_KINDS.some((kind) => kind === entry.kind);
        // A plan's own race is none of these: only one written in «Curse» goes to the watch, so only that one has a tick.
        const onWatch = sending && entry.state === "ahead" && (from.by === "race" || led) && <SendToWatch source={`${from.by}:${id}`} title={entry.title} far={tooFar} sending={sending} back={back} locale={locale} t={t} />;
        if (from.by === "race") {
          return (
            <RaceOnDay key={id} race={from.race} locale={locale} t={t}>
              {onWatch}
            </RaceOnDay>
          );
        }
        const typed = from.by === "own" ? from.workout.stravaLink : null;
        const written = from.by === "own" ? from.workout.metres : from.by === "plan" ? from.log?.metres : null;
        // Strava knows nothing of a day to come, nor of a workout they say they skipped.
        const onStrava = strava !== null && day <= today && entry.state !== "skipped" ? strava : null;
        // The ways to the run itself, side by side: the watch's at once, Strava's when it answers.
        const links = (
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2.5, "&:not(:has(a))": { display: "none" } }}>
            {run && <SeeActivity run={run} of={entry.title} t={t} />}
            {typed ? (
              <ViewOnStrava href={typed} of={entry.title} />
            ) : (
              onStrava && (
                <Suspense fallback={null}>
                  <StravaOnDay strava={onStrava} id={id} of={entry.title} told={run !== null || Boolean(written)} locale={locale} />
                </Suspense>
              )
            )}
          </Box>
        );
        if (from.by === "watch") {
          const comment = described && <LogForm workoutId={id} action={logWatchRunAction} hidden={back} start={{ outcome: null, metres: null, effort: null, note: null }} noteLabel={t("log.commentOwn")} noteHelp={t("mine.noteHelp")} measured over locale={locale} t={t} />;
          return <WatchRunOnDay key={id} run={from.run} takeOut={removeRun} back={back} links={links} comment={comment} locale={locale} t={t} />;
        }
        if (from.by === "own" && id === editing) return <OwnWorkoutEditing key={id} workout={from.workout} title={entry.title} today={today} view={view} described={described} linkDescribed={linkDescribed} locale={locale} t={t} />;
        const { plannedMetres, plannedSeconds, steps } = from.workout;
        const surface = from.by === "own" ? from.workout.surface : null;
        const leaving = entry.kind === "rest" ? null : sendingOf({ day, kind: entry.kind, surface, title: entry.title, plannedMetres, plannedSeconds, steps: readWorkoutSteps(steps) }, locale, t);
        const tell = onStrava?.writing ? toldThere(entry) : null;
        const send = (
          <>
            {onStrava && tell && (
              <Suspense fallback={null}>
                <WriteOnStrava strava={onStrava} id={id} typed={typed} words={wordsThere(tell, locale, t)} back={back} locale={locale} t={t} />
              </Suspense>
            )}
            {leaving && <SendButton sending={leaving} label={t("send.action")} tip={t("send.tip")} named={`${t("send.action")}: ${entry.title}`} copiedLabel={t("send.copied")} linkLabel={t("send.link")} />}
          </>
        );
        const ahead = day > today;
        const told = (
          <>
            {links}
            {onWatch}
            {/* Once, and not on each of a week's cards. */}
            {runsCome && view !== "week" && entry.state === "ahead" && led && (
              <FactLine glyph={AutorenewIcon} quiet testId="fills-itself">
                {t("watch.fills")}
              </FactLine>
            )}
          </>
        );
        // Linked to Strava, it finds the run by itself: the box for a link stays only where one was typed.
        const askLink = linkDescribed && (strava === null || typed !== null);
        if (from.by === "own") return <OwnWorkoutCard key={id} workout={from.workout} run={run} ahead={ahead} takeOut={removeRun} back={back} put={<PutByMark by="own">{t("by.own")}</PutByMark>} told={told} send={send} stepsOpen={stepsOpen} linkDescribed={askLink} locale={locale} t={t} />;
        const coach = coachOf(from.plan);
        return (
          <PlanWorkout
            key={id}
            workout={from.workout}
            log={from.log}
            run={run && { ...run, takeOut: removeRun }}
            ahead={ahead}
            member={{ planId: from.plan.id, coach }}
            plan={locale === "en" ? from.plan.titleEn : from.plan.titleRo}
            put={<PutByMark by={putBy(entry)}>{coach === null ? t("by.plan") : coach.id === reader ? t("by.coachYou") : t("by.coachNamed", { coach: coach.name })}</PutByMark>}
            back={back}
            told={told}
            send={send}
            stepsOpen={stepsOpen}
            locale={locale}
            t={t}
          />
        );
      })}
    </Box>
  );
}
