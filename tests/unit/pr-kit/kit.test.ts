import { describe, expect, it } from "vitest";
import {
  KIT_PNG_WIDTH as SCRIPT_PNG_WIDTH,
  KIT_SHAPES,
  kitColours,
  kitFileName,
  kitFiles,
  kitShapes,
  kitStyles,
  partSvg,
  kitGrounds,
} from "../../../scripts/brand-kit.mjs";
import {
  COVER_MARGIN,
  coverFileName,
  coverLayout,
  FACEBOOK_COVER,
  KIT_PNG_WIDTH,
  LOGO_FORMATS,
  LOGO_INK_GROUND,
  LOGO_INK_HEX,
  LOGO_INKS,
  LOGO_SHAPES,
  logoFileName,
  logoFiles,
  logoGrounds,
  logoStyles,
  logoVariants,
  parseLogoFile,
  posterFileName,
  rgbOf,
  shownAddress,
  STICKER_SHEET_KEYS,
  isStickerSheetKey,
  stickerFileName,
  V1_LOGO_FILES,
} from "@/modules/pr-kit/domain/kit";
import { CLUB_SLUG, LOGO_PARTS, PALETTE } from "@/theme/brand";

/**
 * §1015 — «PR Kit»: what the kit holds and what every file is called.
 *
 * Every download is named from the club's slug (`club.json`, read through `brand.ts`), never a literal — so a fork's files carry
 * the fork's name — and the app's names are the very names `yarn brand:assets` writes (`scripts/brand-kit.mjs`), shape by shape,
 * ink by ink. The address under a code is the site's address as a person reads it: no scheme, no `www.`, no closing slash —
 * the code keeps the whole one. And the club's colour is the palette's primary, as hex and as RGB.
 */
