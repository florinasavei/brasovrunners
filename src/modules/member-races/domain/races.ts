/** The members' races, pure (§1162): a goal's time as typed, and the same race written by several people told once. */

/** `1:55` or `1:55:30`, hours first; `0:48` is 48 minutes. Null for anything else. */
export function parseGoalTime(typed: string): number | null {
  const match = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/.exec(typed.trim());
  if (!match) return null;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
  return seconds > 0 ? seconds : null;
}

/** A name compared without case, marks, spaces or punctuation: «Cursa Exemplu» and «cursa  exemplu!» are one race. */
export function sameNameKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** Of a day's runs, the one that was the race (§1193): the nearest to its length, or the longest where no length is written. A warm-up is a run of that day too. */
export function runOfRace<Run extends { day: string; metres: number | null }>(runs: readonly Run[], { raceOn, metres }: { raceOn: string; metres: number | null }): Run | null {
  const apart = (run: Run) => (run.metres === null ? Number.MAX_VALUE : metres === null ? -run.metres : Math.abs(run.metres - metres));
  return runs.filter(({ day }) => day === raceOn).toSorted((one, other) => apart(one) - apart(other))[0] ?? null;
}

export type ShownRace = {
  id: string;
  eventId: string | null;
  name: string;
  raceOn: string;
  personId: string;
};

export type RaceGroup<T extends ShownRace> = { key: string; race: T; people: T[] };

/**
 * One group per race: the club's own by its event, any other by its day and its name. The first written tells the race's
 * facts; everybody's name stands under it, one person once. Kept in the order given (by day).
 */
export function groupRaces<T extends ShownRace>(races: readonly T[]): RaceGroup<T>[] {
  const groups = new Map<string, RaceGroup<T>>();
  for (const race of races) {
    const key = race.eventId ?? `${race.raceOn}|${sameNameKey(race.name)}`;
    const group = groups.get(key);
    if (!group) groups.set(key, { key, race, people: [race] });
    else if (!group.people.some((one) => one.personId === race.personId)) group.people.push(race);
  }
  return [...groups.values()];
}
