import { describe, expect, it } from "vitest";
import type { WatchWorkout } from "@/modules/watch/adapter";
import { signedDay, workoutSign } from "@/modules/watch/domain/sign";
import { signed, stamped } from "@/modules/watch/signed";
import { env } from "@/shared/config/env";
import { CLUB_NAME, CLUB_SHORT_NAME } from "@/theme/brand";

/** BR-REQ-053-01 (§1177) — a workout among the person's others, in the watch's calendar: whose it is, and the way back to where it is changed. */
const tempo: WatchWorkout = { day: "2027-01-06", title: "Tempo", note: null, steps: [], metres: 10_000, seconds: null };
const back = (path: string) => `${env.APP_BASE_URL.replace(/\/$/, "")}${path}?day=2027-01-06`;

describe("a workout under the club's sign", () => {
  it("wears the club's short name and its day before its title, its distance after it, and says who put it there, in its owner's language", () => {
    expect(signed(tempo, "own", "ro")).toEqual({
      ...tempo,
      title: `[${CLUB_SHORT_NAME}-06-01-2027] Tempo · 10 km`,
      note: `Pus de tine în zona membrilor ${CLUB_NAME}. Îl schimbi acolo și se schimbă singur și aici: ${back("/ro/zona-membri/antrenamente")}`,
    });
    expect(signed(tempo, "own", "en").note).toBe(`Added by you in the ${CLUB_NAME} members' zone. Change it there and it changes here by itself: ${back("/en/members-area/training")}`);
  });

  it("keeps the coach's words first, and never offers a plan's workout to be changed", () => {
    const { note } = signed({ ...tempo, note: "Fără ceas." }, "plan", "ro");
    expect(note).toBe(`Fără ceas.\n\nDin planul tău de antrenament din zona membrilor ${CLUB_NAME}. Îl vezi acolo: ${back("/ro/zona-membri/antrenamente")}`);
  });

  it("says its distance once: about as much as its steps come to when none was typed, and nothing after a title that says it already", () => {
    const sign = workoutSign(tempo.day);
    const steps: WatchWorkout["steps"] = [{ type: "step", kind: "run", length: { by: "distance", metres: 6000 }, pace: null, note: null }];
    expect(signed({ ...tempo, metres: null, steps }, "own", "ro").title).toBe(`${sign} Tempo · cam 6 km`);
    expect(signed({ ...tempo, metres: null }, "own", "ro").title).toBe(`${sign} Tempo`);
    expect(signed({ ...tempo, title: "Tempo 10km" }, "own", "ro").title).toBe(`${sign} Tempo 10km`);
    // «400 m» is a rep, not how far the whole is.
    expect(signed({ ...tempo, title: "6 × 400 m" }, "own", "ro").title).toBe(`${sign} 6 × 400 m · 10 km`);
  });

  it("says when it left on a line of its own, the last, in the same language and by the club's clock (§1199)", () => {
    const at = new Date("2027-01-02T10:45:00Z");
    const own = signed(tempo, "own", "ro");
    expect(stamped(own, "ro", at)).toEqual({ ...own, note: `${own.note}\nActualizat: sâm., 2 ian. 2027, la 12:45` });
    expect(stamped(signed({ ...tempo, note: "Easy." }, "plan", "en"), "en", at).note).toMatch(/^Easy\.\n\n[\s\S]*\?day=2027-01-06\nUpdated: [^\n]*2 Jan 2027[^\n]*12:45$/);
    expect(stamped(tempo, "ro", at).note).toBe("Actualizat: sâm., 2 ian. 2027, la 12:45");
  });
});

describe("the sign, read back from a run's name", () => {
  it("is the workout's day, wherever the watch put it", () => {
    expect(signedDay(workoutSign("2027-01-06"))).toBe("2027-01-06");
    expect(signedDay(`Brașov - ${workoutSign("2027-12-31")} Tempo · 10 km`)).toBe("2027-12-31");
    expect(signedDay("Brasov ABC 06-01-2027 Tempo")).toBe("2027-01-06");
  });

  it.each([null, "", "Alergare de dimineață", "[ABC] Tempo", "31-02-2027", "106-01-2027", "06-01-20271", "06-13-2027"])("«%s» says no day", (name) => {
    expect(signedDay(name)).toBeNull();
  });
});
