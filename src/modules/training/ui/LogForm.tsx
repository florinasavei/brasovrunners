import RateReviewIcon from "@mui/icons-material/RateReview";
import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import RunTimeBoxes from "@/modules/member-workouts/ui/RunTimeBoxes";
import type { Locale } from "@/i18n/routing";
import { FOLD_GLYPH_SX, PILL_FOLD_SX } from "@/shared/ui/disclosure";
import RadioField from "@/shared/ui/RadioField";
import SubmitButton from "@/shared/ui/SubmitButton";
import { STRAVA_LINK_MAX } from "@/modules/member-workouts/fields";
import { LOG_NOTE_MAX, LOG_OUTCOMES, type LogOutcome } from "../fields";
import type { TrainingWords } from "../workout-words";

export const kmAsTyped = (metres: number | null | undefined, locale: string) => (metres == null ? "" : new Intl.NumberFormat(locale, { maximumFractionDigits: 3, useGrouping: false }).format(metres / 1000));

/** What the boxes start with: what was written, or what a workout of their own had planned. `seconds` and `stravaLink` only where they are asked. */
export type LogStart = { outcome: LogOutcome | null; metres: number | null; effort: number | null; note: string | null; seconds?: number | null; stravaLink?: string | null };

/**
 * «Cum a fost?» (§1162): three answers, and — if they like — the kilometres, how hard it felt and a line for the coach, for
 * themselves while the plan has none or on a workout of their own (§1171), which asks the time as well. Of a run their watch `measured` it asks
 * only how it was and a comment (§1189; the owner, of its empty boxes: «nu poți completa asta automat?»). Works with no script.
 */
export default function LogForm({
  workoutId,
  action,
  hidden,
  start,
  noteLabel,
  noteHelp,
  measured = false,
  readBy,
  over = false,
  locale,
  t,
}: {
  workoutId: string;
  action: (form: FormData) => Promise<void>;
  /** What the press needs besides the answers: the plan and its week, or the week they came from. */
  hidden: Readonly<Record<string, string | number>>;
  start: LogStart | undefined;
  noteLabel: string;
  noteHelp?: string;
  /** Their watch sent the run, so its distance and its time are already here (§1177). */
  measured?: boolean;
  /** The coach, who sees what is written and not what the watch measured: the kilometres stay a box for them. */
  readBy?: string;
  /** A run with no workout: there was nothing to do by halves. */
  over?: boolean;
  locale: Locale;
  t: TrainingWords;
}) {
  const written = start !== undefined && start.outcome !== null;
  const askFar = !measured || readBy !== undefined || (start?.metres ?? null) !== null;
  const askTime = start?.seconds !== undefined && (!measured || start.seconds !== null);
  return (
    <Box component="details" sx={PILL_FOLD_SX} data-testid="training-log">
      <Typography component="summary" variant="body2" title={t("log.tip")} sx={{ fontWeight: 600 }}>
        <RateReviewIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
        {t(written ? "log.change" : measured ? "log.comment" : "log.title")}
      </Typography>
      <Box component="form" action={action} sx={{ display: "grid", gap: 1.5, pb: 1 }}>
        <input type="hidden" name="uiLocale" value={locale} />
        <input type="hidden" name="workoutId" value={workoutId} />
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {over ? (
          <input type="hidden" name="outcome" value="done" />
        ) : (
          <Box role="radiogroup" aria-label={t("log.title")} sx={{ display: "flex", flexWrap: "wrap", columnGap: 2 }}>
            {LOG_OUTCOMES.map((outcome) => (
              <RadioField key={outcome} name="outcome" value={outcome} defaultChecked={(start?.outcome ?? "done") === outcome}>
                {t(`log.${outcome}`)}
              </RadioField>
            ))}
          </Box>
        )}
        {measured && (
          <Typography variant="body2" color="text.secondary" data-testid="log-measured">
            {readBy === undefined ? t("log.measured") : t("log.measuredCoach", { coach: readBy })}
          </Typography>
        )}
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, "& > *": { flex: "1 1 180px", maxWidth: { sm: 240 } } }}>
          {askFar && (
            <TextField
              name="km"
              id={`km-${workoutId}`}
              size="small"
              label={t("log.km")}
              defaultValue={kmAsTyped(start?.metres, locale)}
              slotProps={{ htmlInput: { inputMode: "decimal", maxLength: 7, pattern: "[0-9]{1,3}([.,][0-9]{1,3})?" } }}
            />
          )}
          <TextField
            select
            name="effort"
            id={`effort-${workoutId}`}
            size="small"
            label={t("log.effort")}
            defaultValue={start?.effort ? String(start.effort) : ""}
            slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
          >
            <option value="">{t("log.effortNone")}</option>
            {(["1", "2", "3", "4", "5"] as const).map((effort) => (
              <option key={effort} value={effort}>
                {t(`log.efforts.${effort}`)}
              </option>
            ))}
          </TextField>
        </Box>
        {askTime && <RunTimeBoxes name="time" legend={t("mine.time")} words={{ hours: t("time.hours"), minutes: t("time.minutes"), seconds: t("time.seconds") }} total={start.seconds} scope={workoutId} />}
        {start?.stravaLink !== undefined && (
          <TextField
            type="text"
            name="stravaLink"
            id={`strava-${workoutId}`}
            size="small"
            fullWidth
            label={t("log.strava")}
            helperText={t("log.stravaHelp")}
            defaultValue={start.stravaLink ?? ""}
            slotProps={{ htmlInput: { inputMode: "url", maxLength: STRAVA_LINK_MAX } }}
          />
        )}
        <TextField
          name="note"
          id={`note-${workoutId}`}
          size="small"
          multiline
          minRows={2}
          fullWidth
          label={noteLabel}
          helperText={noteHelp}
          defaultValue={start?.note ?? ""}
          slotProps={{ htmlInput: { maxLength: LOG_NOTE_MAX } }}
        />
        <Box>
          <SubmitButton label={t("log.save")} pendingLabel={t("saving")} size="medium">
            <SaveIcon />
          </SubmitButton>
        </Box>
      </Box>
    </Box>
  );
}
