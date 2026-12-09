import { crc32, deflateRawSync } from "node:zlib";

/**
 * «PR Kit»'s private logo (§1097) in the tests: a made-up archive in the designer's shape — sixteen files named as the real
 * ones are, drawn as two rectangles and a dashed line — never the club's own logo, which stays out of this public repository.
 */

/** The blue the made-up logo is drawn in, as an uploaded file writes it. */
export const SYNTHETIC_BLUE = "#1f4fb4";

/** A PNG in name only: its eight-byte signature and a little after it — the upload checks the signature, nothing more. */
export const SYNTHETIC_PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("not really an image")]);

/** A small SVG in the shape the uploaded files take: groups carrying the fill, a dashed stroked path, a ground for the blue one. */
export function syntheticSvg(colour: "albastru" | "alb" | "negru" | "fundal-albastru"): string {
  const ink = colour === "albastru" ? SYNTHETIC_BLUE : colour === "negru" ? "#000000" : "#ffffff";
  const ground = colour === "fundal-albastru" ? `<rect x="0" y="0" width="200" height="60" fill="${SYNTHETIC_BLUE}"/>` : "";
  const trail = colour === "fundal-albastru" ? "#000000" : ink;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 60" width="200mm" height="60mm">',
    "<title>made-up logo</title>",
    ground,
    `<g fill="${ink}"><path d="M10 10H60V50H10Z"/><path d="M80 10H120V50H80Z" fill-rule="evenodd"/></g>`,
    `<path d="M130 50L190 10" fill="none" stroke="${trail}" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 4" stroke-dashoffset="-3"/>`,
    '<g display="none"><path d="M0 0H200V60H0Z"/></g>',
    "</svg>",
  ].join("");
}

const SHAPES = ["logo-full", "alergatori-munte"] as const;
const COLOURS = ["albastru", "alb", "negru", "fundal-albastru"] as const;

/** The sixteen files of a version, named as the designer names them: `<slug>-<version>-<shape>-<colour>-<stamp>.<format>`. */
export function syntheticLogoFiles(version = "v2", stamp = "2026-12-03-1706"): Array<{ name: string; bytes: Buffer }> {
  return SHAPES.flatMap((shape) =>
    COLOURS.flatMap((colour) => [
      { name: `example-club-logo-${version}/example-club-${version}-${shape}-${colour}-${stamp}.svg`, bytes: Buffer.from(syntheticSvg(colour), "utf8") },
      { name: `example-club-logo-${version}/example-club-${version}-${shape}-${colour}-${stamp}.png`, bytes: SYNTHETIC_PNG },
    ]),
  );
}

/** A zip of the entries, stored or deflated: local headers, the central directory and its end record, nothing else. */
export function zipOf(entries: ReadonlyArray<{ name: string; bytes: Buffer }>, method: 0 | 8 = 8): Buffer {
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const { name, bytes } of entries) {
    const fileName = Buffer.from(name, "utf8");
    const packed = method === 8 ? deflateRawSync(bytes) : bytes;
    const crc = crc32(bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(bytes.length, 24);
    central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, fileName, packed);
    directory.push(central, fileName);
    offset += local.length + fileName.length + packed.length;
  }
  const directoryBytes = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directoryBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directoryBytes, end]);
}
