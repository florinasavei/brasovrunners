/**
 * The club's visual identity, in one file.
 *
 * PLACEHOLDER. Every value below is a stand-in until the club supplies the real logo, the
 * t-shirt colours and the club typeface. It is written as a single set of named tokens so that
 * arrival is an edit to this file and nothing else: `AGENTS.md` §3.2 forbids wrappers around
 * MUI, so the theme reads these and components read the theme.
 *
 * What must be replaced, and what to replace it with:
 *
 *   colour   `palette` in `club/club.json`, by role, as hex (§885). Keep the token names here.
 *   logo     drop the real SVGs over `public/brand/*.svg`, same filenames, and write their
 *            proportions in `club/club.json`'s `logo`; then `yarn brand:assets`.
 *   font     `src/theme/fonts/Wordmark.ttf` and its licence beside it (§885); see FONT below.
 *            A licence permitting web embedding is required before a typeface
 *            is self-hosted — many licences that cover print do not, and shipping one that
 *            does not is redistribution the club would be liable for.
 *
 * Nothing here is a rule that carries trust, so this file is not priority-1. It is, however,
 * the only place in `src/` allowed to name a colour.
 *
 * The club's identity — its name, its wordmark, its short forms, its logo files — is not written here
 * any more but read from `club/club.json` (§882, through `src/club/config.ts`): this file keeps every
 * name it exported, so none of the places that read them changed. Since §885 the club's colours are
 * there too (`palette`, by role); the platform's neutrals and this file's arithmetic stay here, and this
 * is still the only file that turns a colour into another.
 */
import { CLUB } from "@/club/config";
import type { ClubConfig, ClubPalette, ClubShades } from "@/club/schema";

/*
  The colour arithmetic (§885), here because this is the one file that computes colours: the WCAG contrast
  the AA tests and the backoffice's colour checks measure with (`appearance/domain/tint-contrast.ts` names
  it from here), `mix`, and the accent's derivation (`shadesOf`, which `appearance/domain/accent-shades.ts`
  answers a typed colour with). The palette below calls them only for a colour `club.json` leaves out.
*/

/** A colour as the club may type it: `#rrggbb`, six hex digits, nothing else. */
export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** WCAG 2.1 AA for body-size text. */
export const MIN_TEXT_CONTRAST = 4.5;

/** The contrast an accent's `accentInk` keeps against the card, in either scheme. */
export const ACCENT_INK_CONTRAST = 7;

const channels = (hex: string) => [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));

