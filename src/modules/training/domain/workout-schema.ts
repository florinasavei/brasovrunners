import { z } from "zod";
import { PACE_MAX, PACE_MIN, REPEAT_MAX, STEP_KINDS, STEP_NOTE_MAX, WORKOUT_ROWS_MAX, type WorkoutItem } from "./workout";

/** What a save accepts and what a stored value is read through (§1162). Apart from `workout.ts`, which the coach's form carries to the browser: no island ships Zod (§489). */
const pace = z.number().int().min(PACE_MIN).max(PACE_MAX);

const stepSchema = z
  .object({
    type: z.literal("step"),
    kind: z.enum(STEP_KINDS),
    length: z.discriminatedUnion("by", [
      z.object({ by: z.literal("time"), seconds: z.number().int().min(5).max(6 * 3600) }),
      z.object({ by: z.literal("distance"), metres: z.number().int().min(20).max(100_000) }),
      z.object({ by: z.literal("button") }),
    ]),
    /** Seconds per kilometre, the faster first; one pace is the two equal. */
    pace: z.object({ from: pace, to: pace }).nullable().default(null),
    /** The coach's own words on this step, in the language they write in. */
    note: z.string().trim().max(STEP_NOTE_MAX).nullable().default(null),
  })
  .transform((step) => ({
    ...step,
    note: step.note || null,
    pace: step.pace && step.pace.from > step.pace.to ? { from: step.pace.to, to: step.pace.from } : step.pace,
  }));

const times = z.number().int().min(2).max(REPEAT_MAX);
const innerRepeat = z.object({ type: z.literal("repeat"), times, items: z.array(stepSchema).min(1) });
const outerRepeat = z.object({ type: z.literal("repeat"), times, items: z.array(z.union([stepSchema, innerRepeat])).min(1) });

function rows(items: readonly WorkoutItem[]): number {
  return items.reduce((sum, item) => sum + 1 + (item.type === "repeat" ? rows(item.items) : 0), 0);
}

export const workoutStepsSchema = z
  .array(z.union([stepSchema, outerRepeat]))
  .refine((items) => rows(items as WorkoutItem[]) <= WORKOUT_ROWS_MAX, "too many steps")
  .transform((items) => items as WorkoutItem[]);

/** The steps as stored; a value the code cannot read is no steps, never a broken page. */
export function readWorkoutSteps(value: unknown): WorkoutItem[] {
  const parsed = workoutStepsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}
