import DeleteIcon from "@mui/icons-material/Delete";
import FormatListNumberedIcon from "@mui/icons-material/FormatListNumbered";
import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import { dayKey } from "@/modules/events/domain/calendar";
import { noticeDescribesMemberWorkouts, noticeDescribesRunnerProfile } from "@/modules/legal-documents/repository";
import { OWN_STATES, type OwnState, STRAVA_LINK_MAX } from "@/modules/member-workouts/fields";
import RunTimeBoxes from "@/modules/member-workouts/ui/RunTimeBoxes";
import { askedView, dayHref } from "@/modules/member-workouts/views";
import { findOwnWorkout } from "@/modules/member-workouts/repository";
import { isDay } from "@/modules/training/domain/week";
import { readWorkoutSteps } from "@/modules/training/domain/workout-schema";
import { LOG_NOTE_MAX, WORKOUT_KINDS, WORKOUT_TITLE_MAX } from "@/modules/training/fields";
import DayField from "@/modules/training/ui/DayField";
import { stepsEditorLabels } from "@/modules/training/ui/steps-editor-labels";
import { kmAsTyped } from "@/modules/training/ui/LogForm";
import WorkoutStepsEditor from "@/modules/training/ui/WorkoutStepsEditor";
import KeptForm from "@/shared/forms/KeptForm";
import RecallField from "@/shared/forms/recall";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import { isUuid } from "@/shared/ids";
import { DISCLOSURE_SX, FOLD_GLYPH_SX, REFUSAL_UNFOLDED_SX } from "@/shared/ui/disclosure";
import RadioField from "@/shared/ui/RadioField";
import SubmitButton from "@/shared/ui/SubmitButton";
import ZoneFrame, { frameParts, openZone } from "../../zone";
import { deleteOwnWorkoutAction, saveOwnWorkoutAction } from "./actions";

type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<Partial<Record<"id" | "day" | "view", string | string[]>>> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

const ROW_SX = { display: "flex", flexWrap: "wrap", gap: 2 } as const;

/**
 * A workout a member puts in for themselves (§1171): `?day=` a new one, `?id=` one of theirs — anybody else's is a 404, as one that
 * never was. The kilometres and the time are planned or run by what the first question answers. 404 while the privacy notice in force does
 * not describe them (BR-REQ-053-01), but for one already kept, which can still be deleted. `?view=` is how the calendar was looked at, and
 * will be again (§1178).
 */
