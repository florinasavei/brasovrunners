import { metresTyped } from "@/modules/member-races/domain/goal";
import { sameNameKey } from "@/modules/member-races/domain/races";

/** What a runner's page adds up from the races on it (§1178): of each only what was written, so a race with no time lends its kilometres alone. */
type Ran = { metres: number | null; resultSeconds: number | null; elevationMetres: number | null };

export function sumOfRaces(races: readonly Ran[]) {
  const sum = (of: (race: Ran) => number | null) => races.reduce((all, race) => all + (of(race) ?? 0), 0);
  return { metres: sum((race) => race.metres), seconds: sum((race) => race.resultSeconds), elevationMetres: sum((race) => race.elevationMetres) };
}

type Named = { personalBest: string | null; metres: number | null; resultSeconds: number | null; paceSeconds?: number | null };

/** Two halves are measured a little apart and are one distance; a race with none written may be any. */
const sameDistance = (one: Named, other: Named) => one.metres === null || other.metres === null || Math.abs(one.metres - other.metres) <= 0.1 * Math.max(one.metres, other.metres);
const words = (race: Named) => (race.personalBest ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** «PB la 10 km: 48:20» — words, then a time as a results sheet writes it: two figures are minutes and seconds. */
const WITH_ITS_TIME = /^(.*?[^\s:,(–-])[\s:,(–-]+((?:\d{1,2}:)?[0-5]?\d:[0-5]\d)\)?$/;

/** The race as its best tells it (§1184): one run on the way of a longer race has its own time behind its words, and is as long as they say. */
function toldByItsBest<Race extends Named>(race: Race): Race {
  const [, said, time] = WITH_ITS_TIME.exec((race.personalBest ?? "").trim()) ?? [];
  if (!time) return race;
  const kilometres = /(\d{1,3}(?:[.,]\d{1,3})?)\s*k/i.exec(said);
  return { ...race, personalBest: said, resultSeconds: time.split(":").reduce((all, part) => all * 60 + Number(part), 0), metres: kilometres && metresTyped(kilometres[1]), paceSeconds: null };
}

/** A best's pace, in seconds a kilometre: the one its runner wrote, or its time over its distance (§1184; the owner: «la PB-uri pune și pace-ul»). */
export const paceOfBest = ({ paceSeconds, resultSeconds, metres }: Named): number | null => paceSeconds ?? (resultSeconds !== null && metres ? (resultSeconds * 1000) / metres : null);

/**
 * The bests their runner named on a race («PB la 5 km»), the shortest first. The same words at the same distance on two races are one
 * best that was beaten: the faster stands. Nothing is reckoned a best that nobody called one: a trail's ten kilometres say little of a road's.
 */
export function bestsOf<Race extends Named>(races: readonly Race[]): Race[] {
  const bests: Race[] = [];
  for (const race of races.map(toldByItsBest)) {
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
