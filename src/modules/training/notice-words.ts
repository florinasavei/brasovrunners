import { catalogueOf } from "@/i18n/catalogue";

const en = catalogueOf("en");
const ro = catalogueOf("ro");

/**
 * What the privacy notice's `{{trainingPlans}}` becomes (§1162): the section's own name in the members' zone, quoted, read
 * from the catalogue its tab reads, so the approved sentence names what a member sees.
 */
export function trainingPlansClause(locale: string): string {
  return locale === "en" ? `“${en.Training.title}”` : `„${ro.Training.title}”`;
}

/** The notice's merge value, beside the shop's on the legal pages. */
export function trainingPlansMergeValues(locale: string): { trainingPlans: string } {
  return { trainingPlans: trainingPlansClause(locale) };
}
