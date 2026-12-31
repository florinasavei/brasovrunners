import { describe, expect, it } from "vitest";
import { measuredOver, RECORD_WEEKS, recordSince, trainingRecord, withWatch } from "@/modules/member-workouts/domain/record";
import { formatRunTime, parseRunTime, RUN_TIME_PATTERN } from "@/modules/member-workouts/domain/run-time";
import { ownLogFieldsSchema, ownWorkoutFieldsSchema } from "@/modules/member-workouts/fields";

/** BR-REQ-053-01 (§1171) — a member's own workouts: how a run's time is typed, what the form accepts, and what «Evidența mea» adds up. */
describe("a run's time as a runner types it", () => {
  it.each([
    ["55", 55 * 60],
    ["1:45", 105 * 60],
    ["54:32", 54 * 60 + 32],
    ["1:45:10", 6310],
    ["0:09:30", 570],
    ["24:00:00", 86_400],
    [" 40 ", 2400],
  ])("%s", (typed, seconds) => expect(parseRunTime(typed)).toBe(seconds));

  it.each(["", "0", "1:5", "1:75", "abc", "1:45:99", "24:00:01", "1:2:3:4", "-5", "5,5"])("«%s» is no time", (typed) => expect(parseRunTime(typed)).toBeNull());

  it("what the box shows is read back as the very same time, and the browser accepts it", () => {
    const accepted = new RegExp(`^(?:${RUN_TIME_PATTERN})$`);
    for (let seconds = 1; seconds <= 86_400; seconds += 7) {
      const shown = formatRunTime(seconds);
      if (parseRunTime(shown) !== seconds || !accepted.test(shown)) throw new Error(`${seconds} s → «${shown}» → ${parseRunTime(shown)}`);
    }
    expect([formatRunTime(2700), formatRunTime(6300), formatRunTime(3272), formatRunTime(570), formatRunTime(86_400)]).toEqual(["45", "1:45", "54:32", "0:09:30", "24:00:00"]);
  });
});

describe("«Evidența mea»", () => {
  it("adds up the week, the month and the year of a day, and twelve weeks with the empty ones among them", () => {
    // Wednesday 30 December 2026: its week began on the 28th and ends in January.
    const record = trainingRecord(
      [
        { day: "2025-12-31", metres: 9000 },
        { day: "2026-01-01", metres: 4000 },
        { day: "2026-12-27", metres: 10_000 },
        { day: "2026-12-28", metres: 6200 },
        { day: "2026-12-30", metres: 0 },
        { day: "2027-01-03", metres: 5000 },
      ],
      "2026-12-30",
    );
    expect(record.week).toEqual({ metres: 11_200, workouts: 3 });
    expect(record.month).toEqual({ metres: 16_200, workouts: 3 });
    expect(record.year).toEqual({ metres: 20_200, workouts: 4 });
    expect(record.weeks).toHaveLength(RECORD_WEEKS);
    expect(record.weeks.at(-1)).toEqual({ monday: "2026-12-28", metres: 11_200, workouts: 3 });
    expect(record.weeks.at(-2)).toEqual({ monday: "2026-12-21", metres: 10_000, workouts: 1 });
    expect(record.weeks[0]).toEqual({ monday: "2026-10-12", metres: 0, workouts: 0 });
  });

  it("reads from the first of January, or from its oldest week when that is earlier", () => {
    expect(recordSince("2026-12-30")).toBe("2026-01-01");
    expect(recordSince("2027-01-05")).toBe("2026-10-19");
  });
});

