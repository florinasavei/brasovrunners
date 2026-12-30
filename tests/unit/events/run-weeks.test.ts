import { describe, expect, it } from "vitest";
import { cutByWeek, weekDays } from "@/modules/events/domain/run-weeks";

const run = (iso: string) => ({ startsAt: new Date(iso), timezone: "Europe/Bucharest" });

describe("§1159 the members' runs, cut by weeks", () => {
  const now = new Date("2026-12-30T12:00:00Z");

  it("names this week, the next one and those after, Monday to Sunday on the club's clock", () => {
    // The Sunday run starts at 23:30 in Brașov; the Monday one at 00:30, still Sunday in UTC.
    const weeks = cutByWeek([run("2026-12-30T17:00:00Z"), run("2027-01-03T21:30:00Z"), run("2027-01-03T22:30:00Z"), run("2027-01-06T17:00:00Z"), run("2027-01-11T16:30:00Z")], now);
    expect(weeks.map((week) => [week.when, week.runs.length])).toEqual([["this", 2], ["next", 2], ["later", 1]]);
    expect(weeks.map((week) => weekDays(week.monday, "ro").replace(/\s/g, " "))).toEqual(["28 decembrie – 3 ianuarie", "4–10 ianuarie", "11–17 ianuarie"]);
    // CI's ICU puts thin spaces around the English dash, a laptop's none.
    expect(weekDays(weeks[1].monday, "en").replace(/\s*–\s*/g, "–")).toBe("4–10 January");
  });

  it("keeps the order it was given", () => {
    const weeks = cutByWeek([run("2027-01-06T17:00:00Z"), run("2026-12-30T17:00:00Z")], now);
    expect(weeks.map((week) => week.when)).toEqual(["next", "this"]);
  });
});