export default async function OwnWorkoutPage({ params, searchParams }: Props) {
  const opened = await openZone((await params).locale);
  if ("resting" in opened) return opened.resting;
  const { locale, account } = opened;
  const query = (await searchParams) ?? {};
  const db = getDb();
  const now = new Date();
  const today = dayKey(now, CLUB_TIME_ZONE);
  const [described, linkDescribed, existing] = await Promise.all([noticeDescribesMemberWorkouts(db, now), noticeDescribesRunnerProfile(db, now), typeof query.id === "string" && isUuid(query.id) ? findOwnWorkout(db, account.id, query.id) : undefined]);
  if (query.id !== undefined ? !existing : !described) notFound();
  const day = existing?.day ?? (typeof query.day === "string" && isDay(query.day) ? query.day : today);
  const view = askedView(query.view);
  const [t, tZone, parts] = await Promise.all([getTranslations("Training"), getTranslations("Members"), frameParts(account, locale, now)]);
  const state: OwnState = existing ? (existing.outcome ?? "ahead") : day > today ? "ahead" : "done";
  const planned = state === "ahead";
  // A new one is either done or to be done; the rest is said of one that is already here.
  const states = existing ? OWN_STATES : (["done", "ahead"] as const);
  const metres = planned ? existing?.plannedMetres : existing?.metres;
  const seconds = planned ? existing?.plannedSeconds : existing?.seconds;
  const steps = readWorkoutSteps(existing?.steps);
  const words = described
    ? await refusalMessages({ day: t("workout.day"), kind: t("workout.kind"), title: t("mine.name"), state: t("mine.state"), km: t("workout.plannedKm"), time: t("mine.time"), effort: t("log.effort"), note: t("log.noteOwn"), stravaLink: t("log.strava"), steps: t("mine.steps") })
    : null;
  // The four answers this save can be refused with, not the backoffice's whole list (`Admin.errors`, 27 kB).
  const errors = { VALIDATION_ERROR: t("outcome.wrong"), CONFLICT: t("outcome.tooMany"), NOT_FOUND: t("outcome.gone"), FORBIDDEN: t("outcome.gone") };
  return (
    <ZoneFrame t={tZone} locale={locale} account={account} active="training" parts={parts}>
      <MuiLink href={dayHref(day, today, locale, view)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
        {t("mine.back")}
      </MuiLink>
      <Typography variant="h2" sx={{ fontSize: "1.375rem", mb: 1 }}>
        {t(existing ? "workout.change" : "workout.new")}
      </Typography>
      {words && (
        <KeptForm key={existing?.id ?? "new"} action={saveOwnWorkoutAction} messages={{ errors, fields: words.fields, fieldsIntro: words.fieldsIntro, fieldError: words.fieldError, unsent: t("mine.unsent") }} data-testid="own-workout-form">
          <input type="hidden" name="uiLocale" value={locale} />
          <input type="hidden" name="workoutId" value={existing?.id ?? ""} />
          <input type="hidden" name="view" value={view} />
          {/* What is still ahead did not feel like anything yet: the box waits for a workout that was run. */}
          <Box sx={{ display: "grid", gap: 2, mb: 2, maxWidth: 640, "&:has([name='state'][value='ahead']:checked) .when-run": { display: "none" } }}>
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
              <RecallField select name="kind" label={t("workout.kind")} defaultValue={existing?.kind ?? "easy"} slotProps={{ select: { native: true }, inputLabel: { shrink: true } }} sx={{ flex: "1 1 160px" }}>
                {WORKOUT_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`kind.${kind}`)}
                  </option>
                ))}
              </RecallField>
            </Box>
            <Box sx={ROW_SX}>
              <RecallField name="km" label={t("workout.plannedKm")} defaultValue={kmAsTyped(metres, locale)} slotProps={{ htmlInput: { inputMode: "decimal", maxLength: 7, pattern: "[0-9]{1,3}([.,][0-9]{1,3})?" } }} sx={{ flex: "1 1 160px" }} />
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
            <RecallField name="title" label={t("mine.name")} defaultValue={existing?.title ?? ""} slotProps={{ htmlInput: { maxLength: WORKOUT_TITLE_MAX } }} />
            <RecallField name="note" label={t("log.noteOwn")} helperText={t("mine.noteHelp")} multiline minRows={2} defaultValue={existing?.note ?? ""} slotProps={{ htmlInput: { maxLength: LOG_NOTE_MAX } }} />
            <Box component="details" open={steps.length > 0 || undefined} sx={{ ...DISCLOSURE_SX, ...REFUSAL_UNFOLDED_SX }}>
              <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
                <FormatListNumberedIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
                {t("mine.steps")}
              </Typography>
              <WorkoutStepsEditor steps={steps} labels={stepsEditorLabels(t)} />
            </Box>
            <Box>
              <SubmitButton label={t("workout.save")} pendingLabel={t("saving")} size="medium">
                <SaveIcon />
              </SubmitButton>
            </Box>
          </Box>
        </KeptForm>
      )}
      {/* Asked first by the fold itself, as leaving a plan is (§1167): no dialog to download, and it works with no script. */}
      {existing && (
        <Box component="details" sx={{ ...DISCLOSURE_SX, maxWidth: 640, mb: 2 }} data-testid="own-workout-delete">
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
    </ZoneFrame>
  );
}
