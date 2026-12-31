import { describe, expect, it } from "vitest";
import { askedView, dayHref, viewQuery } from "@/modules/member-workouts/views";

/** BR-REQ-053-01 (§1178) — «Antrenamente» by the month, the week or the day: the address says which, and the month needs no saying. */
const today = "2027-01-06";

describe("how «Antrenamente» is looked at", () => {
  it("is the month until another is asked for, whatever is typed in the address", () => {
    expect([undefined, "", "year", ["week"], "Week"].map(askedView)).toEqual(Array(5).fill("month"));
    expect([askedView("week"), askedView("day")]).toEqual(["week", "day"]);
    expect([viewQuery("month"), viewQuery("week")]).toEqual([{}, { view: "week" }]);
  });

  it("every day has its address in each view, and today's month is the page itself", () => {
    expect(dayHref(today, today, "ro")).toBe("/ro/zona-membri/antrenamente");
    expect(dayHref("2027-01-09", today, "ro")).toBe("/ro/zona-membri/antrenamente?day=2027-01-09");
    expect(dayHref(today, today, "ro", "week")).toBe("/ro/zona-membri/antrenamente?view=week");
    expect(dayHref("2027-01-09", today, "en", "day")).toBe("/en/members-area/training?view=day&day=2027-01-09");
  });
});
