import CloseIcon from "@mui/icons-material/Close";
import DeleteIcon from "@mui/icons-material/Delete";
import FormatListNumberedIcon from "@mui/icons-material/FormatListNumbered";
import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { deleteOwnWorkoutAction, saveOwnWorkoutAction } from "@/app/[locale]/members-area/training/own/actions";
import type { MemberWorkout } from "@/db/schema/member-workouts";
import type { Locale } from "@/i18n/routing";
import { EVENT_SURFACES } from "@/modules/events/domain/event-type";
import { readWorkoutSteps } from "@/modules/training/domain/workout-schema";
import { isRunKind, LOG_NOTE_MAX, WORKOUT_KINDS, WORKOUT_TITLE_MAX, type WorkoutKind } from "@/modules/training/fields";
import { surfaceWord } from "@/modules/training/surface-word";
import DayField from "@/modules/training/ui/DayField";
import { kmAsTyped } from "@/modules/training/ui/LogForm";
import { stepsEditorLabels } from "@/modules/training/ui/steps-editor-labels";
import WorkoutStepsEditor from "@/modules/training/ui/WorkoutStepsEditor";
import type { TrainingWords } from "@/modules/training/workout-words";
import KeptForm from "@/shared/forms/KeptForm";
import RecallField from "@/shared/forms/recall";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { DISCLOSURE_SX, FOLD_GLYPH_SX, REFUSAL_UNFOLDED_SX } from "@/shared/ui/disclosure";
import RadioField from "@/shared/ui/RadioField";
import SubmitButton from "@/shared/ui/SubmitButton";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { OWN_STATES, type OwnState, STRAVA_LINK_MAX } from "../fields";
import type { SentWorkout } from "../sent-workout";
import { type TrainingView, viewQuery } from "../views";
import RunTimeBoxes from "./RunTimeBoxes";

const ROW_SX = { display: "flex", flexWrap: "wrap", gap: 2 } as const;
/** Only what is run is on a ground. */
const NO_RUN_SX = { [`&:has([name='kind'] :is(${WORKOUT_KINDS.filter((kind) => !isRunKind(kind)).map((kind) => `[value='${kind}']`).join(", ")}):checked) .when-a-run`]: { display: "none" } } as const;

type Props = {
  existing?: MemberWorkout;
  /** One somebody sent them, still nobody's here: the boxes start with it. */
  sent?: SentWorkout | null;
  /** What it is, said before the boxes open (§1195). */
  begun?: { kind: WorkoutKind; title: string | null } | null;
  day: string;
  today: string;
  view: TrainingView;
  /** Whether the notice in force describes the workouts, and the link to Strava on one. */
  described: boolean;
  linkDescribed: boolean;
  locale: Locale;
  t: TrainingWords;
};

/**
 * The boxes of a workout a member puts in for themselves (§1171): on a page of its own while it is new, in its place on its day once it
 * is there (§1181). The kilometres and the time are planned or run by what the first question answers. While the privacy notice in force
 * does not describe the workouts, one already kept can still be deleted, and nothing else (BR-REQ-053-01).
 */
