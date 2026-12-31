import { catalogueOf } from "@/i18n/catalogue";

const en = catalogueOf("en");
const ro = catalogueOf("ro");

/** What the privacy notice's `{{runnerProfile}}` becomes (§1176): the profile's own heading in the members' zone, quoted, from the catalogue its page reads. */
export function runnerProfileClause(locale: string): string {
  return locale === "en" ? `“${en.RunnerProfile.title}”` : `„${ro.RunnerProfile.title}”`;
}

export function runnerProfileMergeValues(locale: string): { runnerProfile: string } {
  return { runnerProfile: runnerProfileClause(locale) };
}
