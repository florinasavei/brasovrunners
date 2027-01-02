import { type TrainingWords, whenWords } from "@/modules/training/workout-words";
import { workoutSign } from "@/modules/watch/domain/sign";
import { CLUB_NAME, CLUB_SHORT_NAME } from "@/theme/brand";

/** What of a workout stands in the description of its run on Strava (§1199): `at` is when it, or what its runner wrote of it, last changed. */
export type ToldThere = { day: string; title: string; note: string | null; at: Date };

/** Long enough for a title, a comment and the words around them (`WORKOUT_TITLE_MAX`, `LOG_NOTE_MAX`). */
export const WORDS_THERE_MAX = 800;

const LAST = ` · ${CLUB_NAME}`;

/**
 * The workout's sign and its name as the watch's calendar has them (§1178), the comment, and when it last changed, the club's name at the
 * end. By the first and the last of these the next ones find where these stand.
 */
export function wordsThere({ day, title, note, at }: ToldThere, locale: string, t: TrainingWords): string {
  return [`${workoutSign(day)} ${title}`, ...(note ? [note] : []), `${t("when.changed", { when: whenWords(at, locale) })}${LAST}`].join("\n");
}

/** A description with our words in it: in the place of those put there before, else after what its person wrote, which stays as it was. Pure. */
export function withWords(there: string, ours: string): string {
  const lines = there.split(/\r?\n/);
  const from = lines.findIndex((line) => line.startsWith(`[${CLUB_SHORT_NAME}-`));
  const to = from < 0 ? -1 : lines.findIndex((line, at) => at > from && line.endsWith(LAST));
  if (to < 0) return [there.trimEnd(), ours].filter(Boolean).join("\n\n");
  return [...lines.slice(0, from), ours, ...lines.slice(to + 1)].join("\n");
}
