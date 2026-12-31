import { describe, expect, it } from "vitest";
import { parseRunTime } from "@/modules/member-workouts/domain/run-time";
import { runTimeNames, runTimeParts, typedRunTime } from "@/modules/member-workouts/run-time-boxes";

/** BR-REQ-053-01 (§1178) — a run's time typed in three boxes, hours, minutes and seconds, and read by the schema as the one string it always read. */
const posted = (boxes: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(boxes)) form.set(name, value);
  return form;
};
const typed = (hours: string, minutes: string, seconds: string) => typedRunTime(posted({ time: hours, timeMinutes: minutes, timeSeconds: seconds }), "time");

describe("a run's time in its three boxes", () => {
  it.each([
    [["2", "", ""], "2:00:00"],
    [["", "45", ""], "0:45:00"],
    [["1", "52", "30"], "1:52:30"],
    [["", "90", ""], "1:30:00"],
    [["", "", "59"], "0:00:59"],
    [[" 1 ", " 5 ", ""], "1:05:00"],
    [["", "", ""], ""],
    [["0", "0", "0"], ""],
  ])("%j is «%s»", ([hours, minutes, seconds], one) => expect(typed(hours, minutes, seconds)).toBe(one));

  it("what is no whole number is left for the schema to refuse", () => {
    for (const [hours, minutes, seconds] of [["1,5", "", ""], ["", "-5", ""], ["", "4e1", ""], ["", "", "x"], ["", "99999", ""]]) expect(parseRunTime(typed(hours, minutes, seconds))).toBeNull();
    // A whole day is the most there is.
    expect([parseRunTime(typed("24", "", "")), parseRunTime(typed("24", "0", "1"))]).toEqual([86_400, null]);
  });

  it("a form from before the boxes is read as it was", () => {
    expect(typedRunTime(posted({ time: " 1:45 " }), "time")).toBe("1:45");
    expect(typedRunTime(posted({}), "time")).toBe("");
  });

  it("what is kept comes back in its boxes, and is read from them as the very same time", () => {
    expect([null, undefined, 0].map(runTimeParts)).toEqual(Array(3).fill({ hours: "", minutes: "", seconds: "" }));
    expect(runTimeParts(2700)).toEqual({ hours: "", minutes: "45", seconds: "" });
    expect(runTimeParts(7200)).toEqual({ hours: "2", minutes: "0", seconds: "" });
    const names = runTimeNames("time");
    for (let seconds = 1; seconds <= 86_400; seconds += 7) {
      const parts = runTimeParts(seconds);
      const again = typedRunTime(posted({ [names.hours]: parts.hours, [names.minutes]: parts.minutes, [names.seconds]: parts.seconds }), "time");
      if (parseRunTime(again) !== seconds) throw new Error(`${seconds} s → ${JSON.stringify(parts)} → «${again}»`);
    }
  });
});
