import { describe, expect, it } from "vitest";
import { filterQuery, narrowed, NO_RACE_FILTER, raceChoices, readRaceFilter } from "@/modules/runner-profile/domain/filter";

/** BR-REQ-041-01 (§1178, §1191) — what a runner's races are narrowed by, on their page and at «Curse alergate», read from the page's address. */
const race = (kind: string | null, km: number | null, personalBest: string | null = null, year = "2026") => ({ raceOn: `${year}-05-10`, kind, metres: km === null ? null : km * 1000, personalBest });
const races = [race("5K, asfalt", 5.02, "PB la 5 km"), race("trail", 7.15), race(" Trail ,semimaraton", 21.75), race("semimaraton, asfalt", 21.35, "PB la semimaraton"), race(null, null), race("pistă", 25.69, "  ")];
const none = NO_RACE_FILTER;

describe("the portfolio's filters (§1178)", () => {
  it("reads one choice of each kind from the address, and nothing from what no race answers to", () => {
    expect(readRaceFilter({ kind: "  TRAIL ", distance: "FROM_10_TO_21", best: "1" }, races)).toEqual({ ...none, kind: "trail", distance: "FROM_10_TO_21", best: true });
    expect(readRaceFilter({ kind: ["semimaraton", "trail"], best: "da" }, races)).toEqual({ ...none, kind: "semimaraton" });
    for (const query of [undefined, {}, { kind: "" }, { kind: "ultra", distance: "toString" }, { kind: [] }]) expect(readRaceFilter(query, races)).toEqual(none);
    // What it writes it reads back, and an empty one leaves the address as it was.
    const chosen = { kind: "pistă", distance: "OVER_21", best: true, year: "2026" } as const;
    expect(readRaceFilter(filterQuery(chosen), races)).toEqual(chosen);
    expect(filterQuery(none)).toEqual({});
  });

  it("narrows by a word of the kind, by the whole kilometre a watch measured, and by a named best", () => {
    const at = (over: object) => narrowed(races, { ...none, ...over }).map((one) => races.indexOf(one));
    expect(at({})).toEqual([0, 1, 2, 3, 4, 5]);
    expect(at({ kind: "trail" })).toEqual([1, 2]);
    expect(at({ distance: "UP_TO_5" })).toEqual([0]);
    expect(at({ distance: "FROM_10_TO_21" })).toEqual([3]);
    expect(at({ distance: "OVER_21" })).toEqual([2, 5]);
    expect(at({ best: true })).toEqual([0, 3]);
    expect(at({ kind: "asfalt", best: true, distance: "UP_TO_5" })).toEqual([0]);
  });

  it("offers what divides the page, each with what it leaves beside the others, and always the way back", () => {
    const words = ({ kinds, distances, best }: ReturnType<typeof raceChoices>) => [...kinds.map(({ label, count, on }) => `${label} ${count}${on ? " x" : ""}`), ...distances.map(({ value, count, on }) => `${value} ${count}${on ? " x" : ""}`), ...best.map(({ count, on }) => `best ${count}${on ? " x" : ""}`)];
    expect(words(raceChoices(races, none))).toEqual(["asfalt 2", "trail 2", "semimaraton 2", "UP_TO_5 1", "FROM_5_TO_10 1", "FROM_10_TO_21 1", "OVER_21 2", "best 2"]);
    expect(words(raceChoices(races, { ...none, kind: "asfalt" }))).toEqual(["asfalt 2 x", "trail 2", "semimaraton 2", "UP_TO_5 1", "FROM_10_TO_21 1", "best 2"]);
    // A word of a single race, asked for by hand, is there to be taken off; so is one that leaves nothing.
    expect(words(raceChoices(races, { ...none, kind: "pistă", best: true }))).toEqual(["asfalt 2", "semimaraton 1", "pistă 0 x", "best 0 x"]);
    // Nothing that every race has, and nothing at all where there is one distance and no best.
    expect(words(raceChoices([race("trail", 20), race("trail", 21), race("trail", 19)], none))).toEqual([]);
    expect(raceChoices(Array.from({ length: 24 }, (_, index) => race(`fel ${index % 12}`, 10)), none).kinds).toHaveLength(8);
  });

  it("offers the years where there are more than one, the latest first, and narrows by one (§1191)", () => {
    const all = [race("trail", 20, null, "2025"), race("trail", 21), race("asfalt", 10, "PB la 10 km", "2025"), race("asfalt", 10)];
    const years = (filter: object) => raceChoices(all, { ...none, ...filter }).years.map(({ value, count, on }) => `${value} ${count}${on ? " x" : ""}`);
    expect(years({})).toEqual(["2026 2", "2025 2"]);
    expect(years({ year: "2025", best: true })).toEqual(["2025 1 x"]);
    expect(raceChoices(races, none).years).toEqual([]);
    expect(narrowed(all, { ...none, year: "2025", kind: "trail" })).toEqual([all[0]]);
    expect(readRaceFilter({ year: "2024" }, all)).toEqual(none);
    expect(readRaceFilter({ year: "2025" }, all)).toEqual({ ...none, year: "2025" });
  });
});
