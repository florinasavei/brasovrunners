import { z } from "zod";
import { runTimeBox, stravaLinkBox } from "@/modules/member-workouts/fields";
import { parsePace } from "@/modules/training/domain/workout";
import { dayBox } from "@/modules/training/fields";
import { parseGoalTime } from "./domain/races";

/** What a member types for a race (§1162). The page's boxes ask the same of the browser; this is what decides. */
export const RACE_NAME_MAX = 100;
export const RACE_PLACE_MAX = 80;
export const RACE_LINK_MAX = 300;
export const RACE_KIND_MAX = 60;
export const RACE_BEST_MAX = 60;
export const RACE_ELEVATION_MAX = 20_000;
/** Ten seasons and more on one page (§1176), and a bound on what one account stores. */
export const RACES_PER_PERSON_MAX = 300;

const oneLine = (max: number) =>
  z
    .string()
    .optional()
    .default("")
    .transform((value) => value.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max));

const optional = (max: number) => oneLine(max).transform((value) => value || null);

/** A link others may press: a whole https address and nothing else. */
function isSafeLink(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

/** How it went (§1176): read beside the other boxes, kept only while the notice in force describes it. */
export const raceResultSchema = z.object({
  resultTime: runTimeBox,
  elevation: z
    .string()
    .optional()
    .default("")
    .transform((value, ctx) => {
      const typed = value.trim();
      if (typed === "") return null;
      if (/^\d{1,5}$/.test(typed) && Number(typed) <= RACE_ELEVATION_MAX) return Number(typed);
      ctx.addIssue({ code: "custom", message: "not metres" });
      return z.NEVER;
    }),
  kind: optional(RACE_KIND_MAX),
  pace: z
    .string()
    .optional()
    .default("")
    .transform((value, ctx) => {
      if (value.trim() === "") return null;
      const seconds = parsePace(value);
      if (seconds !== null) return seconds;
      ctx.addIssue({ code: "custom", message: "not a pace" });
      return z.NEVER;
    }),
  personalBest: optional(RACE_BEST_MAX),
  stravaLink: stravaLinkBox,
  pictureAssetId: z.union([z.uuid(), z.literal("")]).optional().default("").transform((value) => value || null),
});

const goalAndTicks = {
  goalTime: z
    .string()
    .optional()
    .default("")
    .transform((value, ctx) => {
      if (value.trim() === "") return null;
      const seconds = parseGoalTime(value);
      if (seconds !== null) return seconds;
      ctx.addIssue({ code: "custom", message: "not a time" });
      return z.NEVER;
    }),
  goalFinish: z.boolean(),
  shown: z.boolean(),
  goalShown: z.boolean(),
};

/** A race of the club's: only the goal and the ticks are the member's, the rest is the event's. */
export const clubRaceFieldsSchema = z.object(goalAndTicks);

export const raceFieldsSchema = z.object({
  ...goalAndTicks,
  name: oneLine(RACE_NAME_MAX).pipe(z.string().min(1)),
  raceOn: dayBox,
  place: optional(RACE_PLACE_MAX),
  km: z
    .string()
    .optional()
    .default("")
    .transform((value, ctx) => {
      const typed = value.trim().replace(",", ".");
      if (typed === "") return null;
      const metres = /^\d{1,3}(\.\d{1,3})?$/.test(typed) ? Math.round(Number(typed) * 1000) : 0;
      if (metres > 0) return metres;
      ctx.addIssue({ code: "custom", message: "not a distance in kilometres" });
      return z.NEVER;
    }),
  link: optional(RACE_LINK_MAX).refine((value) => value === null || isSafeLink(value), "not an https address"),
});
