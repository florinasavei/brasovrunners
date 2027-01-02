/**
 * What a training press says when the page is back (§1162): one code in the address (`?training=`), a closed set turned into
 * a sentence by the page (`Training.outcome.<code>`). Never a name, a note or a number in the URL.
 */
export const TRAINING_OUTCOMES = [
  "joined",
  "left",
  "erased",
  "logged",
  "created",
  "saved",
  "published",
  "hidden",
  "copied",
  "deleted",
  "workoutSaved",
  "workoutDeleted",
  "weekRepeated",
  "replied",
  "consentMissing",
  "hasPeople",
  "hasWords",
  "wrong",
  "gone",
  "tooMany",
  "stravaLinked",
  "stravaUnlinked",
  "stravaUnlinkedHere",
  "stravaDenied",
  "stravaUnticked",
  "stravaFailed",
  "stravaWritten",
  "stravaSilent",
  "watchLinked",
  "watchUnlinked",
  "watchUnlinkedHere",
  "watchDenied",
  "watchUnticked",
  "watchTerms",
  "watchFailed",
  "runRemoved",
  "watchSent",
  "watchLater",
] as const;
export type TrainingOutcome = (typeof TRAINING_OUTCOMES)[number];

const REFUSALS: ReadonlySet<TrainingOutcome> = new Set(["consentMissing", "hasPeople", "hasWords", "wrong", "gone", "tooMany", "stravaUnlinkedHere", "stravaDenied", "stravaUnticked", "stravaFailed", "stravaSilent", "watchUnlinkedHere", "watchDenied", "watchUnticked", "watchTerms", "watchFailed", "watchLater"]);
export const TRAINING_OUTCOME_ANCHOR = "training-outcome";

export function readTrainingOutcome(value: string | string[] | undefined): TrainingOutcome | null {
  const one = Array.isArray(value) ? value[0] : value;
  return (TRAINING_OUTCOMES as readonly string[]).includes(one ?? "") ? (one as TrainingOutcome) : null;
}

export function isTrainingRefusal(outcome: TrainingOutcome): boolean {
  return REFUSALS.has(outcome);
}
