import { describe, expect, it } from "vitest";
import { commonRaces, onMonth } from "@/modules/member-races/domain/common";

/** BR-REQ-039-01 (§1192) — the members' common calendar: each race once, who goes to it, and what its reader has to do with it. */
const race = (id: string, name: string, raceOn: string, personId: string, over: object = {}) => ({ id, name, raceOn, personId, eventId: null as string | null, place: null as string | null, metres: null as number | null, link: null as string | null, slug: null as string | null, cancelled: false, ...over });
const club = [{ id: "cross", name: "Crosul Clubului", raceOn: "2027-05-01", place: "Sub Tâmpa", metres: 10000, slug: "crosul" }];
const common = (shown: ReturnType<typeof race>[], own: ReturnType<typeof race>[] = []) => commonRaces({ shown, club, own, reader: "ana" });

describe("the common race calendar (§1192)", () => {
  it("holds the club's races and the members' by day, each once, and nobody's name at one nobody shows", () => {
    const races = common([race("1", "Cursa de Toamnă", "2027-09-11", "dan"), race("2", "Cursa Exemplu", "2027-04-11", "dan"), race("3", "cursa  exemplu!", "2027-04-11", "ana")]);
    expect(races.map(({ name, people }) => [name, people.map(({ personId }) => personId)])).toEqual([["Cursa Exemplu", ["dan", "ana"]], ["Crosul Clubului", []], ["Cursa de Toamnă", ["dan"]]]);
  });

  it("takes a race of the club's typed by hand for the club's, whoever typed it", () => {
    const [cross, ...more] = common([race("1", "crosul clubului", "2027-05-01", "dan", { place: "altundeva" })], [race("9", "Crosul clubului", "2027-05-01", "ana")]);
    expect(more).toEqual([]);
    expect(cross).toMatchObject({ clubId: "cross", name: "Crosul Clubului", place: "Sub Tâmpa", slug: "crosul", mine: true, named: false });
  });

  it("fills what the first left out from the next, and tells every length run there", () => {
    const [one] = common([race("1", "Cursa Exemplu", "2027-04-11", "dan", { metres: 21100 }), race("2", "Cursa Exemplu", "2027-04-11", "ana", { metres: 10000, place: "Brașov", link: "https://example.test/cursa" })]);
    expect(one).toMatchObject({ id: "1", clubId: null, place: "Brașov", link: "https://example.test/cursa", lengths: [10000, 21100], named: true });
  });

  it("tells its reader where they go, and adds nothing of theirs that they keep to themselves", () => {
    const own = [race("8", "Cursa Exemplu", "2027-04-11", "ana"), race("9", "Doar a mea", "2027-06-01", "ana")];
    expect(common([race("1", "Cursa Exemplu", "2027-04-11", "dan")], own).map(({ name, mine, named }) => [name, mine, named])).toEqual([["Cursa Exemplu", true, false], ["Crosul Clubului", false, false]]);
  });
});

describe("the month of «Curse» (§1193)", () => {
  it("holds its reader's own races, run and ahead, then the others' they have not written down, each leading to its line", () => {
    const own = [race("7", "Crosul de Ieri", "2026-10-04", "ana", { metres: 5000 }), race("8", "Cursa Exemplu", "2027-04-11", "ana")];
    expect(onMonth(own, common([race("1", "Cursa Exemplu", "2027-04-11", "dan", { metres: 21100 })], own))).toEqual([
      { id: "7", at: "race-7", name: "Crosul de Ieri", raceOn: "2026-10-04", lengths: [5000], mine: true },
      { id: "8", at: "race-8", name: "Cursa Exemplu", raceOn: "2027-04-11", lengths: [], mine: true },
      { id: "cross", at: "common-cross", name: "Crosul Clubului", raceOn: "2027-05-01", lengths: [10000], mine: false },
    ]);
  });
});
