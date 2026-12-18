import { CLUB_SLUG, LOGO_PARTS, PR_KIT_COLOURS } from "@/theme/brand";

/**
 * «PR Kit» (§1015; the owner, 2026-11-20: «also put them in the backoffice website and call it "PR Kit" so we can download it
 * at any time, even the volunteers can do that»): what the kit holds and what each file is called — pure, so the page, the
 * routes and the tests read one list.
 *
 * - **The logo**: two shapes — the whole logo, and its emblem alone (§1098) — each in three inks, each as an SVG and a PNG
 *   (`yarn brand:assets` writes them into `public/brand/kit/`, `scripts/brand-kit.mjs`) and a PDF drawn on request from the
 *   same SVG; transparent, and the white one on the club's colour as well (`LOGO_GROUNDS`). The logo before it, «V1», stays
 *   downloadable as it was, folded under it as «învechit» (`V1_LOGO_FILES`).
 * - **The sticker sheets**: six A4 PDFs drawn on request — two with a code to the site, four with the logo alone
 *   (`sheets.ts` holds their geometry).
 * - **The YouTube poster**: one A4 PDF drawn on request, its code to the club's channel, only while `CLUB_YOUTUBE_URL` is set.
 * - **The Facebook cover**: one PNG drawn in the browser, the logo in the middle of a cover with the margin the reader sets
 *   (`FACEBOOK_COVER`, `COVER_MARGIN`, `coverLayout`).
 *
 * Every file is named from the club's slug, so a download says whose it is — and a fork's says the fork's.
 */

export const LOGO_SHAPES = ["lockup", "emblem"] as const;
export type LogoShape = (typeof LOGO_SHAPES)[number];

/**
 * A piece the kit hands out: one of the two shapes, or a part of the lockup on its own (§1119; the owner, 2026-12-17: «download
 * just the runners, individual and combined and just the mountains») — `club.json`'s `logo.parts`, whose key is its files' word.
 */
export type LogoPiece = LogoShape | (string & {});

/** One of the two shapes, not a part. */
function isLogoShape(piece: LogoPiece): piece is LogoShape {
  return (LOGO_SHAPES as readonly string[]).includes(piece);
}

/** The lockup's parts' keys, in the page's order: `scripts/brand-kit.mjs#kitShapes` draws their files. */
export const LOGO_PART_KEYS: readonly string[] = LOGO_PARTS.map(({ key }) => key);

/** The logo's inks: the club's primary on a light ground, white on a dark one or a photograph, black for one ink. */
export const LOGO_INKS = ["primary", "white", "black"] as const;
export type LogoInk = (typeof LOGO_INKS)[number];

export const LOGO_FORMATS = ["svg", "png", "pdf"] as const;
export type LogoFormat = (typeof LOGO_FORMATS)[number];

/** The word a shape's files carry: `scripts/brand-kit.mjs`'s `KIT_SHAPES`, which `brand-kit.test.ts` holds equal. */
const SHAPE_WORD: Record<LogoShape, string> = { lockup: "logo", emblem: "emblem" };

/** The PNG's width in pixels, written in its name: `scripts/brand-kit.mjs`'s `KIT_PNG_WIDTH`. */
export const KIT_PNG_WIDTH = 4000;

/** Where the kit's files are served from: `public/brand/kit/`, as the site's address path. */
export const KIT_PUBLIC_PATH = "/brand/kit";

/**
 * The «V1» files, in the page's order, under `club.json`'s `logo.previousKit` (`PREVIOUS_LOGO_KIT`, frozen, nothing writes it): the old lockup and its mountains, each in the three inks, the white also on the old blue —
 * an SVG and a 4000-pixel PNG each, by the names they had. Downloaded as they lie; no PDF is drawn of them any more.
 */
export const V1_LOGO_FILES = (["logo", "mountains"] as const).flatMap((word) =>
  LOGO_INKS.flatMap((ink) =>
    (ink === "white" ? (["none", "primary"] as const) : (["none"] as const)).map((ground) => {
      const tail = `${word}-${ink}${ground === "primary" ? "-on-primary" : ""}`;
      const [lies, saved] = [`${CLUB_SLUG}-${tail}`, `${CLUB_SLUG}-v1-${tail}`];
      // Saved as «<slug>-v1-…» (§1098): half its names are today's logo's, and a print shop must tell the two apart.
      return { word, ink, ground, svg: `${lies}.svg`, png: `${lies}-${KIT_PNG_WIDTH}px.png`, saveAs: { svg: `${saved}.svg`, png: `${saved}-${KIT_PNG_WIDTH}px.png` } };
    }),
  ),
);

