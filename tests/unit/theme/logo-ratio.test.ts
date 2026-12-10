import { describe, expect, it } from "vitest";
import { LEGAL_PDF_LOGO } from "@/modules/legal-documents/pdf";
import { bibFooterWidth } from "@/modules/registrations/bib-footer";
import { BIB_LAYOUT } from "@/modules/registrations/bib-geometry";
import { bibTitleWidth } from "@/modules/registrations/bib-header";
import { DECLARATION_LOGO } from "@/modules/registrations/declaration-pdf";
import { BADGE_LAYOUT, badgeLayout } from "@/modules/volunteers/badges/badge-geometry";
import { LOGO, LOGO_HEIGHT_SHARE, LOGO_RATIO } from "@/theme/brand";

/**
 * BR-REQ-101-01 (§885): the logo's proportions are read from `club/club.json` wherever the code sized the lockup by
 * hand — the race number, the volunteer badge, the bib designer's swatch and the two PDFs — and not a point moved.
 *
 * Each ratio is `LOGO` rounded to three decimals — 2.424 for the first logo's 2880 × 1188, 3.387 for the logo of §1098,
 * 1669.9 × 493; the PDFs read the lockup's exact share. The literals below are today's geometry.
 */
describe("BR-REQ-101-01: the logo's proportions come from the club's file, and every geometry number is today's (§885)", () => {
  it("is LOGO rounded to three decimals: 3.387 for 1669.9 × 493", () => {
    expect(LOGO_RATIO).toBe(Math.round((LOGO.lockup.width / LOGO.lockup.height) * 1000) / 1000);
    expect(LOGO_RATIO).toBe(3.387);
    expect(LOGO_HEIGHT_SHARE).toBe(LOGO.lockup.height / LOGO.lockup.width);
    expect(LOGO_HEIGHT_SHARE).toBe(493 / 1669.9);
  });

  it("keeps the race number's lockup 122 points wide, at 3.387 : 1 now, centred on the 62-point band", () => {
    expect(BIB_LAYOUT.logoWidth).toBe(122);
    expect(BIB_LAYOUT.logoRatio).toBe(3.387);
    expect(BIB_LAYOUT.logoWidth / BIB_LAYOUT.logoRatio).toBe(122 / 3.387);
    expect((BIB_LAYOUT.bandHeight - BIB_LAYOUT.logoWidth / BIB_LAYOUT.logoRatio) / 2).toBe((62 - 122 / 3.387) / 2);
  });

  it("sizes the badge's logo box at the lockup's own proportion", () => {
    expect(BADGE_LAYOUT.logoRatio).toBe(3.387);
    const layout = badgeLayout(
      { size: "strip90", customWidthMm: 0, customHeightMm: 0, headerPicture: false, showLogo: true, writingLine: true, showMarker: false },
      { title: "Alergare", label: "VOLUNTAR", role: "PUNCT", name: "Nume:", phone: null, free: null, markerLabel: null },
      { bold: bibTitleWidth, regular: bibFooterWidth },
    );
    expect(layout.logo).not.toBeNull();
    expect(layout.logo?.width).toBe(layout.header.height * 0.68 * 3.387);
  });

  it("keeps both PDFs' logo 140 and 150 points wide, as tall as the lockup's share", () => {
    expect(DECLARATION_LOGO).toEqual({ width: 140, height: 140 * (493 / 1669.9) });
    expect(LEGAL_PDF_LOGO).toEqual({ width: 150, height: 150 * (493 / 1669.9) });
  });

  it("draws the bib designer's swatch 53 by 16 pixels", () => {
    expect(Math.round(53 / LOGO_RATIO)).toBe(16);
  });
});
