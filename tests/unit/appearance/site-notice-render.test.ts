import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SiteNotice from "@/shared/ui/SiteNotice";

/**
 * §1057 — «Anunț fixat» as the «Alergări» page draws it: an aside named by its title, the title in sight
 * with the rest in a native fold (open on arrival only when the club ticked it), the addresses as links
 * that open beside the page, and whatever was typed as text — never markup.
 */
const TEXT = "COMUNICARE OFICIALĂ\n\nUn paragraf cu <b>etichete</b>.\n\nCanalele:\n* Pagina: https://example.org/club/\n* Site-ul: www.example.org";

/** Rendered as the server sends it, Emotion's `<style>` elements out. */
const render = (text: string, open = false) =>
  renderToStaticMarkup(createElement(SiteNotice, { text, open })).replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");

describe("the pinned notice on a public page", () => {
  it("is an aside named by its title, the rest folded under it", () => {
    const html = render(TEXT);
    expect(html).toMatch(/<aside[^>]*aria-labelledby="site-notice-title"/);
    // A block <span> inside <summary>, which holds phrasing content only.
    expect(html).toMatch(/<summary[^>]*><span[^>]*id="site-notice-title"[^>]*>.*?COMUNICARE OFICIALĂ<\/span><\/summary>/);
    expect(html).toMatch(/<details(?![^>]*\bopen\b)[^>]*data-testid="site-notice-fold"/);
    expect(html).toContain("<summary");
    // MUI puts its <style> tags between the items, so the list is read by its items.
    expect(html).toContain("<ul");
    expect(html.match(/<li\b/g)).toHaveLength(2);
  });

  it("is open on arrival when the club ticked «deschis»", () => {
    expect(render(TEXT, true)).toMatch(/<details[^>]*\bopen=""/);
  });

  it("draws the addresses as links opening beside the page, and the typed tags as text", () => {
    const html = render(TEXT);
    expect(html).toMatch(/<a[^>]*href="https:\/\/example\.org\/club\/"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>https:\/\/example\.org\/club\/<\/a>/);
    expect(html).toMatch(/<a[^>]*href="https:\/\/www\.example\.org"[^>]*>www\.example\.org<\/a>/);
    expect(html).toContain("&lt;b&gt;etichete&lt;/b&gt;");
    expect(html).not.toContain("<b>");
  });

  it("keeps the fold's toggle free of links: an address in the title is words there", () => {
    const html = render("Vezi https://example.org/anunt\n\nCorpul anunțului.");
    const summary = html.slice(html.indexOf("<summary"), html.indexOf("</summary>"));
    expect(summary).toContain("Vezi https://example.org/anunt");
    expect(summary).not.toContain("<a ");
  });

  it("is its title alone when the notice is one line", () => {
    const html = render("Doar un rând");
    expect(html).not.toContain("<details");
    expect(html).toContain("Doar un rând");
  });
});
