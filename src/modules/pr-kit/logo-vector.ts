import { readFile } from "node:fs/promises";
import path from "node:path";
import { KIT_MARGIN, type LogoInk, type LogoShape, logoFileName } from "./domain/kit";
import type { Box } from "./domain/sheets";
import { PR_KIT_COLOURS } from "@/theme/brand";

/**
 * The kit's logo as vector paths (§1015), read from the file `yarn brand:assets` wrote (`public/brand/kit/`,
 * `scripts/brand-kit.mjs`): its frame, the drawing inside it, the group's translation and each path's data and fill rule —
 * what pdfkit's `doc.path()` draws the PDFs from, so the logo on a sticker, on the poster and in the logo's own PDF is the
 * very artwork of the SVG beside it, never a raster.
 *
 * The file is the script's own, so its shape is known: one `viewBox`, one `<g>` with an optional `translate(…)` and the fill,
 * and the paths, each with its data and `fill-rule="evenodd"` where the source had it. A file of any other shape is refused by
 * name.
 */

/** A line drawn along a path (§1096): the uploaded logo's mountain and its dotted trail. */
export type LogoStroke = { colour: string; width: number; cap: "butt" | "round" | "square"; join: "miter" | "round" | "bevel"; dash: number[] | null; dashOffset: number };

/**
 * One path of the drawing. The kit's own files say no colour on a path — it takes the ink the caller draws in, `fill` and `stroke`
 * absent; an uploaded file (§1096) carries its own on every path: `fill` a colour or `null` for none, and its line if it has one.
 */
export type LogoPath = { d: string; evenOdd: boolean; fill?: string | null; stroke?: LogoStroke };

export type LogoVector = {
  /** The file's frame, in its own units: the `viewBox`. */
  frame: Box;
  /** The drawing inside the frame, the margin taken off: 4 % of its width on every side. */
  drawing: Box;
  /** The size the file is written at, in millimetres. */
  widthMm: number;
  heightMm: number;
  translate: [number, number];
  paths: LogoPath[];
  /** The drawing's height over its width: how a box fits it. */
  aspect: number;
  /** The colour the file fills its whole frame with first — an uploaded file's ground (§1096) — or absent. */
  ground?: string;
};

const attribute = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/** A kit SVG as paths and measures; anything not written by the script is refused. */
export function parseKitSvg(text: string): LogoVector {
  const root = /<svg\b[^>]*>/.exec(text)?.[0];
  const viewBox = root ? attribute(root, "viewBox") : undefined;
  const width = root ? attribute(root, "width") : undefined;
  const height = root ? attribute(root, "height") : undefined;
  if (!viewBox || !width?.endsWith("mm") || !height?.endsWith("mm")) throw new Error("pr-kit: not a kit SVG (no viewBox or no size in mm)");
  const [x, y, frameWidth, frameHeight] = viewBox.split(/[\s,]+/).map(Number);
  const group = /<g\b[^>]*>/.exec(text)?.[0] ?? "";
  const transform = attribute(group, "transform");
  let translate: [number, number] = [0, 0];
  if (transform !== undefined) {
    const match = /^translate\(\s*([-+\d.eE]+)(?:[\s,]+([-+\d.eE]+))?\s*\)$/.exec(transform.trim());
    if (!match) throw new Error(`pr-kit: the kit SVG's transform is not a translate: ${transform}`);
    translate = [Number(match[1]), Number(match[2] ?? 0)];
  }
  const paths = [...text.matchAll(/<path\b[^>]*>/g)].map(({ 0: tag }) => {
    const d = attribute(tag, "d");
    if (!d) throw new Error("pr-kit: a path of the kit SVG has no data");
    return { d, evenOdd: attribute(tag, "fill-rule") === "evenodd" };
  });
  if (paths.length === 0) throw new Error("pr-kit: the kit SVG has no paths");
  // The frame is the drawing and 4 % of its width on either side: the drawing's width is the frame's over 1.08.
  const drawingWidth = frameWidth / (1 + 2 * KIT_MARGIN);
  const margin = drawingWidth * KIT_MARGIN;
  const drawing = { x: x + margin, y: y + margin, width: drawingWidth, height: frameHeight - 2 * margin };
  return {
    frame: { x, y, width: frameWidth, height: frameHeight },
    drawing,
    widthMm: Number.parseFloat(width),
    heightMm: Number.parseFloat(height),
    translate,
    paths,
    aspect: drawing.height / drawing.width,
  };
}

