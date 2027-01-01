import { groupRaces, sameNameKey, type ShownRace } from "./races";

type Written = ShownRace & { place: string | null; metres: number | null; link: string | null; slug: string | null; cancelled: boolean };
type OfTheClub = { id: string; name: string; raceOn: string; place: string | null; metres: number | null; slug: string };

/**
 * A race on the members' common calendar (§1192), told once: what it is, and who goes. `clubId` is the event of a race the site lists now; `mine`,
 * whether its reader wrote it down, `named`, whether the others read their name here. `lengths`, every length somebody runs there.
 */
export type CommonRace<T extends Written> = { id: string; clubId: string | null; name: string; raceOn: string; place: string | null; lengths: number[]; link: string | null; slug: string | null; cancelled: boolean; people: T[]; mine: boolean; named: boolean };

/**
 * The club's coming races and the ones members ticked «Publică», by day (§1192). A race of the club's that somebody typed by hand, on its day and
 * under its name, is the club's; what the first to write a race left out is taken from the next who did not. `own` is the reader's, ticked or
 * not: it only says «mergi și tu» to them, and puts nothing here.
 */
export function commonRaces<T extends Written>({ shown, club, own, reader }: { shown: readonly T[]; club: readonly OfTheClub[]; own: readonly ShownRace[]; reader: string }): CommonRace<T>[] {
  const byName = new Map(club.map((race) => [`${race.raceOn}|${sameNameKey(race.name)}`, race.id]));
  const placed = <Race extends ShownRace>(races: readonly Race[]) => races.map((race) => ({ ...race, eventId: race.eventId ?? byName.get(`${race.raceOn}|${sameNameKey(race.name)}`) ?? null }));
  const mine = new Set(groupRaces(placed(own)).map(({ key }) => key));
  const clubById = new Map(club.map((race) => [race.id, race]));
  const groups = groupRaces(placed(shown));
  const written = groups.map(({ key, race, people }) => {
    const ofClub = clubById.get(key);
    const first = <Fact extends "place" | "link" | "slug">(fact: Fact) => people.map((one) => one[fact]).find((value) => value !== null) ?? null;
    return {
      id: race.id,
      clubId: ofClub?.id ?? null,
      name: ofClub?.name ?? race.name,
      raceOn: race.raceOn,
      place: ofClub ? ofClub.place : first("place"),
      lengths: lengthsOf([...(ofClub ? [ofClub.metres] : []), ...people.map(({ metres }) => metres)]),
      link: first("link"),
      slug: ofClub?.slug ?? first("slug"),
      cancelled: race.cancelled,
      people: people as T[],
      mine: mine.has(key),
      named: people.some(({ personId }) => personId === reader),
    };
  });
  const told = new Set(groups.map(({ key }) => key));
  const waiting = club
    .filter(({ id }) => !told.has(id))
    .map(({ id, name, raceOn, place, metres, slug }) => ({ id, clubId: id, name, raceOn, place, lengths: lengthsOf([metres]), link: null, slug, cancelled: false, people: [], mine: mine.has(id), named: false }));
  return [...written, ...waiting].sort((one, other) => one.raceOn.localeCompare(other.raceOn) || one.name.localeCompare(other.name, "ro"));
}

const lengthsOf = (all: readonly (number | null)[]) => [...new Set(all.filter((metres) => metres !== null))].sort((one, other) => one - other);

/** Where a race stands on the page, one's own and one of the others': what a day of the month leads to. The same race may stand in both lists. */
export const ownAnchor = ({ id }: { id: string }) => `race-${id}`;
export const commonAnchor = ({ id }: { id: string }) => `common-${id}`;

/** A race on the month of «Curse» (§1193): `at`, where its line stands. */
export type OnMonth = { id: string; at: string; name: string; raceOn: string; lengths: readonly number[]; mine: boolean };

/** Every race its reader wrote, run or ahead, and the others' beside them: theirs first on a day of both, for a day leads to its first. */
export const onMonth = (own: readonly { id: string; name: string; raceOn: string; metres: number | null }[], common: readonly (Omit<OnMonth, "at"> & object)[]): OnMonth[] => [
  ...own.map(({ id, name, raceOn, metres }) => ({ id, at: ownAnchor({ id }), name, raceOn, lengths: lengthsOf([metres]), mine: true })),
  ...common.filter(({ mine }) => !mine).map(({ id, name, raceOn, lengths }) => ({ id, at: commonAnchor({ id }), name, raceOn, lengths, mine: false })),
];
