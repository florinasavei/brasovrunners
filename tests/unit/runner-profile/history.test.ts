import { describe, expect, it } from "vitest";
import { nameAddress, withoutDrawnLetters } from "@/modules/runner-profile/domain/address";
import { bestsOf, lastTimeAt, sumOfRaces } from "@/modules/runner-profile/domain/history";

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
