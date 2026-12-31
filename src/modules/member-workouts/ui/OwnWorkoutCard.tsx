import EditIcon from "@mui/icons-material/Edit";
import Typography from "@mui/material/Typography";
import { logOwnWorkoutAction } from "@/app/[locale]/members-area/training/own/actions";
import type { MemberWorkout } from "@/db/schema/member-workouts";
import type { Locale } from "@/i18n/routing";
import type { ReactNode } from "react";
import type { Press } from "@/modules/member-connections/ui/LinkCard";
import ViewOnStrava from "@/modules/strava/ui/ViewOnStrava";
import LogForm from "@/modules/training/ui/LogForm";
import WorkoutCard from "@/modules/training/ui/WorkoutCard";
import { ranWords, type TrainingWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import { RunLine, TakeOutRun } from "@/modules/watch/ui/WatchRunOnDay";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { askedView, viewQuery } from "../views";

/**
 * A workout its owner put in (§1171), drawn as a plan's. Still ahead, it asks «Cum a fost?» on the spot, the planned kilometres
 * already in the box; one their watch did (`run`, §1177) says so by itself, and the box stays empty. «Schimbă» opens all of it. `back`
 * is what a press needs to come back to this day, `told` what Strava and the watch's calendar say of it (§1178).
 */
export default function OwnWorkoutCard({ workout, run, takeOut, back, told, linkDescribed = false, locale, t }: { workout: MemberWorkout; run: WatchRunRow | null; takeOut: Press; back: Readonly<Record<string, string>>; told?: ReactNode; linkDescribed?: boolean; locale: Locale; t: TrainingWords }) {
  const title = workout.title ?? t(`kind.${workout.kind}`);
  const ran = ranWords(workout, locale, t);
  return (
    <WorkoutCard
      workout={{ ...workout, titleRo: title, titleEn: title, noteRo: null, noteEn: null }}
      locale={locale}
      t={t}
      outcome={workout.outcome ?? (run ? "done" : undefined)}
      actions={
        <>
          {workout.outcome === null && workout.kind !== "rest" && (
            <LogForm
              workoutId={workout.id}
              action={logOwnWorkoutAction}
              hidden={back}
              start={{ outcome: null, metres: run ? null : workout.plannedMetres, seconds: null, effort: null, note: workout.note, ...(linkDescribed ? { stravaLink: workout.stravaLink } : {}) }}
              noteLabel={t("log.noteOwn")}
              noteHelp={t("mine.noteHelp")}
              measured={run !== null}
              locale={locale}
              t={t}
            />
          )}
          <ButtonLink href={{ pathname: "/members-area/training/own", query: { id: workout.id, ...viewQuery(askedView(back.view)) } }} variant="text" size="small" aria-label={`${t("change")}: ${title}`} sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, px: 1.75, borderRadius: "22px" }}>
            <EditIcon aria-hidden="true" sx={glyphSx("small")} />
            {t("change")}
          </ButtonLink>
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
      {workout.stravaLink && <ViewOnStrava href={workout.stravaLink} />}
      {told}
      {workout.note && (
        <Typography variant="body2" sx={{ overflowWrap: "anywhere", whiteSpace: "pre-line" }}>
          {workout.note}
        </Typography>
      )}
    </WorkoutCard>
  );
}
