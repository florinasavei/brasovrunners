import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EMPTY_DOC, parseRichText, type RichTextDoc } from "@/modules/content/rich-text/domain/schema";
import SiteNotice from "@/shared/ui/SiteNotice";
import { earlyFoldScript, noticeMark } from "@/shared/ui/site-notice-memory";

/**
 * §1057, §1059 — «Anunț fixat» as the «Alergări» page draws it: an aside named by its title, the title in
 * sight with a pin and the text in a native fold (open on arrival only when the club ticked it), the text
 * drawn by the site's own rich-text renderer — links that open beside the page, whatever was typed as
 * text, never markup — and a notice with no text its title alone. A text a visitor folded stays folded in that browser
 * (§1080): the script right after the fold, with the notice's mark.
 */
const text = (words: string, marks?: unknown[]) => (marks ? { type: "text", text: words, marks } : { type: "text", text: words });
const link = (href: string) => ({ type: "link", attrs: { href } });

/** What the editor posts, read by its allowlist as the save reads it. */
const BODY: RichTextDoc = parseRichText({
  type: "doc",
  content: [
    { type: "paragraph", content: [text("Un paragraf cu "), text("<b>etichete</b>"), text(" scrise și un cuvânt "), text("îngroșat", [{ type: "bold" }]), text(".")] },
    { type: "heading", attrs: { level: 2 }, content: [text("Canalele oficiale")] },
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [{ type: "paragraph", content: [text("Pagina: "), text("https://example.org/club/", [link("https://example.org/club/")])] }] },
        { type: "listItem", content: [{ type: "paragraph", content: [text("Site-ul", [link("https://www.example.org")])] }] },
      ],
    },
  ],
});

/** Rendered as the server sends it, Emotion's `<style>` elements out. */
const render = (title: string, body: RichTextDoc, open = false) =>
  renderToStaticMarkup(createElement(SiteNotice, { title, body, open })).replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");

describe("the pinned notice on a public page", () => {
  it("is an aside named by its title, the text folded under it", () => {
    const html = render("COMUNICARE OFICIALĂ", BODY);
    expect(html).toMatch(/<aside[^>]*aria-labelledby="site-notice-title"/);
    expect(html).toContain('data-testid="site-notice"');
    // A block <span> inside <summary>, which holds phrasing content only.
    expect(html).toMatch(/<summary[^>]*><span[^>]*id="site-notice-title"[^>]*>.*?COMUNICARE OFICIALĂ<\/span><\/summary>/);
    expect(html).toMatch(/<details(?![^>]*\bopen\b)[^>]*data-testid="site-notice-fold"/);
    // MUI puts its <style> tags between the items, so the list is read by its items.
    expect(html).toContain("<ul");
    expect(html.match(/<li\b/g)).toHaveLength(2);
  });

  it("is open on arrival when the club ticked «deschis»", () => {
    expect(render("COMUNICARE OFICIALĂ", BODY, true)).toMatch(/<details[^>]*\bopen=""/);
  });

  it("is folded before the first paint where this browser folded this very notice (§1080): the script right after the fold", () => {
    const html = render("COMUNICARE OFICIALĂ", BODY, true);
    const script = html.match(/<script[^>]*data-site-notice-script[^>]*>([\s\S]*?)<\/script>/)?.[1];
    expect(script).toBe(earlyFoldScript("site-notice-title", noticeMark("COMUNICARE OFICIALĂ", BODY)));
    expect(html.indexOf("<script")).toBeGreaterThan(html.indexOf("</details>"));
    // A title alone has nothing to fold: no script.
    expect(render("Doar titlul", EMPTY_DOC, true)).not.toContain("<script");
  });

  it("draws the text through the site's renderer: a heading, bold words, links opening beside the page, and typed tags as text", () => {
    const html = render("COMUNICARE OFICIALĂ", BODY);
    expect(html).toMatch(/<h2[^>]*>Canalele oficiale<\/h2>/);
    expect(html).toContain("<strong>îngroșat</strong>");
    const page = html.match(/<a\b[^>]*href="https:\/\/example\.org\/club\/"[^>]*>/)?.[0] ?? "";
    expect(page).toContain('target="_blank"');
    expect(page).toContain('rel="noopener noreferrer"');
    expect(html).toMatch(/<a\b[^>]*href="https:\/\/www\.example\.org"[^>]*>Site-ul<\/a>/);
    expect(html).toContain("&lt;b&gt;etichete&lt;/b&gt;");
    expect(html).not.toContain("<b>");
  });

  it("keeps the fold's toggle free of links: an address in the title is words there", () => {
    const html = render("Vezi https://example.org/anunt", BODY);
    const summary = html.slice(html.indexOf("<summary"), html.indexOf("</summary>"));
    expect(summary).toContain("Vezi https://example.org/anunt");
    expect(summary).not.toContain("<a ");
  });

  it("is its title alone when the notice has no text — nothing written, or the editor's empty paragraph", () => {
    for (const body of [EMPTY_DOC, parseRichText({ type: "doc", content: [{ type: "paragraph" }] })]) {
      const html = render("Doar titlul, www.example.org", body);
      expect(html).not.toContain("<details");
      expect(html).toMatch(/<p[^>]*id="site-notice-title"[^>]*>.*?Doar titlul, www\.example\.org<\/p>/);
      expect(html).not.toContain("<a ");
    }
  });
});
