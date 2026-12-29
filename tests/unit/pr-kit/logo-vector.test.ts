import PDFDocument from "pdfkit";
import { describe, expect, it, vi } from "vitest";
import { drawLogo } from "@/modules/pr-kit/draw";
import { parseLogoSvg } from "@/modules/pr-kit/logo-vector";
import { SYNTHETIC_BLUE, syntheticSvg } from "../../helpers/pr-kit-svg";

/**
 * §1097, §1098 — a logo file read for the «PR Kit»'s PDFs with its own colours and lines (`parseLogoSvg`, `drawLogo`). A made-up
 * file throughout (`tests/helpers/pr-kit-svg.ts`); the club's own files are read back by `brand-kit.test.ts`.
 */
describe("§1098 a logo SVG, read for the PDFs", () => {
  it("keeps each path's own colour, the group's fill inherited, and the dashed line with a phase of 0 or more", () => {
    const vector = parseLogoSvg(syntheticSvg("albastru"));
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
    const vector = parseLogoSvg(syntheticSvg("fundal-albastru"));
    expect(vector.ground).toBe(SYNTHETIC_BLUE);
    expect(vector.paths[0].fill).toBe("#ffffff");
    expect(vector.paths[2].stroke?.colour).toBe("#000000");
  });

  it("writes every colour as lowercase #rrggbb, and refuses one it cannot read", () => {
    expect(parseLogoSvg('<svg viewBox="0 0 10 10"><path d="M0 0H5V5Z" fill="#ABC"/></svg>').paths[0].fill).toBe("#aabbcc");
    expect(() => parseLogoSvg('<svg viewBox="0 0 10 10"><path d="M0 0H5V5Z" fill="rgb(0,0,255)"/></svg>')).toThrow(/colour/);
  });

  it("refuses what it would draw wrong: a transform, an opacity, a shape it does not draw, no frame, nothing drawn", () => {
    expect(() => parseLogoSvg('<svg viewBox="0 0 10 10"><g transform="scale(2)"><path d="M0 0H5V5Z"/></g></svg>')).toThrow(/transform/);
    expect(() => parseLogoSvg('<svg viewBox="0 0 10 10"><path d="M0 0H5V5Z" opacity="0.5"/></svg>')).toThrow(/opacity/);
    expect(() => parseLogoSvg('<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="2"/></svg>')).toThrow(/circle/);
    expect(() => parseLogoSvg('<svg><path d="M0 0H5V5Z"/></svg>')).toThrow(/viewBox/);
    expect(() => parseLogoSvg('<svg viewBox="0 0 10 10"></svg>')).toThrow(/no paths/);
  });

  it("draws each path in its own colour and strokes the line with its width, cap and dash", () => {
    const vector = parseLogoSvg(syntheticSvg("albastru"));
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
