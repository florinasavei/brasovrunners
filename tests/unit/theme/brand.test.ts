import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "@/../messages/ro.json";
import en from "@/../messages/en.json";
import { CLUB } from "@/club/config";
import { iconSvg } from "../../../scripts/brand-kit.mjs";
import { contrastRatio, MAX_CARD_STEP, relativeLuminance } from "@/modules/appearance/domain/tint-contrast";
import {
  CALENDAR_IMAGE_THEMES,
  type CalendarImagePalette,
  CLUB_NAME,
  COLOR,
  COLOR_DARK,
  FONT,
  GRADIENT,
  LOGO,
  LOOK_ACCENT,
  mix,
  PALETTE,
  SITE_TINT,
  SURFACE_GRADIENT,
  TEAM_CANVAS,
  WORDMARK,
} from "@/theme/brand";
import {
  ACCENT_PAIRS,
  accentPairsOf,
  type BrandPair,
  CALENDAR_TONE_PAIRS,
  CALENDAR_TONE_TOKENS,
  HERO_PAIRS,
  LOOK_PAIRS,
  LOOK_PAIRS_DARK,
  TEXT_PAIRS,
  TEXT_PAIRS_DARK,
} from "@/theme/brand-pairs";
import { cmapHas, sfntCmap } from "../../helpers/font-cmap";

/**
 * The colour the club's logo file draws with (§885): `public/brand/logo.svg` states one, as its fills and its lines
 * (`fill="#rrggbb"`, `stroke="#rrggbb"`, or the same in a `style`). The palette's `primary` is held to it rather than to
 * a pinned hex, so a club that replaces both keeps this test, and a club that replaces one fails it.
 */
