import { describe, expect, it } from "vitest";
import { buildSeoCsv } from "@/modules/seo/csv";
import { googleToday, parseSeoQuery, reachesFreshDays, type SeoRow, seoCalendarPeriods, seoSearch, seoWindows, sortSeoRows } from "@/modules/seo/query";

const NOW = new Date("2026-12-11T09:00:00Z");

describe("«SEO»: the question is the address", () => {
  it("reads 28 settled days by default, three days back, against the 28 before", () => {
    const query = parseSeoQuery({}, NOW);
    expect(query).toMatchObject({ period: "28d", from: "2026-11-11", to: "2026-12-08", previousFrom: "2026-10-14", previousTo: "2026-11-10", by: "query", sort: "clicks", dir: "desc" });
  });

  it("counts a preset in days or in months, and compares with as many days before", () => {
    expect(seoWindows(NOW, "7d")).toEqual({ from: "2026-12-02", to: "2026-12-08", previousFrom: "2026-11-25", previousTo: "2026-12-01" });
    expect(seoWindows(NOW, "3m")).toMatchObject({ from: "2026-09-09", to: "2026-12-08", previousTo: "2026-09-08" });
    expect(seoWindows(NOW, "16m")).toMatchObject({ from: "2025-08-09", to: "2026-12-08" });
  });

  it("offers last week, last month and this month as the reader's own dates, each one a period the address keeps", () => {
    // Friday 11 December 2026: the week before is Monday 30 November to Sunday 6 December.
    expect(seoCalendarPeriods(NOW).slice(2)).toEqual([
      { name: "lastWeek", from: "2026-11-30", to: "2026-12-06" },
      { name: "lastMonth", from: "2026-11-01", to: "2026-11-30" },
      { name: "thisMonth", from: "2026-12-01", to: "2026-12-08" },
    ]);
    for (const period of seoCalendarPeriods(NOW)) {
      expect(parseSeoQuery({ from: period.from, to: period.to }, NOW), period.name).toMatchObject({ period: "custom", from: period.from, to: period.to });
    }
    // On a Monday the week before ends yesterday; in January last month is December of the year before.
    expect(seoCalendarPeriods(new Date("2027-01-04T06:00:00Z")).slice(2, 4)).toEqual([
      { name: "lastWeek", from: "2026-12-28", to: "2027-01-03" },
      { name: "lastMonth", from: "2026-12-01", to: "2026-12-31" },
    ]);
    // In a month's first days nothing of it has settled yet: no «Luna aceasta».
    expect(seoCalendarPeriods(new Date("2027-01-03T06:00:00Z")).map((period) => period.name)).toEqual(["today", "yesterday", "lastWeek", "lastMonth"]);
    expect(seoCalendarPeriods(new Date("2027-01-04T06:00:00Z")).map((period) => period.name)).toEqual(["today", "yesterday", "lastWeek", "lastMonth", "thisMonth"]);
  });

  it("§1143 offers Google's current day and the one before, each against the day before it", () => {
    // 11:00 in Romania, 01:00 in California: the 11th has begun for Google.
    expect(seoCalendarPeriods(NOW).slice(0, 2)).toEqual([
      { name: "today", from: "2026-12-11", to: "2026-12-11" },
      { name: "yesterday", from: "2026-12-10", to: "2026-12-10" },
    ]);
    expect(parseSeoQuery({ from: "2026-12-11", to: "2026-12-11" }, NOW)).toMatchObject({ period: "custom", from: "2026-12-11", previousFrom: "2026-12-10", previousTo: "2026-12-10" });
    // 09:00 in Romania: Google is still on the 10th, so «Azi» is not a day it has not begun; in summer the same, an hour of the clock apart.
    expect(googleToday(new Date("2026-12-11T07:00:00Z"))).toBe("2026-12-10");
    expect(googleToday(new Date("2026-07-11T06:59:00Z"))).toBe("2026-07-10");
    expect(googleToday(new Date("2026-07-11T07:00:00Z"))).toBe("2026-07-11");
  });

  it("§1143 asks for the figures so far only where the period reaches past the settled days", () => {
    expect(reachesFreshDays(parseSeoQuery({}, NOW), NOW)).toBe(false);
    expect(reachesFreshDays({ to: "2026-12-08" }, NOW)).toBe(false);
    expect(reachesFreshDays({ to: "2026-12-09" }, NOW)).toBe(true);
  });

  it("takes two good dates as the reader's own period, and falls back to 28 days for bad ones", () => {
    expect(parseSeoQuery({ period: "7d", from: "2026-11-01", to: "2026-11-30" }, NOW)).toMatchObject({ period: "custom", from: "2026-11-01", to: "2026-11-30", previousFrom: "2026-10-02", previousTo: "2026-10-31" });
    expect(parseSeoQuery({ from: "2026-11-30", to: "2026-11-01" }, NOW).period).toBe("28d");
    expect(parseSeoQuery({ from: "2026-12-10", to: "2026-12-12" }, NOW).period).toBe("28d");
    expect(parseSeoQuery({ from: "2024-01-01", to: "2024-01-31" }, NOW).period).toBe("28d");
    expect(parseSeoQuery({ from: "2026-02-30", to: "2026-03-01" }, NOW).period).toBe("28d");
    expect(parseSeoQuery({ period: "custom" }, NOW).period).toBe("28d");
  });

  it("drops what it does not know instead of failing", () => {
    const query = parseSeoQuery({ by: "nope", qop: "startsWith", q: "  cros  ", country: "Romania", device: "phone", sort: "drop", dir: "up", inspect: "javascript:alert(1)" }, NOW);
    expect(query).toMatchObject({ by: "query", query: { op: "contains", text: "cros" }, country: "", device: "", sort: "clicks", dir: "desc", inspect: "" });
  });

  it("orders the days in order by default, and a position upwards when its column is pressed", () => {
    expect(parseSeoQuery({ by: "date" }, NOW)).toMatchObject({ sort: "key", dir: "asc" });
    expect(parseSeoQuery({ sort: "position" }, NOW)).toMatchObject({ sort: "position", dir: "asc" });
  });

  it("writes only what differs from the defaults, and a link back reads the same question", () => {
    const query = parseSeoQuery({}, NOW);
    expect(seoSearch(query)).toBe("");
    const drilled = seoSearch(query, { by: "page", query: { op: "equals", text: "crosul toamnei" } });
    expect(drilled).toBe("?by=page&q=crosul+toamnei&qop=equals");
    const back = parseSeoQuery(Object.fromEntries(new URLSearchParams(drilled.slice(1))), NOW);
    expect(back).toMatchObject({ by: "page", query: { op: "equals", text: "crosul toamnei" }, sort: "clicks", dir: "desc" });
    // A new breakdown takes its own default order; a preset forgets the dates.
    const days = parseSeoQuery({ sort: "position", from: "2026-11-01", to: "2026-11-30" }, NOW);
    expect(seoSearch(days, { by: "date" })).toBe("?from=2026-11-01&to=2026-11-30&by=date");
    expect(seoSearch(days, { period: "7d" })).toBe("?period=7d&sort=position&dir=asc");
  });

  it("sorts by any column either way, a row without impressions last by position", () => {
    const row = (key: string, clicks: number, impressions: number, position: number, previousClicks: number): SeoRow => ({ key, clicks, impressions, ctr: 0, position, previousClicks });
    const rows = [row("b", 5, 100, 3, 1), row("a", 9, 50, 8, 20), row("c", 0, 0, 0, 4)];
    expect(sortSeoRows(rows, "clicks", "desc").map((r) => r.key)).toEqual(["a", "b", "c"]);
    expect(sortSeoRows(rows, "position", "asc").map((r) => r.key)).toEqual(["b", "a", "c"]);
    expect(sortSeoRows(rows, "position", "desc").map((r) => r.key)).toEqual(["a", "b", "c"]);
    expect(sortSeoRows(rows, "change", "asc").map((r) => r.key)).toEqual(["a", "c", "b"]);
    expect(sortSeoRows(rows, "key", "desc").map((r) => r.key)).toEqual(["c", "b", "a"]);
  });

  it("downloads the rows as a CSV Excel opens: a BOM, CRLF, a formula opened as text", () => {
    const csv = buildSeoCsv(
      { key: "Căutarea", clicks: "Clicuri", impressions: "Afișări", ctr: "Rata de click (%)", position: "Poziția medie", previousClicks: "Clicuri înainte" },
      [{ key: "=HYPERLINK(1)", clicks: 3, impressions: 120, ctr: 0.025, position: 7.456, previousClicks: 1 }],
      true,
    );
    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("Căutarea,Clicuri,Afișări,Rata de click (%),Poziția medie,Clicuri înainte");
    expect(lines[1]).toMatch(/^'=HYPERLINK\(1\),3,120,2\.50,7\.46,1$/);
  });
});
