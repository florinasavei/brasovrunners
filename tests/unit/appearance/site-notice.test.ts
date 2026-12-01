import { describe, expect, it } from "vitest";
import {
  DEFAULT_SITE_NOTICE_SETTING,
  fromPlainNotice,
  noticeBlocks,
  noticeIn,
  noticeParts,
  noticeSpans,
  normalizeNoticeText,
  normalizeNoticeTitle,
  parseSiteNotice,
  SITE_NOTICE_FIELDS,
} from "@/modules/appearance/domain/site-notice";
import { EMPTY_DOC, parseRichText, type RichTextDoc } from "@/modules/content/rich-text/domain/schema";
import { isRichTextField, isTranslatableEnglishField, romanianTwinCandidates } from "@/modules/translate/domain/fields";

/**
 * §1057, §1059 — «Anunț fixat»: a title of one plain line and a document of the site's rich-text editor
 * in each language, held to the editor's allowlist, off for anything the code cannot read. The first
 * shape — one plain text whose first line was the title, drawn by four rules (an empty line a paragraph,
 * «* » an item, an http(s) or www. address a link) — is read into the new one, so the notice production
 * saved before the editor keeps showing.
 */

const words = (content: readonly { text: string }[] | undefined) => (content ?? []).map((node) => node.text).join("");
const paragraph = (text: string) => ({ type: "paragraph" as const, content: [{ type: "text" as const, text }] });
const doc = (...texts: string[]): RichTextDoc => ({ type: "doc", content: texts.map(paragraph) });
const linked = (href: string): RichTextDoc => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "aici", marks: [{ type: "link", attrs: { href } }] }] }],
});

/** Every link of a document, with its words, in order. */
function linksOf(node: unknown): { text: string; href: string }[] {
  if (!node || typeof node !== "object") return [];
  const { text, marks, content } = node as { text?: string; marks?: { type: string; attrs?: { href?: string } }[]; content?: unknown[] };
  const own = (marks ?? []).filter((mark) => mark.type === "link").map((mark) => ({ text: text ?? "", href: mark.attrs?.href ?? "" }));
  return [...own, ...(content ?? []).flatMap(linksOf)];
}

/**
 * The statement production holds in the first shape (2026-12-01), line for line — the two people's
 * names and the club's own addresses swapped for stand-ins: the repository is public, and `docs:check`
 * refuses the club's hostname outside `SETUP.md`.
 */
const PRODUCTION_RO = [
  "COMUNICARE OFICIALĂ — BRAȘOV RUNNERS",
  "",
  "O clarificare importantă pentru comunitatea noastră",
  "",
  "În contextul unor schimbări recente în structura și colaborările din jurul proiectului Brașov Runners, considerăm necesar să facem câteva precizări pentru a evita orice confuzie privind identitatea, activitatea și reprezentarea comunității noastre.",
  "",
  "Brașov Runners este un proiect fondat și dezvoltat de Ana Exemplu și Mihai Exemplu, alături de o comunitate de oameni uniți de pasiunea pentru alergare.",
  "",
  "În urma unor schimbări intervenite în cadrul proiectului, dorim să precizăm că reprezentarea și comunicarea oficială a Brașov Runners sunt asigurate în continuare de echipa care coordonează și dezvoltă comunitatea, sub îndrumarea membrilor fondatori.",
  "",
  "Orice implicare sau colaborare anterioară în cadrul proiectului nu trebuie confundată cu reprezentarea actuală a Brașov Runners.",
  "",
  "De asemenea, inițiativele individuale, proiectele independente sau platformele care utilizează denumiri ori elemente asociate comunității nu trebuie confundate cu activitatea oficială Brașov Runners.",
  "",
  "Canalele oficiale de comunicare Brașov Runners sunt:",
  "",
  "* Pagina oficială de Instagram Brașov Runners: https://www.instagram.com/clubul-exemplu/",
  "* Pagina oficială de Facebook Brașov Runners: https://www.facebook.com/profile.php?id=10000000000001",
  "* Clubul oficial de pe Strava, creat de Ana Exemplu: https://www.strava.com/clubs/clubulexemplu",
  "* Grupul oficial de WhatsApp al comunității, „Alergarile de grup Brasov Runners”, creat de Ana Exemplu pe 15 noiembrie 2022",
  "* Site-ul oficial: www.example.org",
  "",
  "Toate informațiile privind antrenamentele, evenimentele, colaborările și proiectele noastre vor fi comunicate prin aceste canale.",
  "",
  "Ne continuăm activitatea cu aceeași pasiune pentru alergare, respect pentru comunitatea construită împreună și responsabilitatea de a proteja identitatea și continuitatea Brașov Runners.",
  "",
  "Vă mulțumim pentru încredere și pentru că sunteți parte din această comunitate!",
  "",
  "Ana Exemplu & Mihai Exemplu",
  "Fondatori Brașov Runners",
].join("\n");

