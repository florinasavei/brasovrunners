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
 * The styles a colour's files come in (§1120; the owner, 2026-12-18: «for each logo I must be able to choose between monochrome
 * and these colors variations»): `colour`, the logo as the club drew it — the trail, its waypoints and the altitude in black — and
 * `mono`, every line in the one colour. Black is one colour already: it comes as it is. The app's `logoStyles` says the same.
 */
export function kitStyles(colour) {
  return colour === "black" ? ["colour"] : ["colour", "mono"];
}

/**
 * A kit file's name: the club's slug first, so a download says whose logo it is — `<slug>-logo-primary.svg`; on the club's
 * colour `<slug>-logo-white-on-primary.svg`.
 */
export function kitFileName(slug, shape, colour, format, ground = "none", style = "colour") {
  // A part of the lockup (`kitShapes`) carries its own key as its word.
  const word = KIT_SHAPES.find((candidate) => candidate.key === shape)?.word ?? (PART_KEY.test(shape) ? shape : null);
  if (!word) throw new Error(`brand-kit: no shape "${shape}"`);
  return `${slug}-${word}-${colour}${style === "mono" ? "-mono" : ""}${ground === "primary" ? "-on-primary" : ""}${format === "png" ? `-${KIT_PNG_WIDTH}px` : ""}.${format}`;
}

/** A part's key, which its files carry as their word: lowercase letters and digits joined by hyphens, never a shape's. */
const PART_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The kit's shapes and then the lockup's parts (§1119; `club.json`'s `logo.parts`), each as `{ key, word, drawing, part? }`: a part
 * is drawn from the lockup's files by `partSvg`.
 */
export function kitShapes(parts = []) {
  for (const part of parts) {
    if (!PART_KEY.test(part.key) || KIT_SHAPES.some(({ key, word }) => key === part.key || word === part.key)) throw new Error(`brand-kit: a part's key "${part.key}" is not one a file can carry`);
  }
  return [...KIT_SHAPES, ...parts.map((part) => ({ key: part.key, word: part.key, drawing: "lockup", part }))];
}

/** Every file the kit holds, in a stable order: each shape and part × three colours × their grounds × SVG and PNG. */
export function kitFiles(slug, parts = []) {
  return kitShapes(parts).flatMap(({ key: shape }) =>
    ["primary", "white", "black"].flatMap((colour) =>
      kitGrounds(colour).flatMap((ground) =>
        kitStyles(colour).flatMap((style) => ["svg", "png"].map((format) => ({ shape, colour, ground, style, format, name: kitFileName(slug, shape, colour, format, ground, style) }))),
      ),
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

/** `onPrimary` without the rectangle of the club's colour it lies on: the white drawing, its accents kept, on nothing. */
function withoutBackground(svg) {
  const stripped = svg.replace(/<rect\b[^>]*\bid="background"[^>]*\/>/, "");
  if (stripped === svg) throw new Error('brand-kit: an onPrimary file has no <rect id="background"/> to lift the drawing from');
  return stripped;
}

/**
 * One kit SVG from the shape's sources (`{ src, onDark, onPrimary? }`, each file's text): the colour's own file, 200 mm wide.
 * The white on the primary is `onPrimary` as the club approved it, or for a club without one the white with a rectangle of
 * `primaryHex` filling its frame. In `mono` style (§1120), every line in the one colour: the primary recoloured, the white `onDark`.
 */
export function kitSvg(sources, colour, ground, primaryHex, style = "colour") {
  let svg;
  // The white as the club drew it is `onPrimary`'s drawing (its accents kept); in one colour, `onDark`. Without `onPrimary`, `onDark` both ways.
  const whiteInColour = style === "colour" && sources.onPrimary;
  if (ground === "primary") {
    if (whiteInColour) svg = sources.onPrimary;
    else {
      const [x, y, width, height] = frameOf(sources.onDark);
      svg = sources.onDark.replace(ROOT, (tag) => `${tag}<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${primaryHex}"/>`);
    }
  } else if (colour === "primary") svg = style === "mono" ? recolour(sources.src, primaryHex) : sources.src;
  else if (colour === "white") svg = whiteInColour ? withoutBackground(sources.onPrimary) : sources.onDark;
  else svg = recolour(sources.src, "#000000");
  return sized(svg.replace(/\r\n/g, "\n"), KIT_WIDTH_MM, "mm");
}

/**
 * The source without the elements whose ids `hides` names — a `<g>` with everything inside it, or a single element — framed by
 * `viewBox` (§1119): one part of the lockup, the runners or the mountain, drawn exactly as the lockup draws it. An id the file no
 * longer has throws: a redrawn logo must say again what each part leaves out.
 */
export function partSvg(svg, part) {
  let out = svg;
  for (const id of part.hides) {
    const start = out.search(new RegExp(`<(\\w+)\\s[^>]*\\bid="${id}"`));
    if (start === -1) throw new Error(`brand-kit: logo.parts "${part.key}" hides "${id}", which the file has no element for`);
    const tag = /^<(\w+)/.exec(out.slice(start))[1];
    const open = out.indexOf(">", start);
    let end;
    if (out[open - 1] === "/") end = open + 1;
    else {
      // The element's own closing tag, past any of the same name nested inside it.
      const pattern = new RegExp(`<${tag}\\b[^>]*?(/?)>|</${tag}>`, "g");
      pattern.lastIndex = open + 1;
      let depth = 1;
      for (let match = pattern.exec(out); match; match = pattern.exec(out)) {
        if (match[0].startsWith("</")) depth -= 1;
        else if (match[1] !== "/") depth += 1;
        if (depth === 0) {
          end = match.index + match[0].length;
          break;
        }
      }
      if (end === undefined) throw new Error(`brand-kit: "${id}" is never closed`);
    }
    out = out.slice(0, start) + out.slice(end);
  }
  return out.replace(/(<svg\b[^>]*?)\sviewBox="[^"]*"/, `$1 viewBox="${part.viewBox}"`);
}
