import { describe, expect, it } from "vitest";
import { clubRacesOf } from "@/modules/member-races/club-races";
import { groupRaces, parseGoalTime, type RaceToChoose, racesToChoose, runOfRace, sameNameKey, sameRace } from "@/modules/member-races/domain/races";
import { raceFieldsSchema } from "@/modules/member-races/fields";
import { readRaceOutcome } from "@/modules/member-races/outcome";

/** BR-REQ-060-01 (§1162) — the members' races' pure rules: a goal's time, one race told once, what a member may type. */
const typed = { name: "  Cursa   Exemplu ", raceOn: "2027-04-11", place: "", km: "21,1", link: "", goalTime: "", goalFinish: false, shown: false, goalShown: false };

describe("the members' races (§1162)", () => {
  it("reads a goal as hours and minutes", () => {
    expect(["1:55", "1:55:30", "0:48", "12:00"].map(parseGoalTime)).toEqual([6900, 6930, 2880, 43200]);
    expect(["", "0:00", "1:60", "115", "1.55", "sub 2 ore"].map(parseGoalTime)).toEqual([null, null, null, null, null, null]);
  });

  it("tells one race once, however it was typed, and one person once in it", () => {
    const race = (id: string, name: string, raceOn: string, personId: string, eventId: string | null = null) => ({ id, name, raceOn, personId, eventId });
    const groups = groupRaces([
      race("1", "Cursa Brașov", "2027-04-11", "ana"),
      race("2", "cursa brasov!", "2027-04-11", "dan"),
      race("3", "Cursa Brașov", "2027-04-11", "ana"),
      race("4", "Cursa Brașov", "2028-04-09", "ana"),
      race("5", "Crosul", "2027-05-01", "ana", "event"),
      race("6", "The Cross", "2027-05-01", "dan", "event"),
    ]);
    expect(groups.map((group) => group.people.map((one) => one.id))).toEqual([["1", "2"], ["4"], ["5", "6"]]);
    expect(sameNameKey("Cursa — Brașov 21 K")).toBe("cursabrasov21k");
  });

  const wanted = (id: string, personId: string, over: Partial<RaceToChoose> = {}): RaceToChoose => ({ id, personId, eventId: null, name: "Cursa Brașov", raceOn: "2027-04-11", metres: 21_100, cancelled: false, ...over });

  it("two people's lines are one race by the club's event, or by the day and the name (§1199)", () => {
    const ana = wanted("1", "ana");
    expect(sameRace(ana, wanted("2", "dan", { name: "cursa brasov!" }))).toBe(true);
    expect(sameRace(ana, wanted("2", "dan", { raceOn: "2027-04-12" }))).toBe(false);
    expect(sameRace(ana, wanted("2", "dan", { name: "Crosul" }))).toBe(false);
    expect(sameRace(wanted("1", "ana", { eventId: "event" }), wanted("2", "dan", { eventId: "event", name: "The Cross" }))).toBe(true);
  });

  it("a plan may lead to a race still ahead: the coach's own first, then each of the others' once (§1199)", () => {
    const own = [wanted("mine", "coach"), wanted("run", "coach", { raceOn: "2026-10-04" }), wanted("off", "coach", { name: "Anulata", cancelled: true })];
    const shown = [
      wanted("mine", "coach"),
      wanted("same", "ana", { name: "cursa brasov" }),
      wanted("trail", "ana", { name: "Trail", raceOn: "2027-05-01" }),
      wanted("trail-again", "dan", { name: "trail!", raceOn: "2027-05-01" }),
      wanted("past", "dan", { name: "Crosul", raceOn: "2026-11-01" }),
      wanted("off-too", "dan", { name: "Nu se mai ține", cancelled: true }),
    ];
    const chosen = (id: string | null) => {
      const from = racesToChoose({ own, shown, today: "2027-01-02", chosen: id });
      return [from.own, from.common].map((races) => races.map((one) => one.id));
    };
    expect(chosen(null)).toEqual([["mine"], ["trail"]]);
    // The line it was chosen by stands for itself, or the save would choose another.
    expect(chosen("trail-again")).toEqual([["mine"], ["trail-again"]]);
    expect(chosen("same")).toEqual([["mine"], ["same", "trail"]]);
    expect(chosen("past")).toEqual([["mine"], ["trail"]]);
  });

  it("takes a name and a day, and refuses a link that is not a whole https address", () => {
    expect(raceFieldsSchema.parse(typed)).toMatchObject({ name: "Cursa Exemplu", raceOn: "2027-04-11", place: null, km: 21100, link: null, goalTime: null });
    expect(raceFieldsSchema.parse({ ...typed, link: "https://example.test/cursa" }).link).toBe("https://example.test/cursa");
    for (const wrong of [{ name: " " }, { raceOn: "2027-02-30" }, { km: "mult" }, { goalTime: "repede" }, { link: "http://example.test" }, { link: "javascript:alert(1)" }, { link: "https://ana:parola@example.test" }])
      expect(raceFieldsSchema.safeParse({ ...typed, ...wrong }).success, JSON.stringify(wrong)).toBe(false);
  });

  it("of the day's runs, the race is the one nearest its length, or the longest where no length is written (§1193)", () => {
    const run = (id: string, day: string, metres: number | null) => ({ id, day, metres });
    const runs = [run("warm-up", "2026-10-04", 2100), run("unmeasured", "2026-10-04", null), run("race", "2026-10-04", 10_080), run("home", "2026-10-04", 12_500), run("eve", "2026-10-03", 10_000)];
    expect(runOfRace(runs, { raceOn: "2026-10-04", metres: 10_000 })?.id).toBe("race");
    expect(runOfRace(runs, { raceOn: "2026-10-04", metres: null })?.id).toBe("home");
    expect(runOfRace([runs[1]], { raceOn: "2026-10-04", metres: 10_000 })?.id).toBe("unmeasured");
    expect(runOfRace(runs, { raceOn: "2026-10-05", metres: 10_000 })).toBeNull();
  });

  it("offers the club's coming races alone, soonest first, on the event's own day", () => {
    const event = (id: string, over: object) => ({ id, type: "RACE", eventStatus: "SCHEDULED", title: id, startsAt: new Date("2027-04-10T22:30:00Z"), timezone: "Europe/Bucharest", locationName: null, distanceMeters: 0, slug: `${id}-page`, ...over });
    expect(clubRacesOf([event("late", { startsAt: new Date("2027-09-01T07:00:00Z") }), event("night", {}), event("run", { type: "GROUP_RUN" }), event("off", { eventStatus: "CANCELLED" })])).toEqual([
      { id: "night", name: "night", raceOn: "2027-04-11", place: null, metres: null, slug: "night-page" },
      { id: "late", name: "late", raceOn: "2027-09-01", place: null, metres: null, slug: "late-page" },
    ]);
  });

  it("reads only its own outcome codes from the address", () => {
    expect([readRaceOutcome("saved"), readRaceOutcome("<b>"), readRaceOutcome(["saved"]), readRaceOutcome(undefined)]).toEqual(["saved", null, null, null]);
  });
});
