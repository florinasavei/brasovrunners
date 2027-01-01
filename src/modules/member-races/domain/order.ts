/** The orders a member may read the races they ran in (§1191; the owner, 2027-01-01: «la curse alergate vreau să am ceva filtrare și sortare»). */
export const RACE_ORDERS = ["newest", "oldest", "longest", "fastest"] as const;
export type RaceOrder = (typeof RACE_ORDERS)[number];

/** What the address asks for (`?sort=`), or null for an address that asks nothing. */
export const readRaceOrder = (value: string | string[] | undefined): RaceOrder | null => RACE_ORDERS.find((order) => order === value) ?? null;

type Ran = { raceOn: string; metres: number | null; resultSeconds: number | null; paceSeconds: number | null };

/** Seconds a kilometre: as they wrote it, else from the time and the distance. */
const paceOf = ({ metres, resultSeconds, paceSeconds }: Ran) => paceSeconds ?? (metres && resultSeconds ? (resultSeconds * 1000) / metres : null);

/** A race that does not say what the order asks stands after those that do, and of two alike the later is first. */
export function inOrder<Race extends Ran>(races: readonly Race[], order: RaceOrder): Race[] {
  const latest = (one: Race, other: Race) => other.raceOn.localeCompare(one.raceOn);
  const least = (figure: (race: Race) => number | null) => (one: Race, other: Race) => (figure(one) ?? Number.MAX_VALUE) - (figure(other) ?? Number.MAX_VALUE) || latest(one, other);
  const by = {
    newest: latest,
    oldest: (one: Race, other: Race) => latest(other, one),
    longest: least((race) => race.metres && -race.metres),
    fastest: least(paceOf),
  } as const;
  return [...races].sort(by[order]);
}
