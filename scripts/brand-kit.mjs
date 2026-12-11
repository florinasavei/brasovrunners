/**
 * The «PR Kit»'s logo files (§1015): the club's whole logo and its emblem, each in the palette's primary, in white and in
 * black, the white also on the primary (§1046) — as an SVG sized 200 mm wide and a PNG 4000 pixels wide. `scripts/brand-assets.mjs`
 * writes them into `public/brand/kit/`; `brand-assets-lock.mjs` locks their sha256 beside the sources'; the backoffice's
 * «PR Kit» hands them out and draws the same SVGs into its PDFs with pdfkit.
 *
 * **The artwork as the club approved it** (§1098): each file is one of the club's own sources (`club.json`'s `logo.lockup`
 * and `logo.mark`) — the primary is `src`, the white `onDark`, the white on the primary `onPrimary` (or, for a club without
 * one, the white with the primary filling its frame) — and the black is `src` with every colour it names made black, the one
 * colour a stamp has. Nothing is re-drawn, re-framed or re-measured: the frame is the designer's, margin included, and only
 * a printed size is written on it, so a viewer opens it at 200 mm.
 *
 * Plain JavaScript, so the script runs without a compiler and the tests import the very functions it ran
 * (`tests/unit/theme/brand-kit.test.ts`).
 */

/**
 * The small icons' drawing (`club.json`'s `logo.mark.icon`): the emblem's file without the groups `hides` names, in the
 * square `viewBox` — the browser tab's `icon.svg`, and what `favicon.ico` and `apple-icon.png` are drawn from. Without
 * `icon`, the emblem as it is. A named group the file no longer has throws: a redrawn emblem must say again what to hide.
 */
export function iconSvg(emblem, icon) {
  if (!icon) return emblem;
  let svg = emblem;
  for (const id of icon.hides) {
    const group = new RegExp(`<g id="${id}"[^>]*>[\\s\\S]*?</g>\\s*`);
    if (!group.test(svg)) throw new Error(`logo.mark.icon.hides names "${id}", which the emblem's file has no group for`);
    svg = svg.replace(group, "");
  }
  return svg.replace(/(<svg\b[^>]*?)\sviewBox="[^"]*"/, `$1 viewBox="${icon.viewBox}"`);
}

/** Where the kit's files are written, repository-relative. */
export const KIT_DIR = "public/brand/kit";
/** Every file's printed width: the size a viewer opens it at, and a 4000-pixel PNG at 508 dots to the inch. */
export const KIT_WIDTH_MM = 200;
/** The PNG's width in pixels: about 34 cm on paper at 300 dots to the inch. */
export const KIT_PNG_WIDTH = 4000;

/** The two shapes, by the word their files carry and the drawing of `club.json`'s `logo` they come from. */
export const KIT_SHAPES = [
  { key: "lockup", word: "logo", drawing: "lockup" },
  { key: "emblem", word: "emblem", drawing: "mark" },
];

/** White and black are the platform's (a white logo on a dark ground, one ink for a stamp); the primary is the club's. */
export function kitColours(palette) {
  return [
    { key: "primary", hex: palette.primary.toLowerCase() },
    { key: "white", hex: "#ffffff" },
    { key: "black", hex: "#000000" },
  ];
}

/**
 * The grounds a colour's files come on (§1046): `none`, transparent, for every colour; `primary`, the palette's primary filling
 * the frame, under the white as well — the white logo ready for a page or a post on the club's colour. The app's
 * `logoGrounds` (`src/modules/pr-kit/domain/kit.ts`) says the same.
 */
export function kitGrounds(colour) {
  return colour === "white" ? ["none", "primary"] : ["none"];
}

/**
 * A kit file's name: the club's slug first, so a download says whose logo it is — `<slug>-logo-primary.svg`; on the club's
 * colour `<slug>-logo-white-on-primary.svg`.
 */
export function kitFileName(slug, shape, colour, format, ground = "none") {
  const word = KIT_SHAPES.find((candidate) => candidate.key === shape)?.word;
  if (!word) throw new Error(`brand-kit: no shape "${shape}"`);
  return `${slug}-${word}-${colour}${ground === "primary" ? "-on-primary" : ""}${format === "png" ? `-${KIT_PNG_WIDTH}px` : ""}.${format}`;
}

/** Every file the kit holds, in a stable order: two shapes × three colours × their grounds × SVG and PNG. */
export function kitFiles(slug) {
  return KIT_SHAPES.flatMap(({ key: shape }) =>
    ["primary", "white", "black"].flatMap((colour) =>
      kitGrounds(colour).flatMap((ground) => ["svg", "png"].map((format) => ({ shape, colour, ground, format, name: kitFileName(slug, shape, colour, format, ground) }))),
    ),
  );
}