/** §1175 — the same run is often told twice: written by its owner and sent by their watch. */
describe("a record told by its owner and by their watch", () => {
  const day = "2026-12-30";
  const sum = (written: Parameters<typeof withWatch>[0], watch: Parameters<typeof withWatch>[1]) => trainingRecord(withWatch(written, watch), day).week;

  it("counts a run both tell of once, at the larger of the two", () => {
    expect(sum([{ day, metres: 8000 }], [{ day, metres: 8240 }])).toEqual({ metres: 8240, workouts: 1 });
    expect(sum([{ day, metres: 9000 }], [{ day, metres: 8240 }])).toEqual({ metres: 9000, workouts: 1 });
    expect(sum([{ day, metres: 8240 }], [{ day, metres: 8240 }])).toEqual({ metres: 8240, workouts: 1 });
    // Two runs in one day, one of them written: the watch knows of both.
    expect(sum([{ day, metres: 5000 }], [{ day, metres: 5000 }, { day, metres: 6000 }])).toEqual({ metres: 11_000, workouts: 2 });
  });

  it("adds the days only one of them tells of", () => {
    expect(sum([{ day: "2026-12-28", metres: 6000 }], [{ day, metres: 5000 }])).toEqual({ metres: 11_000, workouts: 2 });
    // Written with no distance: the watch has one.
    expect(sum([{ day, metres: 0 }], [{ day, metres: 5000 }])).toEqual({ metres: 5000, workouts: 1 });
    // The watch has none — a treadmill, a run timed only — and nobody wrote it: a workout all the same.
    expect(sum([], [{ day, metres: 0 }])).toEqual({ metres: 0, workouts: 1 });
    expect(sum([{ day, metres: 0 }], [{ day, metres: 0 }])).toEqual({ metres: 0, workouts: 1 });
  });

  it("never lets a run stand in for strength", () => {
    expect(sum([{ day, metres: 0, aside: true }], [{ day, metres: 5000 }])).toEqual({ metres: 5000, workouts: 2 });
    expect(sum([{ day, metres: 0, aside: true }], [{ day, metres: 0 }])).toEqual({ metres: 0, workouts: 2 });
  });

  it("says by how much the watch is over what was written, a day at a time", () => {
    expect([...measuredOver([{ day, metres: 5000 }], [{ day, metres: 5200 }, { day: "2026-12-31", metres: 3000 }])]).toEqual([
      [day, 200],
      ["2026-12-31", 3000],
    ]);
  });
});

describe("the form of a workout of one's own", () => {
  const typed = (over: object = {}) => ({ day: "2026-12-30", kind: "easy", title: "", state: "done", km: "", time: "", effort: "", note: "", steps: "", ...over });

  it("takes the kilometres with a comma or a point, and leaves empty what was left empty", () => {
    expect(ownWorkoutFieldsSchema.parse(typed({ km: "8,2", time: "45", title: "  Tâmpa   seara " }))).toMatchObject({ km: 8200, time: 2700, title: "Tâmpa seara" });
    expect(ownWorkoutFieldsSchema.parse(typed({ km: "8.25" }))).toMatchObject({ km: 8250, time: null, title: null, effort: null, note: null, steps: [] });
    // How it felt is one of five, or not said.
    expect(ownWorkoutFieldsSchema.parse(typed({ effort: "6" }))).toMatchObject({ effort: null });
  });

  it.each([
    ["day", { day: "2026-02-30" }],
    ["kind", { kind: "swim" }],
    ["state", { state: "maybe" }],
    ["km", { km: "0" }],
    ["km", { km: "301" }],
    ["time", { time: "1:5" }],
    ["title", { title: "x".repeat(200) }],
    ["note", { note: "x".repeat(5000) }],
    ["steps", { steps: "{" }],
  ])("refuses a wrong %s, and names it", (field, over) => {
    const parsed = ownWorkoutFieldsSchema.safeParse(typed(over));
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => String(issue.path[0]))).toEqual([field]);
  });

  it("«Cum a fost?» says done, partly or skipped, never «still ahead»", () => {
    expect(ownLogFieldsSchema.safeParse({ outcome: "ahead" }).success).toBe(false);
    expect(ownLogFieldsSchema.parse({ outcome: "partly", km: "3" })).toMatchObject({ outcome: "partly", km: 3000, time: null });
  });
});
