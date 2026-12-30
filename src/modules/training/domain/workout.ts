/**
 * A structured workout (§1162): a list of steps — what to do, for how long, how fast — and repeats, a repeat inside a repeat
 * at most («2 × (6 × (400 m + 200 m pauză) + 2 min)», the shape of the coach's own example, 2026-11-30). The words are
 * the page's (`workout-words.ts`), so the steps need no translation; a coach writes in two languages only a title and a note.
 * Pure: read by the coach's form, the member's page and the save alike.
 */
export const STEP_KINDS = ["warmup", "run", "rest", "walk", "cooldown"] as const;
export type StepKind = (typeof STEP_KINDS)[number];

/** How long a step lasts: a time, a distance, or until the runner presses the watch's button. */
export const STEP_LENGTHS = ["time", "distance", "button"] as const;
export type StepLength = (typeof STEP_LENGTHS)[number];

export const STEP_NOTE_MAX = 120;
export const REPEAT_MAX = 50;
/** Rows a workout may have, repeats included: far above any real session, and a bound on what is stored. */
export const WORKOUT_ROWS_MAX = 40;
/** Seconds per kilometre: from 2:00 to 20:00. */
export const PACE_MIN = 120;
export const PACE_MAX = 1200;

export type WorkoutStep = {
  type: "step";
  kind: StepKind;
  length: { by: "time"; seconds: number } | { by: "distance"; metres: number } | { by: "button" };
  /** Seconds per kilometre, the faster first; one pace is the two equal. */
  pace: { from: number; to: number } | null;
  /** The coach's own words on this step, in the language they write in. */
  note: string | null;
};
export type WorkoutRepeat = { type: "repeat"; times: number; items: WorkoutItem[] };
export type WorkoutItem = WorkoutStep | WorkoutRepeat;

/** Whether a value has the shape of steps, with no schema library: what the coach's form asks of the rows a refusal hands back (§489). The save asks `workout-schema.ts`. */
export function looksLikeSteps(value: unknown): value is WorkoutItem[] {
  const isNumber = (entry: unknown) => typeof entry === "number" && Number.isFinite(entry);
  return (
    Array.isArray(value) &&
    value.every((item) => {
      if (typeof item !== "object" || item === null) return false;
      if (item.type === "repeat") return isNumber(item.times) && looksLikeSteps(item.items);
      const { length, pace, kind } = item;
      return (
        item.type === "step" &&
        STEP_KINDS.includes(kind) &&
        (length?.by === "button" || (length?.by === "time" && isNumber(length.seconds)) || (length?.by === "distance" && isNumber(length.metres))) &&
        (pace === null || (isNumber(pace?.from) && isNumber(pace?.to)))
      );
    })
  );
}

/** What a step with no pace is reckoned at, in seconds per kilometre: easy running, and a walk. Only for the estimate. */
const EASY_PACE = 360;
const WALK_PACE = 660;

function reckonedPace(step: WorkoutStep): number {
  if (step.pace) return (step.pace.from + step.pace.to) / 2;
  return step.kind === "walk" ? WALK_PACE : EASY_PACE;
}

export type WorkoutTotals = { seconds: number; metres: number };

/**
 * The workout's reckoned time and distance: what is written, and the other half from the step's pace (or an easy one). A
 * step until the button counts nothing, so the page says «cam» — an estimate, never a measurement.
 */
export function workoutTotals(items: readonly WorkoutItem[]): WorkoutTotals {
  const total = items.reduce<WorkoutTotals>(
    (sum, item) => {
      if (item.type === "repeat") {
        const once = workoutTotals(item.items);
        return { seconds: sum.seconds + once.seconds * item.times, metres: sum.metres + once.metres * item.times };
      }
      const { length } = item;
      if (length.by === "button") return sum;
      const speed = reckonedPace(item);
      return length.by === "time"
        ? { seconds: sum.seconds + length.seconds, metres: sum.metres + (length.seconds / speed) * 1000 }
        : { seconds: sum.seconds + (length.metres / 1000) * speed, metres: sum.metres + length.metres };
    },
    { seconds: 0, metres: 0 },
  );
  return total;
}

/** How dark a step is drawn, 0 (rest) to 3 (fast): the band's four shades of the club's blue. */
export function stepShade(step: WorkoutStep): 0 | 1 | 2 | 3 {
  if (step.kind === "rest" || step.kind === "walk") return 0;
  if (step.kind === "warmup" || step.kind === "cooldown") return 1;
  return step.pace && (step.pace.from + step.pace.to) / 2 < 330 ? 3 : 2;
}

export type BandPart = { shade: 0 | 1 | 2 | 3; weight: number };

/** The band's parts in the order they are run, the repeats unrolled; a step until the button gets a small fixed width. */
export function workoutBand(items: readonly WorkoutItem[]): BandPart[] {
  return items.flatMap((item): BandPart[] => {
    if (item.type === "repeat") {
      const once = workoutBand(item.items);
      return Array.from({ length: item.times }, () => once).flat();
    }
    return [{ shade: stepShade(item), weight: Math.max(30, Math.round(workoutTotals([item]).seconds)) }];
  });
}

/** `4:30` → 270; null for anything that is not minutes and seconds. */
export function parsePace(typed: string): number | null {
  const match = /^(\d{1,2})[:.,](\d{2})$/.exec(typed.trim());
  if (!match || Number(match[2]) > 59) return null;
  const seconds = Number(match[1]) * 60 + Number(match[2]);
  return seconds >= PACE_MIN && seconds <= PACE_MAX ? seconds : null;
}

export function formatPace(seconds: number): string {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