/** A kit file on the disk: `public/brand/kit/<name>`, traced into the routes that read it (`next.config.ts`). */
export function kitFilePath(name: string): string {
  return path.join(process.cwd(), "public", "brand", "kit", name);
}

const read = new Map<string, Promise<LogoVector>>();

/**
 * One shape of the logo as paths, read once per process: the ink's own file, so a PDF draws exactly what that SVG holds. A
 * file that cannot be read is not remembered, so the next request tries again.
 */
export function readLogoVector(shape: LogoShape, ink: LogoInk = "primary"): Promise<LogoVector> {
  const name = logoFileName(shape, ink, "svg");
  let vector = read.get(name);
  if (!vector) {
    vector = readFile(kitFilePath(name), "utf8").then(parseKitSvg);
    vector.catch(() => read.delete(name));
    read.set(name, vector);
  }
  return vector;
}

/** The size an uploaded file is drawn at when a PDF needs one: the kit's own width (`scripts/brand-kit.mjs`'s `KIT_WIDTH_MM`). */
const UPLOADED_WIDTH_MM = 200;

/** The presentation attributes a shape inherits from its groups, as SVG says them. */
const INHERITED = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "stroke-dashoffset", "fill-rule"] as const;

/** What a logo is not: anything that moves, blends or clips a shape. A file carrying one is refused rather than drawn wrong. */
const REFUSED_ATTRIBUTES = ["transform", "opacity", "fill-opacity", "stroke-opacity", "clip-path", "mask", "filter"] as const;

/** Elements whose content is words about the drawing, never drawn: skipped whole. */
const NOT_DRAWN = new Set(["title", "desc", "metadata", "defs", "style"]);

const attributesOf = (tag: string): Map<string, string> => {
  const found = new Map<string, string>();
  for (const [, name, value] of tag.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) found.set(name, value);
  const style = found.get("style");
  if (style) {
    for (const declaration of style.split(";")) {
      const [name, value] = declaration.split(":").map((part) => part.trim());
      if (name && value) found.set(name, value);
    }
  }
  return found;
};

/** A colour as the file writes it: `none`, or `#rgb` / `#rrggbb`, kept as lowercase `#rrggbb`. Any other is refused by name. */
function colourOf(value: string | undefined): string | null {
  if (value === undefined || value === "none") return null;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())?.[1];
  if (!hex) throw new Error(`pr-kit: the uploaded SVG has a colour the PDFs cannot read: ${value}`);
  return `#${(hex.length === 3 ? [...hex].map((digit) => digit + digit).join("") : hex).toLowerCase()}`;
}

/**
 * An uploaded logo file (§1096) as paths and measures, for the PDFs: the archive's SVG exactly as the club approved it — groups
 * nested to any depth, each path's colour and line inherited as SVG inherits them, a hidden group (`display="none"`, the owner's
 * marks) and the file's words (`<title>`, `<metadata>`) left out, and a rectangle filling the whole frame read as the ground.
 * The drawing is the whole frame: the designer's margin is the file's. A path, a group or a rectangle may carry no transform,
 * opacity, clip, mask or filter, and no other shape may appear — such a file is refused by name, never drawn wrong.
 */
