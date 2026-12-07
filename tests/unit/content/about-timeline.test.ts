import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CLUB_ORIGINS } from "@/modules/legal-documents/templates/club-facts";
import { eventsDoc, originsDoc, pressDoc } from "@/modules/content/about/origins";
import { timelineOf, todayIndex, yearsAgoWords, type TimelineYear } from "@/modules/content/about/timeline";
import AboutTimeline from "@/modules/content/about/ui/AboutTimeline";
import { EMPTY_DOC, parseRichText, readRichText, type RichTextDoc } from "@/modules/content/rich-text/domain/schema";

/**
 * §1081 — «Cronologie» drawn as a timeline: a text whose every heading is a year reads as one — its years, its steps, each step's
 * bold day off its words, the landmark (§1069) — whatever the club writes in the editor, and any other text is no timeline; the
 * page draws it as a line with «Azi» and today's date at its end, each year with how long ago it was.
 *
 * The association's name, CIF and site are made up, as the about page's own tests make them up; the steps are the club's file's.
 */
vi.mock("@/shared/config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/config/env")>();
  return { ...actual, env: { ...actual.env, CLUB_LEGAL_NAME: "Asociația Exemplu", CLUB_REGISTRATION_NUMBER: "CIF 00000000", PRODUCTION_SITE_URL: "https://www.exemplu.test" } };
});

const FACTS = { legalName: "Asociația Exemplu", cif: "00000000", domain: "exemplu.test" };

type Mark = { type: "bold" } | { type: "link"; attrs: { href: string } };
const text = (words: string, ...marks: Mark[]) => (marks.length > 0 ? { type: "text" as const, text: words, marks } : { type: "text" as const, text: words });
const bold: Mark = { type: "bold" };
const link = (href: string): Mark => ({ type: "link", attrs: { href } });
const year = (words: string) => ({ type: "heading" as const, attrs: { level: 3 as const }, content: [text(words)] });
const paragraph = (...content: ReturnType<typeof text>[]) => ({ type: "paragraph" as const, content });
const list = (...items: ReturnType<typeof paragraph>[][]) => ({ type: "bulletList" as const, content: items.map((content) => ({ type: "listItem" as const, content })) });
/** What the editor posts, read by its allowlist as the save reads it. */
const doc = (...content: unknown[]): RichTextDoc => parseRichText({ type: "doc", content });

/** A step's words as plain text. */
const wordsOf = (body: RichTextDoc) =>
  (body.content ?? []).map((block) => (block.type === "paragraph" ? (block.content ?? []).map((node) => node.text).join("") : `[${block.type}]`)).join(" / ");