/** Every colour a file names — a `fill` or a `stroke`, as an attribute or in a `style` — made `hex`; `none` stays none. */
export function recolour(svg, hex) {
  return svg
    .replace(/\b(fill|stroke)="#[0-9a-fA-F]{3,8}"/g, (_, name) => `${name}="${hex}"`)
    .replace(/\b(fill|stroke)\s*:\s*#[0-9a-fA-F]{3,8}/g, (_, name) => `${name}:${hex}`);
}

/** The root `<svg …>` tag, without a size of its own: the kit writes one. */
const ROOT = /<svg\b[^>]*>/;
const unsized = (tag) => tag.replace(/\s(width|height)="[^"]*"/g, "");

/** A file's frame, `[x, y, width, height]`, from its `viewBox`. */
export function frameOf(svg) {
  const viewBox = /viewBox="([^"]+)"/.exec(ROOT.exec(svg)?.[0] ?? "")?.[1];
  if (!viewBox) throw new Error("brand-kit: a logo source has no viewBox");
  return viewBox.trim().split(/[\s,]+/).map(Number);
}

/** A number as an attribute writes it: at most two decimals, no trailing zeros. */
const decimal = (value) => String(Number(value.toFixed(2)));

/** The source sized `width` × its frame's proportion: `200mm` for the kit's SVG, a number of pixels for the PNG's. */
function sized(svg, width, unit) {
  const [, , frameWidth, frameHeight] = frameOf(svg);
  const height = (width * frameHeight) / frameWidth;
  return svg.replace(ROOT, (tag) => unsized(tag).replace(/^<svg\b/, `<svg width="${width}${unit}" height="${unit === "mm" ? decimal(height) : Math.round(height)}${unit}"`));
}

/**
 * The same SVG sized in pixels, `width` wide, for the PNG: a renderer turns millimetres into pixels by its own rules
 * (sharp 0.35's librsvg applied the density twice to a size in mm), and a size in pixels it draws as written.
 */
export function inPixels(svg, width) {
  return sized(svg, width, "");
}

/**
 * One kit SVG from the shape's sources (`{ src, onDark, onPrimary? }`, each file's text): the colour's own file, 200 mm wide.
 * The white on the primary is `onPrimary` as the club approved it, or for a club without one the white with a rectangle of
 * `primaryHex` filling its frame.
 */
export function kitSvg(sources, colour, ground, primaryHex) {
  let svg;
  if (ground === "primary") {
    if (sources.onPrimary) svg = sources.onPrimary;
    else {
      const [x, y, width, height] = frameOf(sources.onDark);
      svg = sources.onDark.replace(ROOT, (tag) => `${tag}<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${primaryHex}"/>`);
    }
  } else svg = colour === "primary" ? sources.src : colour === "white" ? sources.onDark : recolour(sources.src, "#000000");
  return sized(svg.replace(/\r\n/g, "\n"), KIT_WIDTH_MM, "mm");
}

/**
 * The Facebook cover (the owner, 2026-12-11, on the logo cropped at both ends of a cover: «it needs more padding so it does
 * not crop»): the white logo on the club's colour, `kitSvg`'s own file, in the middle of a frame twice Facebook's 820 × 312.
 * A computer shows the cover about that wide; a phone shows the middle of it, about 640 × 360 of it scaled up — so its sides
 * are cut. The logo is `logoWidth` wide, which a phone's crop (the frame's height times 16:9, 1109 pixels here) leaves whole
 * with room to spare, and it stays clear of the profile picture's corner as well.
 */
export const KIT_COVER = { width: 1640, height: 624, logoWidth: 960 };

/** The cover's file: `<slug>-facebook-cover-1640x624.png`. */
export function coverFileName(slug) {
  return `${slug}-facebook-cover-${KIT_COVER.width}x${KIT_COVER.height}.png`;
}

/**
 * The cover as an SVG in pixels, for the PNG: the club's colour filling the frame and the lockup's white-on-colour file
 * (`kitSvg`, as the kit hands it out) nested in its middle, `KIT_COVER.logoWidth` wide, its own frame's proportion kept.
 */
export function coverSvg(sources, primaryHex) {
  const logo = kitSvg(sources, "white", "primary", primaryHex);
  const [, , frameWidth, frameHeight] = frameOf(logo);
  const { width, height, logoWidth } = KIT_COVER;
  const logoHeight = (logoWidth * frameHeight) / frameWidth;
  const placed = logo.replace(ROOT, (tag) => unsized(tag).replace(/^<svg\b/, `<svg x="${decimal((width - logoWidth) / 2)}" y="${decimal((height - logoHeight) / 2)}" width="${logoWidth}" height="${decimal(logoHeight)}"`));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${primaryHex}"/>${placed.trim()}</svg>\n`;
}
