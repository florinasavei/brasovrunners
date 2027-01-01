import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import EditIcon from "@mui/icons-material/Edit";
import NotesIcon from "@mui/icons-material/Notes";
import { logOwnWorkoutAction } from "@/app/[locale]/members-area/training/own/actions";
import type { MemberWorkout } from "@/db/schema/member-workouts";
import type { Locale } from "@/i18n/routing";
import type { ReactNode } from "react";
import type { Press } from "@/modules/member-connections/ui/LinkCard";
import FactLine, { EffortLine } from "@/modules/training/ui/FactLine";
import LogForm from "@/modules/training/ui/LogForm";
import WorkoutCard from "@/modules/training/ui/WorkoutCard";
import { ranWords, type TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import { RunLine, TakeOutRun } from "@/modules/watch/ui/WatchRunOnDay";
import RoundLink from "@/shared/ui/RoundLink";
import { askedView, editHref } from "../views";

/**
 * A workout its owner put in (§1171), drawn as a plan's. Its day come, it asks «Cum a fost?» on the spot, the planned kilometres already in
 * the box, and the answer can be changed there, a comment with it (§1189); one their watch did (`run`, §1177) says so by itself, and one still
 * `ahead` is asked nothing. The pen in its corner opens all of it in its place (§1181). `back` is what a press needs to come back to this
 * day, `told` what Strava and the watch's calendar say of it (§1178), `send` the press that sends it to somebody, `put` that they put it
 * there and `stepsOpen` that its steps stand unfolded (§1190).
 */
export default function OwnWorkoutCard({ workout, run, ahead, takeOut, back, put, told, send, stepsOpen, linkDescribed = false, locale, t }: { workout: MemberWorkout; run: WatchRunRow | null; ahead: boolean; takeOut: Press; back: Readonly<Record<string, string>>; put?: ReactNode; told?: ReactNode; send?: ReactNode; stepsOpen?: boolean; linkDescribed?: boolean; locale: Locale; t: TrainingWords }) {
  const title = workout.title ?? t(`kind.${workout.kind}`);
  const ran = ranWords(workout, locale);
  const said = workout.outcome !== null;
  return (
    <WorkoutCard
      workout={{ ...workout, titleRo: title, titleEn: title, noteRo: null, noteEn: null }}
      locale={locale}
      t={t}
      outcome={workout.outcome ?? (run ? "done" : undefined)}
      stepsOpen={stepsOpen}
      put={put}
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
      {run && <RunLine run={run} on={workout.day} locale={locale} />}
      {ran && (
        <FactLine glyph={DirectionsRunIcon} strong testId="training-ran">
          {ran}
        </FactLine>
      )}
      <EffortLine effort={workout.effort} t={t} />
      {told}
      {workout.note && <FactLine glyph={NotesIcon}>{workout.note}</FactLine>}
    </WorkoutCard>
  );
}