/** WCAG 2.1 relative luminance of a `#rrggbb` colour. */
export function relativeLuminance(hex: string): number {
  if (!HEX_COLOR.test(hex)) throw new Error(`not a #rrggbb colour: ${hex}`);
  const [r, g, b] = channels(hex).map((value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio between two `#rrggbb` colours, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** `from` moved `share` (0–1) of the way to `to`, channel by channel, as `#rrggbb`. */
export function mix(from: string, to: string, share: number): string {
  const end = channels(to);
  return `#${channels(from)
    .map((value, index) => Math.round(value + (end[index] - value) * share).toString(16).padStart(2, "0"))
    .join("")}`;
}

/**
 * The platform's neutrals, the same for every club, by day (`COLOR`) and after dark (`COLOR_DARK`), in the order
 * those list them: the body's text, the secondary text (captions, field labels), the page background and the card
 * and surface background, one step lighter than the page. Here, ahead of the palette, because a club's missing
 * shades are derived against them.
 */
const NEUTRAL = { ink: "#1c1b19", inkMuted: "#5b574f", paper: "#fafaf7", surface: "#ffffff" } as const;
const NEUTRAL_DARK = { paper: "#111318", surface: "#1a1d24", ink: "#f3f2ee", inkMuted: "#b5b2a9" } as const;
const BLACK = "#000000";
const WHITE = "#ffffff";

/**
 * The first 1 % step from `from` towards `to`, from `first` to `last` percent (either way round), that keeps
 * `keeps`; `otherwise` when none does.
 */
function firstStep(from: string, to: string, first: number, last: number, keeps: (hex: string) => boolean, otherwise: string): string {
  const by = first <= last ? 1 : -1;
  for (let step = first; step !== last + by; step += by) {
    const candidate = mix(from, to, step / 100);
    if (keeps(candidate)) return candidate;
  }
  return otherwise;
}

const atAa = (a: string, b: string) => contrastRatio(a, b) >= MIN_TEXT_CONTRAST;

/**
 * One scheme's four shades of `base`, walked towards `toward` (black by day, white after dark): the accent
 * at AA on the page and the card; its ink 15 % further at least, to `inkKeeps`; the pressed shade 15 % further
 * again, `deepGap` past the ink's contrast on the card (at most `deepCap`); and the tint, the card with
 * `tintShare` % of the accent in it, lessened until the ink, the muted ink and the accent's ink read on it.
 */
function schemeShades(base: string, n: typeof NEUTRAL | typeof NEUTRAL_DARK, toward: string, inkKeeps: (hex: string) => boolean, deepGap: number, deepCap: number, tintShare: number): ClubShades {
  const accent = firstStep(base, toward, 0, 100, (hex) => atAa(hex, n.paper) && atAa(hex, n.surface), toward);
  const accentInk = firstStep(accent, toward, 15, 100, inkKeeps, toward);
  const deepTarget = Math.min(contrastRatio(n.surface, accentInk) + deepGap, deepCap);
  const accentDeep = firstStep(accentInk, toward, 15, 100, (hex) => contrastRatio(n.surface, hex) >= deepTarget, toward);
  const accentTint = firstStep(n.surface, accent, tintShare, 1, (hex) => atAa(n.ink, hex) && atAa(n.inkMuted, hex) && atAa(accentInk, hex), n.surface);
  return { accent, accentInk, accentDeep, accentTint };
}

/**
 * An accent's four shades in both schemes, derived from one `#rrggbb` (§723; the rules are written out in
 * `appearance/domain/accent-shades.ts`, which judges a typed colour first and then asks this). By day the ink is
 * also no lighter than the muted ink, so every page tint carries it; after dark it only keeps its contrast.
 */
export function shadesOf(base: string): { readonly light: ClubShades; readonly dark: ClubShades } {
  const inkContrast = (surface: string) => (hex: string) => contrastRatio(surface, hex) >= ACCENT_INK_CONTRAST;
  const dayInk = (hex: string) => relativeLuminance(hex) <= relativeLuminance(NEUTRAL.inkMuted) && inkContrast(NEUTRAL.surface)(hex);
  return {
    light: schemeShades(base, NEUTRAL, BLACK, dayInk, 2.5, 19, 10),
    dark: schemeShades(base, NEUTRAL_DARK, WHITE, inkContrast(NEUTRAL_DARK.surface), 2, 16, 14),
  };
}

/**
 * The club's palette by role (§885): `club/club.json`'s `palette` as written, and for each colour a club leaves
 * out, the derivation from its required ones — the primary and its ink by day and after dark, the secondary and the
 * accent: the tints and the kit's gradient mixed from the primary, each accent's four shades walked by `shadesOf`.
 * Brașov's file writes every value out, its hand-picked tints included, so what it wrote wins over every mix and
 * every token below is the literal it was (`tests/unit/club/__snapshots__/palette-exports.json`). The hue names the
 * rest of the code reads (`COLOR.blue`, `COLOR.orange`…) are aliases of these roles.
 */
const written: ClubPalette = CLUB.palette;
const { primary, primaryInk, dark } = written;
export const PALETTE = {
  ...written,
  kit: { deep: mix(primaryInk, BLACK, 0.55), mid: mix(primaryInk, BLACK, 0.2), light: mix(primary, WHITE, 0.3), ...written.kit },
  tints: {
    /** The primary at 4 % over white: «Albastru abia vizibil». */
    faint: mix(primary, WHITE, 0.96),
    /** At 8 %: «Albastru deschis», and the emails' highlighted band. */
    light: mix(primary, WHITE, 0.92),
    /** A cool grey leaning to the primary: «Gri albăstrui». */
    grey: mix(primaryInk, WHITE, 0.93),
    /** The hero's far end, the boxes on «Echipa»'s canvas, the poster's weekday row. */
    hero: mix(primary, WHITE, 0.9),
    /** The hero's far end after dark. */
    heroDark: mix(NEUTRAL_DARK.surface, dark.primary, 0.1),
    /** The poster's hairline. */
    rule: mix(primary, WHITE, 0.78),
    /** The registrations sheet's member fill, a step stronger than its sky blue. */
    sheet: mix(primary, WHITE, 0.77),
    /** The primary preset's pressed button by day, and after dark. */
    deep: mix(primaryInk, BLACK, 0.2),
    deepDark: mix(dark.primaryInk, WHITE, 0.3),
    ...written.tints,
  },
  look: written.look ?? shadesOf(written.accent),
  secondaryLook: written.secondaryLook ?? shadesOf(written.secondary),
} as const;

/**
 * The palette.
 *
 * `blue` is the club's `primary`, taken from the club's own logo file, where it is the drawing's one
 * colour — `#0039ca` since the logo of §1098 (the owner, 2026-12-10: «use the new club color»), the pure
 * sRGB `#0000ff` of the first logo before it (`brand.test.ts` holds the logo and the palette equal). It
 * is not sampled from the t-shirt, whose blue is a navy-to-cyan gradient: the supplied vector file
 * wins, because it is the only place the colour is stated as a value rather than photographed under a lamp.
 *
 * `blueInk` exists because a bright blue is a poor UI colour even when it passes contrast: it reads
 * like the default unvisited-link colour of every browser, so buttons and headings set in it read
 * as unstyled. It is used for large flat areas; the logo keeps its exact blue.
 *
 * `ink` is not pure black and `paper` is not pure white: full-contrast black on white is
 * harsher on a phone in daylight than the near-neutrals below, and both still clear the
 * contrast ratio asserted in `tests/unit/theme/brand.test.ts`.
 */
export const COLOR = {
  /** Primary, exactly as the supplied logo states it (`PALETTE.primary`). 8.24:1 on paper, 8.61:1 on a card. */
  blue: PALETTE.primary,
  /** Hover and pressed states, and any large fill where pure blue would vibrate (`PALETTE.primaryInk`). */
  blueInk: PALETTE.primaryInk,
  /** Secondary (`PALETTE.secondary`). Accents and the event-kind chips. */
  orange: PALETTE.secondary,
  /** Body text (`ink`), secondary text (`inkMuted`), the page (`paper`) and a card (`surface`): `NEUTRAL`. */
  ...NEUTRAL,
  /** Hairlines and dividers. */
  line: "#e2e0d8",

  /*
    The new look's tokens (§708; `docs/REDESIGN.md` § The visual system, decision 1): drawn only
    under «Aspectul nou», on the public pages, never in the backoffice, an email, a PDF, a race
    number or a share card — those keep the logo blue. Each has a twin in `COLOR_DARK` and its pairs
    in `brand-pairs.ts` (`LOOK_PAIRS`), held at AA by `tests/unit/theme/brand.test.ts`.
  */
  /*
    `PALETTE.look.light`, its four shades in this order:
    - `accent`, the hot pink: the mark, a rule, a large word. 4.77:1 on the page, white on it 4.99:1.
    - `accentInk`, the pink that carries words: `primary` under the new look — a link, an outline, a
      contained button's fill under white text (7.6:1). No lighter than `inkMuted`, so every page tint the
      club may choose (§488 holds `inkMuted` at AA on it) carries it too — the test asserts the order.
    - `accentDeep`, a contained pink button under the pointer: deeper still, white on it 10.4:1.
    - `accentTint`, a pale pink band or chip under ink or `accentInk` (the weekly runs' chip).
  */
  ...PALETTE.look.light,
  /** A special event's fill in the calendar and its chips (a later phase): a pale green. */
  kindSpecial: "#dcefe0",
  /** The words on `kindSpecial`, and a green as text on the page or a card. */
  kindSpecialInk: "#1d5e2a",
  /** Any other event's fill: a warm grey under ink. */
  kindOther: "#ecebe6",
  /** Headings under the new look, a step darker than the body's ink. */
  inkStrong: "#0f0e0d",
} as const;

/**
 * The same brand after dark (`DECISIONS.md` §93; the owner: "I need a dark theme switcher").
 *
 * Not an inversion: pure blue on near-black is 2.4:1 and unreadable, so the primary lifts to
 * a lighter blue of the same hue (`blue`), and the ink-blue hover becomes the lighter `blueInk`
 * so the order — resting, then hover — reads the same way. Paper and surface are warm greys,
 * not black, for the reason `paper` is not white. The orange stays; it was chosen as a fill
 * under dark text, and that pair holds on either scheme. Every pair below is asserted in
 * `tests/unit/theme/brand.test.ts` exactly as the light ones are.
 */
export const COLOR_DARK = {
  /** Primary as text and outlines (`PALETTE.dark.primary`): 7.6:1 on the dark page. */
  blue: PALETTE.dark.primary,
  /** Hover and pressed states, lighter still (`PALETTE.dark.primaryInk`). */
  blueInk: PALETTE.dark.primaryInk,
  /** The page, a card, the body's text and the secondary text after dark: `NEUTRAL_DARK`. */
  ...NEUTRAL_DARK,
  /** Hairlines and dividers. */
  line: "#2c3038",

  /*
    The new look's twins (§708): lighter pinks of the same hue on the dark page, as the blue lifts
    (the order resting → hover reads the same way), and the fills walked towards the dark surface.
  */
  /*
    `PALETTE.look.dark`: the hot pink after dark (6.56:1 on the page); `primary` under the new look after
    dark (text 8.64:1 on the page, and a fill under the dark page colour); a contained pink button under the
    pointer, lighter still; the pale pink band after dark.
  */
  ...PALETTE.look.dark,
  /** A special event's fill after dark. */
  kindSpecial: "#173b22",
  /** The words on it, and green as text on the dark page. */
  kindSpecialInk: "#8fd9a0",
  /** Any other event's fill after dark. */
  kindOther: "#2a2d33",
  /** Headings under the new look after dark. */
  inkStrong: "#ffffff",
} as const;

/**
 * The calendar apps' own marks in the subscribe box (`SubscribeBox`): Google's four colours and
 * Outlook's two blues, as each company draws them, so a reader finds their app by its logo. Not the
 * club's palette and never a surface: a logo keeps its colours in both schemes, as the companies ask.
 */
export const PROVIDER_LOGO = {
  googleBlue: "#4285F4",
  googleGreen: "#34A853",
  googleYellow: "#FBBC05",
  googleRed: "#EA4335",
  outlookBlue: "#0078D4",
  outlookLight: "#28A8EA",
  outlookInk: "#FFFFFF",
} as const;

/**
 * The public pages' background tints the club may choose from (§488, «Aspectul site-ului» under
 * Pagini → «Aspect»). Light scheme only: after dark the page stays `COLOR_DARK.paper`.
 *
 * The owner asked for "a slight shade of blue (club colours)": white, the club's blue laid over
 * white at about 4 % and about 8 %, and a blue-grey. Each is a page colour under white cards, so
 * every text colour that sits on it has to clear AA and the cards have to stay visible without the
 * page turning into a wash — `tests/unit/theme/brand.test.ts` asserts both over every preset, and
 * the same two rules refuse a «Personalizat» colour the club types
 * (`modules/appearance/domain/tint-contrast.ts`).
 */
export const SITE_TINT = {
  /** «Alb»: the platform's page colour, unchanged — the default. */
  paper: COLOR.paper,
  /** «Albastru abia vizibil»: `COLOR.blue` at 4 % over white (255 − 0.04 × 255 = 245). */
  faintBlue: PALETTE.tints.faint,
  /** «Albastru deschis»: `COLOR.blue` at 8 % over white (255 − 0.08 × 255 ≈ 235). */
  lightBlue: PALETTE.tints.light,
  /** «Gri albăstrui»: a cool grey leaning to the club's blue. */
  blueGrey: PALETTE.tints.grey,
} as const;

/**
 * The emails' highlighted line (§580, amending §68 and §392; the owner, 2026-09-30: «I need more bold
 * and highlight in the emails sent to participants»): the one fact a message is about — the race
 * number and the desk code, the deadline, the start and the place — on a soft band in the club's
 * blue, the same in every message. No new colour: the band is the club's blue at about 8 % over
 * white (`SITE_TINT.lightBlue`), its left edge the ink blue, its words the body's ink.
 *
 * A message declares itself light (`templates.ts#card`), and Gmail's app darkens it anyway by
 * inverting it; the pairs hold either way — `tests/unit/notifications/email-emphasis.test.ts`
 * asserts the words on the band, the edge beside it and the band against the card, as sent and
 * inverted.
 */
export const EMAIL_EMPHASIS = {
  band: SITE_TINT.lightBlue,
  edge: COLOR.blueInk,
  ink: COLOR.ink,
  /** The quieter sentences — "ignore this if it was not you", where the data came from. */
  quiet: COLOR.inkMuted,
} as const;

/**
 * The organizers' own words in «Trimite un mesaj participanților» (§947; the owner, 2026-11-16: «as vrea sa aiba alt
 * font si alt backround acest mesaj, sa fie mai vizibil»): a panel of their own, so the eye tells what the organizers
 * wrote from what every message says — the club's secondary colour walked pale behind the words, its ink step as the
 * left edge, the body's ink for the words, and a serif face that no other part of an email wears. No new colour: both
 * are the secondary look's own shades (`PALETTE.secondaryLook`), so another club's emails wear its own.
 *
 * The face is one every mail client has, with ș, ț, ă, â and î in it: a webfont is what a mail client drops. Single
 * quotes inside it, since it is written into a `style="…"` attribute.
 *
 * The pairs hold as sent and as Gmail's app inverts them — `tests/unit/notifications/organizer-words-panel.test.ts`
 * asserts the words on the panel, the edge beside it and the panel against the card.
 */
export const EMAIL_ORGANIZER_WORDS = {
  panel: PALETTE.secondaryLook.light.accentTint,
  edge: PALETTE.secondaryLook.light.accent,
  ink: COLOR.ink,
  font: "Georgia,'Times New Roman',Times,serif",
} as const;

/**
 * The club kit's gradient: deep navy at the shoulders, running lighter and more cyan down the
 * body, to white at the hem. It is the most distinctive thing the club already owns, and the
 * one part of the identity that is theirs rather than generic.
 *
 * DERIVED FROM A PHOTOGRAPH, and that is a real caveat. Sampling a vertical line down
 * `docs/brand/tricou-bvr.jpg` gives this ramp:
 *
 *   #0d1c3d → #09254b → #0f3c60 → #295572 → (white)
 *
 * The photo is warm-lit and underexposed, so those samples are duller and greyer than the
 * garment: the shirt reads as a vivid royal-to-cyan on a screen, and the measured values do
 * not. The stops below keep the sampled *structure* — same hue progression, same direction —
 * with saturation restored to what the fabric actually looks like. They are a proposal, not a
 * measurement. The authoritative values are in the print file the kit supplier holds; ask for
 * them before this ships anywhere a member will compare it against a shirt.
 */
export const GRADIENT = {
  /** `PALETTE.kit`: `deep` at the shoulders, `mid` mid-body, `light` approaching the hem. */
  ...PALETTE.kit,
  /**
   * Top to bottom, the way the shirt is worn. Kept as a CSS value rather than assembled at
   * each use, so every surface that carries it carries the same one.
   */
  vertical: `linear-gradient(180deg, ${PALETTE.kit.deep} 0%, ${PALETTE.kit.mid} 55%, ${PALETTE.kit.light} 100%)`,

  /**
   * The two tints the site's own surfaces are allowed to end on (`DECISIONS.md` §166; the
   * owner: "I need more gradients and shiny Front-End stuff").
   *
   * NOT the kit ramp above. A hero carries a heading, two paragraphs, a countdown and a
   * button, so its background has to stay a *surface*: these are the card colour walked a
   * few steps towards the club's blue, which is about as far as a background can move before
   * body text on it stops clearing AA. `tests/unit/theme/brand.test.ts` asserts ink and
   * muted ink against both ends of both schemes, which is what makes that a rule rather than
   * a claim. The kit ramp stays for a surface that carries no text.
   */
  heroTint: PALETTE.tints.hero,
  /** The same step after dark: the dark card colour, walked towards the dark blue. */
  heroTintDark: PALETTE.tints.heroDark,
} as const;

/**
 * The registrations spreadsheet's tints (§787, amended; the owner, 2026-10-16: «color codes în funcție de status și dacă
 * sunt membri BVR»): the pale fills a row takes by its state, and the club's blue for its runners' cells.
 *
 * Paper-pale on purpose: they sit behind ordinary black text in Excel (the file has no dark mode and its
 * words are the sheet's automatic colour), so each is far past AA under black — `tests/unit/registrations/excel-live.test.ts`
 * measures every one — and none says a thing by colour alone, since the «Status» column spells the state out.
 * One tint per chip colour of the desk (`DeskRow`: confirmed `success`, a waiting or pending state `warning`);
 * the waiting list is the sky blue and a cancelled or expired row is grey, never red — a whole red row shouts.
 * `member` is the club's own blue walked pale, a step stronger than the sky so the two blues are told apart: it
 * follows the person's own tick (§796). `clubRunner` is a pale lavender for the club's runners without the tick (a
 * member account or the club typed in the form), and `guest` a pale peach for a special guest's identity cells (it comes
 * with an italic font, so a guest reads differently even printed in grey); both sit apart from the amber `warning`
 * and from each other, and the sheet's tests hold every pair distinct and every one at AA under black.
 */
export const SHEET_TINT = {
  success: "#d9f0dc",
  warning: "#fff0c2",
  info: "#d7edf8",
  neutral: "#e4e4e4",
  member: PALETTE.tints.sheet,
  clubRunner: "#e2d4f4",
  guest: "#ffd9c0",
} as const;

/**
 * The frame of a report sheet (§846; the owner, 2026-10-22, of the volunteers' file: «excel formatat frumos»): the header
 * row the club's deep blue with white words — the same pair as a primary button (`brand.blueInk` under `surface`, far past
 * AA) — and a hairline grid in the paper's own line colour a step darker, so a printed page still reads as a table. Apart
 * from `SHEET_TINT` on purpose: those are the conditional fills the registrations sheet's tests hold to its rules one by one.
 */
export const SHEET_FRAME = {
  header: COLOR.blueInk,
  headerInk: "#ffffff",
  grid: "#cfccc2",
} as const;

/**
 * The «PR Kit»'s print colours (§1015): the logo's three inks — the club's primary, white for a dark ground or a photograph,
 * black for a print in one ink — which `scripts/brand-assets.mjs` writes the kit's files in too; the paper and the codes'
 * black on it; the sticker sheets' light-grey cut line on paper and white on the primary; and YouTube's own red under the
 * poster's play button, with its white triangle — a provider's mark keeps its colours, as `PROVIDER_LOGO`'s do. The
 * poster's words wear the club's palette by role (`PALETTE.kit.deep`, `primaryInk`, `accent`), so another club's poster
 * wears its own.
 */
export const PR_KIT_COLOURS = {
  ink: { primary: PALETTE.primary, white: WHITE, black: BLACK },
  paper: WHITE,
  code: BLACK,
  cutLine: "#b8b8b8",
  cutLineOnPrimary: WHITE,
  youtubeRed: "#ff0000",
  youtubePlay: WHITE,
} as const;

/**
 * The colours a race's numbers may print in (§173, §177): six that stay apart from each other
 * on paper and from the club's blue, which is the empty choice. Hex triplets, because that is
 * what `events.bib_colour` checks for and what the sheet paints. The members' header offers the
 * same six (§664), its empty choice being the event's own band. Print colours, the platform's
 * rather than the club's, and here since §885 because this is the one file that names a colour.
 */
export const BIB_COLOURS = [
  { key: "green", hex: "#1b8a3a" },
  { key: "red", hex: "#c62828" },
  { key: "orange", hex: "#ef6c00" },
  { key: "purple", hex: "#6a1b9a" },
  { key: "teal", hex: "#00838f" },
  { key: "black", hex: "#212121" },
] as const;

/**
 * The new look's accent presets (§723, amending §708; the owner, 2026-10-11: «this should be a
 * configuration in the theme»): «Setări» → «Aspect» → «Aspectul nou» → «Culoarea de accent». Each is
 * the four shades the look wears — `accent` (the mark, a rule, a large word), `accentInk` (the words:
 * `primary.main` under the look), `accentDeep` (a pressed button), `accentTint` (a pale band, the
 * weekly runs' chip) — by day and after dark. A colour the club types instead is derived by the same
 * rules (`modules/appearance/domain/accent-shades.ts`), and every preset is held to them, pair by pair,
 * by `tests/unit/appearance/look-accent.test.ts`. The logo stays the club's blue under all of them (§711).
 */
export const LOOK_ACCENT = {
  /** «Roz», the default: phase 1's tokens (§708), unchanged. */
  pink: {
    light: { accent: COLOR.accent, accentInk: COLOR.accentInk, accentDeep: COLOR.accentDeep, accentTint: COLOR.accentTint },
    dark: { accent: COLOR_DARK.accent, accentInk: COLOR_DARK.accentInk, accentDeep: COLOR_DARK.accentDeep, accentTint: COLOR_DARK.accentTint },
  },
  /**
   * «Albastru»: the club's blue as today's look wears it — the logo blue, its ink blue for words, the
   * hero's tint for the band — and one deeper step for the pressed button (white on it 12.4:1; after
   * dark, a lighter step, 10.7:1 on the dark card).
   */
  blue: {
    light: { accent: COLOR.blue, accentInk: COLOR.blueInk, accentDeep: PALETTE.tints.deep, accentTint: GRADIENT.heroTint },
    dark: { accent: COLOR_DARK.blue, accentInk: COLOR_DARK.blueInk, accentDeep: PALETTE.tints.deepDark, accentTint: GRADIENT.heroTintDark },
  },
  /**
   * «Portocaliu»: the club's secondary orange, as the derivation makes it (the test asserts the
   * match). By day the orange itself is 2.6:1 on the page, too light to carry words, so its shades
   * walk towards brown until they do; after dark the orange is kept as it is.
   */
  orange: PALETTE.secondaryLook,
} as const;

/**
 * «Echipa»'s canvas (§701; the president's drawing: a blue canvas, white cards, light boxes at the
 * bottom, no lines). The one public surface that keeps the brand's light colours after dark — the
 * blue is the brand, and a white card on it is the drawing — so every token here is a light-scheme
 * value and the components name these rather than the palette, which flips.
 *
 * `canvas` is the ink blue, not the pure one: the large flat area §23 above keeps away from pure
 * blue, and at 9.9:1 under white it is also the blue that carries white text at AA. The cards are
 * the card colour, their words the ink, the role title the club's blue (8.59:1 on a card), the boxes
 * the hero's tint — the card colour walked towards the blue, already asserted under ink and muted
 * ink. `tests/unit/theme/brand.test.ts` holds every pair.
 */
export const TEAM_CANVAS = {
  canvas: COLOR.blueInk,
  card: COLOR.surface,
  box: GRADIENT.heroTint,
  ink: COLOR.ink,
  inkMuted: COLOR.inkMuted,
  title: COLOR.blue,
  line: COLOR.line,
} as const;

/**
 * The gradients as CSS values, light and dark, assembled once.
 *
 * A component picks one of these and its `[data-dark]` twin — MUI writes the scheme onto
 * `<html>` as a valueless `data-light` / `data-dark` attribute (`theme.ts`,
 * `cssVariables.colorSchemeSelector`), so a plain object selector is enough and no component
 * needs `theme.applyStyles`, which is a function and therefore cannot cross into a MUI client
 * component from a Server Component (`AGENTS.md` §14.1). `src/theme/surfaces.ts` holds the
 * ready-made `sx` fragments; this is the vocabulary they are written in.
 */
export const SURFACE_GRADIENT = {
  /** The featured event's box, and any other surface that carries text. 160°: light from above-left. */
  hero: `linear-gradient(160deg, ${COLOR.surface} 0%, ${GRADIENT.heroTint} 100%)`,
  heroDark: `linear-gradient(160deg, ${COLOR_DARK.surface} 0%, ${GRADIENT.heroTintDark} 100%)`,
  /** A filled primary button under the pointer: the blue running into its own ink. */
  accent: `linear-gradient(90deg, ${COLOR.blue} 0%, ${COLOR.blueInk} 100%)`,
  accentDark: `linear-gradient(90deg, ${COLOR_DARK.blue} 0%, ${COLOR_DARK.blueInk} 100%)`,
  /** The short bar under a section heading. Decorative, so it carries no text and needs no ratio. */
  rule: `linear-gradient(90deg, ${COLOR.blue} 0%, ${COLOR.orange} 100%)`,
  ruleDark: `linear-gradient(90deg, ${COLOR_DARK.blue} 0%, ${COLOR.orange} 100%)`,
} as const;

/**
 * «Cronologie»'s line (§1081): the club's accent at three strengths, through MUI's channel variable, so the line follows the
 * accent and the dark scheme as `primary.main` does. The rail is at 35 %, the year's pill and the landmark's band at 8 %, and
 * «Azi»'s halo at 20 %. Nothing reads on the rail or the halo, and the words on the band keep the page's own colours.
 */
export const TIMELINE_LINE = {
  rail: "rgba(var(--mui-palette-primary-mainChannel) / 0.35)",
  tint: "rgba(var(--mui-palette-primary-mainChannel) / 0.08)",
  halo: "rgba(var(--mui-palette-primary-mainChannel) / 0.2)",
} as const;

/**
 * Two font roles, not one family.
 *
 * A club typeface almost always arrives as a display face — good in a wordmark and a heading,
 * tiring in a paragraph of event details at 320 px. Splitting the roles now means the arriving
 * font changes `display` and leaves body text alone, rather than forcing a choice between an
 * unbranded site and an unreadable one.
 *
 * Both currently resolve to Roboto, which the locale layout loads through `next/font/local` from
 * `src/theme/fonts/` — never from Google at build (§460) — one WOFF2 per weight carrying the
 * `latin-ext` characters, required for ș, ț, ă, â and î. When the club font arrives:
 *
 *   1. put the files in `src/theme/fonts/` (WOFF2; convert OTF/TTF first),
 *   2. in `src/app/[locale]/layout.tsx` add
 *        const brand = localFont({ src: "...", variable: "--font-brand-display", display: "swap" })
 *      from `next/font/local`, and add `brand.variable` to the body class,
 *   3. change `display` below to `var(--font-brand-display)`,
 *   4. check ș and ț actually render — a display face often omits them, and a missing glyph
 *      falls back mid-word, which looks worse than not branding the heading at all.
 */
export const FONT = {
  display: "var(--font-roboto)",
  body: "var(--font-roboto)",
  /**
   * Facón, the face the club's kit is printed in. Loaded by the locale layout from
   * `src/theme/fonts/`. It headed the listing, the calendar and the contact page as the wordmark
   * from 2026-09-22 until §1099 (the logo «V2» carries the club's own lettering); today the
   * calendar picture's display face (`calendar-image-fonts.ts`) and «Design»'s type table use it.
   *
   * It is confined to that one string for a hard reason, not a stylistic one. The font
   * contains 129 characters and NONE of them are Romanian — not ș or ț in either encoding,
   * and not ă, â or î either. `Brașov` cannot be set in it; the ș falls back mid-word to
   * Roboto. Anything rendered from the message catalogues would eventually hit one of those
   * letters, which is why this is not the `display` role.
   *
   * Its fallback is Roboto 900 italic, which is not an approximation chosen by eye: the
   * designer's read-me names "Roboto Black Italic" as the base font Facón was drawn from.
   */
  wordmark: "var(--font-wordmark)",
  /**
   * The headings' face under «Aspectul nou» (§708, the redesign's decision 2): Inter at 800, a
   * repository file like every face (§460), `letter-spacing: -0.02em`. Only the new look's scope
   * names it (`theme/look.ts`), so with the look off no page asks for the file; the body stays
   * `body` (Roboto) under both looks.
   */
  lookDisplay: "var(--font-inter)",
  /** Used when a webfont has not loaded yet, and when it fails to. */
  fallback: '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
} as const;

/**
 * The wordmark, as a logotype rather than as the club's name. No page draws it since §1099 (the
 * owner, 2026-12-10: «Si scrisul ala Facon nu mai are rost... practic avem acel scris custom noi»):
 * the logo «V2» carries the club's lettering. The guards still read it as one of the club's words.
 *
 * Deliberately unaccented and deliberately not from the message catalogues. It matches the
 * kit, which is printed BRASOV RUNNERS, and it is the same in both locales because a logotype
 * is not translated. `tests/unit/theme/brand.test.ts` asserts it stays ASCII — put an ș in
 * here and Facón cannot render it.
 *
 * The club's actual name, correctly spelled, is `CLUB_NAME` below, and is what prose, page
 * titles and the header link's accessible name use.
 */
export const WORDMARK = CLUB.wordmark;

/**
 * The club's name — written in **one** place, `club/club.json` (§369, §882), and read here. A runner's club on their
 * registration (`DECISIONS.md` §215), the From line's default, the page title, the header's and
 * the wordmark's accessible name, the JSON-LD organiser, the share pictures, the calendar, the
 * PDFs' Author, and every catalogue sentence that names the club, which takes it as `{club}`.
 *
 * Until §369 the catalogues carried a second copy under `Site.name`, "free to differ between
 * the locales one day". A proper name is not translated, and two copies are two things to rename
 * and one to forget, so the catalogues no longer hold the name at all:
 * `tests/unit/notifications/no-hardcoded-values.test.ts` refuses it in `src/` outside this file
 * and the seeds, and in every message of both catalogues — since §882 `tests/unit/club/club-literals.test.ts`,
 * which builds the forbidden words from the config itself. The same distinction `WORDMARK` draws
 * above, from the other side: that is a logotype, this is the name.
 */
export const CLUB_NAME = CLUB.name;

/** Every page's title (§369): the club's name alone, or a page's own title before it — «Calendar · {club}». */
export const SITE_TITLE: { readonly default: string; readonly template: string } = { default: CLUB_NAME, template: `%s · ${CLUB_NAME}` };

/** Folded as the matcher compares: lower case, no diacritics. */
const folded = (word: string) => word.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();

/**
 * The club's short forms that no rule derives from `CLUB_NAME` — they belong to this club, so they live
 * beside its name in `club/club.json` (`shortForms`, §882). The public list's matcher
 * (`registrations/domain/public-list-club.ts`, §753, §756) reads them as the club's own words: `city` is
 * the county's plate code standing for the name's first word («BV Runners»), each of `nicknames` names
 * the club on its own («BVR»). Folded here, whatever the file's case: lower case, no diacritics. A club
 * renamed there renames these too.
 */
export const CLUB_SHORT_FORMS: { readonly city: string | null; readonly nicknames: readonly string[] } = {
  city: CLUB.shortForms.city === null ? null : folded(CLUB.shortForms.city),
  nicknames: CLUB.shortForms.nicknames.map(folded),
};

/** The club's slug, `[a-z0-9-]` (§882): the export file's `format` (`EVENT_FILE_FORMAT`), the Instagram example. */
export const CLUB_SLUG = CLUB.slug;

/** The club's own short mark («BVR»), as the club writes it. */
export const CLUB_SHORT_NAME = CLUB.shortName;

/** The club's hashtags, each with its `#`, as the calendar picture prints them. */
export const CLUB_HASHTAGS: readonly string[] = CLUB.hashtags;

/** The confidential safety form's name, in both languages. */
export const SAFETY_PROGRAMME: { readonly ro: string; readonly en: string } = CLUB.safetyProgramme;

/**
 * The logo assets and their intrinsic proportions.
 *
 * Dimensions are here so a layout can reserve the right space before the SVG loads; a logo
 * that changes size on load pushes the page around on a slow connection.
 *
 * The files and their proportions are the club's, in `club/club.json` (`logo`, §882); the descriptions
 * of what each drawing is for stay here. Paths are root-relative and resolve under `public/`. They
 * are not absolute URLs, so `AGENTS.md` §8 does not apply — nothing here needs `APP_BASE_URL`. The `SportsOrganization`
 * JSON-LD does need an absolute logo URL (BR-REQ-052-02) and must build it from
 * `APP_BASE_URL` at the point of use, never by pasting a host in here.
 */
export const LOGO = {
  /** The full lockup: the emblem beside the club's name in its own lettering (since §1098; the mountains over it before). */
  lockup: { ...CLUB.logo.lockup },
  /**
   * The emblem alone, without the name: the runners over the mountain (since §1098; the mountains alone before). The tab's icon
   * and the square avatars; the header shows the lockup, because the club's name belongs in the club's own lettering
   * (`SiteHeader.tsx` records both attempts).
   */
  mark: { ...CLUB.logo.mark },
} as const;

/** The club's `logo` as the schema types it, its optional keys optional: a `club.json` without `previousKit` (a fork's) still compiles. */
const LOGO_CONFIG: ClubConfig["logo"] = CLUB.logo;

/** Where the «PR Kit» files of the logo before this one lie under `public/`, folded on «PR Kit» as «V1» (§1098); null for a club without one. */
export const PREVIOUS_LOGO_KIT: string | null = LOGO_CONFIG.previousKit ?? null;

/** The lockup's parts the «PR Kit» hands out on their own (§1119; `club.json`'s `logo.parts`), in its order; none for a club without them. */
export const LOGO_PARTS: NonNullable<ClubConfig["logo"]["parts"]> = LOGO_CONFIG.parts ?? [];

/**
 * The lockup's width over its height, to three decimals (§885): what a race number, a volunteer badge and the bib
 * designer's swatch size the logo by — 3.387 for Brașov's 1669.9 × 493 (§1098; 2.424 for the first logo's 2880 × 1188). A
 * club's own lockup brings its own (`club/club.json`'s `logo`), and the bib's band caps how tall it may stand
 * (`registrations/bib-geometry.ts`).
 */
export const LOGO_RATIO = Math.round((LOGO.lockup.width / LOGO.lockup.height) * 1000) / 1000;

/**
 * Its height over its width, exactly (§885): how far below the lockup the PDFs start their title — 493 / 1669.9 since
 * §1098 (`src/theme/pdf/logo.png` is the lockup at 1200 wide).
 */
export const LOGO_HEIGHT_SHARE = LOGO.lockup.height / LOGO.lockup.width;

/**
 * The size of the header lockup, as fluid CSS rather than fixed pixels.
 *
 * The mark is 3.2:1 and the wordmark is a wide, heavy face, so at a fixed 28px the two came to
 * 307px beside each other — wider than the 288px of content a 320px phone leaves after the
 * container's padding, which pushed the whole page into a horizontal scroll (BR-REQ-041-01
 * criterion 1). A fixed size that fits the narrowest phone would then look undersized on a
 * desktop, so both scale with the viewport and stop at a maximum.
 *
 * `clamp` rather than a breakpoint: the failure is continuous — every width below roughly
 * 360px overflows by a different amount — so the fix should be continuous too. A breakpoint at
 * 360 would leave 361px overflowing.
 */
/**
 * The header logo's height. Taller than the 28px the mountains alone used, because the header
 * shows the **lockup** now (2026-09-17, the owner's instruction): the wordmark is roughly the
 * bottom quarter of that artwork, so at 28px it rendered about seven pixels tall — present and
 * unreadable, which is what made the mark-plus-live-text pairing worth trying in the first place.
 * At 44px the lettering is about eleven pixels and reads; at 2.42:1 the logo is then ~107px wide,
 * which still leaves room for the navigation at 320px (BR-REQ-041-01 criterion 1). 40px since
 * §158 (the owner: "the header and the footer must be smaller, on mobile smaller still"):
 * ten pixels of lettering, ~97px wide. The logo of §1098 is 3.39:1 with its name on two lines: at 40px ~135px wide, at the
 * 30px floor ~102px. Up to 60px since §1099 (the owner, 2026-12-10, on a desktop: «e prea mic logo-ul aici. voiam sa se
 * vada mai mare»): ~203px wide from a 667px window, the header ~68px tall, inside `HEADER_CLEARANCE_PX`; a 320px phone
 * keeps the 30px floor, so the navigation keeps its room there.
 *
 * The drawing's own height since §1103 (the owner, 2026-12-10: «I need less padding on the logo, especially on the Y axis,
 * cuz I can't see the details there»): the header shows the ink without the file's clear space (`HEADER_LOGO_FRAME`), so
 * 67px of drawing where 60px of file held 53. 67 is the header's 76 (`HEADER_CLEARANCE_PX.sm`, unchanged) less its 4px
 * padding twice and its 1px rule; 8.2vw keeps a phone's logo exactly as wide as 9vw of the whole file was (119px at 390),
 * and the 27px floor ~100px wide at 320, where the navigation keeps «Alergări» on the row.
 */
export const HEADER_MARK_HEIGHT = "clamp(27px, 8.2vw, 67px)";

/** A `viewBox` string as its four numbers: x, y, width, height. */
const boxOf = (box: string) => box.trim().split(/[\s,]+/).map(Number);

/**
 * How a box shows a logo file as its background, cut to the drawing's ink (§1103): the box's proportions are the ink's,
 * and the file is drawn larger than the box and shifted, so its clear space falls outside. `ink` left out, the whole file.
 * Percentages, so the one frame holds at every height the clamp gives.
 */
export function logoFrame(file: { readonly viewBox: string; readonly ink?: string }) {
  const [vx, vy, vw, vh] = boxOf(file.viewBox);
  const [ix, iy, iw, ih] = boxOf(file.ink ?? file.viewBox);
  const percent = (value: number) => `${Math.round(value * 10000) / 100}%`;
  // A background larger than its box sits at p% when its own p% point meets the box's: the clear space before the ink
  // over all the clear space on that axis. None on an axis, nothing to shift.
  const at = (before: number, slack: number) => percent(slack > 0 ? before / slack : 0);
  return {
    aspectRatio: `${iw} / ${ih}`,
    backgroundSize: `${percent(vw / iw)} ${percent(vh / ih)}`,
    backgroundPosition: `${at(ix - vx, vw - iw)} ${at(iy - vy, vh - ih)}`,
  } as const;
}

/** The site header's lockup: the drawing without the file's clear space, when `club.json` says where its ink lies (§1103). */
export const HEADER_LOGO_FRAME = logoFrame(LOGO.lockup);
/**
 * What clears the sticky site header, in pixels, below `sm` and from `sm` up: the theme's
 * `scroll-padding-top` (`theme.ts`) and the toasts' top offset (`ToastRegion`) read this one
 * pair, so the two never drift apart. The environment notice sits above the header and is not
 * sticky (`SiteHeader`): on QA, at the very top of a page, a toast may overlap the header's lower
 * edge by that notice's height — accepted, since it scrolls away and production shows no notice.
 */
export const HEADER_CLEARANCE_PX = { xs: 72, sm: 76 } as const;
/**
 * How wide the page is. One value, used by the header, the footer, the environment notice and
 * every public page (the backoffice's main column is `BACKOFFICE_WIDTH`, below), so "allow a wider screen" (the owner, twice on 2026-09-17:
 * `md` → `lg` → `xl`) is this line. `xl` is 2040px in this theme (§252), 1536 in MUI's own; `false` would make the page fluid
 * with only the gutters. Prose keeps `PROSE_MEASURE` inside it whatever this says.
 */
export const PAGE_WIDTH = "xl" as const;

/**
 * How wide the backoffice is (§970; the owner, 2026-11-17, on a wide screen where the staff pages stood in the middle
 * third: «ce mă disperă în backoffice în general e că avem un max-width...»): the whole window, with only the gutters —
 * its lists are tables that use every column of room they get. The public pages keep `PAGE_WIDTH`; prose keeps
 * `PROSE_MEASURE` here as everywhere.
 */
export const BACKOFFICE_WIDTH = false as const;

/**
 * How wide a column of running text may be. About 75 characters at body size: the range
 * typography has settled on for reading, and the reason a wider page (`lg`, 2026-09-17) does
 * not mean wider paragraphs. Applied to prose pages, never to the header or lists.
 */
export const PROSE_MEASURE = "60rem";

/**
 * «Salvează ca imagine» (§855): the palettes the calendar picture is drawn in, in the browser, on a
 * `<canvas>`. The picture is one of three layouts (`calendar-image-poster-*.ts`); the theme the visitor
 * picks is only the palette the layout is handed. Each names the page behind the month (`background`, two
 * stops top to bottom), the band that carries the club's name and the foot (`band`, `bandInk`), a day's
 * cell (`cell`, `cellInk`), the weekday heads' row and the legend's panels (`cellMuted`), the grid's
 * hairlines (`line`), the hours and the legend's notes (`title`), and the three kinds of date — the weekly
 * runs, the special editions and the rest (`weekly`, `special`, `other`, each a fill and its ink). «Sezon»
 * is four palettes, one per season, chosen by the month drawn.
 *
 * The layouts read the slots in pairs, which `tests/unit/theme/brand.test.ts` holds at 4.5:1 on every
 * palette: `bandInk` on `band` (the band, the foot, a series' strip, the weekly chips), on `special[1]`
 * and `other[1]` (the legend's «Evenimente speciale» pill, a series' strip of that kind) and on `cellInk`
 * (a third series' strip on one weekday); `band` on `cell` (a series' outlined strip, its hour) and on
 * `weekly[0]` (the agenda's day number on a weekly date's card); `title` on `cellMuted` (the weekdays, the
 * legend's notes) and on `cell` and the two tinted days (the hours); `cellInk` on `cell`, on `cellMuted`
 * and on `special[0]`, `other[0]` and `weekly[0]` (the numbers and the titles); `special[1]` and `other[1]`
 * on `cell` and on their own tints («Anulat», the glyphs, the agenda's day numbers) and `weekly[1]` on its
 * own (the glyph on a weekly date's card); each series' ink on its fill, and each series' fill as the
 * words of its cancelled chip on `cell`. `line` is only seen, not read: a hairline on `cell`.
 */
export type CalendarImagePalette = {
  background: readonly [string, string];
  band: string;
  bandInk: string;
  cell: string;
  cellInk: string;
  cellMuted: string;
  line: string;
  /** The hours, the legend's notes and the weekday heads. */
  title: string;
  weekly: readonly [string, string];
  special: readonly [string, string];
  other: readonly [string, string];
  /**
   * Each weekly series' own colour, in the order the month's legend lists them — a series' dates are chips
   * of that colour in their days, and the legend's chip of the same colour names it. A fill under its ink,
   * each pair at least 4.5:1; the fill alone writes «Anulat» on a cancelled chip, so it reads on `cell` too.
   */
  series: readonly (readonly [string, string])[];
};

/** A burnt orange: white on it 5.1:1, and itself 4.7:1 on the poster's cream day and 5.1:1 on a white cell. */
const BURNT_ORANGE = "#b4511d";

/**
 * The series' colours on a white cell: the club's blue first, then a teal, a violet and the burnt orange,
 * white words on each — none the specials' pink or cream, so a special date is told from a series at a glance.
 */
const SERIES_ON_WHITE: CalendarImagePalette["series"] = [
  [COLOR.blue, COLOR.surface],
  ["#00796b", COLOR.surface],
  ["#6b2fc2", COLOR.surface],
  [BURNT_ORANGE, COLOR.surface],
];

/** The poster's weekday row and its hairlines: the club's blue, very pale — the blue themes' too. */
const PALE_BLUE_ROW = PALETTE.tints.hero;
const PALE_BLUE_LINE = PALETTE.tints.rule;

/** «Întunecat»'s day cell: a blue-grey a step above its page, and a weekly date's bare card on it. */
const DARK_CELL = "#1b1e2b";

/** «Monocrom»'s sheet and ink: pure white and near-black, as a printer and a black-and-white feed want them. */
const MONO_SHEET = "#ffffff";
const MONO_INK = "#111111";

/** «Cald»'s day cell: a warm white a step above its cream page. */
const WARM_CELL = "#fffdf8";

/**
 * The club's colours on a white cell, which «Sezon» draws on each season's page: the hours a deep blue, the
 * weekday row and the hairlines a neutral grey that sits on any page, a special day the site's pale green
 * and a social one its warm grey, a weekly date's own card bare, as «Afiș» has it. The band is each theme's
 * own, so none is held here.
 */
const CLUB_PALETTE: Omit<CalendarImagePalette, "band"> = {
  background: [COLOR.blue, COLOR.blueInk],
  bandInk: COLOR.surface,
  cell: COLOR.surface,
  cellInk: COLOR.ink,
  cellMuted: COLOR.line,
  line: COLOR.line,
  title: COLOR.blueInk,
  weekly: [COLOR.surface, COLOR.blue],
  special: [COLOR.kindSpecial, COLOR.kindSpecialInk],
  other: [COLOR.kindOther, COLOR.ink],
  series: SERIES_ON_WHITE,
};

export const CALENDAR_IMAGE_THEMES = {
  /**
   * «Clubul»: the club's blue page, from the logo's blue to its ink blue. The band, the foot and the hours
   * are the kit's navy (`GRADIENT.deep`) rather than the ink blue, which the page's lower half is — a foot
   * the colour of the page under it was no band at all; the row and the hairlines the poster's pale blue,
   * which the grey fought.
   */
  club: { ...CLUB_PALETTE, band: GRADIENT.deep, title: GRADIENT.deep, cellMuted: PALE_BLUE_ROW, line: PALE_BLUE_LINE },
  /** «Luminos»: the site's paper under the club's colours, the logo's blue for the band. */
  light: {
    ...CLUB_PALETTE,
    background: [COLOR.paper, COLOR.paper],
    band: COLOR.blue,
    cellMuted: PALE_BLUE_ROW,
    line: PALE_BLUE_LINE,
  },
  /**
   * «Întunecat»: the dark page and dark cells, the words light. The band is the dark scheme's blue with the
   * page's dark under its words rather than a navy under light ones, because the layouts write the band's
   * colour on a cell too (a series' strip, its hour) and fill the weekly chips with it: on a dark cell only a
   * light fill does both (6.4:1 on the cell, 7.3:1 under the dark words). The same holds for the specials'
   * green and the socials' orange — pills under the dark words, words on the cell — and for the four series:
   * light fills under the dark words, each at least 9:1 on the cell. A special day is a deep green, a
   * social one a warm brown: dark enough for the light words, far enough in hue from the blue-grey cell. A
   * weekly date's own card is the bare cell under the band's blue, as «Afiș» has it bare under its blue.
   */
  dark: {
    background: ["#0e1018", "#171a26"],
    band: COLOR_DARK.blue,
    bandInk: COLOR_DARK.paper,
    cell: DARK_CELL,
    cellInk: "#eceae4",
    cellMuted: "#2c3043",
    line: "#343a52",
    title: COLOR_DARK.blueInk,
    weekly: [DARK_CELL, COLOR_DARK.blue],
    special: ["#1f4a2c", COLOR_DARK.kindSpecialInk],
    other: ["#3a2f1e", COLOR.orange],
    series: [
      [COLOR_DARK.blue, COLOR_DARK.paper],
      ["#4fd1c5", COLOR_DARK.paper],
      ["#c4a7ff", COLOR_DARK.paper],
      ["#ffb067", COLOR_DARK.paper],
    ],
  },
  /**
   * «Afiș» (§855): the club's hand-made monthly poster, as the owner handed it over — a white sheet, the
   * logo's blue band, the weekdays on a pale blue row, a special date's cell in pale pink or pale yellow.
   * The pink that writes on the pink day is the site's deeper one (`accentInk`: the hot pink was 4.27:1 on
   * its tint), and the cream day's is the burnt orange (the site's orange was 2.51:1 on the cream and
   * 2.64:1 on a white cell, where the agenda's day numbers and the glyphs wear it).
   */
  poster: {
    background: [COLOR.surface, COLOR.surface],
    band: COLOR.blue,
    bandInk: COLOR.surface,
    cell: COLOR.surface,
    cellInk: COLOR.blueInk,
    cellMuted: PALE_BLUE_ROW,
    line: PALE_BLUE_LINE,
    title: COLOR.blue,
    weekly: [COLOR.surface, COLOR.blue],
    special: [COLOR.accentTint, COLOR.accentInk],
    other: ["#fff4d6", BURNT_ORANGE],
    series: SERIES_ON_WHITE,
  },
  winter: { ...CLUB_PALETTE, background: ["#3f6fb5", "#9cc3e6"], band: "#1e3f73", title: "#1e3f73" },
  spring: { ...CLUB_PALETTE, background: ["#3f8f4f", "#a6d4a0"], band: "#22552d", title: "#22552d" },
  summer: { ...CLUB_PALETTE, background: ["#0b8fa8", "#f2c14e"], band: "#075e6f", title: "#075e6f" },
  autumn: { ...CLUB_PALETTE, background: [BURNT_ORANGE, COLOR.orange], band: "#6e2f10", title: "#6e2f10" },
  /**
   * «Monocrom» (the owner, 2026-10-27: «I need more styles and configs»): a white sheet, an ink-black band
   * and foot, grey tints and four grey series by lightness alone — for the club's printer and a
   * black-and-white feed. The lightest series grey is the classic 4.5:1 one on white; the two tints are
   * told apart by their depth, a special day the darker, and the series by lightness alone — fine for a
   * colour-blind reader, less so for a faint print, which is why they step from ink to a mid grey, never paler.
   */
  mono: {
    background: [MONO_SHEET, MONO_SHEET],
    band: MONO_INK,
    bandInk: MONO_SHEET,
    cell: MONO_SHEET,
    cellInk: MONO_INK,
    cellMuted: "#ededed",
    line: "#d0d0d0",
    title: "#3d3d3d",
    weekly: [MONO_SHEET, MONO_INK],
    special: ["#dedede", "#1f1f1f"],
    other: ["#f1f1f1", "#555555"],
    series: [
      [MONO_INK, MONO_SHEET],
      ["#3a3a3a", MONO_SHEET],
      ["#5c5c5c", MONO_SHEET],
      ["#757575", MONO_SHEET],
    ],
  },
  /**
   * «Cald»: a cream sheet, the burnt orange for the band and the hours' deep burnt brown, the poster's tints
   * warmed — a peach special day, a straw social one — and the series the orange, a pine green, a plum and
   * a coffee brown, white words on each.
   */
  warm: {
    background: ["#fbf3e6", "#f5e6d0"],
    band: BURNT_ORANGE,
    bandInk: COLOR.surface,
    cell: WARM_CELL,
    cellInk: "#3b2314",
    cellMuted: "#f6e7d2",
    line: "#e9d3b8",
    title: "#8a3a12",
    weekly: [WARM_CELL, BURNT_ORANGE],
    special: ["#fde3d3", "#8f2a1b"],
    other: ["#f8ecc4", "#5d4a1f"],
    series: [
      [BURNT_ORANGE, COLOR.surface],
      ["#2f6f5e", COLOR.surface],
      ["#7a3b8f", COLOR.surface],
      ["#5a4634", COLOR.surface],
    ],
  },
} as const satisfies Record<string, CalendarImagePalette>;

export type CalendarImagePaletteName = keyof typeof CALENDAR_IMAGE_THEMES;
