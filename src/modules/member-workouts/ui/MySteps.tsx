import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import type { Locale } from "@/i18n/routing";
import { readWorkoutSteps } from "@/modules/training/domain/workout-schema";
import WorkoutSteps from "@/modules/training/ui/WorkoutSteps";
import type { TrainingWords } from "@/modules/training/workout-words";
import { softCard } from "@/theme/surfaces";
import type { DayEntry } from "../entries";

/** The chosen day's steps, unfolded under the week (§1181; the owner: «și pașii să fie sub săptămână cumva»). Nothing for a day without any. */
export default function MySteps({ entries, locale, t }: { entries: readonly DayEntry[]; locale: Locale; t: TrainingWords }) {
  const written = entries.flatMap(({ id, title, from }) => (from.by === "own" || from.by === "plan" ? [{ id, title, steps: readWorkoutSteps(from.workout.steps) }] : [])).filter(({ steps }) => steps.length > 0);
  if (written.length === 0) return null;
  return (
    <Card component="section" aria-labelledby="my-steps" variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 }, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.5 }} data-testid="my-steps">
      <Typography id="my-steps" variant="h2" sx={{ fontSize: "1.125rem", fontWeight: 700 }}>
        {t("steps.fold")}
      </Typography>
      {written.map(({ id, title, steps }) => (
        <Box key={id}>
          <Typography variant="h3" sx={{ fontSize: "0.9375rem", fontWeight: 600, lineHeight: 1.3, mb: 1, overflowWrap: "anywhere" }}>
            {title}
          </Typography>
          <WorkoutSteps steps={steps} locale={locale} t={t} />
        </Box>
      ))}
    </Card>
  );
}