export default async function OwnWorkoutForm({ existing, sent = null, begun = null, day, today, view, described, linkDescribed, locale, t }: Props) {
  const state: OwnState = existing ? (existing.outcome ?? "ahead") : sent || day > today ? "ahead" : "done";
  const planned = state === "ahead";
  // A new one is either done or to be done; the rest is said of one that is already here.
  const states = existing ? OWN_STATES : (["done", "ahead"] as const);
  const start = existing ?? sent;
  const metres = planned ? start?.plannedMetres : existing?.metres;
  const seconds = planned ? start?.plannedSeconds : existing?.seconds;
  const steps = readWorkoutSteps(start?.steps);
  const words = described
    ? await refusalMessages({ day: t("workout.day"), kind: t("workout.kind"), surface: t("mine.surface"), title: t("mine.name"), state: t("mine.state"), km: t("workout.plannedKm"), time: t("mine.time"), effort: t("log.effort"), note: t("log.noteOwn"), stravaLink: t("log.strava"), steps: t("mine.steps") })
    : null;
  // The four answers this save can be refused with, not the backoffice's whole list (`Admin.errors`, 27 kB).
  const errors = { VALIDATION_ERROR: t("outcome.wrong"), CONFLICT: t("outcome.tooMany"), NOT_FOUND: t("outcome.gone"), FORBIDDEN: t("outcome.gone") };
  return (
    <>
      {words && (
        <KeptForm key={existing?.id ?? "new"} action={saveOwnWorkoutAction} messages={{ errors, fields: words.fields, fieldsIntro: words.fieldsIntro, fieldError: words.fieldError, unsent: t("mine.unsent") }} data-testid="own-workout-form">
          <input type="hidden" name="uiLocale" value={locale} />
          <input type="hidden" name="workoutId" value={existing?.id ?? ""} />
          <input type="hidden" name="view" value={view} />
          {/* What is still ahead did not feel like anything yet: the box waits for a workout that was run. */}
          <Box
            sx={{
              display: "grid",
              gap: 2,
              mb: 2,
              maxWidth: 640,
              "&:has([name='state'][value='ahead']:checked) .when-run": { display: "none" },
              ...NO_RUN_SX,
            }}
          >
            <Box role="radiogroup" aria-label={t("mine.state")} sx={{ display: "flex", flexWrap: "wrap", columnGap: 2 }}>
              {states.map((one) => (
                <RadioField key={one} name="state" value={one} defaultChecked={one === state}>
                  {t(`mine.states.${one}`)}
                </RadioField>
              ))}
            </Box>
            <Box sx={ROW_SX}>
              <Box sx={{ flex: "1 1 160px" }}>
                <DayField name="day" label={t("workout.day")} defaultValue={day} locale={locale} />
              </Box>
              <RecallField select name="kind" label={t("workout.kind")} defaultValue={(start ?? begun)?.kind ?? "easy"} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }} sx={{ flex: "1 1 160px" }}>
                {WORKOUT_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`kind.${kind}`)}
                  </option>
                ))}
              </RecallField>
            </Box>
            <Box sx={ROW_SX}>
              <RecallField name="km" label={t("workout.plannedKm")} defaultValue={kmAsTyped(metres, locale)} slotProps={{ htmlInput: { inputMode: "decimal", maxLength: 7, pattern: "[0-9]{1,3}([.,][0-9]{1,3})?" } }} sx={{ flex: "1 1 160px" }} />
              <RecallField className="when-a-run" select name="surface" label={t("mine.surface")} defaultValue={start?.surface ?? ""} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }} sx={{ flex: "1 1 160px" }}>
                <option value="">{t("log.effortNone")}</option>
                {EVENT_SURFACES.map((surface) => (
                  <option key={surface} value={surface}>
                    {surfaceWord(surface, locale)}
                  </option>
                ))}
              </RecallField>
            </Box>
            {/* The seconds are for a run that was run: nobody plans them. */}
            <RunTimeBoxes name="time" legend={t("mine.time")} words={{ hours: t("time.hours"), minutes: t("time.minutes"), seconds: t("time.seconds") }} total={seconds} secondsClass="when-run" />
            <RecallField className="when-run" select name="effort" label={t("log.effort")} defaultValue={existing?.effort ? String(existing.effort) : ""} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}>
              <option value="">{t("log.effortNone")}</option>
              {(["1", "2", "3", "4", "5"] as const).map((effort) => (
                <option key={effort} value={effort}>
                  {t(`log.efforts.${effort}`)}
                </option>
              ))}
            </RecallField>
            {linkDescribed && <RecallField className="when-run" name="stravaLink" label={t("log.strava")} helperText={t("log.stravaHelp")} defaultValue={existing?.stravaLink ?? ""} slotProps={{ htmlInput: { inputMode: "url", maxLength: STRAVA_LINK_MAX } }} />}
            <RecallField name="title" label={t("mine.name")} defaultValue={(start ?? begun)?.title ?? ""} slotProps={{ htmlInput: { maxLength: WORKOUT_TITLE_MAX } }} />
            <RecallField name="note" label={t("log.noteOwn")} helperText={t("mine.noteHelp")} multiline minRows={2} defaultValue={existing?.note ?? ""} slotProps={{ htmlInput: { maxLength: LOG_NOTE_MAX } }} />
            <Box component="details" open={steps.length > 0 || undefined} sx={{ ...DISCLOSURE_SX, ...REFUSAL_UNFOLDED_SX }}>
              <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
                <FormatListNumberedIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
                {t("mine.steps")}
              </Typography>
              <WorkoutStepsEditor steps={steps} labels={stepsEditorLabels(t)} />
            </Box>
            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
              <SubmitButton label={t("workout.save")} pendingLabel={t("saving")} size="medium">
                <SaveIcon />
              </SubmitButton>
              {existing && (
                <ButtonLink href={{ pathname: "/members-area/training", query: { ...viewQuery(view), day } }} variant="text" size="medium" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
                  <CloseIcon aria-hidden="true" sx={glyphSx("medium")} />
                  {t("mine.leaveIt")}
                </ButtonLink>
              )}
            </Box>
          </Box>
        </KeptForm>
      )}
      {/* Asked first by the fold itself, as leaving a plan is (§1167): no dialog to download, and it works with no script. */}
      {existing && (
        <Box component="details" sx={{ ...DISCLOSURE_SX, maxWidth: 640 }} data-testid="own-workout-delete">
          <Typography component="summary" variant="body2">
            <DeleteIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
            {t("mine.delete")}
          </Typography>
          <Box component="form" action={deleteOwnWorkoutAction} sx={{ display: "grid", gap: 1 }}>
            <input type="hidden" name="uiLocale" value={locale} />
            <input type="hidden" name="workoutId" value={existing.id} />
            <input type="hidden" name="view" value={view} />
            <Typography variant="body2">{t("mine.deleteBody")}</Typography>
            <Box>
              <SubmitButton label={t("mine.deleteYes")} pendingLabel={t("saving")} variant="outlined" color="error" size="medium">
                <DeleteIcon />
              </SubmitButton>
            </Box>
          </Box>
        </Box>
      )}
    </>
  );
}
