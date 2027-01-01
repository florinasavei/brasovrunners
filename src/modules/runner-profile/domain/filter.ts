import { DISTANCE_BANDS, type DistanceBand, distanceBand } from "@/modules/events/domain/listing-filter";

/**
 * What the races on a runner's page are narrowed by (§1178; the owner, 2026-12-31: «vreau tree view pe ani și filtre»): a word of what each
 * was, how long it was, whether it was a best, and its year — offered at «Curse alergate» (§1191), since a page has its years as folds. One
 * choice of each, held in the address, and each narrows what the others left.
 */
export type RaceFilter = { kind: string | null; distance: DistanceBand | null; best: boolean; year: string | null };
export const NO_RACE_FILTER: RaceFilter = { kind: null, distance: null, best: false, year: null };

export type Filtered = { raceOn: string; kind: string | null; metres: number | null; personalBest: string | null };

const plain = (word: string) => word.trim().replace(/\s+/g, " ");
const spelled = (word: string) => plain(word).toLocaleLowerCase("ro");

/** «Semimaraton, trail» says two things of a race: each is looked for by itself, however its letters were typed. */
const written = (race: Filtered) => (race.kind ?? "").split(",").map(plain).filter(Boolean);
const wordsOf = (race: Filtered) => written(race).map(spelled);

/** By the whole kilometre: a watch that measured 5,02 km ran a five, and 21,35 km a half. */
const bandOf = ({ metres }: Filtered) => (metres === null ? null : distanceBand(Math.max(1, Math.round(metres / 1000)) * 1000));

const wasBest = (race: Filtered) => Boolean(race.personalBest?.trim());
const yearOf = ({ raceOn }: Filtered) => raceOn.slice(0, 4);

export function narrowed<Race extends Filtered>(races: readonly Race[], { kind, distance, best, year }: RaceFilter): Race[] {
  return races.filter((race) => (kind === null || wordsOf(race).includes(kind)) && (distance === null || bandOf(race) === distance) && (!best || wasBest(race)) && (year === null || yearOf(race) === year));
}

type Query = { [name: string]: string | string[] | undefined };

/** What the address asks for; a word no race on the page carries asks nothing. */
export function readRaceFilter(query: Query | undefined, races: readonly Filtered[]): RaceFilter {
  const asked = (name: string) => [query?.[name]].flat()[0] ?? "";
  const kind = spelled(asked("kind"));
  return {
    kind: races.some((race) => wordsOf(race).includes(kind)) ? kind : null,
    distance: DISTANCE_BANDS.find((band) => band === asked("distance")) ?? null,
    best: asked("best") === "1",
    year: races.some((race) => yearOf(race) === asked("year")) ? asked("year") : null,
  };
}

/** The filter as its address carries it: nothing for what is not chosen. */
export const filterQuery = ({ kind, distance, best, year }: RaceFilter): Record<string, string> => ({ ...(kind !== null ? { kind } : {}), ...(distance !== null ? { distance } : {}), ...(best ? { best: "1" } : {}), ...(year !== null ? { year } : {}) });

export type RaceChoice = { on: boolean; count: number };
const KINDS_MOST = 8;

/**
 * The choices worth offering, each with how many races it would leave beside the others already made, so none leads to an empty page. A
 * word must stand on two races and not on all, and one distance or a page of nothing but bests divides nothing; a choice already made is
 * always there to be taken back.
 */
export function raceChoices(races: readonly Filtered[], filter: RaceFilter) {
  const left = <Key extends keyof RaceFilter>(name: Key, value: RaceFilter[Key]) => narrowed(races, { ...filter, [name]: value }).length;
  const divides = (count: number, least: number) => count >= least && count < races.length;
  const offered = <Choice extends RaceChoice>(all: Choice[]) => all.filter(({ on, count }) => on || count > 0);

  // Each as its runner last wrote it; of two on as many races, the one met first on the page.
  const labels = new Map<string, string>();
  for (const word of races.flatMap(written)) if (!labels.has(spelled(word))) labels.set(spelled(word), word);
  const kinds = [...labels]
    .map(([value, label]) => ({ value, label, races: races.filter((race) => wordsOf(race).includes(value)).length }))
    .filter(({ value, races: count }) => value === filter.kind || divides(count, 2))
    .sort((one, other) => other.races - one.races)
    .slice(0, KINDS_MOST);
  const bands = DISTANCE_BANDS.filter((band) => races.some((race) => bandOf(race) === band));
  const bests = races.filter(wasBest).length;
  const years = [...new Set(races.map(yearOf))].sort().reverse();
  return {
    kinds: offered(kinds.map(({ value, label }) => ({ value, label, on: value === filter.kind, count: left("kind", value) }))),
    distances: offered(bands.length > 1 || filter.distance !== null ? bands.map((value) => ({ value, on: value === filter.distance, count: left("distance", value) })) : []),
    best: offered(filter.best || divides(bests, 1) ? [{ value: true, on: filter.best, count: left("best", true) }] : []),
    years: offered(years.length > 1 ? years.map((value) => ({ value, on: value === filter.year, count: left("year", value) })) : []),
  };
}
