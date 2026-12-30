import RateReviewIcon from "@mui/icons-material/RateReview";
import SaveIcon from "@mui/icons-material/Save";
import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { writeLogAction } from "@/app/[locale]/members-area/training/actions";
import type { TrainingLog } from "@/db/schema/training";
import type { Locale } from "@/i18n/routing";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import RadioField from "@/shared/ui/RadioField";
import SubmitButton from "@/shared/ui/SubmitButton";
import { LOG_NOTE_MAX, LOG_OUTCOMES } from "../fields";
import type { TrainingWords } from "../workout-words";

const kmAsTyped = (metres: number | null | undefined, locale: string) => (metres == null ? "" : new Intl.NumberFormat(locale, { maximumFractionDigits: 3, useGrouping: false }).format(metres / 1000));

/** «Cum a fost?» (§1162): three answers, and — if they like — the kilometres, how hard it felt and a line for the coach, for themselves while the plan has none. Works with no script. */
export default function LogForm({ workoutId, planId, week, log, locale, coachName, t }: { workoutId: string; planId: string; week: number; log: TrainingLog | undefined; locale: Locale; coachName: string | null; t: TrainingWords }) {
  return (
    <Box component="details" sx={DISCLOSURE_SX} data-testid="training-log">
      <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
        <RateReviewIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
        {t(log ? "log.change" : "log.title")}
      </Typography>
      <Box component="form" action={writeLogAction} sx={{ display: "grid", gap: 1.5, pb: 1 }}>
        <input type="hidden" name="uiLocale" value={locale} />
        <input type="hidden" name="planId" value={planId} />
        <input type="hidden" name="workoutId" value={workoutId} />
        <input type="hidden" name="week" value={week} />
        <Box role="radiogroup" aria-label={t("log.title")} sx={{ display: "flex", flexWrap: "wrap", columnGap: 2 }}>
          {LOG_OUTCOMES.map((outcome) => (
            <RadioField key={outcome} name="outcome" value={outcome} defaultChecked={(log?.outcome ?? "done") === outcome}>
              {t(`log.${outcome}`)}
            </RadioField>
          ))}
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5 }}>
          <TextField
            name="km"
            id={`km-${workoutId}`}
            size="small"
            label={t("log.km")}
            defaultValue={kmAsTyped(log?.metres, locale)}
            slotProps={{ htmlInput: { inputMode: "decimal", maxLength: 7, pattern: "[0-9]{1,3}([.,][0-9]{1,3})?" } }}
            sx={{ width: 130 }}
          />
          <TextField
            select
            name="effort"
            id={`effort-${workoutId}`}
            size="small"
            label={t("log.effort")}
            defaultValue={log?.effort ? String(log.effort) : ""}
            slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
            sx={{ minWidth: 180 }}
          >
            <option value="">{t("log.effortNone")}</option>
            {(["1", "2", "3", "4", "5"] as const).map((effort) => (
              <option key={effort} value={effort}>
                {t(`log.efforts.${effort}`)}
              </option>
            ))}
          </TextField>
        </Box>
        <TextField
          name="note"
          id={`note-${workoutId}`}
          size="small"
          multiline
          minRows={2}
          fullWidth
          label={coachName ? t("log.note", { coach: coachName }) : t("log.noteOwn")}
          defaultValue={log?.note ?? ""}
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
