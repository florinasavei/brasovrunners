import { describe, expect, it } from "vitest";
import { atThatPace, goalAsSaid, goalFrom, metresTyped, passingTimes, raceStep, ROAD_DISTANCES } from "@/modules/member-races/domain/goal";
import { PACE_MAX, PACE_MIN } from "@/modules/training/domain/workout";
import { clubRaceFieldsSchema, raceFieldsSchema } from "@/modules/member-races/fields";
import { resultClock } from "@/modules/member-races/words";

/** BR-REQ-060-01 (§1180) — what a runner aims for at a race: one figure kept, the time over the whole race, and every other told from it. */
const LONGER_HALF = 21_600;

describe("a race's goal (§1180)", () => {
  it("a half in 1:40 is 4:44 a kilometre, and 1:42:23 over a race of 21.6 km", () => {
    const whole = goalFrom({ time: 6000, over: "half", pace: null, by: "time" }, LONGER_HALF);
    expect(whole).toBe(6143);
    expect(resultClock(6143)).toBe("1:42:23");
    expect(goalAsSaid(6143, LONGER_HALF)).toEqual({ seconds: 6000, over: "half" });
  });

  it("takes whichever was written last, and asks for the kilometres when it cannot do without them", () => {
    const both = { time: 6000, over: null, pace: 284 } as const;
    expect(goalFrom({ ...both, by: "time" }, LONGER_HALF)).toBe(6000);
    expect(goalFrom({ ...both, by: "pace" }, LONGER_HALF)).toBe(6134);
    expect(goalFrom({ ...both, time: null, by: "time" }, LONGER_HALF)).toBe(6134);
    expect(goalFrom({ time: 6000, over: null, pace: null, by: "time" }, null)).toBe(6000);
    expect(goalFrom({ time: null, over: null, pace: 284, by: "pace" }, null)).toBe("km");
    expect(goalFrom({ time: 6000, over: "half", pace: null, by: "time" }, null)).toBe("km");
    expect(goalFrom({ time: null, over: "half", pace: null, by: "time" }, null)).toBeNull();
  });

  it("as a watch leads it: one run of the whole race, its pace with room either side; its kilometres alone with no goal, or at no runner's pace (§1188)", () => {
    expect(raceStep(3000, 10_000)).toEqual([{ type: "step", kind: "run", length: { by: "distance", metres: 10_000 }, pace: { from: 295, to: 305 }, note: null }]);
    expect(raceStep(null, 10_000)).toEqual([]);
    expect(raceStep(3000, null)).toEqual([]);
    // At the edges the room stays inside them; past them there is nothing to lead by.
    expect(raceStep(PACE_MIN * 10, 10_000)).toMatchObject([{ pace: { from: PACE_MIN, to: PACE_MIN + 5 } }]);
    expect(raceStep(PACE_MAX * 10, 10_000)).toMatchObject([{ pace: { from: PACE_MAX - 5, to: PACE_MAX } }]);
    expect(raceStep((PACE_MIN - 1) * 10, 10_000)).toEqual([]);
    expect(raceStep((PACE_MAX + 1) * 10, 10_000)).toEqual([]);
  });

  it("every round time at a road distance comes back as it was said, over a race a little longer or a little shorter", () => {
    for (const [over, metres] of [["km5", 5_300], ["km10", 10_260], ["half", 20_440], ["half", 22_170], ["marathon", 42_900]] as const)
      for (let minutes = 15; minutes <= 360; minutes += 1) {
        const whole = atThatPace(minutes * 60, ROAD_DISTANCES[over], metres);
        const back = goalAsSaid(whole, metres);
        // The race's own time may be the round one by chance; then it is said as that.
        expect(whole % 60 === 0 ? back.seconds : back, `${minutes} min, ${over}, ${metres} m`).toEqual(whole % 60 === 0 ? whole : { seconds: minutes * 60, over });
      }
    // Over the whole race: a round time of its own, a race that is no road distance, or one with no kilometres.
    expect(goalAsSaid(6900, LONGER_HALF)).toEqual({ seconds: 6900, over: null });
    expect(goalAsSaid(9001, 30_000)).toEqual({ seconds: 9001, over: null });
    expect(goalAsSaid(6143, null)).toEqual({ seconds: 6143, over: null });
  });

  it("tells the clock along the way: every five kilometres, the half where it falls, and the finish", () => {
    const along = (seconds: number, metres: number) => passingTimes(seconds, metres).map((mark) => `${mark.at ?? mark.metres / 1000} ${resultClock(mark.seconds)}`);
    expect(along(6143, LONGER_HALF)).toEqual(["5 23:42", "10 47:24", "15 1:11:06", "20 1:34:48", "half 1:40:00", "finish 1:42:23"]);
    // A half is a half already, a short race is told by the kilometre, and a race that ends on a mark ends once.
    expect(along(6000, 21_100).at(-1)).toBe("finish 1:40:00");
    expect(along(6000, 21_100)).toHaveLength(5);
    expect(along(1500, 5_000)).toEqual(["1 5:00", "2 10:00", "3 15:00", "4 20:00", "finish 25:00"]);
    expect(passingTimes(4 * 3600, 42_195).map((mark) => mark.at)).toEqual([null, null, null, null, "half", null, null, null, null, "finish"]);
    expect(passingTimes(12 * 3600, 100_000)).toHaveLength(12);
  });

  it("reads the boxes as a runner types them", () => {
    expect(["21,6", " 21.6 ", "5", "0", "", "mult", "21,6 km", "1000"].map(metresTyped)).toEqual([21_600, 21_600, 5_000, null, null, null, null, null]);
    const ticks = { goalFinish: false, shown: false, goalShown: false };
    expect(clubRaceFieldsSchema.parse(ticks)).toEqual({ ...ticks, goalTime: null, goalOver: null, goalPace: null, goalBy: "time" });
    expect(clubRaceFieldsSchema.parse({ ...ticks, goalTime: "1:40:00", goalOver: "half", goalPace: "4:44", goalBy: "pace" })).toMatchObject({ goalTime: 6000, goalOver: "half", goalPace: 284, goalBy: "pace" });
    for (const wrong of [{ goalPace: "repede" }, { goalPace: "1:30" }, { goalOver: "mile" }, { goalTime: "1:75:00" }]) expect(clubRaceFieldsSchema.safeParse({ ...ticks, ...wrong }).success, JSON.stringify(wrong)).toBe(false);
    expect(raceFieldsSchema.parse({ ...ticks, name: "Cursa Exemplu", raceOn: "2027-01-30", km: "21,6" }).km).toBe(21_600);
  });
});
