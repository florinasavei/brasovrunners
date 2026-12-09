import PDFDocument from "pdfkit";
import { describe, expect, it, vi } from "vitest";
import { checkArchive, isSafeLogoFile, slotOfArchiveName, uploadedSlots, versionNumber } from "@/modules/pr-kit/domain/uploaded-logo";
import { drawLogo } from "@/modules/pr-kit/draw";
import { parseUploadedSvg } from "@/modules/pr-kit/logo-vector";
import { readZip, ZipError } from "@/modules/pr-kit/zip";
import { SYNTHETIC_BLUE, SYNTHETIC_PNG, syntheticLogoFiles, syntheticSvg, zipOf } from "../../helpers/pr-kit-archive";

/**
 * §1097 — «PR Kit»'s private logo, the pure half: the archive read (`readZip`), its sixteen files named and checked
 * (`slotOfArchiveName`, `checkArchive`, `isSafeLogoFile`), and an uploaded SVG read for the PDFs with its own colours and lines
 * (`parseUploadedSvg`, `drawLogo`). A made-up archive throughout (`tests/helpers/pr-kit-archive.ts`), never the club's logo.
 */
const LIMITS = { maxEntries: 200, maxEntryBytes: 3 * 1024 * 1024, maxTotalBytes: 50 * 1024 * 1024 };

describe("§1097 readZip", () => {
  for (const method of [0, 8] as const) {
    it(`reads every file of a ${method === 0 ? "stored" : "deflated"} archive, byte for byte`, () => {
      const files = syntheticLogoFiles();
      const read = readZip(zipOf(files, method), LIMITS);
      expect(read.map(({ name }) => name)).toEqual(files.map(({ name }) => name));
      for (const [index, entry] of read.entries()) expect(entry.bytes.equals(files[index].bytes)).toBe(true);
    });
  }

  it("refuses what is not a zip, a file past the limit, and too many files", () => {
    expect(() => readZip(Buffer.from("plain words, no archive at all"), LIMITS)).toThrow(ZipError);
    expect(() => readZip(zipOf([{ name: "big.svg", bytes: Buffer.alloc(2048) }]), { ...LIMITS, maxEntryBytes: 1024 })).toThrow(/an entry over 1024 bytes/);
    expect(() => readZip(zipOf(syntheticLogoFiles()), { ...LIMITS, maxEntries: 3 })).toThrow(/more than 3 entries/);
  });

  it("refuses an entry whose packed bytes unpack past what its header says", () => {
    const archive = zipOf([{ name: "a.svg", bytes: Buffer.alloc(4096, 0x41) }]);
    // The central directory's size field, lowered: the inflater stops at the limit or the length no longer matches.
    const at = archive.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    archive.writeUInt32LE(16, at + 24);
    expect(() => readZip(archive, LIMITS)).toThrow(ZipError);
  });
});

describe("§1097 the archive's sixteen files", () => {
  it("names each file by its shape, its colour and its version, whatever folder it sits in", () => {
    expect(slotOfArchiveName("folder/example-club-v2-logo-full-albastru-2026-12-03-1706.svg")).toMatchObject({ version: "v2", shape: "lockup", ink: "primary", ground: "none", format: "svg" });
    expect(slotOfArchiveName("example-club-v2-alergatori-munte-fundal-albastru.png")).toMatchObject({ shape: "emblem", ink: "white", ground: "primary", format: "png" });
    expect(slotOfArchiveName("example-club-v2-logo-full-negru.svg")).toMatchObject({ ink: "black", ground: "none" });
    expect(slotOfArchiveName("notes.txt")).toBeNull();
    expect(slotOfArchiveName("example-club-v2-logo-full-rosu.svg")).toBeNull();
    expect(uploadedSlots()).toHaveLength(16);
  });

  it("takes the whole set of one version, and orders versions by their number", () => {
    const checked = checkArchive([...syntheticLogoFiles(), { name: "README.txt", bytes: Buffer.from("notes") }]);
    expect(checked.ok).toBe(true);
    if (checked.ok) {
      expect(checked.version).toBe("v2");
      expect(checked.files).toHaveLength(16);
    }
    expect(versionNumber("v10")).toBeGreaterThan(versionNumber("v9"));
  });

  it("refuses a set with a file missing, a file twice, or two versions — as incomplete", () => {
    const files = syntheticLogoFiles();
    expect(checkArchive(files.slice(1))).toMatchObject({ ok: false, problem: "incomplete" });
    expect(checkArchive([...files, { ...files[0], name: `again/${files[0].name}` }])).toMatchObject({ ok: false, problem: "incomplete" });
    expect(checkArchive([...files.slice(1), syntheticLogoFiles("v3")[0]])).toMatchObject({ ok: false, problem: "incomplete" });
  });

  it("refuses a file that is not a clean SVG or PNG — as unsafe", () => {
    expect(isSafeLogoFile("png", SYNTHETIC_PNG)).toBe(true);
    expect(isSafeLogoFile("png", Buffer.from(syntheticSvg("albastru")))).toBe(false);
    expect(isSafeLogoFile("svg", Buffer.from(syntheticSvg("albastru")))).toBe(true);
    for (const bad of [
      '<svg viewBox="0 0 1 1"><script>alert(1)</script></svg>',
      '<svg viewBox="0 0 1 1" onload="alert(1)"><path d="M0 0"/></svg>',
      '<svg viewBox="0 0 1 1"><image href="https://example.org/x.png"/></svg>',
      '<!DOCTYPE svg [<!ENTITY x "y">]><svg viewBox="0 0 1 1"/>',
      "<html><body>not a logo</body></html>",
    ]) {
      expect(isSafeLogoFile("svg", Buffer.from(bad)), bad).toBe(false);
    }
    const files = syntheticLogoFiles();
    const svgAt = files.findIndex(({ name }) => name.endsWith(".svg"));
    files[svgAt] = { ...files[svgAt], bytes: Buffer.from('<svg viewBox="0 0 1 1"><script>alert(1)</script></svg>') };
    expect(checkArchive(files)).toMatchObject({ ok: false, problem: "unsafe" });
  });
});

