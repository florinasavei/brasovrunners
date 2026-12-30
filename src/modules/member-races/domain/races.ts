/** The members' races, pure (§1162): a goal's time as typed and as read, and the same race written by several people told once. */

/** `1:55` or `1:55:30`, hours first; `0:48` is 48 minutes. Null for anything else. */
export function parseGoalTime(typed: string): number | null {
  const match = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/.exec(typed.trim());
  if (!match) return null;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
  return seconds > 0 ? seconds : null;
}

export function formatGoalTime(seconds: number): string {
  const two = (value: number) => String(value).padStart(2, "0");
  const rest = seconds % 60;
  return `${Math.floor(seconds / 3600)}:${two(Math.floor((seconds % 3600) / 60))}${rest > 0 ? `:${two(rest)}` : ""}`;
}

/** A name compared without case, marks, spaces or punctuation: «Cursa Exemplu» and «cursa  exemplu!» are one race. */
export function sameNameKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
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
