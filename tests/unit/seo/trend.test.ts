import { describe, expect, it } from "vitest";
import { countChange, niceCeiling, SEO_TREND_DAILY_LIMIT, seoChange, seoTrend } from "@/modules/seo/trend";

/**
 * §1124 — «SEO»'s arrows and its «Evoluția» line: a total better or worse than the period before, and both periods'
 * days as one line, by the week when long.
 */
describe("§1124 the SEO totals' arrows", () => {
  it("points up for more clicks, impressions or click rate, and down for fewer", () => {
    expect(seoChange("clicks", 235, 481)).toEqual({ better: false, amount: (235 - 481) / 481, unit: "share" });
    expect(seoChange("impressions", 1190, 851)?.better).toBe(true);
    expect(seoChange("ctr", 0.276, 0.404)?.better).toBe(false);
  });

  it("reads a smaller position as better, counted in places", () => {
    expect(seoChange("position", 12.2, 4.6)).toEqual({ better: false, amount: -7.6, unit: "places" });
    expect(seoChange("position", 4.6, 12.2)).toEqual({ better: true, amount: 7.6, unit: "places" });
    expect(seoChange("position", 4.62, 4.58)).toEqual({ better: null, amount: 0, unit: "places" });
  });

  it("says nothing without a figure to compare with, and «the same» under half a percent", () => {
    expect(seoChange("clicks", 5, 0)).toBeNull();
    expect(seoChange("position", 3, 0)).toBeNull();
    expect(seoChange("position", 0, 3)).toBeNull();
    expect(seoChange("clicks", 1001, 1000)).toEqual({ better: null, amount: 0, unit: "share" });
  });
});

describe("§1126 a plain count's change", () => {
  it("is a share of the period before, more being better, and nothing with nothing before", () => {
    expect(countChange(15, 10)).toEqual({ better: true, amount: 0.5, unit: "share" });
    expect(countChange(5, 10)).toEqual({ better: false, amount: -0.5, unit: "share" });
    expect(countChange(10, 10)).toEqual({ better: null, amount: 0, unit: "share" });
    expect(countChange(3, 0)).toBeNull();
  });
});

describe("§1124 the SEO trend line", () => {
  const measures = ["clicks", "impressions"] as const;
  const window = { previousFrom: "2026-12-01", from: "2026-12-08", to: "2026-12-14" };

  it("draws every day of both periods, a day Google has no row for as nothing, and marks the period before", () => {
    const { points, weekly } = seoTrend(
      [
        { key: "2026-12-02", clicks: 3, impressions: 40 },
        { key: "2026-12-10", clicks: 7, impressions: 90 },
      ],
      measures,
      window,
      "2025-01-01",
    );
    expect(weekly).toBe(false);
    expect(points).toHaveLength(14);
    expect(points[0]).toEqual({ from: "2026-12-01", to: "2026-12-01", clicks: 0, impressions: 0, before: true });
    expect(points[1]).toMatchObject({ from: "2026-12-02", clicks: 3, before: true });
    expect(points[6].before).toBe(true);
    expect(points[7]).toMatchObject({ from: "2026-12-08", before: false });
    expect(points[9]).toMatchObject({ from: "2026-12-10", clicks: 7, impressions: 90 });
  });

  it("starts no earlier than the oldest day Search Console keeps", () => {
    const { points } = seoTrend([], measures, window, "2026-12-05");
    expect(points[0].from).toBe("2026-12-05");
    expect(points).toHaveLength(10);
  });

  it("sums a long span by the week, the newest week whole and a short oldest one dropped", () => {
    const days = SEO_TREND_DAILY_LIMIT + 10;
    const to = Date.parse("2026-12-14T00:00:00Z");
    const iso = (offset: number) => new Date(to - offset * 86_400_000).toISOString().slice(0, 10);
    const rows = Array.from({ length: days }, (_, offset) => ({ key: iso(offset), clicks: 1, impressions: 2 }));
    const { points, weekly } = seoTrend(rows, measures, { previousFrom: iso(days - 1), from: iso(64), to: iso(0) }, "2020-01-01");
    expect(weekly).toBe(true);
    expect(points).toHaveLength(Math.floor(days / 7));
    expect(points.at(-1)).toEqual({ from: iso(6), to: iso(0), clicks: 7, impressions: 14, before: false });
    expect(points.every((point) => point.clicks === 7)).toBe(true);
    // A week ending before the chosen period's first day is the period before's.
    expect(points.filter((point) => point.before).every((point) => point.to < iso(64))).toBe(true);
  });

  it("rounds a scale's top to 1, 2 or 5 times a power of ten", () => {
    expect([0, 0.4, 3, 7, 13, 48, 481, 1190].map(niceCeiling)).toEqual([1, 1, 5, 10, 20, 50, 500, 2000]);
  });
});
