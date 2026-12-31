import { sameNameKey } from "@/modules/member-races/domain/races";

/** What a runner's page adds up from the races on it (§1178): of each only what was written, so a race with no time lends its kilometres alone. */
type Ran = { metres: number | null; resultSeconds: number | null; elevationMetres: number | null };

export function sumOfRaces(races: readonly Ran[]) {
  const sum = (of: (race: Ran) => number | null) => races.reduce((all, race) => all + (of(race) ?? 0), 0);
  return { metres: sum((race) => race.metres), seconds: sum((race) => race.resultSeconds), elevationMetres: sum((race) => race.elevationMetres) };
}

type Named = { personalBest: string | null; metres: number | null; resultSeconds: number | null };

/** Two halves are measured a little apart and are one distance; a race with none written may be any. */
const sameDistance = (one: Named, other: Named) => one.metres === null || other.metres === null || Math.abs(one.metres - other.metres) <= 0.1 * Math.max(one.metres, other.metres);
const words = (race: Named) => (race.personalBest ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * The bests their runner named on a race («PB la 5 km»), the shortest first. The same words at the same distance on two races are one
 * best that was beaten: the faster stands. Nothing is reckoned a best that nobody called one: a trail's ten kilometres say little of a road's.
 */
export function bestsOf<Race extends Named>(races: readonly Race[]): Race[] {
  const bests: Race[] = [];
  for (const race of races) {
    if (!words(race)) continue;
    const at = bests.findIndex((best) => words(best) === words(race) && sameDistance(best, race));
    if (at === -1) bests.push(race);
    else if ((race.resultSeconds ?? Infinity) < (bests[at].resultSeconds ?? Infinity)) bests[at] = race;
  }
  return bests.sort((one, other) => (one.metres ?? Infinity) - (other.metres ?? Infinity) || 0);
}

const raceKey = (name: string) => sameNameKey(name.replace(/\b20\d\d\b/g, ""));

/**
 * The same race the last year its runner has a time at it, so that one edition is read beside another (§1178; the owner: «ca să pot să
 * compar în anul care vine»): the same name, a year written in it aside, over about the same distance. `races` come the latest first.
 */
export function lastTimeAt<Race extends Named & { name: string; raceOn: string }>(races: readonly Race[], race: Race): Race | null {
  return races.find((other) => other.raceOn.slice(0, 4) < race.raceOn.slice(0, 4) && other.resultSeconds !== null && raceKey(other.name) === raceKey(race.name) && sameDistance(other, race)) ?? null;
}
