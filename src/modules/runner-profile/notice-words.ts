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

/** What `{{profileWorkouts}}` becomes there (§1196): what the tick itself says the page shows of a workout. */
export function profileWorkoutsClause(locale: string): string {
  return (locale === "en" ? en : ro).RunnerProfile.workouts.shows;
}

/** …and `{{memberPicture}}` (§1196), in the middle of its sentence. */
export function memberPictureClause(locale: string): string {
  return locale === "en" ? "a picture of their own" : "o poză a lui";
}

export function runnerProfileMergeValues(locale: string): { runnerProfile: string; wantedRaces: string; profileWorkouts: string; memberPicture: string } {
  return { runnerProfile: runnerProfileClause(locale), wantedRaces: wantedRacesClause(locale), profileWorkouts: profileWorkoutsClause(locale), memberPicture: memberPictureClause(locale) };
}