const LOGO_FILL = (() => {
  const text = readFileSync(join(process.cwd(), "public", LOGO.lockup.src), "utf8");
  const fills = new Set([...text.matchAll(/(?:fill|stroke)(?:="|\s*:\s*)(#[0-9a-fA-F]{6})/g)].map((match) => match[1].toLowerCase()));
  // Black is the trail's, its waypoints' and the altitude's (the owner, 2026-12-17); the one other colour is the club's.
  fills.delete("#000000");
  expect(fills.size, "logo.svg states one colour besides the trail's black").toBe(1);
  return [...fills][0];
})();

/** A pair's names, `COLOR.ink/COLOR.paper`, for the lists below that pin which pairs are asserted. */
const names = (pairs: readonly BrandPair[]) => pairs.map((pair) => `${pair.foreground.name}/${pair.background.name}`);

/**
 * BR-REQ-070-02 criterion 4 — colour contrast meets the accessibility baseline.
 *
 * The palette is a placeholder, but "placeholder" is not a reason to ship unreadable text: the
 * pairs below are the ones the pages actually render, and each is asserted against the WCAG
 * 2.1 AA threshold. When the club's t-shirt colours replace these values, this test is what
 * says whether they can be used as-is or need a darkened variant for text.
 *
 * The full audit of criterion 4 is an e2e concern (`seo.spec.ts`, not built). This covers the
 * half that is decidable from the tokens alone, which is the half that a brand swap breaks.
 */

describe("BR-REQ-070-02 the palette is readable", () => {
  it("computes a known ratio, so the helper itself is not the thing under test", () => {
    // Black on white is 21:1 exactly.
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
  });

  /*
    The pairs the pages render — body text on the page and on a card, field labels on both, the club
    blue as text on both, the hover shade on both, button text on the primary colour, text on the
    secondary colour — named by their tokens in `src/theme/brand-pairs.ts` since §692, which the
    design-system page draws with these ratios. The list below pins which pairs are asserted, so a
    pair dropped from the constant fails here rather than quietly leaving the page and the test.
  */
  it("asserts the ten light pairs the pages render", () => {
    expect(names(TEXT_PAIRS)).toEqual([
      "COLOR.ink/COLOR.paper",
      "COLOR.ink/COLOR.surface",
      "COLOR.inkMuted/COLOR.paper",
      "COLOR.inkMuted/COLOR.surface",
      "COLOR.blue/COLOR.paper",
      "COLOR.blue/COLOR.surface",
      "COLOR.blueInk/COLOR.paper",
      "COLOR.blueInk/COLOR.surface",
      "COLOR.paper/COLOR.blue",
      "COLOR.ink/COLOR.orange",
    ]);
    expect(TEXT_PAIRS[0].foreground.hex).toBe(COLOR.ink);
    expect(TEXT_PAIRS[0].background.hex).toBe(COLOR.paper);
  });

  for (const { foreground, background } of TEXT_PAIRS) {
    it(`clears AA for ${foreground.name} on ${background.name}`, () => {
      expect(contrastRatio(foreground.hex, background.hex)).toBeGreaterThanOrEqual(4.5);
    });
  }

  // The same pairs after dark (`DECISIONS.md` §93).
  it("asserts the nine dark pairs", () => {
    expect(names(TEXT_PAIRS_DARK)).toEqual([
      "COLOR_DARK.ink/COLOR_DARK.paper",
      "COLOR_DARK.ink/COLOR_DARK.surface",
      "COLOR_DARK.inkMuted/COLOR_DARK.paper",
      "COLOR_DARK.inkMuted/COLOR_DARK.surface",
      "COLOR_DARK.blue/COLOR_DARK.paper",
      "COLOR_DARK.blue/COLOR_DARK.surface",
      "COLOR_DARK.blueInk/COLOR_DARK.paper",
      "COLOR_DARK.paper/COLOR_DARK.blue",
      "COLOR.ink/COLOR.orange",
    ]);
    expect(TEXT_PAIRS_DARK[0].foreground.hex).toBe(COLOR_DARK.ink);
  });
  for (const { foreground, background } of TEXT_PAIRS_DARK) {
    it(`clears AA for dark: ${foreground.name} on ${background.name}`, () => {
      expect(contrastRatio(foreground.hex, background.hex)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("keeps the dark surface distinguishable from the dark page, in six-digit hex", () => {
    expect(COLOR_DARK.surface).not.toBe(COLOR_DARK.paper);
    for (const [name, value] of Object.entries(COLOR_DARK)) {
      expect(value, name).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  /*
    «Echipa»'s canvas (§701): the one public surface that keeps the brand's light colours after
    dark, so its pairs are asserted here as drawn — the words on a card, on a box, and the card
    colour on the blue itself, the blue that carries white text — rather than through the palette
    the other pages read, which flips with the scheme.
  */
  describe("the team canvas carries its words at AA, in either scheme, because it keeps the light colours", () => {
    const pairs: Array<[string, string, string, string]> = [
      ["the card colour", TEAM_CANVAS.card, "the canvas", TEAM_CANVAS.canvas],
      ["the page colour", COLOR.paper, "the canvas", TEAM_CANVAS.canvas],
      ["ink", TEAM_CANVAS.ink, "a card", TEAM_CANVAS.card],
      ["muted ink", TEAM_CANVAS.inkMuted, "a card", TEAM_CANVAS.card],
      ["the role title", TEAM_CANVAS.title, "a card", TEAM_CANVAS.card],
      ["ink", TEAM_CANVAS.ink, "a box", TEAM_CANVAS.box],
      ["muted ink", TEAM_CANVAS.inkMuted, "a box", TEAM_CANVAS.box],
      ["a link", TEAM_CANVAS.title, "a box", TEAM_CANVAS.box],
    ];
    for (const [foreground, hex, background, on] of pairs) {
      it(`clears AA for ${foreground} on ${background}`, () => {
        expect(contrastRatio(hex, on)).toBeGreaterThanOrEqual(4.5);
      });
    }

    it("is the ink blue under white cards and the hero's tint under the boxes — brand tokens, no colour of its own", () => {
      // The large flat area keeps away from pure blue (`brand.ts`, the palette's note); the title on a card is the club's blue.
      expect(TEAM_CANVAS.canvas).toBe(COLOR.blueInk);
      expect(TEAM_CANVAS.card).toBe(COLOR.surface);
      expect(TEAM_CANVAS.title).toBe(COLOR.blue);
      expect(TEAM_CANVAS.box).toBe(GRADIENT.heroTint);
      for (const [name, value] of Object.entries(TEAM_CANVAS)) expect(value, name).toMatch(/^#[0-9a-f]{6}$/);
      // A box is a step darker than a card and a step lighter than the canvas: three surfaces the eye tells apart.
      expect(contrastRatio(TEAM_CANVAS.card, TEAM_CANVAS.box)).toBeGreaterThan(1.05);
      expect(contrastRatio(TEAM_CANVAS.box, TEAM_CANVAS.canvas)).toBeGreaterThan(4.5);
    });
  });

  it("records that the secondary colour is a surface, not a text colour", () => {
    // 2.64:1 on the page background. The theme uses it the only way it works — as a fill with
    // dark text on top, which is the `ink on orange` pair above at 6.25:1. This assertion is
    // here so that colouring text with it looks like breaking a rule rather than picking a
    // colour, and so the same question gets asked of the club's real secondary.
    expect(contrastRatio(COLOR.orange, COLOR.paper)).toBeLessThan(4.5);
  });

  it("keeps the surface distinguishable from the page behind it", () => {
    // Not a WCAG threshold — cards are separated by a border as well. This only catches a
    // brand swap that makes `surface` and `paper` the same colour, which would flatten the
    // event list into one undifferentiated column.
    expect(COLOR.surface).not.toBe(COLOR.paper);
  });

  it("uses the blue the club's own logo file states: primary equals logo.svg's fill", () => {
    // Every path in public/brand/logo.svg is filled with this value. If the club settles on
    // the t-shirt's navy instead, this and the SVG have to move together — a palette that
    // disagrees with the logo beside it is the one branding error everybody notices.
    expect(PALETTE.primary).toBe(LOGO_FILL);
    expect(COLOR.blue).toBe(PALETTE.primary);
  });

  it("BR-REQ-101-01: reads every colour of the club from club/club.json, the hue names aliases of its roles (§885)", () => {
    const written = CLUB.palette;
    expect({ blue: COLOR.blue, blueInk: COLOR.blueInk, orange: COLOR.orange }).toEqual({ blue: written.primary, blueInk: written.primaryInk, orange: written.secondary });
    expect({ blue: COLOR_DARK.blue, blueInk: COLOR_DARK.blueInk }).toEqual({ blue: written.dark.primary, blueInk: written.dark.primaryInk });
    expect(LOOK_ACCENT.pink).toEqual(written.look);
    expect(LOOK_ACCENT.orange).toEqual(written.secondaryLook);
    expect(written.look.light.accent).toBe(written.accent);
    expect({ deep: GRADIENT.deep, mid: GRADIENT.mid, light: GRADIENT.light }).toEqual(written.kit);
    expect({ faint: SITE_TINT.faintBlue, light: SITE_TINT.lightBlue, grey: SITE_TINT.blueGrey, hero: GRADIENT.heroTint, heroDark: GRADIENT.heroTintDark }).toEqual({
      faint: written.tints.faint,
      light: written.tints.light,
      grey: written.tints.grey,
      hero: written.tints.hero,
      heroDark: written.tints.heroDark,
    });
    expect(PALETTE.tints).toEqual(written.tints);
  });

  it("uses six-digit hex everywhere, which the contrast helper assumes", () => {
    for (const [name, value] of Object.entries(COLOR)) {
      expect(value, name).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

/**
 * BR-REQ-070-02 criterion 4, for «Tema v2» (§708): the facelift's tokens, each with its dark
 * twin, and every pair the new look draws held at AA — and the pink that carries words held under
 * every page tint the club may choose, because it is never lighter than the muted ink §488 already
 * holds there.
 */
describe("BR-REQ-070-02 the new look's palette is readable", () => {
  const LOOK_TOKENS = ["accent", "accentInk", "accentDeep", "accentTint", "kindSpecial", "kindSpecialInk", "kindOther", "inkStrong"] as const;

  it("has every new token in both schemes, in six-digit hex", () => {
    for (const key of LOOK_TOKENS) {
      expect(COLOR[key], key).toMatch(/^#[0-9a-f]{6}$/);
      expect(COLOR_DARK[key], key).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("asserts the seventeen pairs of each scheme", () => {
    expect(LOOK_PAIRS).toHaveLength(17);
    expect(LOOK_PAIRS_DARK).toHaveLength(17);
    expect(names(LOOK_PAIRS).slice(0, 5)).toEqual([
      "COLOR.accentInk/COLOR.paper",
      "COLOR.accentInk/COLOR.surface",
      "COLOR.accentInk/COLOR.accentTint",
      "COLOR.surface/COLOR.accentInk",
      "COLOR.surface/COLOR.accentDeep",
    ]);
    // The dark list is the light one with the dark tokens, and the dark page under the fills.
    expect(names(LOOK_PAIRS_DARK)).toEqual(
      names(LOOK_PAIRS).map((name) => name.replace(/COLOR\./g, "COLOR_DARK.").replace(/COLOR_DARK\.surface\/COLOR_DARK\.accent/g, "COLOR_DARK.paper/COLOR_DARK.accent")),
    );
  });

  for (const { foreground, background } of [...LOOK_PAIRS, ...LOOK_PAIRS_DARK]) {
    it(`clears AA for ${foreground.name} on ${background.name}`, () => {
      expect(contrastRatio(foreground.hex, background.hex)).toBeGreaterThanOrEqual(4.5);
    });
  }

  // The calendar's three colours by kind (the facelift's phase 4): the words on each fill and each dot on the page and a card, light and dark.
  it("draws the calendar's three tones from the phase-1 tokens: pink, green, grey", () => {
    expect(CALENDAR_TONE_TOKENS.weekly.fill).toBe("accentTint");
    expect(CALENDAR_TONE_TOKENS.special.fill).toBe("kindSpecial");
    expect(CALENDAR_TONE_TOKENS.other.fill).toBe("kindOther");
    expect(CALENDAR_TONE_PAIRS).toHaveLength(18);
  });
  for (const { foreground, background } of CALENDAR_TONE_PAIRS) {
    it(`clears AA for the calendar's ${foreground.name} on ${background.name}`, () => {
      expect(contrastRatio(foreground.hex, background.hex)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("holds the weekly runs at AA under every accent the club may choose: their pairs are the accent's own", () => {
    // The weekly tone wears the club's accent (`calendar-tone-sx.ts`): the words on its band and its dot on the page and on
    // a card are pairs `accentPairsOf` gives every accent, which `tests/unit/appearance/look-accent.test.ts` holds at AA
    // for every preset and a spread of typed colours.
    const { fill, ink, dot } = CALENDAR_TONE_TOKENS.weekly;
    const held = names(accentPairsOf("ACCENT", LOOK_ACCENT.pink));
    for (const [scheme, table] of [
      ["light", "COLOR"],
      ["dark", "COLOR_DARK"],
    ] as const) {
      const token = (key: string) => (key.startsWith("accent") ? `ACCENT.${scheme}.${key}` : `${table}.${key}`);
      expect(held).toContain(`${token(ink)}/${token(fill)}`);
      expect(held).toContain(`${token(dot)}/${token("paper")}`);
      expect(held).toContain(`${token(dot)}/${token("surface")}`);
    }
  });

  it("keeps the pink that carries words no lighter than the muted ink, so every page tint carries it", () => {
    expect(relativeLuminance(COLOR.accentInk)).toBeLessThanOrEqual(relativeLuminance(COLOR.inkMuted));
    for (const [tint, background] of Object.entries(SITE_TINT)) {
      expect(contrastRatio(COLOR.accentInk, background), tint).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("orders the pinks as the blues are ordered: resting, then the hover, deeper by day and lighter after dark", () => {
    expect(relativeLuminance(COLOR.accentDeep)).toBeLessThan(relativeLuminance(COLOR.accentInk));
    expect(relativeLuminance(COLOR_DARK.accentDeep)).toBeGreaterThan(relativeLuminance(COLOR_DARK.accentInk));
  });

  it("keeps the logo blue the logo's", () => {
    expect(COLOR.blue).toBe(LOGO_FILL);
    expect(COLOR.accentInk).not.toBe(COLOR.blue);
  });
});

/**
 * BR-REQ-070-02 criterion 4, again, for the gradients (§166).
 *
 * A flat background is one colour and one ratio. A gradient is a *range*, and a reader lands
 * somewhere in it: the countdown sits over the light end of the hero and the body text runs
 * across the whole of it. So every pair is asserted against **both stops**, in both schemes,
 * which is what stops "more gradients and shiny Front-End stuff" from costing somebody the
 * one sentence the hero exists to say.
 *
 * The accent gradient's two stops are the palette's own blue and its ink-blue, so their
 * ratios against button text are asserted above; what is asserted here is that the gradient
 * is actually made of them, because a hand-written stop inside the CSS string would be a hex
 * outside the palette and no other test would see it.
 */
describe("BR-REQ-070-02 the gradients are readable at both ends", () => {
  // Body text, muted text and the countdown over the hero's light end and its card end, in both
  // schemes; button text over both stops of the accent — the same pairs, from `brand-pairs.ts`.
  it("asserts the seven hero pairs and the four accent pairs", () => {
    expect(names(HERO_PAIRS)).toEqual([
      "COLOR.ink/GRADIENT.heroTint",
      "COLOR.ink/COLOR.surface",
      "COLOR.inkMuted/GRADIENT.heroTint",
      "COLOR.blue/GRADIENT.heroTint",
      "COLOR_DARK.ink/GRADIENT.heroTintDark",
      "COLOR_DARK.inkMuted/GRADIENT.heroTintDark",
      "COLOR_DARK.blue/GRADIENT.heroTintDark",
    ]);
    expect(HERO_PAIRS[0].background.hex).toBe(GRADIENT.heroTint);
    expect(names(ACCENT_PAIRS)).toEqual([
      "COLOR.paper/COLOR.blue",
      "COLOR.paper/COLOR.blueInk",
      "COLOR_DARK.paper/COLOR_DARK.blue",
      "COLOR_DARK.paper/COLOR_DARK.blueInk",
    ]);
  });

  for (const { foreground, background } of HERO_PAIRS) {
    it(`clears AA for ${foreground.name} over the hero's ${background.name}`, () => {
      expect(contrastRatio(foreground.hex, background.hex)).toBeGreaterThanOrEqual(4.5);
    });
  }

  for (const { foreground, background } of ACCENT_PAIRS) {
    it(`clears AA for ${foreground.name} over the accent's ${background.name}`, () => {
      expect(contrastRatio(foreground.hex, background.hex)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("keeps the hero a surface rather than a wash", () => {
    // The tint is a step away from the card colour, not a different colour. If a future edit
    // pushes it far enough to need its own text colour, the pairs above fail first — this
    // catches the milder version, where the hero stops reading as a card at all.
    expect(GRADIENT.heroTint).not.toBe(COLOR.surface);
    expect(GRADIENT.heroTintDark).not.toBe(COLOR_DARK.surface);
    expect(contrastRatio(COLOR.surface, GRADIENT.heroTint)).toBeLessThan(1.5);
    expect(contrastRatio(COLOR_DARK.surface, GRADIENT.heroTintDark)).toBeLessThan(1.5);
  });

  it("states the new tints in six-digit hex, which the contrast helper assumes", () => {
    expect(GRADIENT.heroTint).toMatch(/^#[0-9a-f]{6}$/);
    expect(GRADIENT.heroTintDark).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("builds every CSS gradient out of palette tokens and nothing else", () => {
    // Every stop a component can paint has to be a value some assertion above has measured.
    // A colour typed straight into the CSS string would be a hex the palette never saw.
    const stops: Record<string, string[]> = {
      hero: [COLOR.surface, GRADIENT.heroTint],
      heroDark: [COLOR_DARK.surface, GRADIENT.heroTintDark],
      accent: [COLOR.blue, COLOR.blueInk],
      accentDark: [COLOR_DARK.blue, COLOR_DARK.blueInk],
      rule: [COLOR.blue, COLOR.orange],
      ruleDark: [COLOR_DARK.blue, COLOR.orange],
    };

    for (const [name, expected] of Object.entries(stops)) {
      const css = SURFACE_GRADIENT[name as keyof typeof SURFACE_GRADIENT];
      const found = css.match(/#[0-9a-f]{3,8}/g) ?? [];
      expect(found, name).toEqual(expected);
    }
  });
});

/**
 * §488 — «Aspectul site-ului»: every preset the club may put under the public pages is a page
 * colour like `COLOR.paper`, so every text colour that sits on the page has to clear AA on it,
 * and the white cards have to stay a step away from it without the page turning into a wash.
 */
describe("BR-REQ-070-02 every site background preset is readable", () => {
  const onPage: Array<[string, string]> = [
    ["body text", COLOR.ink],
    ["muted text", COLOR.inkMuted],
    ["the club blue as text", COLOR.blue],
    ["the hover shade", COLOR.blueInk],
  ];

  for (const [tint, background] of Object.entries(SITE_TINT)) {
    for (const [label, foreground] of onPage) {
      it(`clears AA for ${label} on the «${tint}» background`, () => {
        expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
      });
    }

    it(`keeps the «${tint}» background a page under white cards, in six-digit hex`, () => {
      expect(background).toMatch(/^#[0-9a-f]{6}$/);
      expect(background).not.toBe(COLOR.surface);
      // The same ceiling that refuses a «Personalizat» colour (`tint-contrast.ts`).
      expect(contrastRatio(COLOR.surface, background)).toBeLessThanOrEqual(MAX_CARD_STEP);
    });
  }

  it("keeps the platform's paper as the first preset, and the two blues are the club's blue over white", () => {
    expect(SITE_TINT.paper).toBe(COLOR.paper);
    // The club's blue laid over white at a share `a`: white moved `a` of the way to the blue, channel by channel.
    const overWhite = (share: number) => mix(COLOR.surface, COLOR.blue, share);
    expect(COLOR.surface).toBe("#ffffff");
    expect(SITE_TINT.faintBlue).toBe(overWhite(0.04));
    expect(SITE_TINT.lightBlue).toBe(overWhite(0.08));
  });
});

/**
 * BR-REQ-070-02 criterion 4, for «Salvează ca imagine» (§855): the themes are palettes of the three layouts,
 * so every palette has to carry the pairs the layouts draw — the words on the band and on the legend's pill,
 * the band's colour as words on a cell, the hours and the weekdays, the numbers and the titles on a day
 * whatever its tint, each series' words on its chip and its colour as the words of a cancelled chip. One
 * list, read against every palette, «Sezon»'s four included, so a colour changed in `brand.ts` fails here
 * rather than on somebody's feed. The hairline is only seen, so it has a visibility floor, not a text ratio.
 */
describe("BR-REQ-070-02 the calendar picture's palettes are readable in every layout", () => {
  const PAIRS: ReadonlyArray<[string, (palette: CalendarImagePalette) => string, (palette: CalendarImagePalette) => string]> = [
    ["the band's words on the band, the foot, a series' strip and the weekly chips", (p) => p.bandInk, (p) => p.band],
    ["the «Evenimente speciale» pill's words on its fill", (p) => p.bandInk, (p) => p.special[1]],
    ["the band's words on a social series' strip", (p) => p.bandInk, (p) => p.other[1]],
    ["the band's colour as words on a cell (a series' outlined strip, a weekly date's hour)", (p) => p.band, (p) => p.cell],
    ["the weekdays and the legend's notes on the muted row and panels", (p) => p.title, (p) => p.cellMuted],
    ["the hours on a cell", (p) => p.title, (p) => p.cell],
    ["the hours on a special day", (p) => p.title, (p) => p.special[0]],
    ["the hours on a social day", (p) => p.title, (p) => p.other[0]],
    ["the numbers and the titles on a cell", (p) => p.cellInk, (p) => p.cell],
    ["the numbers and the titles on a special day", (p) => p.cellInk, (p) => p.special[0]],
    ["the numbers and the titles on a social day", (p) => p.cellInk, (p) => p.other[0]],
    ["the legend's names on the muted panels", (p) => p.cellInk, (p) => p.cellMuted],
    ["«Anulat», a special date's glyphs and its outlined chip on a cell", (p) => p.special[1], (p) => p.cell],
    ["a social date's glyphs and its outlined chip on a cell", (p) => p.other[1], (p) => p.cell],
    ["a special date's glyphs and the agenda's day number on the special tint", (p) => p.special[1], (p) => p.special[0]],
    ["a social date's glyphs and the agenda's day number on the social tint", (p) => p.other[1], (p) => p.other[0]],
    ["the band's words on a third series' strip of one weekday, the cell's ink", (p) => p.bandInk, (p) => p.cellInk],
    ["the band's colour as the agenda's day number on a weekly date's card", (p) => p.band, (p) => p.weekly[0]],
    ["the hours on a weekly date's card", (p) => p.title, (p) => p.weekly[0]],
    ["the numbers and the titles on a weekly date's card", (p) => p.cellInk, (p) => p.weekly[0]],
    ["a weekly date's glyphs on its card", (p) => p.weekly[1], (p) => p.weekly[0]],
  ];

  for (const [name, palette] of Object.entries(CALENDAR_IMAGE_THEMES)) {
    describe(`the «${name}» palette`, () => {
      for (const [label, foreground, background] of PAIRS) {
        it(`clears AA for ${label}`, () => {
          expect(contrastRatio(foreground(palette), background(palette))).toBeGreaterThanOrEqual(4.5);
        });
      }

      it("has four series, each readable on its chip and as the words of its cancelled chip on a cell", () => {
        expect(palette.series).toHaveLength(4);
        for (const [fill, ink] of palette.series) {
          expect(contrastRatio(ink, fill)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(fill, palette.cell)).toBeGreaterThanOrEqual(4.5);
        }
      });

      it("keeps the grid's hairline visible on a cell, and every colour in six-digit hex", () => {
        // The site's own hairline on a card (`COLOR.line` on `COLOR.surface`) is 1.32:1; the poster's pale blue 1.49:1.
        expect(contrastRatio(palette.line, palette.cell)).toBeGreaterThanOrEqual(1.25);
        const colours = [...palette.background, palette.band, palette.bandInk, palette.cell, palette.cellInk, palette.cellMuted, palette.line, palette.title, ...palette.weekly, ...palette.special, ...palette.other, ...palette.series.flat()];
        for (const colour of colours) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
      });
    });
  }
});

describe("the brand assets the theme points at exist", () => {
  for (const [name, asset] of Object.entries(LOGO)) {
    it(`${name} resolves to a file in public/`, () => {
      // A renamed or moved asset is invisible in review and shows up as a broken image on the
      // club's own home page. `src` is root-relative, so it resolves under `public/`.
      const path = join(process.cwd(), "public", asset.src);
      expect(existsSync(path), asset.src).toBe(true);
      expect(readFileSync(path, "utf8")).toContain("<svg");
    });

    it(`${name} declares the viewBox its proportions are derived from`, () => {
      // The layout reserves space from width/height, and the browser fits the artwork to the
      // viewBox. If the two disagree the logo is letterboxed or stretched, which is invisible
      // in review and obvious on the club's home page.
      const svg = readFileSync(join(process.cwd(), "public", asset.src), "utf8");
      expect(svg).toContain(`viewBox="${asset.viewBox}"`);
      expect(asset.viewBox.split(" ").slice(2).join(" ")).toBe(`${asset.width} ${asset.height}`);
    });

    it(`${name} has a variant for dark grounds`, () => {
      // The artwork is a flat single colour, so it disappears on a dark background. The club
      // supplied a white version; this is the check that it is actually wired up.
      const path = join(process.cwd(), "public", asset.onDark);
      expect(existsSync(path), asset.onDark).toBe(true);
      expect(readFileSync(path, "utf8")).toContain(`viewBox="${asset.viewBox}"`);
    });
  }

  it("keeps the browser-tab icon the emblem's icon drawing (§1098)", () => {
    // `src/app/icon.svg` is a Next file convention: nothing imports it, so a new logo in
    // public/brand/ leaves the old one in the tab and no compiler notices. This is the only
    // thing that does. The emblem, not the whole logo: a tab is square, the lockup 3.4:1 —
    // and only what `logo.mark.icon` keeps, in its square (the owner, 2026-12-11: «just the
    // runners and the mountain»).
    // Line endings aside: a Windows checkout writes either file with CRLF (`text=auto`), the script writes LF.
    const emblem = readFileSync(join(process.cwd(), "public", LOGO.mark.src), "utf8").replace(/\r\n/g, "\n");
    const icon = readFileSync(join(process.cwd(), "src", "app", "icon.svg"), "utf8").replace(/\r\n/g, "\n");

    expect(icon).toBe(iconSvg(emblem, LOGO.mark.icon));
    for (const id of LOGO.mark.icon?.hides ?? []) expect(icon).not.toContain(`id="${id}"`);
  });

  it("names a fallback stack, so a missing webfont does not fall back to Times", () => {
    expect(FONT.fallback).toMatch(/sans-serif$/);
  });

  describe("the kit wordmark constant stays inside what the kit typeface can render", () => {
    it("BR-REQ-101-01: has every wordmark character in the font's cmap (§885)", () => {
      // Read from the font's own cmap. Facón, Brașov's face, maps 129 characters and not one of
      // ș ț ă â î in either the comma-below or the cedilla encoding. Writing "BRAȘOV" in the
      // wordmark would not throw — it would silently render the Ș in the fallback font, one Roboto
      // letter in the middle of a Facón word. A club's own face and wordmark answer the same question.
      const cmap = sfntCmap(join(process.cwd(), "src/theme/fonts/Wordmark.ttf"));
      const missing = [...new Set(WORDMARK)].filter((char) => !cmapHas(cmap, char.codePointAt(0) ?? 0));
      expect(missing).toEqual([]);
      expect(cmapHas(cmap, "ș".codePointAt(0) ?? 0)).toBe(false);
    });

    it("is the kit's logotype, not the club's name: both read from club/club.json", () => {
      // The name, spelled properly, is CLUB_NAME and is what the header link announces to a
      // screen reader. These two are allowed to differ; that is the whole point.
      expect(WORDMARK).toBe(CLUB.wordmark);
      expect(CLUB_NAME).toBe(CLUB.name);
      expect(WORDMARK).not.toBe(CLUB_NAME);
    });

    it("is the one copy of the club's name: the catalogues ask for it rather than hold it (§215, §369)", () => {
      // CLUB_NAME is what a registration *records* when somebody ticks "I am a member": one
      // string, the same for a Romanian and an English submission, so the export has one club
      // and not three spellings of it. The catalogues used to hold a second copy under
      // `Site.name`, kept equal by this test; now they hold none, and the tick's own words take
      // the constant as `{club}`, so the name a runner reads is the name the row stores.
      expect("name" in messages.Site).toBe(false);
      expect("name" in en.Site).toBe(false);
      const ro = createTranslator({ locale: "ro", messages, namespace: "Registration" });
      const english = createTranslator({ locale: "en", messages: en, namespace: "Registration" });
      expect(ro("clubMemberDeclared", { club: CLUB_NAME })).toBe(`Sunt membru al grupului ${CLUB_NAME}`);
      expect(english("clubMemberDeclared", { club: CLUB_NAME })).toBe(`I am a member of the ${CLUB_NAME} group`);
    });

    it("ships the font it is set in, with the licence beside it", () => {
      // next/font/local resolves this path at build time, so a rename breaks the build rather
      // than the page. The licence is asserted because the file is redistributed in every
      // deploy, and a font without its terms is the kind of thing nobody notices is missing.
      expect(existsSync(join(process.cwd(), "src/theme/fonts/Wordmark.ttf"))).toBe(true);
      expect(existsSync(join(process.cwd(), "src/theme/fonts/Wordmark-LICENSE.txt"))).toBe(true);
    });
  });
});
