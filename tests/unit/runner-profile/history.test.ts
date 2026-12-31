import { describe, expect, it } from "vitest";
import { nameAddress, withoutDrawnLetters } from "@/modules/runner-profile/domain/address";
import { bestsOf, lastTimeAt, paceOfBest, sumOfRaces } from "@/modules/runner-profile/domain/history";

/** BR-REQ-038-01 (§1178) — a runner's page: what its races come to, which of them are bests, and the address that is a name. */
const race = (name: string, metres: number | null, resultSeconds: number | null, personalBest: string | null = null, elevationMetres: number | null = null) => ({ name, metres, resultSeconds, personalBest, elevationMetres });

describe("a runner's history (§1178)", () => {
  it("adds up what was written, and nothing for what was not", () => {
    expect(sumOfRaces([race("a", 5020, 1282, null, 15), race("b", null, 3600), race("c", 21_100, null, null, 1200)])).toEqual({ metres: 26_120, seconds: 4882, elevationMetres: 1215 });
    expect(sumOfRaces([])).toEqual({ metres: 0, seconds: 0, elevationMetres: 0 });
  });

  it("the bests are the ones their runner named, the shortest first, each as it stands today", () => {
    const names = (...races: ReturnType<typeof race>[]) => bestsOf(races).map(({ name }) => name);
    // The latest first, as the page has them. The faster stands, whichever year it was run in.
    expect(names(race("semi 2026", 21_350, 6028, "PB la semimaraton"), race("cinci 2026", 5020, 1282, "PB la 5 km"), race("semi 2025", 21_097, 6570, "pb la  Semimaraton"), race("trail", 10_260, 4159), race("cinci 2024", 5000, 1270, "PB la 5 km"))).toEqual(["cinci 2024", "semi 2026"]);
    // «PB» and nothing else, at two distances, is two bests; with no time written, whichever has one.
    expect(names(race("zece", 10_000, 2700, "PB"), race("cinci", 5000, 1300, "PB"))).toEqual(["cinci", "zece"]);
    expect(names(race("fara timp", 5000, null, "PB"), race("cu timp", 5000, 1300, "PB"))).toEqual(["cu timp"]);
    expect(names(race("fara distanta", null, 1300, "Cel mai bun kilometru"), race("cinci", 5000, 1300, "PB la 5 km"))).toEqual(["cinci", "fara distanta"]);
    expect(names(race("a", 5000, 1300), race("b", 5000, 1200, "  "))).toEqual([]);
  });

  it("a best run on the way of a longer race has its own time and its own distance (§1184)", () => {
    const told = (...races: ReturnType<typeof race>[]) => bestsOf(races).map(({ name, personalBest, metres, resultSeconds }) => [name, personalBest, metres, resultSeconds]);
    const [half, five] = [race("semi", 20_440, 6300, "PB la 10 km: 48:20"), race("cinci", 5020, 1282, "PB la 5 km")];
    expect(told(race("semi mai bun", 21_350, 6028, "PB la semimaraton"), half, five)).toEqual([
      ["cinci", "PB la 5 km", 5020, 1282],
      ["semi", "PB la 10 km", 10_000, 2900],
      ["semi mai bun", "PB la semimaraton", 21_350, 6028],
    ]);
    // Ten kilometres run by themselves beat it, or do not.
    expect(told(race("zece", 10_020, 2700, "PB la 10 km"), half)).toEqual([["zece", "PB la 10 km", 10_020, 2700]]);
    expect(told(race("zece", 10_020, 2950, "PB la 10 km"), half)).toEqual([["semi", "PB la 10 km", 10_000, 2900]]);
    // However its runner sets the time down; with no kilometres in the words, the distance is not known.
    for (const typed of ["PB la 10K 48:20", "PB la 10K – 48:20", "PB la 10K (48:20)", "PB la 10K, 48:20"]) expect(told(race("semi", 21_350, 6028, typed)), typed).toEqual([["semi", "PB la 10K", 10_000, 2900]]);
    expect(told(race("maraton", 42_195, 14_000, "PB la semimaraton: 1:39:05"))).toEqual([["maraton", "PB la semimaraton", null, 5945]]);
    expect(told(race("cinci", 5000, 1300, "Cel mai rapid kilometru: 3:58"))).toEqual([["cinci", "Cel mai rapid kilometru", null, 238]]);
    // A figure that is no time behind the words is one of the words.
    expect(told(race("cinci", 5000, 1300, "PB la 5 km, în 2026"), race("zece", 10_000, 2700, "48:20"))).toEqual([["cinci", "PB la 5 km, în 2026", 5000, 1300], ["zece", "48:20", 10_000, 2700]]);
  });

  it("a best's pace is the one its runner wrote, or its time over its distance (§1184)", () => {
    const paces = (...races: (ReturnType<typeof race> & { paceSeconds?: number })[]) => bestsOf(races).map(paceOfBest);
    // The race's own pace is not the pace of the ten kilometres run on its way.
    expect(paces({ ...race("cinci", 5000, 1300, "PB la 5 km"), paceSeconds: 258 }, { ...race("semi", 20_440, 6300, "PB la 10 km: 48:20"), paceSeconds: 308 }, race("semi mai bun", 21_000, 6300, "PB la semimaraton"))).toEqual([258, 290, 300]);
    expect(paces(race("fara timp", 5000, null, "PB"), race("fara distanta", null, 1300, "Cel mai bun kilometru"))).toEqual([null, null]);
  });

  it("the same race in an earlier year, the latest with a time, whatever year is written in its name", () => {
    const at = (name: string, raceOn: string, resultSeconds: number | null, metres: number | null = 21_100) => ({ ...race(name, metres, resultSeconds), raceOn });
    const now = at("Semimaraton Exemplu 2027", "2027-01-23", 5900, 21_350);
    const last = at("Semimaratón  exemplu", "2026-01-31", 6028);
    // The one of 2025 had no time, the ten kilometres of the same day are another race, and so is another name.
    const races = [now, at("Semimaraton Exemplu", "2026-06-01", 5000, 10_000), last, at("Semimaraton Exemplu 2025", "2025-01-25", null), at("Semimaraton Exemplu 2024", "2024-01-27", 6400), at("Crosul Exemplu", "2023-01-01", 1)];
    expect(lastTimeAt(races, now)).toBe(last);
    expect(lastTimeAt(races, last)).toBe(races[4]);
    expect(lastTimeAt(races, races[4])).toBeNull();
    // Twice in one year is one year.
    expect(lastTimeAt([at("Crosul Exemplu", "2026-12-19", 1300, 5000), at("Crosul Exemplu", "2026-11-14", 1400, 5000)], at("Crosul Exemplu", "2026-12-19", 1300, 5000))).toBeNull();
  });

  it("an address is the name; only one that ends in drawn letters is read as an old one", () => {
    expect([nameAddress("Ana Exemplu"), nameAddress("Ștefan-Țîru  Încăpățânatu"), nameAddress("Ana Exemplu", 2), nameAddress("李"), nameAddress("李", 3)]).toEqual(["ana-exemplu", "stefan-tiru-incapatanatu", "ana-exemplu-2", "alergator", "alergator-3"]);
    expect(nameAddress("Ana ".repeat(40)).length).toBeLessThanOrEqual(60);
    expect(withoutDrawnLetters("ana-exemplu-k3f9t")).toBe("ana-exemplu");
    // A last name of five letters, a number of two people, and letters no address was ever drawn from.
    for (const name of ["ana-marin", "ana-exemplu", "ana-exemplu-2", "ana-exemplu-12", "ana-exemplu-10l0o", "k3f9t"]) expect(withoutDrawnLetters(name), name).toBeNull();
  });
});