describe("§1097 an uploaded SVG, read for the PDFs", () => {
  it("keeps each path's own colour, the group's fill inherited, and the dashed line with a phase of 0 or more", () => {
    const vector = parseUploadedSvg(syntheticSvg("albastru"));
    // The hidden group and the title are left out: two filled shapes and the line.
    expect(vector.paths).toHaveLength(3);
    expect(vector.paths[0]).toMatchObject({ fill: SYNTHETIC_BLUE, evenOdd: false });
    expect(vector.paths[1]).toMatchObject({ fill: SYNTHETIC_BLUE, evenOdd: true });
    expect(vector.paths[2].fill).toBeNull();
    expect(vector.paths[2].stroke).toEqual({ colour: SYNTHETIC_BLUE, width: 4, cap: "round", join: "miter", dash: [6, 4], dashOffset: 7 });
    expect(vector.ground).toBeUndefined();
    expect(vector.aspect).toBeCloseTo(0.3, 5);
    expect(vector.widthMm).toBe(200);
  });

  it("reads the white-on-blue file's full-frame rectangle as its ground, and keeps its black line black", () => {
    const vector = parseUploadedSvg(syntheticSvg("fundal-albastru"));
    expect(vector.ground).toBe(SYNTHETIC_BLUE);
    expect(vector.paths[0].fill).toBe("#ffffff");
    expect(vector.paths[2].stroke?.colour).toBe("#000000");
  });

  it("writes every colour as lowercase #rrggbb, and refuses one it cannot read", () => {
    expect(parseUploadedSvg('<svg viewBox="0 0 10 10"><path d="M0 0H5V5Z" fill="#ABC"/></svg>').paths[0].fill).toBe("#aabbcc");
    expect(() => parseUploadedSvg('<svg viewBox="0 0 10 10"><path d="M0 0H5V5Z" fill="rgb(0,0,255)"/></svg>')).toThrow(/colour/);
  });

  it("refuses what it would draw wrong: a transform, an opacity, a shape it does not draw, no frame, nothing drawn", () => {
    expect(() => parseUploadedSvg('<svg viewBox="0 0 10 10"><g transform="scale(2)"><path d="M0 0H5V5Z"/></g></svg>')).toThrow(/transform/);
    expect(() => parseUploadedSvg('<svg viewBox="0 0 10 10"><path d="M0 0H5V5Z" opacity="0.5"/></svg>')).toThrow(/opacity/);
    expect(() => parseUploadedSvg('<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="2"/></svg>')).toThrow(/circle/);
    expect(() => parseUploadedSvg('<svg><path d="M0 0H5V5Z"/></svg>')).toThrow(/viewBox/);
    expect(() => parseUploadedSvg('<svg viewBox="0 0 10 10"></svg>')).toThrow(/no paths/);
  });

  it("draws each path in its own colour and strokes the line with its width, cap and dash", () => {
    const vector = parseUploadedSvg(syntheticSvg("albastru"));
    const doc = new PDFDocument({ autoFirstPage: true });
    const fill = vi.spyOn(doc, "fill");
    const stroke = vi.spyOn(doc, "stroke");
    const dash = vi.spyOn(doc, "dash");
    drawLogo(doc, vector, { x: 0, y: 0, width: 100, height: 30 }, "#123456");
    expect(fill.mock.calls.map((call) => call[0])).toEqual([SYNTHETIC_BLUE, SYNTHETIC_BLUE]);
    expect(stroke.mock.calls.map((call) => call[0])).toEqual([SYNTHETIC_BLUE]);
    expect(dash).toHaveBeenCalledWith([6, 4], { phase: 7 });
    doc.end();
  });
});
