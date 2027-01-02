import { catalogueOf } from "@/i18n/catalogue";

const en = catalogueOf("en");
const ro = catalogueOf("ro");

/** What the privacy notice's `{{stravaLink}}` becomes (§1172): the card's own heading in the members' zone, quoted, from the catalogue its page reads. */
export function stravaLinkClause(locale: string): string {
  return locale === "en" ? `“${en.Training.strava.title}”` : `„${ro.Training.strava.title}”`;
}

/** …and its `{{stravaSports}}` (§1195): the card's words over the choice of sports. */
export function stravaSportsClause(locale: string): string {
  return locale === "en" ? `“${en.Training.strava.show}”` : `„${ro.Training.strava.show}”`;
}

/** …and its `{{stravaWriting}}` (§1199): the press on a workout done. */
export function stravaWritingClause(locale: string): string {
  return locale === "en" ? `“${en.Training.strava.write.title}”` : `„${ro.Training.strava.write.title}”`;
}

export function stravaLinkMergeValues(locale: string): { stravaLink: string; stravaSports: string; stravaWriting: string } {
  return { stravaLink: stravaLinkClause(locale), stravaSports: stravaSportsClause(locale), stravaWriting: stravaWritingClause(locale) };
}