/** Each ink's colour, the one the kit's files are written in (`PR_KIT_COLOURS`, from the club's palette). */
export const LOGO_INK_HEX: Record<LogoInk, string> = PR_KIT_COLOURS.ink;

/** The ground each ink is drawn on: white under the primary and the black, the primary under the white. */
export const LOGO_INK_GROUND: Record<LogoInk, string> = { primary: PR_KIT_COLOURS.paper, white: PR_KIT_COLOURS.ink.primary, black: PR_KIT_COLOURS.paper };

/**
 * The ground a logo file is drawn on (§1046; the owner, 2026-11-22, on the white tile shown on the club's colour: «trebe să fie
 * ceva bifă pt fundal, e confusing»): `none` — transparent, every ink's file — or `primary`, the club's colour filling the
 * frame, which the white ink alone also comes on. `scripts/brand-kit.mjs`'s `kitGrounds` says the same.
 */
export const LOGO_GROUNDS = ["none", "primary"] as const;
export type LogoGround = (typeof LOGO_GROUNDS)[number];

/** The grounds an ink's files come on: every ink transparent, the white on the club's colour as well. */
export function logoGrounds(ink: LogoInk): readonly LogoGround[] {
  return ink === "white" ? LOGO_GROUNDS : ["none"];
}

/**
 * The style a logo file is drawn in (§1120; the owner, 2026-12-18: «for each logo I must be able to choose between monochrome and
 * these colors variations»): `colour`, as the club drew it — the trail, its waypoints and the altitude in black — or `mono`, every
 * line in the ink's one colour, the files' `-mono` word. Black is one colour already. `scripts/brand-kit.mjs`'s `kitStyles` says the same.
 */
export const LOGO_STYLES = ["colour", "mono"] as const;
export type LogoStyle = (typeof LOGO_STYLES)[number];

/** The styles an ink's files come in: both, but the black's one. */
export function logoStyles(ink: LogoInk): readonly LogoStyle[] {
  return ink === "black" ? ["colour"] : LOGO_STYLES;
}

/**
 * One logo file: `<slug>-logo-primary.svg`, `<slug>-emblem-white-4000px.png`, `<slug>-logo-black.pdf`, and on the club's
 * colour `<slug>-logo-white-on-primary.svg` — the stickers' `-on-primary` word.
 */
export function logoFileName(shape: LogoPiece, ink: LogoInk, format: LogoFormat, slug: string = CLUB_SLUG, ground: LogoGround = "none", style: LogoStyle = "colour"): string {
  return `${slug}-${isLogoShape(shape) ? SHAPE_WORD[shape] : shape}-${ink}${style === "mono" ? "-mono" : ""}${ground === "primary" ? "-on-primary" : ""}${format === "png" ? `-${KIT_PNG_WIDTH}px` : ""}.${format}`;
}

/** Every logo tile, shape by shape and ink by ink, in the page's order. */
export function logoVariants(): Array<{ shape: LogoShape; ink: LogoInk }> {
  return LOGO_SHAPES.flatMap((shape) => LOGO_INKS.map((ink) => ({ shape, ink })));
}

/** Every part's tile, part by part and ink by ink, in the page's order (§1119). */
export function partVariants(): Array<{ shape: LogoPiece; ink: LogoInk }> {
  return LOGO_PART_KEYS.flatMap((shape) => LOGO_INKS.map((ink) => ({ shape, ink })));
}

/** Every logo download: each tile's shape or part and ink on each of its grounds, in each of its styles. */
export function logoFiles(): Array<{ shape: LogoPiece; ink: LogoInk; ground: LogoGround; style: LogoStyle }> {
  return [...logoVariants(), ...partVariants()].flatMap(({ shape, ink }) =>
    logoGrounds(ink).flatMap((ground) => logoStyles(ink).map((style) => ({ shape, ink, ground, style }))),
  );
}

