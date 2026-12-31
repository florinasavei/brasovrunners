import EditIcon from "@mui/icons-material/Edit";
import Typography from "@mui/material/Typography";
import { logOwnWorkoutAction } from "@/app/[locale]/members-area/training/own/actions";
import type { MemberWorkout } from "@/db/schema/member-workouts";
import type { Locale } from "@/i18n/routing";
import ViewOnStrava from "@/modules/strava/ui/ViewOnStrava";
import LogForm from "@/modules/training/ui/LogForm";
import WorkoutCard from "@/modules/training/ui/WorkoutCard";
import { ranWords, type TrainingWords } from "@/modules/training/workout-words";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";

/**
 * A workout its owner put in (§1171), drawn as a plan's. Still ahead, it asks «Cum a fost?» on the spot, the planned kilometres
 * already in the box; «Schimbă» opens all of it.
 */
export default function OwnWorkoutCard({ workout, monday, linkDescribed = false, locale, t }: { workout: MemberWorkout; monday: string; linkDescribed?: boolean; locale: Locale; t: TrainingWords }) {
  const title = workout.title ?? t(`kind.${workout.kind}`);
  const ran = ranWords(workout, locale, t);
  return (
    <WorkoutCard workout={{ ...workout, titleRo: title, titleEn: title, noteRo: null, noteEn: null }} locale={locale} t={t} outcome={workout.outcome ?? undefined}>
      {ran && (
        <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid="training-ran">
          {ran}
        </Typography>
      )}
      {workout.stravaLink && <ViewOnStrava href={workout.stravaLink} />}
      {workout.note && (
        <Typography variant="body2" sx={{ overflowWrap: "anywhere", whiteSpace: "pre-line" }}>
          {workout.note}
        </Typography>
      )}
      {workout.outcome === null && workout.kind !== "rest" && (
        <LogForm
          workoutId={workout.id}
          action={logOwnWorkoutAction}
          hidden={{ mine: monday }}
          start={{ outcome: null, metres: workout.plannedMetres, seconds: null, effort: null, note: workout.note, ...(linkDescribed ? { stravaLink: workout.stravaLink } : {}) }}
          noteLabel={t("log.noteOwn")}
          noteHelp={t("mine.noteHelp")}
          locale={locale}
          t={t}
        />
      )}
      <div>
        <ButtonLink href={{ pathname: "/members-area/training/own", query: { id: workout.id } }} variant="text" size="small" aria-label={`${t("change")}: ${title}`} sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, ml: -1 }}>
          <EditIcon aria-hidden="true" sx={glyphSx("small")} />
          {t("change")}
        </ButtonLink>
      </div>
    </WorkoutCard>
  );
}
