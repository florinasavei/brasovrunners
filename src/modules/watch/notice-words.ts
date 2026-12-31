import { catalogueOf } from "@/i18n/catalogue";

const en = catalogueOf("en");
const ro = catalogueOf("ro");

/** What the privacy notice's `{{garminLink}}` becomes (§1175): the card's own heading in the members' zone, quoted, from the catalogue its page reads. */
export function garminLinkClause(locale: string): string {
  return locale === "en" ? `“${en.Training.watch.title}”` : `„${ro.Training.watch.title}”`;
}

export function garminLinkMergeValues(locale: string): { garminLink: string } {
  return { garminLink: garminLinkClause(locale) };
}
