import { describe, expect, it } from "vitest";
import { WATERMARK_MARGIN, WATERMARK_OPACITY, WATERMARK_SIZE, watermarkFileName, watermarkLayout } from "@/modules/pr-kit/domain/watermark";

/** «PR Kit» → «Watermark»: the logo's place on a photo, computed without a canvas (BR-REQ-060-01 guards the page). */
describe("watermarkLayout", () => {
  const logo = { width: 400, height: 100 };

  it("sizes the logo against the photo's shorter side and keeps its proportions", () => {
    const box = watermarkLayout({ width: 4000, height: 3000 }, logo, { place: "bottom-right", size: 20, opacity: 80 });
    expect(box.width).toBe(600);
    expect(box.height).toBe(150);
    const gap = (3000 * WATERMARK_MARGIN) / 100;
    expect(box.x).toBe(4000 - gap - 600);
    expect(box.y).toBe(3000 - gap - 150);
    expect(box.alpha).toBe(0.8);
  });

  it("puts the logo in each corner and the middle", () => {
    const photo = { width: 1000, height: 1000 };
    const at = (place: Parameters<typeof watermarkLayout>[2]["place"]) => watermarkLayout(photo, logo, { place, size: 20, opacity: 100 });
    expect(at("top-left")).toMatchObject({ x: 30, y: 30 });
    expect(at("top-right")).toMatchObject({ x: 770, y: 30 });
    expect(at("bottom-left")).toMatchObject({ x: 30, y: 920 });
    expect(at("center")).toMatchObject({ x: 400, y: 475 });
  });

  it("holds size and opacity to the sliders' ends", () => {
    const photo = { width: 1000, height: 1000 };
    expect(watermarkLayout(photo, logo, { place: "center", size: 999, opacity: 999 })).toEqual(
      watermarkLayout(photo, logo, { place: "center", size: WATERMARK_SIZE.max, opacity: WATERMARK_OPACITY.max }),
    );
    expect(watermarkLayout(photo, logo, { place: "center", size: Number.NaN, opacity: -1 }).alpha).toBe(WATERMARK_OPACITY.min / 100);
  });
});

describe("watermarkFileName", () => {
  it("keeps the photo's name and saves a JPEG", () => {
    expect(watermarkFileName("IMG_0042.HEIC")).toBe("IMG_0042-watermark.jpg");
    expect(watermarkFileName("cros.de.toamna.png")).toBe("cros.de.toamna-watermark.jpg");
    expect(watermarkFileName(".jpg")).toBe("photo-watermark.jpg");
  });
});
