import { catalogueOf } from "@/i18n/catalogue";

const en = catalogueOf("en");
const ro = catalogueOf("ro");

/** What the privacy notice's `{{memberWorkouts}}` becomes (§1171): the week's own heading in the members' zone, quoted, from the catalogue its page reads. */
export function memberWorkoutsClause(locale: string): string {
  return locale === "en" ? `“${en.Training.mine.title}”` : `„${ro.Training.mine.title}”`;
}

export function memberWorkoutsMergeValues(locale: string): { memberWorkouts: string } {
  return { memberWorkouts: memberWorkoutsClause(locale) };
}
