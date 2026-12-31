import { describe, expect, it } from "vitest";
import type { WatchWorkout } from "@/modules/watch/adapter";
import { signed } from "@/modules/watch/signed";
import { env } from "@/shared/config/env";
import { CLUB_NAME, CLUB_SHORT_NAME } from "@/theme/brand";

/** BR-REQ-053-01 (§1177) — a workout among the person's others, in the watch's calendar: whose it is, and the way back to where it is changed. */
const tempo: WatchWorkout = { day: "2027-01-06", title: "Tempo", note: null, steps: [], metres: 10_000, seconds: null };
const back = (path: string) => `${env.APP_BASE_URL.replace(/\/$/, "")}${path}?day=2027-01-06`;

describe("a workout under the club's sign", () => {
  it("wears the club's short name before its title and says who put it there, in its owner's language", () => {
    expect(signed(tempo, "own", "ro")).toEqual({
      ...tempo,
      title: `[${CLUB_SHORT_NAME}] Tempo`,
      note: `Pus de tine în zona membrilor ${CLUB_NAME}. Îl schimbi acolo și se schimbă singur și aici: ${back("/ro/zona-membri/antrenamente")}`,
    });
    expect(signed(tempo, "own", "en").note).toBe(`Added by you in the ${CLUB_NAME} members' zone. Change it there and it changes here by itself: ${back("/en/members-area/training")}`);
  });

  it("keeps the coach's words first, and never offers a plan's workout to be changed", () => {
    const { note } = signed({ ...tempo, note: "Fără ceas." }, "plan", "ro");
    expect(note).toBe(`Fără ceas.\n\nDin planul tău de antrenament din zona membrilor ${CLUB_NAME}. Îl vezi acolo: ${back("/ro/zona-membri/antrenamente")}`);
  });
});
