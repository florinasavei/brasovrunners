import { readFile } from "node:fs/promises";
import path from "node:path";
import { type LogoGround, type LogoInk, type LogoStyle, type LogoPiece, logoFileName } from "./domain/kit";
import type { Box } from "./domain/sheets";
import { PR_KIT_COLOURS } from "@/theme/brand";

/**
 * The kit's logo as vector paths (§1015): one of the SVGs `yarn brand:assets` wrote into `public/brand/kit/` — the club's own
 * artwork, its colours and its lines as the club approved them (§1098) — read into what pdfkit's `doc.path()` draws the PDFs
 * from, so the logo on a sticker, on the poster and in the logo's own PDF is the very artwork of the SVG beside it, never a
 * raster.
 */

/** A line drawn along a path: the logo's mountain and its dotted trail. */
export type LogoStroke = { colour: string; width: number; cap: "butt" | "round" | "square"; join: "miter" | "round" | "bevel"; dash: number[] | null; dashOffset: number };

/** One path of the drawing, with its own colour — `fill` a colour or `null` for none — and its line if it has one. */
export type LogoPath = { d: string; evenOdd: boolean; fill?: string | null; stroke?: LogoStroke };

export type LogoVector = {
  /** The file's frame, in its own units: the `viewBox`. */
  frame: Box;
  /** The drawing: the whole frame, the designer's margin being the file's own. */
  drawing: Box;
  /** The size the file is written at, in millimetres. */
  widthMm: number;
  heightMm: number;
  translate: [number, number];
  paths: LogoPath[];
  /** The drawing's height over its width: how a box fits it. */
  aspect: number;
  /** The colour the file fills its whole frame with first — the white-on-primary file's ground — or absent. */
  ground?: string;
};

/** A kit file on the disk: `public/brand/kit/<name>`, traced into the routes that read it (`next.config.ts`). */
export function kitFilePath(name: string): string {
  return path.join(process.cwd(), "public", "brand", "kit", name);
}

const read = new Map<string, Promise<LogoVector>>();

/**
 * One shape of the logo as paths, read once per process: the ink's own file on its ground, so a PDF draws exactly what that
 * SVG holds. A file that cannot be read is not remembered, so the next request tries again.
 */
export function readLogoVector(shape: LogoPiece, ink: LogoInk = "primary", ground: LogoGround = "none", style: LogoStyle = "colour"): Promise<LogoVector> {
  const name = logoFileName(shape, ink, "svg", undefined, ground, style);
  let vector = read.get(name);
  if (!vector) {
    vector = readFile(kitFilePath(name), "utf8").then(parseLogoSvg);
    vector.catch(() => read.delete(name));
    read.set(name, vector);
  }
  return vector;
}

/** The size a logo is drawn at when a PDF needs one: the kit's own width (`scripts/brand-kit.mjs`'s `KIT_WIDTH_MM`). */
const LOGO_WIDTH_MM = 200;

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
  if (!hex) throw new Error(`pr-kit: the logo SVG has a colour the PDFs cannot read: ${value}`);
  return `#${(hex.length === 3 ? [...hex].map((digit) => digit + digit).join("") : hex).toLowerCase()}`;
}

/**
 * A logo file as paths and measures, for the PDFs: the SVG exactly as the club approved it — groups
 * nested to any depth, each path's colour and line inherited as SVG inherits them, a hidden group (`display="none"`, the owner's
 * marks) and the file's words (`<title>`, `<metadata>`) left out, and a rectangle filling the whole frame read as the ground.
 * The drawing is the whole frame: the designer's margin is the file's. A path, a group or a rectangle may carry no transform,
 * opacity, clip, mask or filter, and no other shape may appear — such a file is refused by name, never drawn wrong.
 */
export function parseLogoSvg(text: string): LogoVector {
  const root = /<svg\b[^>]*>/.exec(text)?.[0] ?? "";
  const viewBox = /\sviewBox="([^"]+)"/.exec(root)?.[1];
  if (!viewBox) throw new Error("pr-kit: the logo SVG has no viewBox");
  const [x, y, width, height] = viewBox.trim().split(/[\s,]+/).map(Number);
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error(`pr-kit: the logo SVG's viewBox is not a frame: ${viewBox}`);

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
      if (refused) throw new Error(`pr-kit: the logo SVG's <${tag}> carries ${refused}`);
      if (tag === "path") paths.push(logoPath(attributes.get("d"), inherited));
      else if (tag === "rect") {
        const [rx, ry, rw, rh] = ["x", "y", "width", "height"].map((name) => Number(attributes.get(name) ?? 0));
        const fill = colourOf(inherited.get("fill"));
        if (rx <= x && ry <= y && rx + rw >= x + width && ry + rh >= y + height && fill !== null && paths.length === 0) ground = fill;
        else paths.push(logoPath(`M${rx} ${ry}H${rx + rw}V${ry + rh}H${rx}Z`, inherited));
      } else if (tag !== "svg" && tag !== "g") throw new Error(`pr-kit: the logo SVG draws a <${tag}>, which the PDFs do not draw`);
    }
    if (!selfClosing) stack.push({ tag, inherited, hidden });
  }
  if (paths.length === 0) throw new Error("pr-kit: the logo SVG has no paths");
  const frame = { x, y, width, height };
  // The size the file is written at, when it says one in millimetres (the kit's files: `scripts/brand-kit.mjs`); else the kit's width.
  const writtenMm = [/\swidth="([\d.]+)mm"/.exec(root)?.[1], /\sheight="([\d.]+)mm"/.exec(root)?.[1]].map(Number);
  const [widthMm, heightMm] = writtenMm.every((value) => Number.isFinite(value) && value > 0) ? writtenMm : [LOGO_WIDTH_MM, (LOGO_WIDTH_MM * height) / width];
  return {
    frame,
    drawing: frame,
    widthMm,
    heightMm,
    translate: [0, 0],
    paths,
    aspect: height / width,
    ...(ground === undefined ? {} : { ground }),
  };
}

function logoPath(d: string | undefined, inherited: Map<string, string>): LogoPath {
  if (!d) throw new Error("pr-kit: a path of the logo SVG has no data");
  const strokeColour = colourOf(inherited.get("stroke"));
  const width = Number(inherited.get("stroke-width") ?? 1);
  let stroke: LogoStroke | undefined;
  if (strokeColour !== null && width > 0) {
    const dashText = inherited.get("stroke-dasharray");
    const dash = dashText === undefined || dashText === "none" ? null : dashText.trim().split(/[\s,]+/).map(Number);
    if (dash && (!dash.every((value) => Number.isFinite(value) && value >= 0) || dash.every((value) => value === 0))) throw new Error(`pr-kit: the logo SVG's dash is not a pattern: ${dashText}`);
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

/**
 * The logo the printed things draw: the whole logo on paper, the same on the club's colour (its white-on-primary file, whose own
 * accents keep their colour), and the two colours that go with it — the ink a page's own lines take beside it and the ground a
 * sheet on colour is filled with.
 */
export type KitLogoForPrint = { onPaper: LogoVector; onGround: LogoVector; ink: string; ground: string };

export async function kitLogoForPrint(): Promise<KitLogoForPrint> {
  const [onPaper, onGround] = await Promise.all([readLogoVector("lockup", "primary"), readLogoVector("lockup", "white", "primary")]);
  return { onPaper, onGround, ink: PR_KIT_COLOURS.ink.primary, ground: onGround.ground ?? PR_KIT_COLOURS.ink.primary };
}
