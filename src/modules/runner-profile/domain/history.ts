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
const sameDistance = (one: Pick<Named, "metres">, other: Pick<Named, "metres">) => one.metres === null || other.metres === null || Math.abs(one.metres - other.metres) <= 0.1 * Math.max(one.metres, other.metres);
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

/** What a race's name changes from one year to the next: the year, and which edition it is («ediția a 5-a», «a V-a ediție», «5th edition»). */
const WHICH = String.raw`(?:[ivxl]+|\d{1,3})(?:-?a|st|nd|rd|th)?`;
const EDITION = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:20\d\d|edi[tțţ]ia\s+(?:a\s+)?${WHICH}|(?:a\s+)?${WHICH}\s+edi[tțţ]ie|edition\s+${WHICH}|${WHICH}\s+edition)(?![\p{L}\p{N}])`, "giu");

/** «Semimaraton Exemplu 2026, ediția a 5-a» is «Semimaraton Exemplu» every year; a name that is nothing but a year stays whole. */
export function withoutEdition(name: string): string {
  const bare = name
    .normalize("NFC")
    .replace(EDITION, " ")
    .replace(/\([\s,;:–—-]*\)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, "");
  return bare || name.trim();
}
const raceKey = (name: string) => sameNameKey(withoutEdition(name));
const yearOf = ({ raceOn }: { raceOn: string }) => raceOn.slice(0, 4);
type OfAYear = { name: string; raceOn: string };
/** One race in two years: what ties them is the name, and nothing is stored of it. */
export const isEditionOf = (one: OfAYear, other: OfAYear): boolean => yearOf(one) !== yearOf(other) && raceKey(one.name) === raceKey(other.name);

/**
 * The same race the last year its runner has a time at it, so that one edition is read beside another (§1178; the owner: «ca să pot să
 * compar în anul care vine»): the same name, a year written in it aside, over about the same distance. `races` come the latest first.
 */
export function lastTimeAt<Race extends Named & { name: string; raceOn: string }>(races: readonly Race[], race: { name: string; raceOn: string; metres: number | null }): Race | null {
  return races.find((other) => yearOf(other) < yearOf(race) && other.resultSeconds !== null && raceKey(other.name) === raceKey(race.name) && sameDistance(other, race)) ?? null;
}

/** Each race once, as it was the last time, by its name: what a new one may be an edition of. */
export function eachRaceOnce(races: readonly { id: string; name: string; raceOn: string }[], locale: string): { id: string; name: string; year: string }[] {
  const last = new Map<string, (typeof races)[number]>();
  for (const race of races.toSorted((one, other) => one.raceOn.localeCompare(other.raceOn))) last.set(raceKey(race.name), race);
  return [...last.values()].map((race) => ({ id: race.id, name: withoutEdition(race.name), year: yearOf(race) })).sort((one, other) => one.name.localeCompare(other.name, locale));
}

/** One year's running of a race. `by`: its time, or the one its runner wants, against the last year's they have (`since`) — below nought, faster. `best`: no other was faster. */
export type Edition<Race> = { race: Race; by: number | null; since: string | null; best: boolean };
export type Series<Race> = { name: string; editions: Edition<Race>[] };

/**
 * The races their runner has been at in more years than one, or means to be (§1193; the owner: «să am serii la curse… să văd cu cât m-am
 * îmbunătățit»): the nearest still ahead first, then the one run last; in each, the latest edition first. Told apart by name, as `lastTimeAt`
 * tells them, and only where there is a time to set beside another.
 */
export function seriesOf<Race extends Named & { name: string; raceOn: string; goalSeconds?: number | null }>(races: readonly Race[], today: string): Series<Race>[] {
  const latestFirst = races.toSorted((one, other) => other.raceOn.localeCompare(one.raceOn));
  const series = [...Map.groupBy(latestFirst, ({ name }) => raceKey(name)).values()].flatMap((same) => {
    const timed = same.flatMap((race) => (race.resultSeconds === null ? [] : [{ race, seconds: race.resultSeconds }]));
    if (timed.length === 0 || new Set(same.map(yearOf)).size < 2) return [];
    // Of two distances no time is the best of both.
    const best = timed.length > 1 && timed.every(({ race }) => sameDistance(race, timed[0].race)) ? Math.min(...timed.map(({ seconds }) => seconds)) : null;
    const editions = same.map((race): Edition<Race> => {
      const time = race.resultSeconds ?? race.goalSeconds ?? null;
      const before = time === null ? null : lastTimeAt(same, race);
      return { race, by: time !== null && before?.resultSeconds ? time - before.resultSeconds : null, since: before && yearOf(before), best: best !== null && race.resultSeconds === best };
    });
    return [{ name: withoutEdition(same[0].name), editions, ahead: same.findLast(({ raceOn }) => raceOn >= today)?.raceOn ?? null }];
  });
  // Already the one run last first: only those with an edition ahead are moved before the rest.
  return series.toSorted((one, other) => (one.ahead && other.ahead ? one.ahead.localeCompare(other.ahead) : Number(one.ahead === null) - Number(other.ahead === null))).map(({ name, editions }) => ({ name, editions }));
}