/** A logo download's address path segment back to what it names, or null for anything else: the route's one parser. */
export function parseLogoFile(name: string, slug: string = CLUB_SLUG): { shape: LogoPiece; ink: LogoInk; ground: LogoGround; style: LogoStyle; format: LogoFormat } | null {
  for (const { shape, ink, ground, style } of logoFiles()) {
    for (const format of LOGO_FORMATS) {
      if (logoFileName(shape, ink, format, slug, ground, style) === name) return { shape, ink, ground, style, format };
    }
  }
  return null;
}

/**
 * The Facebook cover (the owner, 2026-12-11: «it needs more padding so it does not crop», then, the cover in use: «still looks
 * cropped, I need to be able to set extra padding»): the whole logo, white on the club's colour, in the middle of a frame twice
 * Facebook's 820 × 312, with as much margin left and right as the reader sets (`COVER_MARGIN`). Drawn in the browser
 * (`CoverMaker`), from the kit's own white-on-colour SVG: nothing is stored, so any margin is one move of the slider.
 */
export const FACEBOOK_COVER = { width: 1640, height: 624 } as const;

/** The margin left and right of the logo, in the cover's pixels: the slider's ends, its step and where it starts. */
export const COVER_MARGIN = { min: 120, max: 640, step: 20, start: 440 } as const;

/** The cover's file: `<slug>-facebook-cover-1640x624.png`. */
export function coverFileName(slug: string = CLUB_SLUG): string {
  return `${slug}-facebook-cover-${FACEBOOK_COVER.width}x${FACEBOOK_COVER.height}.png`;
}

/**
 * Where the logo lies on the cover for a margin: as wide as the frame less the margin on both sides — the margin held to the
 * slider's ends — as tall as the logo's own proportion (`logo`, its width and height in any unit), in the middle of the height.
 */
export function coverLayout(margin: number, logo: { width: number; height: number }): { x: number; y: number; width: number; height: number } {
  const side = Math.min(COVER_MARGIN.max, Math.max(COVER_MARGIN.min, Number.isFinite(margin) ? margin : COVER_MARGIN.start));
  const width = FACEBOOK_COVER.width - 2 * side;
  const height = logo.width > 0 && logo.height > 0 ? (width * logo.height) / logo.width : 0;
  return { x: side, y: (FACEBOOK_COVER.height - height) / 2, width, height };
}

/** The six sticker sheets, in the page's order: the two with a code to the site, then the logo alone. */
export const STICKER_SHEET_KEYS = ["qr-12", "qr-24", "logo-12", "logo-24", "logo-40", "logo-12-primary"] as const;
export type StickerSheetKey = (typeof STICKER_SHEET_KEYS)[number];

export function isStickerSheetKey(value: string): value is StickerSheetKey {
  return (STICKER_SHEET_KEYS as readonly string[]).includes(value);
}

/** A sheet's file: `<slug>-stickers-qr-12-per-sheet.pdf`, the primary's `<slug>-stickers-logo-12-per-sheet-on-primary.pdf`. */
export function stickerFileName(sheet: StickerSheetKey, slug: string = CLUB_SLUG): string {
  const [kind, count, ground] = sheet.split("-");
  return `${slug}-stickers-${kind}-${count}-per-sheet${ground ? `-on-${ground}` : ""}.pdf`;
}

/** The poster's file, in its language: `<slug>-youtube-poster-a4-ro.pdf`. */
export function posterFileName(locale: string, slug: string = CLUB_SLUG): string {
  return `${slug}-youtube-poster-a4-${locale}.pdf`;
}

/**
 * An address as a person reads it under a code (§1015): no scheme, no `www.`, no closing slash — the site's address prints as
 * its host alone, a channel's as its host and its handle. The code itself keeps the whole address.
 */
export function shownAddress(url: string): string {
  return url
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/+$/, "");
}

/** A `#rrggbb` colour as its three channels, 0–255: what a print shop asks for beside the hex. */
export function rgbOf(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`not a #rrggbb colour: ${hex}`);
  return [Number.parseInt(match[1], 16), Number.parseInt(match[2], 16), Number.parseInt(match[3], 16)];
}
