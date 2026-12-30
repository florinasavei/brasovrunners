import { catalogueOf } from "@/i18n/catalogue";

const en = catalogueOf("en");
const ro = catalogueOf("ro");

/** What the privacy notice's `{{memberRaces}}` becomes (§1162): the zone section's own name, quoted, from the catalogue its tab reads. */
export function memberRacesClause(locale: string): string {
  return locale === "en" ? `“${en.Races.title}”` : `„${ro.Races.title}”`;
}

export function memberRacesMergeValues(locale: string): { memberRaces: string } {
  return { memberRaces: memberRacesClause(locale) };
}
