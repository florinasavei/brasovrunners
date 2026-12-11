import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { clubConfig } from "../../../scripts/brand-assets-lock.mjs";
import { KIT_COVER, KIT_DIR, KIT_PNG_WIDTH, KIT_SHAPES, KIT_WIDTH_MM, coverFileName, coverSvg, frameOf, inPixels, kitColours, kitFileName, kitGrounds, kitSvg, recolour } from "../../../scripts/brand-kit.mjs";
import { parseLogoSvg } from "@/modules/pr-kit/logo-vector";

/**
 * BR-REQ-101-01 (§885, §1015, §1098) — the «PR Kit»'s logo files are the club's own artwork, as `yarn brand:assets` wrote it.
 *
 * - **Never re-drawn**: the primary is the club's `src`, the white its `onDark`, the white on colour its `onPrimary` (the accents the
 *   club approved kept), the black `src` with every colour it names made black; the designer's frame is kept, only a printed size
 *   written on it — 200 mm wide, as tall as the frame's proportion.
 * - **Each committed file is exactly what the script writes** from today's sources and palette, so a source or a colour changed
 *   without `yarn brand:assets` fails here, as the lock fails (`brand-assets-lock.test.ts`); the PNGs are 4000 pixels wide, on a
 *   transparent ground in the ink's own colour, or opaque on the club's colour.
 */
const ROOT = path.resolve(__dirname, "../../..");
const club = clubConfig(ROOT);
const read = (file: string | undefined) => (file ? readFileSync(path.join(ROOT, "public", file), "utf8").replace(/\r\n/g, "\n") : null);
const primaryHex = kitColours(club.palette).find(({ key }: { key: string }) => key === "primary")?.hex ?? "no primary";
const corners = (width: number, height: number, length: number) => [0, (width - 1) * 4, (height - 1) * width * 4, length - 4];
/** A pixel's colour as the file's within one step a channel: the renderer rounds `#0039ca` to `#0039c9` here and there. */
const near = (pixel: Buffer, hex: string) => [1, 3, 5].every((start, index) => Math.abs(pixel[index] - Number.parseInt(hex.slice(start, start + 2), 16)) <= 1);

describe("BR-REQ-101-01 §1098 the kit's committed files", () => {
  for (const { key: shape, drawing } of KIT_SHAPES as Array<{ key: "lockup" | "emblem"; drawing: "lockup" | "mark" }>) {
    const files = club.logo[drawing];
    const sources = { src: read(files.src), onDark: read(files.onDark), onPrimary: read(files.onPrimary) };
    for (const { key: ink, hex } of kitColours(club.palette)) {
      for (const ground of kitGrounds(ink)) {
        const svgName = kitFileName(club.slug, shape, ink, "svg", ground);
        const pngName = kitFileName(club.slug, shape, ink, "png", ground);
        const svg = readFileSync(path.join(ROOT, KIT_DIR, svgName), "utf8").replace(/\r\n/g, "\n");

        it(`${svgName} is what yarn brand:assets writes from today's sources and palette`, () => {
          expect(svg, "the logo or the palette changed since the kit was built — run yarn brand:assets").toBe(kitSvg(sources, ink, ground, primaryHex));
        });

        it(`${svgName}: the club's own frame, 200 mm wide with its height written out`, () => {
          const root = /<svg\b[^>]*>/.exec(svg)?.[0] ?? "";
          const frame = frameOf(svg);
          expect(frame).toEqual(frameOf(sources.src ?? ""));
          expect(/width="([^"]+)"/.exec(root)?.[1]).toBe(`${KIT_WIDTH_MM}mm`);
          expect(Number.parseFloat(/height="([^"]+)"/.exec(root)?.[1] ?? "")).toBeCloseTo((KIT_WIDTH_MM * frame[3]) / frame[2], 2);
          // The app reads the same file back for its PDFs, every path in a colour the kit names.
          const vector = parseLogoSvg(svg);
          expect(vector.widthMm).toBe(KIT_WIDTH_MM);
          if (ground === "primary") expect(vector.ground).toBe(primaryHex);
          else for (const { fill, stroke } of vector.paths) expect([fill ?? hex, stroke?.colour ?? hex]).toEqual([hex, hex]);
        });

        it(`${pngName}: ${KIT_PNG_WIDTH} pixels wide, ${ground === "primary" ? `opaque, ${primaryHex} at the corners` : `transparent around the drawing, drawn in ${hex}`}`, async () => {
          const { data, info } = await sharp(path.join(ROOT, KIT_DIR, pngName)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
          expect(info.width).toBe(KIT_PNG_WIDTH);
          const [, , frameWidth, frameHeight] = frameOf(svg);
          expect(info.height).toBe(Math.round((KIT_PNG_WIDTH * frameHeight) / frameWidth));
          if (ground === "primary") {
            for (let at = 0; at < data.length; at += 4) if (data[at + 3] !== 255) throw new Error(`a pixel left transparent at ${at}`);
            for (const at of corners(info.width, info.height, data.length)) expect(near(data.subarray(at, at + 3), primaryHex), `corner at ${at}: #${data.subarray(at, at + 3).toString("hex")}`).toBe(true);
          } else {
            for (const at of corners(info.width, info.height, data.length)) expect(data[at + 3], `corner at ${at}`).toBe(0);
            const strays = new Set<string>();
            let inked = 0;
            for (let at = 0; at < data.length; at += 4) {
              if (data[at + 3] !== 255) continue;
              inked += 1;
              if (!near(data.subarray(at, at + 3), hex)) strays.add(`#${data.subarray(at, at + 3).toString("hex")}`);
            }
            expect(inked, "the drawing is there").toBeGreaterThan(0);
            expect([...strays], `only ${hex} where the drawing is whole`).toEqual([]);
          }
        });
      }
    }
  }
});