describe("the pinned notice's setting", () => {
  const valid = { on: true, open: false, title: { ro: "Titlu", en: "Title" }, body: { ro: doc("Text."), en: doc("Text.") } };

  it("is off with nothing stored or with a value this code cannot read", () => {
    expect(parseSiteNotice(undefined)).toEqual(DEFAULT_SITE_NOTICE_SETTING);
    expect(parseSiteNotice(valid)).toEqual(valid);
    // The first shape, unreadable.
    expect(parseSiteNotice({ on: "yes", open: false, text: { ro: "a", en: "b" } })).toEqual(DEFAULT_SITE_NOTICE_SETTING);
    expect(parseSiteNotice({ on: true, open: false, text: { ro: "a", en: "b" }, html: "<b>" })).toEqual(DEFAULT_SITE_NOTICE_SETTING);
    // The new shape with a key it does not know, a title of two lines or past its length, a node or a link the editor's allowlist refuses.
    expect(parseSiteNotice({ ...valid, html: "<b>" })).toEqual(DEFAULT_SITE_NOTICE_SETTING);
    expect(parseSiteNotice({ ...valid, title: { ro: "Titlu\npe două rânduri", en: "Title" } })).toEqual(DEFAULT_SITE_NOTICE_SETTING);
    expect(parseSiteNotice({ ...valid, title: { ro: "x".repeat(201), en: "Title" } })).toEqual(DEFAULT_SITE_NOTICE_SETTING);
    expect(parseSiteNotice({ ...valid, body: { ro: { type: "doc", content: [{ type: "script", text: "alert(1)" }] }, en: doc("Text.") } })).toEqual(
      DEFAULT_SITE_NOTICE_SETTING,
    );
    expect(parseSiteNotice({ ...valid, body: { ro: linked("javascript:alert(1)"), en: doc("Text.") } })).toEqual(DEFAULT_SITE_NOTICE_SETTING);
    // Both shapes at once is neither.
    expect(parseSiteNotice({ ...valid, text: { ro: "a", en: "b" } })).toEqual(DEFAULT_SITE_NOTICE_SETTING);
  });

  it("shows a page its own language only, and nothing while off or where that language has no title", () => {
    const setting = { on: true, open: false, title: { ro: "Anunț", en: "" }, body: { ro: doc("Text."), en: EMPTY_DOC } };
    expect(noticeIn(setting, "ro")).toEqual({ title: "Anunț", body: doc("Text.") });
    expect(noticeIn(setting, "en")).toBeNull();
    expect(noticeIn({ ...setting, on: false }, "ro")).toBeNull();
    // A title alone is a notice.
    expect(noticeIn({ ...setting, body: { ro: EMPTY_DOC, en: EMPTY_DOC } }, "ro")).toEqual({ title: "Anunț", body: EMPTY_DOC });
  });

  it("keeps a title on one line, its spaces single and none around it", () => {
    expect(normalizeNoticeTitle("  COMUNICARE \r\n  OFICIALĂ\t ")).toBe("COMUNICARE OFICIALĂ");
  });

  it("names its boxes as «Tradu cardul» translates them: a plain title and a rich text, each beside its Romanian twin", () => {
    expect(isTranslatableEnglishField(SITE_NOTICE_FIELDS.title.en)).toBe(true);
    expect(isRichTextField(SITE_NOTICE_FIELDS.title.en)).toBe(false);
    expect(romanianTwinCandidates(SITE_NOTICE_FIELDS.title.en)).toContain(SITE_NOTICE_FIELDS.title.ro);
    expect(isTranslatableEnglishField(SITE_NOTICE_FIELDS.body.en)).toBe(true);
    expect(isRichTextField(SITE_NOTICE_FIELDS.body.en)).toBe(true);
    expect(romanianTwinCandidates(SITE_NOTICE_FIELDS.body.en)).toEqual([SITE_NOTICE_FIELDS.body.ro]);
  });
});