describe("§1081 «Cronologie» read as a timeline", () => {
  it("reads the club's file as the page seeds it: every year, every step with its day, the landmark alone marked", () => {
    for (const locale of ["ro", "en"] as const) {
      const timeline = timelineOf(originsDoc(locale, CLUB_ORIGINS, FACTS));
      expect(timeline).not.toBeNull();
      const years = [...new Set(CLUB_ORIGINS.map((step) => Number(step.on.slice(0, 4))))].sort();
      expect(timeline!.intro).toBeNull();
      expect(timeline!.years.map((one) => one.year)).toEqual(years);
      const steps = timeline!.years.flatMap((one) => one.steps);
      expect(steps).toHaveLength(CLUB_ORIGINS.length);
      for (const step of steps) {
        expect(step.day, wordsOf(step.body)).toMatch(/^\d{1,2} \p{L}+$/u);
        // The words start at their first letter: no colon, no space left from the day.
        expect(wordsOf(step.body)).toMatch(/^[\p{L}\p{N}„“"]/u);
        // Every body the renderer reads as it was built: no empty text, nothing its allowlist refuses.
        expect(readRichText(step.body)).toEqual(step.body);
      }
      expect(steps.filter((step) => step.landmark)).toHaveLength(CLUB_ORIGINS.filter((step) => step.landmark).length);
      expect(steps.filter((step) => step.landmark).map((step) => wordsOf(step.body)).join()).toContain("Asociația Exemplu");
    }
  });

  it("is no timeline with a heading that is not a year, with no heading at all, or with nothing written", () => {
    expect(timelineOf(eventsDoc("ro"))).toBeNull();
    expect(timelineOf(pressDoc("ro"))).toBeNull();
    expect(timelineOf(EMPTY_DOC)).toBeNull();
    expect(timelineOf(doc(year("2023"), list([paragraph(text("1 martie", bold), text(": Prima"))]), year("Planuri"), paragraph(text("Mai multe"))))).toBeNull();
    expect(timelineOf(doc(paragraph(text("2023"))))).toBeNull();
  });

  it("reads what the club writes in the editor: a day bold with its colon or before a dash, words with no day, a picture, an opening", () => {
    const picture = { type: "image", attrs: { src: "/api/media/aaaaaaaa-1111-2222-3333-444444444444/web.webp", alt: "Grupul", width: 1200, height: 800, caption: "" } };
    const timeline = timelineOf(
      doc(
        paragraph(text("Câteva date din povestea noastră.")),
        year("2023"),
        list(
          [paragraph(text("1 martie:", bold), text(" Pagina se deschide"))],
          [paragraph(text("22 mai", bold), text(" – Prima alergare, "), text("pe Tâmpa", link("https://example.org/tampa")))],
          [paragraph(text("Un pas fără zi"))],
          [paragraph(text("Doar cuvinte îngroșate", bold))],
          [paragraph(text("Important", bold), text(" fără niciun semn după"))],
          [paragraph(text("9 octombrie", bold), text(": Primul rând")), paragraph(text("Al doilea rând"))],
        ),
        paragraph(),
        year("2024"),
        picture,
        paragraph(text("14 februarie", bold), text(": Un paragraf sub an")),
        year("2025"),
      ),
    );
    expect(timeline).not.toBeNull();
    expect(wordsOf(timeline!.intro!)).toBe("Câteva date din povestea noastră.");
    const [first, second, third] = timeline!.years;
    expect(first!.steps.map((step) => [step.day, wordsOf(step.body), step.landmark])).toEqual([
      ["1 martie", "Pagina se deschide", false],
      ["22 mai", "Prima alergare, pe Tâmpa", false],
      [null, "Un pas fără zi", false],
      // A bold line alone, or a bold start with nothing parting it from the words, is words, never a day.
      [null, "Doar cuvinte îngroșate", true],
      [null, "Important fără niciun semn după", false],
      ["9 octombrie", "Primul rând / Al doilea rând", false],
    ]);
    // The link stays on its words.
    expect(JSON.stringify(first!.steps[1]!.body)).toContain('"href":"https://example.org/tampa"');
    // The empty paragraph is no step; a picture is one, with no day; a paragraph under a year is one.
    expect(second!.steps.map((step) => [step.day, wordsOf(step.body)])).toEqual([
      [null, "[image]"],
      ["14 februarie", "Un paragraf sub an"],
    ]);
    // A year with nothing under it yet is still a point on the line.
    expect(third).toEqual({ year: 2025, steps: [] });
    for (const step of timeline!.years.flatMap((one) => one.steps)) expect(readRichText(step.body)).toEqual(step.body);
  });

  it("puts «Azi» after the years gone by and before a year to come, at the top of a line that runs back", () => {
    const years = (...list: number[]): TimelineYear[] => list.map((one) => ({ year: one, steps: [] }));
    expect(todayIndex(years(2023, 2024, 2025, 2026), 2026)).toBe(4);
    expect(todayIndex(years(2023, 2024, 2027), 2026)).toBe(2);
    expect(todayIndex(years(2026, 2025, 2024), 2026)).toBe(0);
    expect(todayIndex(years(2027, 2026, 2025), 2026)).toBe(1);
    expect(todayIndex(years(2023), 2026)).toBe(1);
    expect(todayIndex([], 2026)).toBe(0);
  });

  it("says how long ago a year was in each language's own words", () => {
    expect([2023, 2024, 2025, 2026, 2027, 2006].map((one) => yearsAgoWords("ro", one, 2026))).toEqual([
      "acum 3 ani",
      "acum 2 ani",
      "anul trecut",
      "anul acesta",
      "anul viitor",
      "acum 20 de ani",
    ]);
    expect([2023, 2025, 2026].map((one) => yearsAgoWords("en", one, 2026))).toEqual(["3 years ago", "last year", "this year"]);
  });
});

/** Rendered as the server sends it, Emotion's `<style>` elements out. */
const render = (body: RichTextDoc, locale: "ro" | "en", now: Date) =>
  renderToStaticMarkup(createElement(AboutTimeline, { timeline: timelineOf(body)!, locale, now, todayWord: locale === "ro" ? "Azi" : "Today" })).replace(
    /<style[^>]*>[\s\S]*?<\/style>/g,
    "",
  );

describe("§1081 «Cronologie» drawn as a line", () => {
  const BODY = doc(
    year("2024"),
    list([paragraph(text("14 februarie", bold), text(": Prima postare"))]),
    year("2025"),
    list([paragraph(text("23 iulie: Se înființează asociația", bold))]),
    year("2027"),
    list([paragraph(text("3 ianuarie", bold), text(": Concursul"))]),
  );
  // 00:30 on 8 December in Brașov, still the 7th in UTC: the club's day, not the server's.
  const NOW = new Date("2026-12-07T22:30:00Z");

  it("draws each year, how long ago it was, each step with its day, the landmark marked, and «Azi» between the past and what is to come", () => {
    const html = render(BODY, "ro", NOW);
    expect(html.match(/data-testid="timeline-year"/g)).toHaveLength(3);
    expect(html.match(/data-testid="timeline-step"/g)).toHaveLength(3);
    expect(html.match(/data-landmark="true"/g)).toHaveLength(1);
    expect([...html.matchAll(/<h3[^>]*>(\d{4})<\/h3>/g)].map((match) => match[1])).toEqual(["2024", "2025", "2027"]);
    expect([...html.matchAll(/data-testid="timeline-ago"[^>]*>([^<]*)</g)].map((match) => match[1])).toEqual(["acum 2 ani", "anul trecut", "anul viitor"]);
    expect(html).toMatch(/data-testid="timeline-today"[^>]*>.*Azi.* · .*<time dateTime="2026-12-08">Marți, 8 dec\. 2026<\/time>/);
    // «Azi» after 2025's steps and before 2027.
    expect(html.indexOf("timeline-today")).toBeGreaterThan(html.indexOf("Se înființează asociația"));
    expect(html.indexOf("timeline-today")).toBeLessThan(html.indexOf(">2027<"));
    // The day over its words, the words without it.
    expect(html).toMatch(/>14 februarie<\/p>.*Prima postare/);
    expect(html).not.toContain(": Prima postare");
  });

  it("speaks English on the English page", () => {
    const html = render(BODY, "en", NOW);
    expect([...html.matchAll(/data-testid="timeline-ago"[^>]*>([^<]*)</g)].map((match) => match[1])).toEqual(["2 years ago", "last year", "next year"]);
    expect(html).toContain('<time dateTime="2026-12-08">Tuesday, 8 Dec 2026</time>');
  });
});
