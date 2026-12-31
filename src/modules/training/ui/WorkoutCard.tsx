import FormatListNumberedIcon from "@mui/icons-material/FormatListNumbered";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import type { TrainingWorkout } from "@/db/schema/training";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import { FOLD_GLYPH_SX, PILL_FOLD_SX, PILL_ROW_SX } from "@/shared/ui/disclosure";
import { softCard } from "@/theme/surfaces";
import { workoutTotals } from "../domain/workout";
import { readWorkoutSteps } from "../domain/workout-schema";
import type { LogOutcome } from "../fields";
import { totalWords, type TrainingWords } from "../workout-words";
import KindMark from "./KindMark";
import WorkoutSteps, { WorkoutBand } from "./WorkoutSteps";

/** Each outcome's glyph and colour; the word is always there, so the colour is never the only sign. */
export const LOG_LOOK = {
  done: { glyph: "done", color: "success" },
  partly: { glyph: "distance", color: "warning" },
  skipped: { glyph: "cancelled", color: "default" },
} as const satisfies Record<LogOutcome, { glyph: Parameters<typeof GlyphChip>[0]["glyph"]; color: "success" | "warning" | "default" }>;

/** What the card reads of a workout, a coach's or a member's own. */
export type CardWorkout = Pick<TrainingWorkout, "id" | "kind" | "titleRo" | "titleEn" | "noteRo" | "noteEn" | "steps" | "plannedMetres" | "plannedSeconds">;

/**
 * One workout of a plan (§1162), the same card for the member and for the coach — and for one a member put in themselves (§1171):
 * what kind, its name, how much it comes to, the band, the coach's words, and the steps in a fold. `children` is what is said of it;
 * `actions` what each of them does with it, beside the steps.
 */
export default function WorkoutCard({ workout, locale, t, outcome, children, actions }: { workout: CardWorkout; locale: string; t: TrainingWords; outcome?: LogOutcome; children?: ReactNode; actions?: ReactNode }) {
  const steps = readWorkoutSteps(workout.steps);
  const total = workout.kind === "rest" ? null : totalWords(workout, workoutTotals(steps), locale, t);
  const note = locale === "en" ? workout.noteEn : workout.noteRo;
  const title = locale === "en" ? workout.titleEn : workout.titleRo;
  const kind = t(`kind.${workout.kind}`);
  // A title that is the kind's own word («Pauză», «Tempo») says it once.
  const line = [...(kind === title ? [] : [kind]), ...(total ? [total] : [])].join(" · ");
  return (
    <Card variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 }, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.25, scrollMarginTop: 72 }} id={`workout-${workout.id}`} data-testid="training-workout">
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
        <KindMark kind={workout.kind} />
        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
          <Typography variant="h4" component="h4" sx={{ fontSize: "1.0625rem", fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>
            {title}
          </Typography>
          {line && (
            <Typography variant="body2" color="text.secondary">
              {line}
            </Typography>
          )}
        </Box>
        {outcome && <GlyphChip {...LOG_LOOK[outcome]} label={t(`log.${outcome}`)} testId="training-outcome-chip" />}
      </Box>
      <WorkoutBand steps={steps} label={t("steps.band")} />
      {note && (
        <Typography variant="body2" sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
          {note}
        </Typography>
      )}
      {children}
      {(steps.length > 0 || actions) && (
        <Box sx={PILL_ROW_SX}>
          {steps.length > 0 && (
            <Box component="details" sx={PILL_FOLD_SX}>
              <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
                <FormatListNumberedIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
                {t("steps.fold")}
              </Typography>
              <WorkoutSteps steps={steps} locale={locale} t={t} />
            </Box>
          )}
          {actions}
        </Box>
      )}
    </Card>
  );
}
