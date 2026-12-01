import { z } from "zod";
import type { Locale } from "@/i18n/routing";
import { EMPTY_DOC, type RichTextBlock, type RichTextDoc, richTextSchema, type RichTextText } from "@/modules/content/rich-text/domain/schema";

/**
 * «Anunț fixat» (§1057): one notice the club pins at the top of the «Alergări» page, in both languages,
 * until it unticks it — a statement the club has to be seen to have made (the owner, 2026-11-27:
 * «trebuie să pună acest mesaj pinned pe site, să fie prima chestie care apare»; 2026-12-01: «Vreau să
 * fie pe pagina de alergări»).
 *
 * Pure: no database, no environment. Stored in one `platform_settings` row (`site-notice.ts`) as
 * `{ on, open, title: { ro, en }, body: { ro, en } }` since §1059 (the owner, 2026-12-01: «asta aș vrea să
 * fie rich text editor»): a title of one plain line, always in sight with the pin, and the rest a
 * document of the site's rich-text editor, held to the editor's own allowlist (`richTextSchema`) and
 * drawn by its own renderer — nothing typed becomes markup the site did not agree to draw. No row, or a
 * value this code cannot read, is off.
 *
 * The first shape, `{ on, open, text: { ro, en } }` (§1057) — a plain text whose first line was the
 * title — is still read, because production saved one before the editor existed: `parseSiteNotice`
 * turns it into the new shape by the rules it was drawn by (`fromPlainNotice`), so the notice in force
 * keeps showing until the club saves it again.
 */

/** The longest title: one line beside the pin, not a paragraph. */
export const SITE_NOTICE_TITLE_MAX = 200;

/** The longest text one language may hold, counted in its words (`richTextToPlainText`): room for a statement, not for a page. */
export const SITE_NOTICE_MAX = 5000;

/**
 * The form's boxes, named as the service refuses them (§1059): a plain title and a rich text, pairs
 * «Tradu cardul» already translates (`translate/domain/fields.ts`: `titleEn`, `bodyEnBody`).
 */
export const SITE_NOTICE_FIELDS = {
  title: { ro: "titleRo", en: "titleEn" },
  body: { ro: "bodyRoBody", en: "bodyEnBody" },
} as const;

export type SiteNoticeSetting = {
  on: boolean;
  open: boolean;
  title: { ro: string; en: string };
  body: { ro: RichTextDoc; en: RichTextDoc };
};

export const DEFAULT_SITE_NOTICE_SETTING: SiteNoticeSetting = {
  on: false,
  open: false,
  title: { ro: "", en: "" },
  body: { ro: EMPTY_DOC, en: EMPTY_DOC },
};

/** A typed title as it is kept: one line, every run of spaces and line breaks one space, none around it. */
export function normalizeNoticeTitle(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

const noticeTitle = z
  .string()
  .max(SITE_NOTICE_TITLE_MAX)
  .refine((title) => title === normalizeNoticeTitle(title), "a title is one trimmed line");

/** The stored shape, strictly (§1059). */
export const siteNoticeSchema = z
  .object({
    on: z.boolean(),
    open: z.boolean(),
    title: z.object({ ro: noticeTitle, en: noticeTitle }).strict(),
    body: z.object({ ro: richTextSchema, en: richTextSchema }).strict(),
  })
  .strict();

/** The first shape (§1057): one plain text per language. Read, never written. */
const plainNoticeSchema = z
  .object({
    on: z.boolean(),
    open: z.boolean(),
    text: z.object({ ro: z.string().max(SITE_NOTICE_MAX), en: z.string().max(SITE_NOTICE_MAX) }).strict(),
  })
  .strict();

/** The stored value as this code reads it: the new shape, the first one turned into it, or off for anything else. */
export function parseSiteNotice(value: unknown): SiteNoticeSetting {
  const parsed = siteNoticeSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const plain = plainNoticeSchema.safeParse(value);
  if (!plain.success) return DEFAULT_SITE_NOTICE_SETTING;
  const ro = fromPlainNotice(plain.data.text.ro);
  const en = fromPlainNotice(plain.data.text.en);
  // Through the new shape's own check, so what this returns reads again as itself: the public cache parses it twice.
  const converted = siteNoticeSchema.safeParse({
    on: plain.data.on,
    open: plain.data.open,
    title: { ro: ro.title, en: en.title },
    body: { ro: ro.body, en: en.body },
  });
  return converted.success ? converted.data : DEFAULT_SITE_NOTICE_SETTING;
}

/** A notice as a page draws it: its title, and the text that opens under it — empty, the title alone. */
export type NoticeShown = { title: string; body: RichTextDoc };

/**
 * What a page in `locale` shows: nothing while the notice is off, and nothing where that language has
 * no title — never the other language's words (§352).
 */
export function noticeIn(setting: SiteNoticeSetting, locale: Locale): NoticeShown | null {
  if (!setting.on) return null;
  const title = setting.title[locale] ?? "";
  return title === "" ? null : { title, body: setting.body[locale] ?? EMPTY_DOC };
}

// --- The first shape's plain text (§1057), read into the new one (§1059) --------------------------

/** A typed text as it was kept: Windows line ends made plain, the spaces at each line's end and around the whole dropped. */
export function normalizeNoticeText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}

/** A run of a line: plain words, or an address that leads to `href`. */
export type NoticeSpan = { text: string; href?: string };

