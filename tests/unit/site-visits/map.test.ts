import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/modules/appearance/domain/tint-contrast";
import { COUNTRY_CODES } from "@/modules/registrations/countries";
import { drawnOn, HEAT_SHADES, heatSteps, inkOn, type Outlines } from "@/modules/site-visits/domain/map";
import { MAPPED_COUNTRY, onCounties, onCountries } from "@/modules/site-visits/domain/places";
import COUNTIES from "@/modules/site-visits/maps/counties.json";
import COUNTRIES from "@/modules/site-visits/maps/countries.json";
import { COLOR, COLOR_DARK, mix } from "@/theme/brand";
import { svgPathPoints } from "../../helpers/svg-path-points";

/** §1155 — the maps of «Orașe și țări»: which outline a visit falls on, how strong its colour is, and the outlines themselves. */
describe("§1155 how strong a place's colour is", () => {
  const spans = (most: number) => heatSteps(most).map(({ from, to }) => (from === to ? `${to}` : `${from}-${to}`));

  it("steps up several times at a time, so a town with one visit is seen beside one with hundreds", () => {
    expect(spans(21)).toEqual(["1", "2-3", "4-6", "7-11", "12-21"]);
    expect(spans(400)).toEqual(["1-3", "4-10", "11-36", "37-120", "121-400"]);
    expect(spans(32)).toEqual(["1-2", "3-4", "5-8", "9-16", "17-32"]);
  });

  it("has fewer steps for few visits, the most of them always in the full colour", () => {
    expect([0, 1, 2, 3, 5].map(spans)).toEqual([[], ["1"], ["1", "2"], ["1", "2", "3"], ["1", "2", "3", "4-5"]]);
    for (let most = 1; most <= 3000; most++) {
      const steps = heatSteps(most);
      expect(steps.length, String(most)).toBeLessThanOrEqual(HEAT_SHADES.length);
      expect([steps[0].from, steps.at(-1)!.to, steps.at(-1)!.shade], String(most)).toEqual([1, most, HEAT_SHADES.length - 1]);
      steps.slice(1).forEach((step, at) => {
        expect(step.from, String(most)).toBe(steps[at].to + 1);
        expect(step.shade, String(most)).toBeGreaterThan(steps[at].shade);
      });
    }
  });

  it("BR-REQ-070-02 has a number readable on every shade, by day and after dark", () => {
    for (const { blue, surface, ink, paper } of [COLOR, COLOR_DARK]) {
      HEAT_SHADES.forEach((share, shade) => {
        const words = inkOn(shade) === "text-primary" ? ink : paper;
        expect(contrastRatio(words, mix(surface, blue, share)), `${blue} at ${share}`).toBeGreaterThanOrEqual(4.5);
      });
    }
  });
});

describe("§1155 the outline a visit falls on", () => {
  it("finds a county by the name Azure gives it, and has the capital and the county around it as one place", () => {
    const { drawn, empty } = drawnOn(
      COUNTIES,
      onCounties([
        { county: "Bistrita-Nasaud", visits: 9 },
        { county: "Bucuresti", visits: 4 },
        { county: "Ilfov", visits: 6 },
        { county: "Satu Mare", visits: 0 },
        { county: "Atlantis", visits: 50 },
      ]),
    );
    expect(drawn.map(({ name, visits }) => [name, visits])).toEqual([["București, Ilfov", 10], ["Bistrița-Năsăud", 9]]);
    expect(empty).toHaveLength(COUNTIES.places.length - 2);
  });

  it("finds a country by its English name and says it in the reader's language", () => {
    const { drawn } = drawnOn(COUNTRIES, onCountries("ro", [{ country: "Germany", visits: 2 }, { country: MAPPED_COUNTRY, visits: 30 }, { country: "Hong Kong", visits: 1 }, { country: "Atlantis", visits: 5 }]));
    expect(drawn.map(({ is, name, visits }) => [is, name, visits])).toEqual([[["RO"], "România", 30], [["DE"], "Germania", 2], [["HK"], "R.A.S. Hong Kong, China", 1]]);
  });
});

describe("§1155 the outlines", () => {
  const maps: [string, Outlines & { source: string }, number][] = [["counties", COUNTIES, 20], ["countries", COUNTRIES, 60]];

  it("are Natural Earth's, which anybody may use, and light enough to be in the page", () => {
    for (const [name, { source }, kilobytes] of maps) {
      expect(source, name).toMatch(/^Natural Earth, public domain/);
      expect(readFileSync(path.resolve(__dirname, `../../../src/modules/site-visits/maps/${name}.json`)).length, name).toBeLessThan(kilobytes * 1024);
    }
  });

  it("lie on their sheet, each drawn or a dot, and no place is in two of them", () => {
    for (const [name, { width, height, places }] of maps) {
      const keys = places.flatMap(({ is }) => is);
      expect(new Set(keys).size, name).toBe(keys.length);
      for (const { is, at, d } of places) {
        expect(Boolean(d ?? at), `${name} ${is}`).toBe(true);
        for (const [x, y] of [...(at ? [at] : []), ...(d ? svgPathPoints(d) : [])]) {
          expect(x >= 0 && x <= width && y >= 0 && y <= height, `${name} ${is} ${x},${y}`).toBe(true);
        }
      }
    }
  });

  it("have every county, the number of each inside it, and the countries by the platform's own codes", () => {
    expect(COUNTIES.places.flatMap(({ is }) => is)).toHaveLength(42);
    expect(COUNTIES.places.every(({ at, d }) => at && d)).toBe(true);
    const codes = COUNTRIES.places.flatMap(({ is }) => is);
    expect(codes.filter((code) => !COUNTRY_CODES.includes(code))).toEqual([]);
    for (const code of ["RO", "MD", "UA", "FR", "NO", "SG", "HK"]) expect(codes).toContain(code);
  });
});
