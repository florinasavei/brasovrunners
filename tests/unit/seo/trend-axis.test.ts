import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { seoTrend } from "@/modules/seo/trend";
import { type AxisRow, trendAxis } from "@/modules/seo/trend-axis";
import { SeoTrendChart } from "@/modules/seo/ui/SeoTrendChart";

/**
 * §1133 — the dates under «Evoluția» and «Vizitatori»'s lines. The owner, 2026-12-24, on fourteen days with three dates under them: «here
 * on the chart I should see all days». The words' real widths were measured in a browser every ten pixels from 320 to 2670, in both
 * languages and with letters up to half as large again: no two dates touch, and none leaves its card.
 */
const iso = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
/** So many days up to one, the chosen period beginning on `from`; past a hundred and twenty the line is by the week. */
const line = (days: number, from: string, to: string) => seoTrend([], ["clicks"], { previousFrom: iso(to, 1 - days), from, to }, "2020-01-01").points;
const said = (row: AxisRow) => row.labels.map((label) => label.lines.join(" "));

const FORTNIGHT = line(14, "2026-12-15", "2026-12-21");

describe("§1133 the dates under the line", () => {
  it("say every day of two weeks, on a phone as on a wide screen, in both languages", () => {
    const [narrowest, phone, wider, widest] = trendAxis(FORTNIGHT, "ro");
    expect(said(phone)).toEqual(["8 dec.", "9", "10", "11", "12", "13", "14", "15 dec.", "16", "17", "18", "19", "20", "21"]);
    expect(said(wider)).toEqual(Array.from({ length: 14 }, (_, at) => `${at + 8} dec.`));
    expect(said(widest).slice(0, 2)).toEqual(["mar., 8 dec.", "mie., 9 dec."]);
    expect(widest.labels).toHaveLength(14);
    // Only narrower than any phone of today: every other day.
    expect(said(narrowest)).toEqual(["9 dec.", "11", "13", "15 dec.", "17", "19", "21"]);
    expect(trendAxis(FORTNIGHT, "en").map((row) => said(row)[0])).toEqual(["9 Dec", "8 Dec", "8 Dec", "Tue, 8 Dec"]);
  });

  it("write the chosen period's first day bold, always there, and nothing bold where there is no period before", () => {
    for (const points of [FORTNIGHT, line(56, "2026-11-24", "2026-12-21"), line(119, "2026-10-23", "2026-12-21"), line(420, "2026-05-26", "2026-12-21")]) {
      const first = points.findIndex((point) => !point.before);
      for (const row of trendAxis(points, "ro")) expect(row.labels.filter((label) => label.first).map((label) => label.at)).toEqual([first]);
    }
    for (const row of trendAxis(line(7, "2026-12-15", "2026-12-21"), "ro")) expect(row.labels.some((label) => label.first)).toBe(false);
  });

  it("say the month under the first day, under each first of a month and under the chosen period's first day", () => {
    const everyDay = trendAxis(line(56, "2026-11-24", "2026-12-21"), "ro").find((row) => row.labels.length === 56)!;
    expect(everyDay.labels.filter((label) => label.lines.length > 1).map((label) => label.lines.join(" "))).toEqual(["27 oct.", "1 nov.", "24 nov.", "1 dec."]);
  });

  it("say no two months side by side, where they would touch: the month's first day goes before the line's, and the chosen period's before both", () => {
    const months = (days: number, from: string, to: string) =>
      trendAxis(line(days, from, to), "ro")
        .find((row) => row.labels.length === days && row.labels[1].lines[0].length <= 2)!
        .labels.flatMap((label) => (label.lines.length > 1 ? [label.lines.join(" ")] : []));
    expect(months(14, "2026-12-07", "2026-12-13"), "the line begins on 30 November").toEqual(["1 dec.", "7 dec."]);
    expect(months(14, "2026-12-02", "2026-12-08"), "the period begins a day after the month").toEqual(["25 nov.", "2 dec."]);
    expect(months(14, "2026-11-30", "2026-12-06"), "and a day before it").toEqual(["23 nov.", "30 nov.", "2 dec."]);
  });

  it("say one day in so many where a phone has no room for all, counted from the chosen period's first", () => {
    const rows = trendAxis(line(56, "2026-11-24", "2026-12-21"), "ro");
    expect(said(rows.find((row) => row.labels.length === 14)!)).toEqual(["27 oct.", "31", "4 nov.", "8", "12", "16", "20", "24 nov.", "28", "2 dec.", "6", "10", "14", "18"]);
  });

  it("say each week by its first day, and each year once when the line passes from one to the next", () => {
    const weeks = line(420, "2026-05-26", "2026-12-21");
    const rows = trendAxis(weeks, "ro");
    const everyWeek = rows.find((row) => row.labels.length === 60)!;
    expect(everyWeek.labels.map((label) => label.lines[0])).toEqual(weeks.map((week) => String(Number(week.from.slice(8)))));
    for (const row of rows) {
      const years = row.labels.flatMap((label) => label.lines.filter((words) => /^\d{4}$/.test(words)));
      expect(years).toEqual([...new Set(row.labels.map((label) => weeks[label.at].from.slice(0, 4)))]);
    }
    expect(everyWeek.labels.flatMap((label) => (label.lines.length > 2 ? [label.lines.join(" ")] : []))).toEqual(["4 nov. 2025", "6 ian. 2026"]);
    // More than two weeks apart, every date has its month.
    for (const row of rows.filter(({ labels }) => labels.length < 30)) expect(row.labels.every((label) => label.lines.length > 1)).toBe(true);
    expect(trendAxis(FORTNIGHT, "ro").flatMap(said).join(" ")).not.toMatch(/20\d\d/);
  });

  it("have room for their words at the narrowest each row is shown, whatever the line's length, the month and the language", () => {
    /** About what the words take, in their own letter size. */
    const width = (words: string) => [...words].reduce((sum, letter) => sum + (/[., ]/.test(letter) ? 0.3 : /[mw]/i.test(letter) ? 0.91 : /[fijlrt]/.test(letter) ? 0.4 : 0.58), 0);
    for (const locale of ["ro", "en"]) {
      for (const days of [2, 3, 5, 9, 14, 31, 60, 90, 120, 121, 200, 300, 486]) {
        for (const to of ["2026-10-04", "2027-01-20"]) {
          const points = line(days, iso(to, 1 - Math.floor(days / 2)), to);
          const rows = trendAxis(points, locale);
          expect(rows[0].from).toBe(0);
          for (const [index, row] of rows.entries()) {
            if (index === 0) continue;
            expect(row.from).toBeGreaterThan(rows[index - 1].from);
            for (const level of [0, 1, 2]) {
              const written = row.labels.filter((label) => label.lines[level]);
              for (let next = 1; next < written.length; next += 1) {
                const [left, right] = [written[next - 1], written[next]];
                const apart = ((right.at - left.at) * row.from) / (points.length - 1);
                expect(apart, `${days} days, «${left.lines[level]}» and «${right.lines[level]}»`).toBeGreaterThan((width(left.lines[level]) + width(right.lines[level])) / 2);
              }
            }
          }
        }
      }
    }
  });
});

describe("§1133 the chart shows the row there is room for", () => {
  const drawn = renderToStaticMarkup(createElement(SeoTrendChart<"clicks">, { points: FORTNIGHT, measure: "clicks", name: "Clicuri pe zi", tip: (point) => point.from, figure: String, locale: "ro" }));

  it("by its own width, on the server alone, with every date under its point", () => {
    expect(drawn).toContain("container-type:inline-size");
    // One row to begin with, and one more each time the box is wide enough.
    expect(new Set([...drawn.matchAll(/@container \(min-width: ?([\d.]+)em\)/g)].map(([, width]) => width)).size).toBe(3);
    expect(drawn).not.toContain("<script");
    expect(drawn).toMatch(/<span class="first" style="left:53\.85%">mar\., 15 dec\.<\/span>/);
    for (const [words, left] of [["mar., 8 dec.", "0.00"], ["lun., 14 dec.", "46.15"], ["lun., 21 dec.", "100.00"]]) expect(drawn).toContain(`<span style="left:${left}%">${words}</span>`);
  });
});
