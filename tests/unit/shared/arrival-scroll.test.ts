import { describe, expect, it } from "vitest";
import { GLIDE_MS, glideProgress, glidesOn } from "@/shared/ui/arrival-scroll";

/** §1139 — a phone glides down to the runs and to the month: when it does, and how it moves. */
const ARRIVAL = { phone: true, hash: "", returned: false, samePage: false };

describe("the glide on arrival", () => {
  it("is a phone's, on an arrival", () => {
    expect(glidesOn(ARRIVAL)).toBe(true);
    expect(glidesOn({ ...ARRIVAL, phone: false })).toBe(false);
  });

  it("leaves the reader's own place: a fragment, Back or a reload, the same page under another address", () => {
    expect(glidesOn({ ...ARRIVAL, hash: "#past" })).toBe(false);
    expect(glidesOn({ ...ARRIVAL, returned: true })).toBe(false);
    expect(glidesOn({ ...ARRIVAL, samePage: true })).toBe(false);
  });

  it("starts and ends slowly, and stops exactly there", () => {
    expect(glideProgress(-5)).toBe(0);
    expect(glideProgress(GLIDE_MS * 0.1)).toBeLessThan(0.05);
    expect(glideProgress(GLIDE_MS / 2)).toBeCloseTo(0.5);
    expect(glideProgress(GLIDE_MS)).toBe(1);
    expect(glideProgress(GLIDE_MS * 3)).toBe(1);
  });
});