export type NoticeBlock = { kind: "paragraph"; lines: NoticeSpan[][] } | { kind: "list"; items: NoticeSpan[][] };

/** The title, always in sight, and what opens under it. */
export type NoticeParts = { title: NoticeSpan[]; body: NoticeBlock[] };

const BULLET = /^\s*[*•-]\s+/u;
const ADDRESS = /(?:https?:\/\/|www\.)[^\s<>"]+/giu;
/** What ends a sentence after an address rather than belonging to it. */
const TRAILING = ".,;:!?…»”’\"')]";

/** An address without the punctuation that follows it in a sentence; a closing bracket it opened stays. */
function trimAddress(candidate: string): string {
  let address = candidate;
  for (;;) {
    const last = address.at(-1);
    if (last === undefined || !TRAILING.includes(last)) return address;
    if (last === ")" && (address.match(/\(/g)?.length ?? 0) >= (address.match(/\)/g)?.length ?? 0)) return address;
    if (last === "]" && (address.match(/\[/g)?.length ?? 0) >= (address.match(/\]/g)?.length ?? 0)) return address;
    address = address.slice(0, -1);
  }
}

/** Where an address leads: `www.` is the web; anything that is not http(s) once parsed is no link. */
function hrefOf(address: string): string | null {
  const candidate = /^www\./i.test(address) ? `https://${address}` : address;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" || url.protocol === "http:" ? candidate : null;
  } catch {
    return null;
  }
}

/** One line as runs of words and links. */
export function noticeSpans(line: string): NoticeSpan[] {
  const spans: NoticeSpan[] = [];
  let at = 0;
  for (const match of line.matchAll(ADDRESS)) {
    const start = match.index;
    if (start < at) continue;
    const address = trimAddress(match[0]);
    const href = address.length > 4 ? hrefOf(address) : null;
    if (!href) continue;
    if (start > at) spans.push({ text: line.slice(at, start) });
    spans.push({ text: address, href });
    at = start + address.length;
  }
  if (at < line.length) spans.push({ text: line.slice(at) });
  return spans;
}

/** Paragraphs and lists, in the order typed. */
export function noticeBlocks(text: string): NoticeBlock[] {
  const blocks: NoticeBlock[] = [];
  let kind: "paragraph" | "list" | null = null;
  let lines: string[] = [];
  const close = () => {
    if (kind === "list") blocks.push({ kind: "list", items: lines.map(noticeSpans) });
    if (kind === "paragraph") blocks.push({ kind: "paragraph", lines: lines.map(noticeSpans) });
    kind = null;
    lines = [];
  };
  for (const line of normalizeNoticeText(text).split("\n")) {
    if (line.trim() === "") {
      close();
      continue;
    }
    const lineKind = BULLET.test(line) ? "list" : "paragraph";
    if (lineKind !== kind) {
      close();
      kind = lineKind;
    }
    lines.push(lineKind === "list" ? line.replace(BULLET, "").trim() : line.trim());
  }
  close();
  return blocks;
}

/** The first line as the title, and the rest as its blocks. */
export function noticeParts(text: string): NoticeParts {
  const lines = normalizeNoticeText(text).split("\n");
  const first = lines.findIndex((line) => line.trim() !== "");
  if (first === -1) return { title: [], body: [] };
  return {
    title: noticeSpans(lines[first].replace(BULLET, "").trim()),
    body: noticeBlocks(lines.slice(first + 1).join("\n")),
  };
}

/** The longest link the editor's allowlist keeps (`schema.ts`, `href`): a longer address stays words. */
const LINK_MAX = 2048;

/** A run of a line as the editor's text: an address carries a link to where it led. */
function editorText(span: NoticeSpan): RichTextText {
  return span.href && span.href.length <= LINK_MAX
    ? { type: "text", text: span.text, marks: [{ type: "link", attrs: { href: span.href } }] }
    : { type: "text", text: span.text };
}

const editorParagraph = (spans: readonly NoticeSpan[]): RichTextBlock => ({ type: "paragraph", content: spans.map(editorText) });

/** A first line longer than a title may be, cut at the last space that leaves room for «…». */
function cutTitle(line: string): string {
  const room = line.slice(0, SITE_NOTICE_TITLE_MAX - 1);
  const space = room.lastIndexOf(" ");
  return `${space > 0 ? room.slice(0, space) : room}…`;
}

/**
 * A text of the first shape in the new one (§1059), by the rules it was drawn by: its first line the
 * title, in words alone; each line of a paragraph a paragraph of the editor's, which has no line break
 * inside one (`schema.ts` refuses a hard break, and the editor offers none); a list a bullet list; an
 * address a link. Nothing that read is dropped: the first shape had no title length, so a longer first
 * line is cut beside the pin and kept whole as the text's first paragraph.
 */
export function fromPlainNotice(text: string): NoticeShown {
  const { title, body } = noticeParts(text);
  const content = body.flatMap((block): RichTextBlock[] =>
    block.kind === "list"
      ? [{ type: "bulletList", content: block.items.map((item) => ({ type: "listItem", content: [{ type: "paragraph", content: item.map(editorText) }] })) }]
      : block.lines.map(editorParagraph),
  );
  const line = normalizeNoticeTitle(title.map((span) => span.text).join(""));
  if (line.length <= SITE_NOTICE_TITLE_MAX) return { title: line, body: { type: "doc", content } };
  return { title: cutTitle(line), body: { type: "doc", content: [editorParagraph(title), ...content] } };
}