export function parseUploadedSvg(text: string): LogoVector {
  const viewBox = /<svg\b[^>]*\sviewBox="([^"]+)"/.exec(text)?.[1];
  if (!viewBox) throw new Error("pr-kit: the uploaded SVG has no viewBox");
  const [x, y, width, height] = viewBox.trim().split(/[\s,]+/).map(Number);
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error(`pr-kit: the uploaded SVG's viewBox is not a frame: ${viewBox}`);

  type Level = { tag: string; inherited: Map<string, string>; hidden: boolean };
  const stack: Level[] = [{ tag: "#root", inherited: new Map([["fill", PR_KIT_COLOURS.ink.black]]), hidden: false }]; // SVG's default fill is black.
  const paths: LogoPath[] = [];
  let ground: string | undefined;
  for (const match of text.matchAll(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/)?([A-Za-z][\w:.-]*)((?:[^>"]|"[^"]*")*?)(\/)?>/g)) {
    const [, closing, tag, rest = "", selfClosing] = match;
    if (!tag) continue;
    const parent = stack[stack.length - 1];
    if (closing) {
      if (stack.length > 1 && parent.tag === tag) stack.pop();
      continue;
    }
    const attributes = attributesOf(rest);
    const hidden = parent.hidden || NOT_DRAWN.has(tag) || attributes.get("display") === "none" || attributes.get("visibility") === "hidden";
    const inherited = new Map(parent.inherited);
    for (const name of INHERITED) {
      const value = attributes.get(name);
      if (value !== undefined) inherited.set(name, value);
    }
    if (!hidden) {
      const refused = REFUSED_ATTRIBUTES.find((name) => attributes.has(name));
      if (refused) throw new Error(`pr-kit: the uploaded SVG's <${tag}> carries ${refused}`);
      if (tag === "path") paths.push(uploadedPath(attributes.get("d"), inherited));
      else if (tag === "rect") {
        const [rx, ry, rw, rh] = ["x", "y", "width", "height"].map((name) => Number(attributes.get(name) ?? 0));
        const fill = colourOf(inherited.get("fill"));
        if (rx <= x && ry <= y && rx + rw >= x + width && ry + rh >= y + height && fill !== null && paths.length === 0) ground = fill;
        else paths.push(uploadedPath(`M${rx} ${ry}H${rx + rw}V${ry + rh}H${rx}Z`, inherited));
      } else if (tag !== "svg" && tag !== "g") throw new Error(`pr-kit: the uploaded SVG draws a <${tag}>, which the PDFs do not draw`);
    }
    if (!selfClosing) stack.push({ tag, inherited, hidden });
  }
  if (paths.length === 0) throw new Error("pr-kit: the uploaded SVG has no paths");
  const frame = { x, y, width, height };
  return {
    frame,
    drawing: frame,
    widthMm: UPLOADED_WIDTH_MM,
    heightMm: (UPLOADED_WIDTH_MM * height) / width,
    translate: [0, 0],
    paths,
    aspect: height / width,
    ...(ground === undefined ? {} : { ground }),
  };
}

function uploadedPath(d: string | undefined, inherited: Map<string, string>): LogoPath {
  if (!d) throw new Error("pr-kit: a path of the uploaded SVG has no data");
  const strokeColour = colourOf(inherited.get("stroke"));
  const width = Number(inherited.get("stroke-width") ?? 1);
  let stroke: LogoStroke | undefined;
  if (strokeColour !== null && width > 0) {
    const dashText = inherited.get("stroke-dasharray");
    const dash = dashText === undefined || dashText === "none" ? null : dashText.trim().split(/[\s,]+/).map(Number);
    if (dash && (!dash.every((value) => Number.isFinite(value) && value >= 0) || dash.every((value) => value === 0))) throw new Error(`pr-kit: the uploaded SVG's dash is not a pattern: ${dashText}`);
    // SVG repeats an odd list to make it even; the phase is where along one whole pattern the line starts, which a PDF wants as 0 or more.
    const cycle = dash ? (dash.length % 2 === 1 ? 2 : 1) * dash.reduce((sum, value) => sum + value, 0) : 0;
    const offset = Number(inherited.get("stroke-dashoffset") ?? 0);
    const cap = inherited.get("stroke-linecap");
    const join = inherited.get("stroke-linejoin");
    stroke = {
      colour: strokeColour,
      width,
      cap: cap === "round" || cap === "square" ? cap : "butt",
      join: join === "round" || join === "bevel" ? join : "miter",
      dash,
      dashOffset: cycle > 0 ? ((offset % cycle) + cycle) % cycle : 0,
    };
  }
  return { d, evenOdd: inherited.get("fill-rule") === "evenodd", fill: colourOf(inherited.get("fill")), ...(stroke ? { stroke } : {}) };
}
