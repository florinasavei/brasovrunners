import EditIcon from "@mui/icons-material/Edit";
import Typography from "@mui/material/Typography";
import { logOwnWorkoutAction } from "@/app/[locale]/members-area/training/own/actions";
import type { MemberWorkout } from "@/db/schema/member-workouts";
import type { Locale } from "@/i18n/routing";
import type { ReactNode } from "react";
import type { Press } from "@/modules/member-connections/ui/LinkCard";
import LogForm from "@/modules/training/ui/LogForm";
import WorkoutCard from "@/modules/training/ui/WorkoutCard";
import { ranWords, type TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import { RunLine, TakeOutRun } from "@/modules/watch/ui/WatchRunOnDay";
import { askedView, editHref } from "../views";
import RoundLink from "./RoundLink";

/**
 * A workout its owner put in (§1171), drawn as a plan's. Its day come, it asks «Cum a fost?» on the spot, the planned kilometres already in
 * the box, and the answer can be changed there, a comment with it (§1189); one their watch did (`run`, §1177) says so by itself, and one still
 * `ahead` is asked nothing. The pen in its corner opens all of it in its place (§1181). `back` is what a press needs to come back to this
 * day, `told` what Strava and the watch's calendar say of it (§1178), `send` the press that sends it to somebody, `stepsApart` that the page
 * says its steps elsewhere.
 */
export default function OwnWorkoutCard({ workout, run, ahead, takeOut, back, told, send, stepsApart, linkDescribed = false, locale, t }: { workout: MemberWorkout; run: WatchRunRow | null; ahead: boolean; takeOut: Press; back: Readonly<Record<string, string>>; told?: ReactNode; send?: ReactNode; stepsApart?: boolean; linkDescribed?: boolean; locale: Locale; t: TrainingWords }) {
  const title = workout.title ?? t(`kind.${workout.kind}`);
  const ran = ranWords(workout, locale, t);
  const said = workout.outcome !== null;
  return (
    <WorkoutCard
      workout={{ ...workout, titleRo: title, titleEn: title, noteRo: null, noteEn: null }}
      locale={locale}
      t={t}
      outcome={workout.outcome ?? (run ? "done" : undefined)}
      stepsApart={stepsApart}
      corner={
        <RoundLink href={editHref(workout, locale, askedView(back.view))} label={`${t("change")}: ${title}`}>
          <EditIcon fontSize="small" aria-hidden="true" />
        </RoundLink>
      }
      actions={
        <>
          {workout.kind !== "rest" && (!ahead || said || run) && (
            <LogForm
              workoutId={workout.id}
              action={logOwnWorkoutAction}
              hidden={back}
              start={{ outcome: workout.outcome, metres: said || run ? workout.metres : workout.plannedMetres, seconds: workout.seconds, effort: workout.effort, note: workout.note, ...(linkDescribed ? { stravaLink: workout.stravaLink } : {}) }}
              noteLabel={t("log.commentOwn")}
              noteHelp={t("mine.noteHelp")}
              measured={run !== null}
              locale={locale}
              t={t}
            />
          )}
          {send}
          {run && <TakeOutRun runId={run.id} takeOut={takeOut} back={back} locale={locale} t={t} />}
        </>
      }
    >
      {run && <RunLine run={run} on={workout.day} locale={locale} t={t} />}
      {ran && (
        <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid="training-ran">
          {ran}
        </Typography>
      )}
      {told}
      {workout.note && (
        <Typography variant="body2" sx={{ overflowWrap: "anywhere", whiteSpace: "pre-line" }}>
          {workout.note}
        </Typography>
      )}
    </WorkoutCard>
  );
}
