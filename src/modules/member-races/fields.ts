import { z } from "zod";
import { isDay } from "@/modules/training/domain/week";
import { parseGoalTime } from "./domain/races";

/** What a member types for a race (§1162). The page's boxes ask the same of the browser; this is what decides. */
export const RACE_NAME_MAX = 100;
export const RACE_PLACE_MAX = 80;
export const RACE_LINK_MAX = 300;
/** Far above any season, and a bound on what one account stores. */
export const RACES_PER_PERSON_MAX = 60;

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
  raceOn: z.string().trim().refine(isDay, "not a day"),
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