/*
  The Facebook cover (the owner, 2026-12-11: «it needs more padding so it does not crop»): a computer shows the whole frame, a
  phone its middle at about 16:9 — the frame's height times 16/9 wide. The logo must lie inside that with room to spare.
*/
describe("BR-REQ-101-01 the Facebook cover", () => {
  it(`${coverFileName(club.slug)}: ${KIT_COVER.width} × ${KIT_COVER.height}, on the club's colour, the logo inside a phone's crop with room around it`, async () => {
    const { data, info } = await sharp(path.join(ROOT, KIT_DIR, coverFileName(club.slug))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([KIT_COVER.width, KIT_COVER.height]);
    let [left, right, top, bottom] = [info.width, -1, info.height, -1];
    for (let at = 0; at < data.length; at += 4) {
      if (data[at + 3] !== 255) throw new Error(`a pixel left transparent at ${at}`);
      if (near(data.subarray(at, at + 3), primaryHex)) continue;
      const [x, y] = [(at / 4) % info.width, Math.floor(at / 4 / info.width)];
      [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
    }
    expect(right, "the logo is there").toBeGreaterThan(left);
    const phone = (KIT_COVER.height * 16) / 9;
    const [phoneLeft, phoneRight] = [(KIT_COVER.width - phone) / 2, (KIT_COVER.width + phone) / 2];
    const room = 0.05 * phone;
    expect(left, "room left of the logo on a phone").toBeGreaterThan(phoneLeft + room);
    expect(right, "room right of the logo on a phone").toBeLessThan(phoneRight - room);
    expect(top, "room above the logo").toBeGreaterThan(0.2 * KIT_COVER.height);
    expect(bottom, "room below the logo").toBeLessThan(0.8 * KIT_COVER.height);
    // Centred: as much room on either side.
    expect(Math.abs(left - (info.width - 1 - right))).toBeLessThan(0.05 * info.width);
  });

  it("nests the kit's white-on-colour logo in the middle of a frame filled with the club's colour", () => {
    const onDark = '<svg viewBox="0 0 100 50"><g fill="#ffffff"><path d="M0 0H100"/></g></svg>';
    const svg = coverSvg({ src: onDark, onDark, onPrimary: null }, "#123456");
    expect(svg).toMatch(new RegExp(`^<svg xmlns="http://www.w3.org/2000/svg" width="${KIT_COVER.width}" height="${KIT_COVER.height}"`));
    expect(svg).toContain(`<rect width="${KIT_COVER.width}" height="${KIT_COVER.height}" fill="#123456"/>`);
    const logoHeight = KIT_COVER.logoWidth / 2;
    expect(svg).toContain(`<svg x="${(KIT_COVER.width - KIT_COVER.logoWidth) / 2}" y="${(KIT_COVER.height - logoHeight) / 2}" width="${KIT_COVER.logoWidth}" height="${logoHeight}" viewBox="0 0 100 50">`);
  });
});

describe("BR-REQ-101-01 §1098 the kit's pieces", () => {
  it("makes every colour a file names one ink — attributes and styles, fills and strokes — and leaves none alone", () => {
    const svg = '<svg viewBox="0 0 10 10"><g fill="#0039CA"><path d="M0 0H5" stroke="#abc" style="fill:#123456;stroke: #ffffff"/><path d="M1 1" fill="none"/></g></svg>';
    expect(recolour(svg, "#000000")).toBe('<svg viewBox="0 0 10 10"><g fill="#000000"><path d="M0 0H5" stroke="#000000" style="fill:#000000;stroke:#000000"/><path d="M1 1" fill="none"/></g></svg>');
  });

  it("lays the white on the primary for a club without its own file on colour, the frame filled", () => {
    const onDark = '<svg viewBox="5 6 70 80"><g fill="#ffffff"><path d="M5 6H75"/></g></svg>';
    const svg = kitSvg({ src: onDark, onDark, onPrimary: null }, "white", "primary", "#123456");
    expect(svg).toContain('<rect x="5" y="6" width="70" height="80" fill="#123456"/>');
    expect(svg).toMatch(/^<svg width="200mm" height="228\.57mm" viewBox="5 6 70 80">/);
  });

  it("sizes the PNG's SVG in pixels, the frame's proportion kept", () => {
    const svg = kitSvg({ src: read(club.logo.lockup.src), onDark: null, onPrimary: null }, "black", "none", primaryHex);
    const sized = inPixels(svg, 4000);
    expect(sized).toMatch(/<svg width="4000" height="\d+"/);
    expect(sized.replace(/ ?width="[^"]+" height="[^"]+"/, "")).toBe(svg.replace(/ ?width="[^"]+" height="[^"]+"/, ""));
  });
});
