import { z } from "zod";
import { fewLines } from "@/modules/content/shop/fields";
import { refuseOneLanguage } from "@/shared/forms/both-languages";
import { normalizeTypedDate } from "@/shared/forms/pickers/wall-values";
import { isUuid } from "@/shared/ids";
import { FIRST_DAY, isDay, LAST_DAY, mondayOf, PLAN_WEEKS_MAX } from "./domain/week";
import { workoutStepsSchema } from "./domain/workout-schema";

/**
 * What a coach types for a plan and a workout, and what a member writes about one (§1162). A title is in Romanian and
 * English, a description and a note in both or neither (§352); an empty English box is filled from the Romanian before this
 * runs (`translate.ts`), so a coach writes once. A refusal names its box and the rest comes back as typed (§315).
 */
export const PLAN_TITLE_MAX = 80;
export const PLAN_DESCRIPTION_MAX = 1500;
export const WORKOUT_TITLE_MAX = 80;
export const WORKOUT_NOTE_MAX = 600;
export const LOG_NOTE_MAX = 300;

export const WORKOUT_KINDS = ["easy", "intervals", "tempo", "long", "race", "strength", "yoga", "other", "rest"] as const;
export type WorkoutKind = (typeof WORKOUT_KINDS)[number];
/** What is run. The gym, yoga, another sport and a rest (§1195) are on no ground, have no pace, are no watch's run, and their kilometres are in no sum of the run ones. */
const RUN_KINDS: ReadonlySet<WorkoutKind> = new Set(["easy", "intervals", "tempo", "long", "race"]);
export const isRunKind = (kind: WorkoutKind): boolean => RUN_KINDS.has(kind);
export const LOG_OUTCOMES = ["done", "partly", "skipped"] as const;
export type LogOutcome = (typeof LOG_OUTCOMES)[number];

const oneLine = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1).max(max));

/** «12,5» kilometres as metres; empty is null. */
export const kilometres = (maxMetres: number) =>
  z
    .string()
    .optional()
    .default("")
    .transform((value, ctx) => {
      const typed = value.trim().replace(",", ".");
      if (typed === "") return null;
      const metres = /^\d{1,3}(\.\d{1,3})?$/.test(typed) ? Math.round(Number(typed) * 1000) : 0;
      if (metres > 0 && metres <= maxMetres) return metres;
      ctx.addIssue({ code: "custom", message: "not a distance in kilometres" });
      return z.NEVER;
    });

/** A day as its box sends it (`DayField`, §1174): typed day first, «04.01.2027», or `2027-01-04`. */
export const dayBox = z
  .string()
  .transform(normalizeTypedDate)
  .refine((day) => isDay(day) && day >= FIRST_DAY && day <= LAST_DAY, "not a day");

/** Any day of a plan's first week: it starts on its Monday. */
const firstWeek = dayBox.transform(mondayOf);

/** Whole minutes as seconds; empty is null. */
const minutes = z
  .string()
  .optional()
  .default("")
  .transform((value, ctx) => {
    const typed = value.trim();
    if (typed === "") return null;
    const whole = /^\d{1,4}$/.test(typed) ? Number(typed) : 0;
    if (whole > 0 && whole <= 1440) return whole * 60;
    ctx.addIssue({ code: "custom", message: "not a number of minutes" });
    return z.NEVER;
  });

/** The editor's steps as JSON; absent or empty is a workout told in words alone. */
export const stepsBox = z
  .string()
  .optional()
  .default("")
  .transform((value, ctx) => {
    if (value.trim() === "") return [];
    try {
      return JSON.parse(value) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "the steps are not readable" });
      return z.NEVER;
    }
  })
  .pipe(workoutStepsSchema);

/** «Cum l-ai simțit», 1 to 5; anything else is «nu spun». */
export const effortBox = z
  .string()
  .optional()
  .default("")
  .transform((value) => (/^[1-5]$/.test(value) ? Number(value) : null));

export const planFieldsSchema = z
  .object({
    titleRo: oneLine(PLAN_TITLE_MAX),
    titleEn: oneLine(PLAN_TITLE_MAX),
    descriptionRo: fewLines(PLAN_DESCRIPTION_MAX),
    descriptionEn: fewLines(PLAN_DESCRIPTION_MAX),
    startsOn: firstWeek,
    weeks: z.coerce.number().int().min(1).max(PLAN_WEEKS_MAX),
    /** The race it leads to (§1199): empty is none; a form without the box leaves it as it was. */
    raceId: z
      .string()
      .transform((value) => value.trim() || null)
      .refine((value) => value === null || isUuid(value), "not a race")
      .optional(),
  })
  .superRefine((fields, ctx) =>
    refuseOneLanguage(ctx, { ro: fields.descriptionRo, en: fields.descriptionEn }, { ro: ["descriptionRo"], en: ["descriptionEn"] }, "the plan's description"),
  );

/** What copying a plan asks: from when. */
export const copyFieldsSchema = z.object({ startsOn: firstWeek });

export const workoutFieldsSchema = z
  .object({
    kind: z.enum(WORKOUT_KINDS),
    titleRo: oneLine(WORKOUT_TITLE_MAX),
    titleEn: oneLine(WORKOUT_TITLE_MAX),
    noteRo: fewLines(WORKOUT_NOTE_MAX),
    noteEn: fewLines(WORKOUT_NOTE_MAX),
    steps: stepsBox,
    plannedKm: kilometres(300_000),
    plannedMinutes: minutes,
    /** The club run whose card shows it too; empty is none. */
    eventId: z
      .string()
      .optional()
      .default("")
      .transform((value) => value.trim() || null)
      .refine((value) => value === null || isUuid(value), "not a run"),
  })
  .superRefine((fields, ctx) => refuseOneLanguage(ctx, { ro: fields.noteRo, en: fields.noteEn }, { ro: ["noteRo"], en: ["noteEn"] }, "the workout's note"));

export const logFieldsSchema = z.object({
  outcome: z.enum(LOG_OUTCOMES),
  km: kilometres(300_000),
  effort: effortBox,
  note: fewLines(LOG_NOTE_MAX),
});

export const replyFieldsSchema = z.object({ reply: fewLines(LOG_NOTE_MAX) });
