import { describe, expect, it } from "vitest";
import { nameAddress, withoutDrawnLetters } from "@/modules/runner-profile/domain/address";
import { bestsOf, eachRaceOnce, isEditionOf, lastTimeAt, paceOfBest, seriesOf, sumOfRaces, withoutEdition } from "@/modules/runner-profile/domain/history";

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

  it("a race's name is the one it has every year: neither the year nor which edition it is (§1193)", () => {
    for (const typed of ["Semimaraton Exemplu", " Semimaraton  Exemplu 2026", "2026 – Semimaraton Exemplu", "Semimaraton Exemplu, ediția a 5-a", "Semimaraton Exemplu (ediţia a V-a, 2026)", "Semimaraton Exemplu - a 5-a ediție", "Semimaraton Exemplu: 5th edition", "Semimaraton Exemplu, edition 5"]) expect(withoutEdition(typed), typed).toBe("Semimaraton Exemplu");
    // A length, a day, a cup's own number and a season are of the name; and so is a year, where it is all there is.
    for (const typed of ["Exemplu 10 km", "Crosul 1 Decembrie", "Cupa Exemplu V", "Exemplu 2026x", "Ediția de iarnă", "2027"]) expect(withoutEdition(typed), typed).toBe(typed);
    const on = (name: string, raceOn: string) => ({ name, raceOn });
    expect(isEditionOf(on("Crosul Exemplu 2026", "2026-10-04"), on("crosul exemplu, ediția a 4-a", "2025-10-05"))).toBe(true);
    expect([on("Crosul Exemplu", "2026-05-01"), on("Crosul de Iarnă", "2025-10-05")].map((other) => isEditionOf(on("Crosul Exemplu", "2026-10-04"), other))).toEqual([false, false]);
  });

  it("each race once, as it was the last time, for the next edition to be told from (§1193)", () => {
    const on = (id: string, name: string, raceOn: string) => ({ id, name, raceOn });
    expect(eachRaceOnce([on("1", "Crosul Exemplu 2026", "2026-10-04"), on("2", "Șaua Exemplu", "2024-05-01"), on("3", "Crosul Exemplu 2025", "2025-10-05"), on("4", "Semi Exemplu, ediția a 2-a", "2025-03-30")], "ro")).toEqual([
      { id: "1", name: "Crosul Exemplu", year: "2026" },
      { id: "4", name: "Semi Exemplu", year: "2025" },
      { id: "2", name: "Șaua Exemplu", year: "2024" },
    ]);
  });

  it("a race of more years than one is a series: each edition against the last one with a time, and the best of them (§1193)", () => {
    const at = (name: string, raceOn: string, resultSeconds: number | null, { metres = 10_000, goalSeconds = null }: { metres?: number | null; goalSeconds?: number | null } = {}) => ({ ...race(name, metres, resultSeconds), raceOn, goalSeconds });
    const read = (...races: ReturnType<typeof at>[]) => seriesOf(races, "2027-01-15").map(({ name, editions }) => [name, editions.map(({ race: { raceOn }, by, since, best }) => [raceOn.slice(0, 4), by, since, ...(best ? ["best"] : [])])]);
    const cross = [at("Crosul Exemplu 2024", "2024-10-06", 3185), at("Crosul Exemplu", "2026-10-04", 2910), at("Crosul Exemplu, ediția a 9-a", "2025-10-05", null), at("Crosul Exemplu", "2023-10-01", 3000)];
    // The year with no time is stepped over, a slower year says so, and the first has nothing before it.
    expect(read(...cross)).toEqual([["Crosul Exemplu", [["2026", -275, "2024", "best"], ["2025", null, null], ["2024", 185, "2023"], ["2023", null, null]]]]);
    // One still ahead is measured by what its runner wants of it, and is never the best; it goes before the ones that are only behind.
    const ahead = at("Crosul Exemplu", "2027-10-03", null, { goalSeconds: 2820 });
    const winter = [at("Gerul Exemplu", "2027-01-30", null), at("Gerul Exemplu", "2026-01-31", 6270, { metres: 21_600 })];
    const spring = [at("Alergarea Exemplu", "2026-12-05", 1300), at("Alergarea Exemplu", "2025-12-06", 1300)];
    const all = read(...spring, ...cross, ahead, ...winter);
    expect(all.map(([name]) => name)).toEqual(["Gerul Exemplu", "Crosul Exemplu", "Alergarea Exemplu"]);
    expect(all[1][1][0]).toEqual(["2027", -90, "2026"]);
    expect(all[0][1]).toEqual([["2027", null, null], ["2026", null, null]]);
    expect(all[2][1]).toEqual([["2026", 0, "2025", "best"], ["2025", null, null, "best"]]);
    // Two lengths under one name are not set against each other, and no time is the best of both.
    expect(read(at("Trail Exemplu", "2026-06-01", 9000, { metres: 30_000 }), at("Trail Exemplu", "2025-06-01", 4000, { metres: 12_000 }))).toEqual([["Trail Exemplu", [["2026", null, null], ["2025", null, null]]]]);
    // One year, twice in one, or never a time: nothing to read beside another.
    expect(read(at("O dată", "2026-06-01", 3000))).toEqual([]);
    expect(read(at("De două ori", "2026-06-01", 3000), at("De două ori", "2026-09-01", 2900))).toEqual([]);
    expect(read(at("Fără timp", "2026-06-01", null), at("Fără timp", "2027-06-01", null, { goalSeconds: 3000 }))).toEqual([]);
  });

  it("an address is the name; only one that ends in drawn letters is read as an old one", () => {
    expect([nameAddress("Ana Exemplu"), nameAddress("Ștefan-Țîru  Încăpățânatu"), nameAddress("Ana Exemplu", 2), nameAddress("李"), nameAddress("李", 3)]).toEqual(["ana-exemplu", "stefan-tiru-incapatanatu", "ana-exemplu-2", "alergator", "alergator-3"]);
    expect(nameAddress("Ana ".repeat(40)).length).toBeLessThanOrEqual(60);
    expect(withoutDrawnLetters("ana-exemplu-k3f9t")).toBe("ana-exemplu");
    // A last name of five letters, a number of two people, and letters no address was ever drawn from.
    for (const name of ["ana-marin", "ana-exemplu", "ana-exemplu-2", "ana-exemplu-12", "ana-exemplu-10l0o", "k3f9t"]) expect(withoutDrawnLetters(name), name).toBeNull();
  });
});
