import type { LogoGround, LogoInk } from "./kit";

/**
 * «PR Kit»'s private logo (§1097; the owner, 2026-12-09: «we can't show it on the website yet but we can have it under the
 * private PR KIT»): which files the designer's archive must hold, how each is recognised by its name, and what makes a file
 * safe to keep — pure, so the upload, the page and the tests read one list.
 *
 * The archive is the one the club approved: two folders — the whole logo, and the runners with the mountain without the
 * words — each with the logo in blue, white, black, and white on the blue ground, as an SVG and a PNG. Its files are named
 * `<name>-<version>-<shape>-<colour>[-<date>].<svg|png>`, in the designer's words (`ARCHIVE_SHAPES`, `ARCHIVE_COLOURS`); any
 * other file in it (a note, a preview) is passed over. All sixteen must be there, of one version, or nothing is kept.
 */

/** The logo's two shapes: the whole `lockup`, and the `emblem` — the drawing without the words. */
export const UPLOADED_SHAPES = ["lockup", "emblem"] as const;
export type UploadedShape = (typeof UPLOADED_SHAPES)[number];

export const UPLOADED_FORMATS = ["svg", "png"] as const;
export type UploadedFormat = (typeof UPLOADED_FORMATS)[number];

/** One file of the set: a shape in an ink on a ground, in a format. */
export type UploadedSlot = { shape: UploadedShape; ink: LogoInk; ground: LogoGround; format: UploadedFormat };

/** The archive's words for the shapes. */
const ARCHIVE_SHAPES: Record<string, UploadedShape> = { "logo-full": "lockup", "alergatori-munte": "emblem" };

/** The archive's words for the colours: the logo's blue, white, black, and white on the blue ground. */
const ARCHIVE_COLOURS: Record<string, { ink: LogoInk; ground: LogoGround }> = {
  albastru: { ink: "primary", ground: "none" },
  alb: { ink: "white", ground: "none" },
  negru: { ink: "black", ground: "none" },
  "fundal-albastru": { ink: "white", ground: "primary" },
};

/** The four colours of a shape, in the page's order: blue, white (and white on the blue), black. */
export const UPLOADED_FACES: ReadonlyArray<{ ink: LogoInk; ground: LogoGround }> = [
  { ink: "primary", ground: "none" },
  { ink: "white", ground: "none" },
  { ink: "white", ground: "primary" },
  { ink: "black", ground: "none" },
];

/** Every file the set must hold: two shapes × four colours × SVG and PNG. */
export function uploadedSlots(): UploadedSlot[] {
  return UPLOADED_SHAPES.flatMap((shape) => UPLOADED_FACES.flatMap(({ ink, ground }) => UPLOADED_FORMATS.map((format) => ({ shape, ink, ground, format }))));
}

/** A slot's key, for a map: `lockup-white-primary-svg`. */
export function slotKey(slot: UploadedSlot): string {
  return `${slot.shape}-${slot.ink}-${slot.ground}-${slot.format}`;
}

const ARCHIVE_NAME = /-(v\d{1,3})-(logo-full|alergatori-munte)-(fundal-albastru|albastru|alb|negru)(?:-[\d-]+)?\.(svg|png)$/i;

/** What a file of the archive is, by its name (its folder ignored), or null for a file the set does not use. */
export function slotOfArchiveName(path: string): (UploadedSlot & { version: string; fileName: string }) | null {
  const fileName = path.split("/").pop() ?? path;
  const match = ARCHIVE_NAME.exec(fileName);
  if (!match) return null;
  const shape = ARCHIVE_SHAPES[match[2].toLowerCase()];
  const colour = ARCHIVE_COLOURS[match[3].toLowerCase()];
  return { version: match[1].toLowerCase(), shape, ...colour, format: match[4].toLowerCase() as UploadedFormat, fileName };
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Anything an SVG may carry that runs, reaches out or expands: a script, an event handler, a `javascript:` address, an
 * embedded document, a DOCTYPE or an entity, a link to anything but a fragment of the same file. A logo is shapes and words.
 */
const UNSAFE_SVG = /<script|<foreignObject|<iframe|<embed|<object|<!DOCTYPE|<!ENTITY|\son[a-z]+\s*=|javascript:|(?:xlink:)?href\s*=\s*["'](?!#)/i;

/** Whether a file's bytes are what its name says, and harmless: a PNG by its signature; an SVG whose root is `<svg` and that carries nothing `UNSAFE_SVG` names. */
export function isSafeLogoFile(format: UploadedFormat, bytes: Buffer): boolean {
  if (format === "png") return bytes.length > PNG_SIGNATURE.length && bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
  const text = bytes.toString("utf8");
  if (text.includes("�")) return false;
  const start = text.replace(/^﻿/, "").replace(/^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*/, "");
  return start.startsWith("<svg") && !UNSAFE_SVG.test(text);
}

export type ArchiveCheck =
  | { ok: true; version: string; files: Array<UploadedSlot & { fileName: string; bytes: Buffer }> }
  | { ok: false; problem: "incomplete" | "unsafe"; detail: string[] };

/**
 * The archive's files as the set, or why not: `incomplete` names the files missing, a file twice, or two versions in one
 * archive; `unsafe` names a file that is not a clean SVG or PNG.
 */
export function checkArchive(entries: ReadonlyArray<{ name: string; bytes: Buffer }>): ArchiveCheck {
  const found = new Map<string, UploadedSlot & { version: string; fileName: string; bytes: Buffer }>();
  const twice: string[] = [];
  for (const entry of entries) {
    const slot = slotOfArchiveName(entry.name);
    if (!slot) continue;
    const key = slotKey(slot);
    if (found.has(key)) twice.push(slot.fileName);
    else found.set(key, { ...slot, bytes: entry.bytes });
  }
  const versions = [...new Set([...found.values()].map(({ version }) => version))];
  const missing = uploadedSlots()
    .filter((slot) => !found.has(slotKey(slot)))
    .map(slotKey);
  if (missing.length > 0 || twice.length > 0 || versions.length !== 1) {
    return { ok: false, problem: "incomplete", detail: [...missing.map((key) => `missing ${key}`), ...twice.map((name) => `twice ${name}`), ...(versions.length > 1 ? [`versions ${versions.join(", ")}`] : [])] };
  }
  const unsafe = [...found.values()].filter(({ format, bytes }) => !isSafeLogoFile(format, bytes)).map(({ fileName }) => fileName);
  if (unsafe.length > 0) return { ok: false, problem: "unsafe", detail: unsafe };
  return { ok: true, version: versions[0], files: [...found.values()].map(({ shape, ink, ground, format, fileName, bytes }) => ({ shape, ink, ground, format, fileName, bytes })) };
}

/** A version's number, for ordering: `v10` after `v9`. */
export function versionNumber(version: string): number {
  return Number(version.replace(/^v/i, ""));
}
