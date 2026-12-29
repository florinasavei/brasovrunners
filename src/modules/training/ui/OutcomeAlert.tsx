import Alert from "@mui/material/Alert";
import { isTrainingRefusal, readTrainingOutcome, TRAINING_OUTCOME_ANCHOR } from "../outcome";
import type { TrainingWords } from "../workout-words";

/** What the last press did, said once at the top of the page it lands on (`?training=`). */
export default function OutcomeAlert({ value, t }: { value: string | string[] | undefined; t: TrainingWords }) {
  const outcome = readTrainingOutcome(value);
  if (outcome === null) return null;
  return (
    <Alert id={TRAINING_OUTCOME_ANCHOR} role="status" severity={isTrainingRefusal(outcome) ? "warning" : "success"} sx={{ mb: 2, scrollMarginTop: 16 }} data-testid="training-outcome">
      {t(`outcome.${outcome}`)}
    </Alert>
  );
}