describe("§1015 the PR kit's files and names", () => {
  it("names every file from the club's slug", () => {
    for (const { shape, ink } of logoVariants()) {
      for (const format of LOGO_FORMATS) expect(logoFileName(shape, ink, format).startsWith(`${CLUB_SLUG}-`), `${shape} ${ink} ${format}`).toBe(true);
    }
    expect(logoFileName("lockup", "primary", "svg")).toBe(`${CLUB_SLUG}-logo-primary.svg`);
    expect(logoFileName("emblem", "white", "png")).toBe(`${CLUB_SLUG}-emblem-white-4000px.png`);
    expect(logoFileName("lockup", "black", "pdf")).toBe(`${CLUB_SLUG}-logo-black.pdf`);
    expect(STICKER_SHEET_KEYS.map((sheet) => stickerFileName(sheet))).toEqual([
      `${CLUB_SLUG}-stickers-qr-12-per-sheet.pdf`,
      `${CLUB_SLUG}-stickers-qr-24-per-sheet.pdf`,
      `${CLUB_SLUG}-stickers-logo-12-per-sheet.pdf`,
      `${CLUB_SLUG}-stickers-logo-24-per-sheet.pdf`,
      `${CLUB_SLUG}-stickers-logo-40-per-sheet.pdf`,
      `${CLUB_SLUG}-stickers-logo-12-per-sheet-on-primary.pdf`,
    ]);
    expect(posterFileName("ro")).toBe(`${CLUB_SLUG}-youtube-poster-a4-ro.pdf`);
    // Another slug, another name: nothing of this club's is written in.
    expect(logoFileName("lockup", "primary", "svg", "someclub")).toBe("someclub-logo-primary.svg");
    // §1046: the white on the club's colour, with the stickers' «on-primary» word.
    expect(logoFileName("lockup", "white", "png", undefined, "primary")).toBe(`${CLUB_SLUG}-logo-white-on-primary-4000px.png`);
    expect(logoFileName("emblem", "white", "pdf", "someclub", "primary")).toBe("someclub-emblem-white-on-primary.pdf");
    expect(stickerFileName("logo-12-primary", "someclub")).toBe("someclub-stickers-logo-12-per-sheet-on-primary.pdf");
  });

  it("names the SVGs and PNGs exactly as the script writes them, and shares its PNG width", () => {
    const written = kitFiles(CLUB_SLUG, [...LOGO_PARTS]).map(({ name }) => name).sort();
    const named = logoFiles()
      .flatMap(({ shape, ink, ground, style }) => (["svg", "png"] as const).map((format) => logoFileName(shape, ink, format, undefined, ground, style)))
      .sort();
    expect(named).toEqual(written);
    // §1046: the white alone also comes on the club's colour, in the app as in the script.
    for (const ink of LOGO_INKS) expect([...logoGrounds(ink)], ink).toEqual(kitGrounds(ink));
    expect(logoFiles().filter(({ ground, style }) => ground === "primary" && style === "colour")).toEqual([
      { shape: "lockup", ink: "white", ground: "primary", style: "colour" },
      { shape: "emblem", ink: "white", ground: "primary", style: "colour" },
      ...LOGO_PARTS.map(({ key }) => ({ shape: key, ink: "white", ground: "primary", style: "colour" })),
    ]);
    // §1120: every ink but the black also in one colour, in the app as in the script, named «-mono».
    for (const ink of LOGO_INKS) expect([...logoStyles(ink)], ink).toEqual(kitStyles(ink));
    expect(logoFileName("lockup", "primary", "png", undefined, "none", "mono")).toBe(`${CLUB_SLUG}-logo-primary-mono-4000px.png`);
    expect(logoFileName("runners", "white", "pdf", undefined, "primary", "mono")).toBe(kitFileName(CLUB_SLUG, "runners", "white", "svg", "primary", "mono").replace(/\.svg$/, ".pdf"));
    expect(KIT_SHAPES.map(({ key }) => key)).toEqual([...LOGO_SHAPES]);
    expect(kitFileName(CLUB_SLUG, "emblem", "black", "svg")).toBe(logoFileName("emblem", "black", "svg"));
    expect(KIT_PNG_WIDTH).toBe(SCRIPT_PNG_WIDTH);
  });

  it("names the Facebook cover by the club and its size, never as one of the logo's files", () => {
    expect(FACEBOOK_COVER).toEqual({ width: 1640, height: 624 });
    expect(coverFileName()).toBe(`${CLUB_SLUG}-facebook-cover-1640x624.png`);
    expect(coverFileName("someclub")).toBe("someclub-facebook-cover-1640x624.png");
    expect(parseLogoFile(coverFileName())).toBeNull();
  });

  /*
    The owner, 2026-12-11, the cover in use: «still looks cropped, I need to be able to set extra padding». The slider's margin
    is left and right of the logo, in the cover's pixels; the logo keeps its proportion, in the middle of the height.
  */
  it("lays the logo on the cover with the margin the slider sets, held to the slider's ends", () => {
    const logo = { width: 1669.9, height: 493 };
    const start = coverLayout(COVER_MARGIN.start, logo);
    expect(start.x).toBe(COVER_MARGIN.start);
    expect(start.width).toBe(FACEBOOK_COVER.width - 2 * COVER_MARGIN.start);
    expect(start.height).toBeCloseTo((start.width * 493) / 1669.9, 6);
    expect(start.y).toBeCloseTo((FACEBOOK_COVER.height - start.height) / 2, 6);
    // A wider margin, a smaller logo; past the ends, the ends.
    expect(coverLayout(600, logo).width).toBeLessThan(start.width);
    expect(coverLayout(10_000, logo)).toEqual(coverLayout(COVER_MARGIN.max, logo));
    expect(coverLayout(-5, logo)).toEqual(coverLayout(COVER_MARGIN.min, logo));
    expect(coverLayout(Number.NaN, logo)).toEqual(start);
    // At the narrowest margin the logo still fits the height, and the start lies on the slider's own steps.
    const widest = coverLayout(COVER_MARGIN.min, logo);
    expect(widest.y).toBeGreaterThan(0);
    expect((COVER_MARGIN.start - COVER_MARGIN.min) % COVER_MARGIN.step).toBe(0);
    expect((COVER_MARGIN.max - COVER_MARGIN.min) % COVER_MARGIN.step).toBe(0);
    // A logo not loaded yet has no height to draw.
    expect(coverLayout(COVER_MARGIN.start, { width: 0, height: 0 }).height).toBe(0);
  });

  it("§1098 keeps the logo before it, «V1», by the names its files had: the old lockup and mountains, three inks, the white also on colour", () => {
    expect(V1_LOGO_FILES).toHaveLength(8);
    expect(V1_LOGO_FILES[0]).toEqual({
      word: "logo",
      ink: "primary",
      ground: "none",
      svg: `${CLUB_SLUG}-logo-primary.svg`,
      png: `${CLUB_SLUG}-logo-primary-4000px.png`,
      saveAs: { svg: `${CLUB_SLUG}-v1-logo-primary.svg`, png: `${CLUB_SLUG}-v1-logo-primary-4000px.png` },
    });
    expect(V1_LOGO_FILES.filter(({ ground }) => ground === "primary").map(({ svg }) => svg)).toEqual([`${CLUB_SLUG}-logo-white-on-primary.svg`, `${CLUB_SLUG}-mountains-white-on-primary.svg`]);
    // Saved as «<slug>-v1-…», never under a name today's logo downloads under — the names they lie by are today's (§1098; the
    // mountains since today's lockup has a part of that name, §1119) — and the route serves none of the names they are saved as.
    for (const { png, saveAs } of V1_LOGO_FILES) {
      expect(png.endsWith("-4000px.png")).toBe(true);
      expect(saveAs.svg.startsWith(`${CLUB_SLUG}-v1-`), saveAs.svg).toBe(true);
      for (const name of [saveAs.svg, saveAs.png]) expect(parseLogoFile(name), name).toBeNull();
    }
  });

  it("paints the three inks as the script does: the palette's primary, white and black — each on its own ground", () => {
    expect(kitColours(PALETTE).map(({ key }) => key)).toEqual([...LOGO_INKS]);
    expect(Object.fromEntries(kitColours(PALETTE).map(({ key, hex }) => [key, hex]))).toEqual(LOGO_INK_HEX);
    expect(LOGO_INK_HEX.primary).toBe(PALETTE.primary);
    expect(LOGO_INK_GROUND).toEqual({ primary: "#ffffff", white: PALETTE.primary, black: "#ffffff" });
  });

  it("reads a download's name back to what it names, and nothing else", () => {
    for (const { shape, ink, ground, style } of logoFiles()) {
      for (const format of LOGO_FORMATS) expect(parseLogoFile(logoFileName(shape, ink, format, undefined, ground, style))).toEqual({ shape, ink, ground, style, format });
    }
    // The black has no «-mono»: it is one colour already.
    expect(parseLogoFile(`${CLUB_SLUG}-logo-black-mono.svg`)).toBeNull();
    // Only the white comes on the club's colour.
    for (const name of [`${CLUB_SLUG}-logo-black-on-primary.svg`, `${CLUB_SLUG}-logo-primary-on-primary-4000px.png`]) expect(parseLogoFile(name), name).toBeNull();
    for (const name of ["", "logo.svg", "../../club/club.json", `${CLUB_SLUG}-logo-primary.svg/..`, `${CLUB_SLUG}-logo-red.svg`, `${CLUB_SLUG}-logo-primary.png`]) {
      expect(parseLogoFile(name), name).toBeNull();
    }
    expect(STICKER_SHEET_KEYS.every(isStickerSheetKey)).toBe(true);
    expect(isStickerSheetKey("qr-99")).toBe(false);
    expect(isStickerSheetKey("__proto__")).toBe(false);
  });

  it("prints an address as a person reads it: no scheme, no www., no closing slash", () => {
    expect(shownAddress("https://example.org")).toBe("example.org");
    expect(shownAddress("https://www.example.org/")).toBe("example.org");
    expect(shownAddress("http://localhost:47821")).toBe("localhost:47821");
    expect(shownAddress("https://www.youtube.com/@club")).toBe("youtube.com/@club");
    expect(shownAddress("https://qa.example.org/ro/")).toBe("qa.example.org/ro");
  });

  it("gives the club's colour as RGB beside its hex", () => {
    expect(rgbOf("#0039ca")).toEqual([0, 57, 202]);
    expect(rgbOf("#D6176F")).toEqual([214, 23, 111]);
    expect(() => rgbOf("blue")).toThrow();
    expect(rgbOf(PALETTE.primary)).toHaveLength(3);
  });
});

describe("§1119 the lockup's parts on their own", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g id="a"><g id="b"><path d="M0 0"/></g><path id="c" d="M1 1"/></g><g id="d"><path d="M2 2"/></g></svg>';

  it("leaves out each element it hides, a nested group whole, and frames the rest", () => {
    expect(partSvg(svg, { key: "x", hides: ["a"], viewBox: "1 2 3 4" })).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="1 2 3 4"><g id="d"><path d="M2 2"/></g></svg>');
    expect(partSvg(svg, { key: "x", hides: ["c", "d"], viewBox: "0 0 1 1" })).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><g id="a"><g id="b"><path d="M0 0"/></g></g></svg>');
  });

  it("throws on an id the file has not, and on a part named like a shape", () => {
    expect(() => partSvg(svg, { key: "x", hides: ["missing"], viewBox: "0 0 1 1" })).toThrow(/missing/);
    expect(() => kitShapes([{ key: "logo", hides: [], viewBox: "0 0 1 1" }])).toThrow(/logo/);
    expect(LOGO_PARTS.every(({ hides }) => hides.length > 0)).toBe(true);
  });
});
