import { describe, expect, it } from "vitest";
import {
  DEFAULT_SITE_NOTICE_SETTING,
  noticeBlocks,
  noticeIn,
  noticeParts,
  noticeSpans,
  normalizeNoticeText,
  parseSiteNotice,
} from "@/modules/appearance/domain/site-notice";

/**
 * §1057 — «Anunț fixat»: a plain text drawn by four rules (the first line is the title, an
 * empty line a paragraph, «* » an item, an http(s) or www. address a link), never markup, and off
 * for anything the code cannot read.
 */
describe("the pinned notice's text", () => {
  it("is off with nothing stored or with a value this code cannot read", () => {
    expect(parseSiteNotice(undefined)).toEqual(DEFAULT_SITE_NOTICE_SETTING);
    expect(parseSiteNotice({ on: "yes", open: false, text: { ro: "a", en: "b" } })).toEqual(DEFAULT_SITE_NOTICE_SETTING);
    expect(parseSiteNotice({ on: true, open: false, text: { ro: "a", en: "b" }, html: "<b>" })).toEqual(DEFAULT_SITE_NOTICE_SETTING);
    expect(parseSiteNotice({ on: true, open: true, text: { ro: "a", en: "b" } })).toEqual({ on: true, open: true, text: { ro: "a", en: "b" } });
  });

  it("shows a page its own language only, and nothing while off or where that language is empty", () => {
    const setting = { on: true, open: false, text: { ro: "Anunț\n\nText", en: "" } };
    expect(noticeIn(setting, "ro")).toBe("Anunț\n\nText");
    expect(noticeIn(setting, "en")).toBeNull();
    expect(noticeIn({ ...setting, on: false }, "ro")).toBeNull();
  });

  it("keeps Windows line ends plain and drops the spaces at the ends", () => {
    expect(normalizeNoticeText("  Titlu  \r\n\r\nUn rând   \r\nAl doilea\r\n\r\n")).toBe("Titlu\n\nUn rând\nAl doilea");
  });

  it("takes the first line as the title and the rest as paragraphs and lists, in the order typed", () => {
    const parts = noticeParts("TITLU OFICIAL\n\nPrimul paragraf\ncu un rând rupt.\n\nCanalele:\n\n* Unu\n* Doi\n- Trei\n\nÎncheiere.");
    expect(parts.title).toEqual([{ text: "TITLU OFICIAL" }]);
    expect(parts.body).toEqual([
      { kind: "paragraph", lines: [[{ text: "Primul paragraf" }], [{ text: "cu un rând rupt." }]] },
      { kind: "paragraph", lines: [[{ text: "Canalele:" }]] },
      { kind: "list", items: [[{ text: "Unu" }], [{ text: "Doi" }], [{ text: "Trei" }]] },
      { kind: "paragraph", lines: [[{ text: "Încheiere." }]] },
    ]);
    expect(noticeParts("Un singur rând")).toEqual({ title: [{ text: "Un singur rând" }], body: [] });
    expect(noticeParts("   ")).toEqual({ title: [], body: [] });
  });

  it("splits a paragraph from the list that follows it without an empty line", () => {
    expect(noticeBlocks("Canalele sunt:\n* Unu\n* Doi")).toEqual([
      { kind: "paragraph", lines: [[{ text: "Canalele sunt:" }]] },
      { kind: "list", items: [[{ text: "Unu" }], [{ text: "Doi" }]] },
    ]);
  });

  it("links an https or www. address, leaving the sentence's punctuation outside it", () => {
    expect(noticeSpans("Pagina: https://example.org/club/ și grupul.")).toEqual([
      { text: "Pagina: " },
      { text: "https://example.org/club/", href: "https://example.org/club/" },
      { text: " și grupul." },
    ]);
    expect(noticeSpans("Site-ul: www.example.org.")).toEqual([
      { text: "Site-ul: " },
      { text: "www.example.org", href: "https://www.example.org" },
      { text: "." },
    ]);
    expect(noticeSpans("(vezi https://example.org/a_(b))")).toEqual([
      { text: "(vezi " },
      { text: "https://example.org/a_(b)", href: "https://example.org/a_(b)" },
      { text: ")" },
    ]);
    expect(noticeSpans("vezi https://example.org/a[1] aici")).toEqual([
      { text: "vezi " },
      { text: "https://example.org/a[1]", href: "https://example.org/a[1]" },
      { text: " aici" },
    ]);
    expect(noticeSpans("https://example.org/profile.php?id=123")).toEqual([
      { text: "https://example.org/profile.php?id=123", href: "https://example.org/profile.php?id=123" },
    ]);
  });

  it("never makes a link of anything but an http(s) address, nor markup of anything typed", () => {
    expect(noticeSpans("javascript:alert(1) <b>bold</b> mailto:a@b.c")).toEqual([{ text: "javascript:alert(1) <b>bold</b> mailto:a@b.c" }]);
    expect(noticeSpans("www. nimic")).toEqual([{ text: "www. nimic" }]);
  });
});
