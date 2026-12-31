import { catalogueOf } from "@/i18n/catalogue";

const en = catalogueOf("en");
const ro = catalogueOf("ro");

/** What the privacy notice's `{{runnerProfile}}` becomes (§1176): the profile's own heading in the members' zone, quoted, from the catalogue its page reads. */
export function runnerProfileClause(locale: string): string {
  return locale === "en" ? `“${en.RunnerProfile.title}”` : `„${ro.RunnerProfile.title}”`;
}

/** What `{{wantedRaces}}` becomes in the same paragraph (§1183): the heading the races still ahead stand under, in the zone and on the page. */
export function wantedRacesClause(locale: string): string {
  return locale === "en" ? `“${en.Races.mine}”` : `„${ro.Races.mine}”`;
}

export function runnerProfileMergeValues(locale: string): { runnerProfile: string; wantedRaces: string } {
  return { runnerProfile: runnerProfileClause(locale), wantedRaces: wantedRacesClause(locale) };
}
