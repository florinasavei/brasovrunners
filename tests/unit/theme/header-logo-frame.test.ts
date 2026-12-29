import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { HEADER_CLEARANCE_PX, HEADER_LOGO_FRAME, HEADER_MARK_HEIGHT, LOGO, logoFrame } from "@/theme/brand";

/**
 * BR-REQ-041-01 (`DECISIONS.md` §1103) — the owner, 2026-12-10, on a desktop: «I need less padding on the logo, especially
 * on the Y axis, cuz I can't see the details there». Two gaps stood around the drawing: the file's clear space (30 units on
 * every side) and, under it only, the letters' descent of the line the link sat on. The header now shows the ink alone
 * (`club.json`'s `logo.lockup.ink`), in a flex box, 67 pixels tall at most; the bar keeps its 76.
 */
const source = readFileSync("src/shared/ui/SiteHeader.tsx", "utf8");
const numbers = (box: string) => box.split(" ").map(Number);

describe("BR-REQ-041-01 the header's logo is its drawing, not its file's margin (§1103)", () => {
  it("frames a file without an ink box whole", () => {
    expect(logoFrame({ viewBox: "0 0 300 100" })).toEqual({ aspectRatio: "300 / 100", backgroundSize: "100% 100%", backgroundPosition: "0% 0%" });
  });

  it("cuts the clear space off: the file drawn larger than the box and shifted, so the ink fills it", () => {
    // 20 units before the ink and 10 after it across, none down.
    expect(logoFrame({ viewBox: "0 0 100 50", ink: "20 0 70 50" })).toEqual({
      aspectRatio: "70 / 50",
      backgroundSize: "142.86% 100%",
      backgroundPosition: "66.67% 0%",
    });
  });

  it("gives the header the club's lockup cut to its ink, the same clear space on every side", () => {
    expect(HEADER_LOGO_FRAME).toEqual(logoFrame(LOGO.lockup));
    expect(HEADER_LOGO_FRAME).toEqual({ aspectRatio: "1609.9 / 433", backgroundSize: "103.73% 113.86%", backgroundPosition: "50% 50%" });
  });

  it("says where the drawing's pixels are, in the file by day and the one after dark", async () => {
    const [vx, vy, vw] = numbers(LOGO.lockup.viewBox);
    for (const file of [LOGO.lockup.src, LOGO.lockup.onDark]) {
      // One pixel a unit: the files carry no width or height, so 72 dpi draws the viewBox's own size.
      const { data, info } = await sharp(readFileSync(join(process.cwd(), "public", file)), { density: 72 })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      let [left, top, right, bottom] = [info.width, info.height, -1, -1];
      for (let y = 0; y < info.height; y++) {
        for (let x = 0; x < info.width; x++) {
          if (data[(y * info.width + x) * 4 + 3] <= 8) continue;
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      }
      const unit = info.width / vw;
      const drawn = [vx + left / unit, vy + top / unit, (right + 1 - left) / unit, (bottom + 1 - top) / unit];
      numbers(LOGO.lockup.ink).forEach((value, index) => expect(Math.abs(drawn[index] - value), `${file}: ${index}`).toBeLessThanOrEqual(1.5));
    }
  });

  it("stands 67 pixels tall at most: the bar's 76 that clears it, less its 4px padding twice and its 1px rule", () => {
    const clamp = /^clamp\((\d+)px, ([\d.]+)vw, (\d+)px\)$/.exec(HEADER_MARK_HEIGHT);
    expect(clamp).not.toBeNull();
    const [floor, slope, most] = [Number(clamp![1]), Number(clamp![2]), Number(clamp![3])];
    expect(most).toBe(67);
    expect(source).toContain("py: { xs: 0.25, sm: 0.5 }");
    expect(most + 2 * 4 + 1).toBe(HEADER_CLEARANCE_PX.sm);

    // A phone's logo no wider than before (9vw of the whole file, 30px at least), so «Alergări» keeps its place at 320.
    const [, , inkWidth, inkHeight] = numbers(LOGO.lockup.ink);
    const before = (window: number) => Math.max(30, Math.min(60, 0.09 * window)) * (LOGO.lockup.width / LOGO.lockup.height);
    const now = (window: number) => Math.max(floor, Math.min(most, (slope / 100) * window)) * (inkWidth / inkHeight);
    for (const window of [320, 360, 390, 430, 599]) expect(now(window), `${window}px`).toBeLessThanOrEqual(before(window) + 0.5);
  });

  it("draws the frame, and holds the link in a flex box: on a line of text the letters' descent stood under it", () => {
    expect(source).toContain('<Box sx={{ order: 1, flexShrink: 0, display: "flex" }}>');
    expect(source).toContain("aspectRatio: HEADER_LOGO_FRAME.aspectRatio,");
    expect(source).toContain("backgroundSize: HEADER_LOGO_FRAME.backgroundSize,");
    expect(source).toContain("backgroundPosition: HEADER_LOGO_FRAME.backgroundPosition,");
  });
});
