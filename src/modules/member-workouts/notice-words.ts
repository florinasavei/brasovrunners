import { catalogueOf } from "@/i18n/catalogue";

const en = catalogueOf("en");
const ro = catalogueOf("ro");

/** What the privacy notice's `{{memberWorkouts}}` becomes (§1171): the week's own heading in the members' zone, quoted, from the catalogue its page reads. */
export function memberWorkoutsClause(locale: string): string {
  return locale === "en" ? `“${en.Training.mine.title}”` : `„${ro.Training.mine.title}”`;
}

/** …and its `{{ownWorkoutsSeen}}` (§1195): the mark they wear on their coach's pages. */
export function ownWorkoutsSeenClause(locale: string): string {
  return locale === "en" ? `“${en.Training.by.ownOfRunner}”` : `„${ro.Training.by.ownOfRunner}”`;
}

export function memberWorkoutsMergeValues(locale: string): { memberWorkouts: string; ownWorkoutsSeen: string } {
  return { memberWorkouts: memberWorkoutsClause(locale), ownWorkoutsSeen: ownWorkoutsSeenClause(locale) };
}
