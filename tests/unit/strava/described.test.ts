import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { WORDS_THERE_MAX, withWords, wordsThere } from "@/modules/strava/described";
import { LOG_NOTE_MAX, WORKOUT_TITLE_MAX } from "@/modules/training/fields";
import type { TrainingWords } from "@/modules/training/workout-words";
import { CLUB_NAME, CLUB_SHORT_NAME } from "@/theme/brand";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

/** BR-REQ-060-01 (§1199) — what a workout says under its run on Strava, and where it goes among what the run's owner wrote there. */
const t = (locale: "ro" | "en") => createTranslator({ locale, messages: { ro, en }[locale], namespace: "Training" }) as unknown as TrainingWords;
const AT = new Date("2027-01-02T12:06:00Z");
const told = { day: "2027-01-02", title: "Tempo 4 × 2 km", note: "Bine, ultimul mai greu.", at: AT };
const sign = `[${CLUB_SHORT_NAME}-02-01-2027]`;

describe("a workout's words under its run on Strava (§1199)", () => {
  it("are its sign and name, the comment, and when it last changed, in the reader's language", () => {
    expect(wordsThere(told, "ro", t("ro"))).toBe(`${sign} Tempo 4 × 2 km\nBine, ultimul mai greu.\nActualizat: sâm., 2 ian. 2027, la 14:06 · ${CLUB_NAME}`);
    expect(wordsThere({ ...told, note: null }, "en", t("en"))).toBe(`${sign} Tempo 4 × 2 km\nUpdated: Sat, 2 Jan 2027, at 14:06 · ${CLUB_NAME}`);
  });

  it("the longest there can be still fit", () => {
    for (const locale of ["ro", "en"] as const) expect(wordsThere({ ...told, title: "x".repeat(WORKOUT_TITLE_MAX), note: "x".repeat(LOG_NOTE_MAX) }, locale, t(locale)).length).toBeLessThan(WORDS_THERE_MAX);
  });

  it("go after what the owner wrote, and the next ones in the place of these, in whatever language", () => {
    const [first, next] = [wordsThere(told, "ro", t("ro")), wordsThere({ ...told, title: "Tempo", note: "Un rând.\nȘi altul.", at: new Date(AT.getTime() + 60_000) }, "en", t("en"))];
    expect(withWords("", first)).toBe(first);
    const there = withWords("Frig, dar frumos.\r\nCu echipa.\n", first);
    expect(there).toBe(`Frig, dar frumos.\r\nCu echipa.\n\n${first}`);
    // Whatever they add before or after stays, and pressed twice the words stand there once.
    const changed = withWords(`${there}\nPoze mai târziu.`, next);
    expect(changed).toBe(`Frig, dar frumos.\nCu echipa.\n\n${next}\nPoze mai târziu.`);
    expect(withWords(changed, next)).toBe(changed);
  });

  it("never take for ours what its owner changed: with the last line gone, nothing of theirs is replaced", () => {
    const theirs = `${sign} Tempo\nAm scris eu mai departe.`;
    const ours = wordsThere(told, "ro", t("ro"));
    expect(withWords(theirs, ours)).toBe(`${theirs}\n\n${ours}`);
  });
});
