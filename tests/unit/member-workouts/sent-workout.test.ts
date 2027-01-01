import { deflateRawSync } from "node:zlib";
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { readSentCode, SENT_CODE_MAX, sendingOf, sentCode, type SentWorkout } from "@/modules/member-workouts/sent-workout";
import { WORKOUT_ROWS_MAX, type WorkoutItem } from "@/modules/training/domain/workout";
import type { TrainingWords } from "@/modules/training/workout-words";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

/** BR-REQ-060-01, BR-REQ-053-01 (§1181) — a workout sent to somebody is written whole in its link: nothing is kept for it, and what comes out is read as typed. */
const step = (kind: "warmup" | "run" | "walk" | "cooldown", seconds: number, pace: [number, number] | null = null): WorkoutItem => ({ type: "step", kind, length: { by: "time", seconds }, pace: pace && { from: pace[0], to: pace[1] }, note: null });
const tempo: SentWorkout & { title: string } = {
  day: "2027-01-08",
  kind: "tempo",
  surface: null,
  title: "Săptămâna 3: 2 × 10′ tempo",
  plannedMetres: 8800,
  plannedSeconds: 3060,
  steps: [step("warmup", 900, [350, 380]), { type: "repeat", times: 2, items: [step("run", 600, [280, 280]), step("walk", 180)] }, step("cooldown", 600)],
};
const words = (locale: "ro" | "en") => createTranslator({ locale, messages: { ro, en }[locale] as never, namespace: "Training" as never }) as unknown as TrainingWords;
const packed = (value: unknown) => deflateRawSync(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

describe("a workout sent to somebody (§1181)", () => {
  it("comes out of its link as it went in, whatever it leaves out", () => {
    for (const workout of [tempo, { ...tempo, surface: "TRAIL" as const }, { ...tempo, title: null, plannedMetres: null, plannedSeconds: null, steps: [] }]) {
      const code = sentCode(workout);
      expect(code).toMatch(/^[\w-]+$/);
      expect(readSentCode(code)).toEqual(workout);
    }
    expect(sentCode(tempo)?.length).toBeLessThan(120);
  });

  it("a link sent on the first day opens for good: the letters it is read with never change", () => {
    expect(readSentCode("Q0saFoSShrGVghHWpGFhAUsZBmaDK2UYkZcy8AUkPFVYQJ1jhNs5QzFVAAA")).toEqual(tempo);
  });

  it("a code that is cut, changed, too long or not a workout is none", () => {
    const code = sentCode(tempo) as string;
    const whole = { d: "2027-01-08", k: "tempo", t: "", m: null, s: null, p: [] };
    expect(readSentCode(packed(whole))).not.toBeNull();
    const wrong = [undefined, "", ["a"], code.slice(0, -20), `${code}!`, "../../admin", "x".repeat(SENT_CODE_MAX + 1), packed("nu e json"), packed("a".repeat(100_000)), packed({ ...whole, d: "2027-02-30" }), packed({ ...whole, k: "party" }), packed({ ...whole, t: "t".repeat(200) }), packed({ ...whole, m: -5 }), packed({ ...whole, g: "SAND" }), packed({ ...whole, p: [{ type: "step", kind: "run", length: { by: "time", seconds: 1 } }] })];
    for (const value of wrong) expect(readSentCode(value), String(value).slice(0, 40)).toBeNull();
  });

  it("one too long for an address is not sent at all", () => {
    const noise = (index: number) => Array.from({ length: 118 }, (_, at) => String.fromCharCode(97 + ((index * 31 + at * at * 7 + at * index) % 26))).join("");
    const steps = Array.from({ length: WORKOUT_ROWS_MAX }, (_, index): WorkoutItem => ({ type: "step", kind: "run", length: { by: "distance", metres: 400 + index }, pace: null, note: `${noise(index)}${index}` }));
    const code = sentCode({ ...tempo, steps });
    expect(code === null || code.length <= SENT_CODE_MAX).toBe(true);
    expect(sendingOf({ ...tempo, steps }, "ro", words("ro")) === null).toBe(code === null);
  });

  it("is said in words, for whoever has no account, with the link last; how it went and who sends it are not in it", () => {
    const sent = sendingOf(tempo, "ro", words("ro"));
    expect(sent?.text).toBe("Săptămâna 3: 2 × 10′ tempo\nVineri, 8 ian. · 8,8 km · 51 min\n1. 15 min încălzire, 5:50–6:20/km\n2. 2 × (10 min, 4:40/km + 3 min mers)\n3. 10 min revenire\n\nPune-l și la tine:");
    const url = new URL(sent?.url ?? "");
    expect(url.pathname).toBe("/ro/zona-membri/antrenamente/al-meu");
    expect(readSentCode(url.searchParams.get("w"))).toEqual(tempo);
    expect(sendingOf({ ...tempo, surface: "TRAIL" }, "ro", words("ro"))?.text).toContain("\nVineri, 8 ian. · Trail · 8,8 km · 51 min\n");
    const english = sendingOf({ ...tempo, steps: [] }, "en", words("en"));
    expect(english?.text).toMatch(/· 8\.8 km · 51 min\n\nPut it on your calendar too:$/);
    expect(new URL(english?.url ?? "").pathname).toBe("/en/members-area/training/own");
  });
});
