import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COVER_MARGIN, FACEBOOK_COVER } from "@/modules/pr-kit/domain/kit";
import CoverMaker from "@/modules/pr-kit/ui/CoverMaker";

/**
 * «PR Kit» → the Facebook cover (the owner, 2026-12-11: «still looks cropped, I need to be able to set extra padding»): a canvas
 * at the cover's full size, the margin's slider at its start and between its ends, and the PNG button off until the logo has
 * loaded — the drawing and the saving are the browser's (`useEffect`, `canvasPng`), so here the first paint is drawn.
 */
const words = { picture: "Coperta de Facebook", margin: "Margine stânga și dreapta, în pixeli", download: "PNG", downloadLabel: "Descarcă coperta (PNG)" };

describe("the PR kit's Facebook cover maker", () => {
  it("draws a 1640 × 624 canvas, the margin's slider at its start, and the PNG button waiting for the logo", () => {
    const html = renderToStaticMarkup(createElement(CoverMaker, { logo: "/brand/kit/club-logo-white-on-primary.svg", ground: "#0039ca", fileName: "club-facebook-cover-1640x624.png", words }));
    expect(html).toMatch(new RegExp(`<canvas[^>]*width="${FACEBOOK_COVER.width}"[^>]*height="${FACEBOOK_COVER.height}"`));
    expect(html).toContain('aria-label="Coperta de Facebook"');
    expect(html).toContain(`${words.margin}: ${COVER_MARGIN.start}`);
    const slider = /<input[^>]*type="range"[^>]*>/.exec(html)?.[0] ?? "";
    expect(slider).toContain(`min="${COVER_MARGIN.min}"`);
    expect(slider).toContain(`max="${COVER_MARGIN.max}"`);
    expect(slider).toContain(`step="${COVER_MARGIN.step}"`);
    expect(slider).toContain(`value="${COVER_MARGIN.start}"`);
    const button = /<button[^>]*data-testid="pr-kit-cover-download"[^>]*>/.exec(html)?.[0] ?? "";
    expect(button).toContain('aria-label="Descarcă coperta (PNG)"');
    expect(button).toContain("disabled");
  });
});