describe("the first shape, read into the new one", () => {
  it("takes the first line as the title and the rest as the editor's document: a paragraph per line, a list a bullet list, an address a link", () => {
    expect(
      parseSiteNotice({ on: true, open: true, text: { ro: "TITLU  OFICIAL\n\nPrimul rând\nal doilea.\n\nCanalele:\n* Site: www.example.org.\n* Grupul", en: "TITLE\n\nText." } }),
    ).toEqual({
      on: true,
      open: true,
      title: { ro: "TITLU OFICIAL", en: "TITLE" },
      body: {
        ro: {
          type: "doc",
          content: [
            paragraph("Primul rând"),
            paragraph("al doilea."),
            paragraph("Canalele:"),
            {
              type: "bulletList",
              content: [
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        { type: "text", text: "Site: " },
                        { type: "text", text: "www.example.org", marks: [{ type: "link", attrs: { href: "https://www.example.org" } }] },
                        { type: "text", text: "." },
                      ],
                    },
                  ],
                },
                { type: "listItem", content: [paragraph("Grupul")] },
              ],
            },
          ],
        },
        en: doc("Text."),
      },
    });
  });

  it("is its title alone when it was one line, and nothing when it was empty", () => {
    expect(fromPlainNotice("Doar un rând")).toEqual({ title: "Doar un rând", body: EMPTY_DOC });
    expect(fromPlainNotice("   ")).toEqual({ title: "", body: EMPTY_DOC });
  });

  it("never drops a notice that read: a first line past a title's length is cut beside the pin and kept whole under it", () => {
    // 285 characters: the first shape had no title length.
    const first = `${"Cuvânt ".repeat(40)}final`;
    const setting = parseSiteNotice({ on: true, open: false, text: { ro: `${first}\n\nUn paragraf.`, en: "TITLE\n\nA paragraph." } });
    const ro = noticeIn(setting, "ro");
    expect(ro?.title).toBe(`${Array(28).fill("Cuvânt").join(" ")}…`);
    expect(ro?.title.length).toBeLessThanOrEqual(200);
    expect(ro?.body).toEqual(doc(first, "Un paragraf."));
    expect(noticeIn(setting, "en")).toEqual({ title: "TITLE", body: doc("A paragraph.") });
    expect(parseSiteNotice(setting)).toEqual(setting);
  });

  it("keeps an address longer than a link may be as words, and the notice on", () => {
    const address = `https://example.org/${"a".repeat(2100)}`;
    const setting = parseSiteNotice({ on: true, open: false, text: { ro: `Titlu\n\nVezi ${address}`, en: "Title\n\nA paragraph." } });
    expect(noticeIn(setting, "ro")).toEqual({
      title: "Titlu",
      body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Vezi " }, { type: "text", text: address }] }] },
    });
    expect(linksOf(setting.body.ro)).toEqual([]);
  });

  it("keeps the statement production saved: its title, every paragraph, the five items and every link, as a document the allowlist takes", () => {
    const { title, body } = fromPlainNotice(PRODUCTION_RO);
    expect(title).toBe("COMUNICARE OFICIALĂ — BRAȘOV RUNNERS");
    const lines = PRODUCTION_RO.split("\n").slice(1).filter((line) => line !== "");
    const blocks = body.content ?? [];
    // The list where it was typed: after the seven paragraphs that end with «Canalele…», before the closing five — the
    // signature's two lines are two of them, since the editor has no line break inside a paragraph.
    expect(blocks.map((block) => block.type)).toEqual([...Array(7).fill("paragraph"), "bulletList", ...Array(5).fill("paragraph")]);
    const paragraphs = blocks.flatMap((block) => (block.type === "paragraph" ? [words(block.content)] : []));
    expect(paragraphs).toEqual(lines.filter((line) => !line.startsWith("* ")));
    const items = blocks.flatMap((block) => (block.type === "bulletList" ? block.content.map((item) => words(item.content[0]?.content)) : []));
    expect(items).toEqual(lines.filter((line) => line.startsWith("* ")).map((line) => line.slice(2)));
    expect(items).toHaveLength(5);
    expect(linksOf(body)).toEqual([
      { text: "https://www.instagram.com/clubul-exemplu/", href: "https://www.instagram.com/clubul-exemplu/" },
      { text: "https://www.facebook.com/profile.php?id=10000000000001", href: "https://www.facebook.com/profile.php?id=10000000000001" },
      { text: "https://www.strava.com/clubs/clubulexemplu", href: "https://www.strava.com/clubs/clubulexemplu" },
      { text: "www.example.org", href: "https://www.example.org" },
    ]);
    expect(parseRichText(body)).toEqual(body);

    // Read from the row as the page reads it — twice, as the public cache does — the same notice, on in its language.
    const setting = parseSiteNotice({ on: true, open: false, text: { ro: PRODUCTION_RO, en: "OFFICIAL STATEMENT\n\nA paragraph." } });
    expect(parseSiteNotice(setting)).toEqual(setting);
    expect(noticeIn(setting, "ro")).toEqual({ title, body });
    expect(noticeIn(setting, "en")).toEqual({ title: "OFFICIAL STATEMENT", body: doc("A paragraph.") });
  });
});

describe("the first shape's plain text", () => {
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
