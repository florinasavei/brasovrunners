import { z } from "zod";
import { fewLines } from "@/modules/content/shop/fields";
import { isDay } from "@/modules/training/domain/week";
import { effortBox, kilometres, LOG_NOTE_MAX, LOG_OUTCOMES, stepsBox, WORKOUT_KINDS, WORKOUT_TITLE_MAX } from "@/modules/training/fields";
import { parseRunTime } from "./domain/run-time";

/** What a member types for a workout of their own (§1171). The page's boxes ask the same of the browser; this is what decides. */

/** Fifteen years of a run a day, and a bound on what one account stores. */
export const OWN_WORKOUTS_MAX = 5000;

/** «Îl am de făcut», or how it went. */
export const OWN_STATES = ["ahead", ...LOG_OUTCOMES] as const;
export type OwnState = (typeof OWN_STATES)[number];

const time = z
  .string()
  .optional()
  .default("")
  .transform((value, ctx) => {
    if (value.trim() === "") return null;
    const seconds = parseRunTime(value);
    if (seconds !== null) return seconds;
    ctx.addIssue({ code: "custom", message: "not a time" });
    return z.NEVER;
  });

const facts = { km: kilometres(300_000), time, effort: effortBox, note: fewLines(LOG_NOTE_MAX) };

export const ownWorkoutFieldsSchema = z.object({
  ...facts,
  day: z.string().trim().refine(isDay, "not a day"),
  kind: z.enum(WORKOUT_KINDS),
  /** Empty is the kind's own word. */
  title: z
    .string()
    .optional()
    .default("")
    .transform((value) => value.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(WORKOUT_TITLE_MAX))
    .transform((value) => value || null),
  state: z.enum(OWN_STATES),
  steps: stepsBox,
});

/** «Cum a fost?», on the week itself. */
export const ownLogFieldsSchema = z.object({ ...facts, outcome: z.enum(LOG_OUTCOMES) });
