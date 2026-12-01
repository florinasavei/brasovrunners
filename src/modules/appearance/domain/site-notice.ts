import { z } from "zod";
import type { Locale } from "@/i18n/routing";

/**
 * «Anunț fixat» (§1057): one text the club pins at the top of the «Alergări» page, in both languages,
 * until it unticks it — a statement the club has to be seen to have made (the owner, 2026-11-27:
 * «trebuie să pună acest mesaj pinned pe site, să fie prima chestie care apare»; 2026-12-01: «Vreau să
 * fie pe pagina de alergări»).
 *
 * Pure: no database, no environment. Stored as `{ on, open, text: { ro, en } }` in one
 * `platform_settings` row (`site-notice.ts`); no row, or a value this code cannot read, is off.
 *
 * The text is plain, typed into a box, and drawn by these rules alone — never HTML, never Markdown,
 * so nothing the club types can become markup:
 * - its first line is the notice's title, always in sight; the rest opens under it (`open` keeps it open);
 * - an empty line starts a new paragraph; a line break inside a paragraph is kept;
 * - a line that starts with «* », «- » or «• » is an item of a list;
 * - an address that starts with `https://`, `http://` or `www.` is a link, and nothing else is.
 */

/** The longest text one language may hold: room for a statement, not for a page. */
export const SITE_NOTICE_MAX = 5000;

export type SiteNoticeSetting = { on: boolean; open: boolean; text: { ro: string; en: string } };

export const DEFAULT_SITE_NOTICE_SETTING: SiteNoticeSetting = { on: false, open: false, text: { ro: "", en: "" } };

/** The stored shape, strictly. */
export const siteNoticeSchema = z
  .object({
    on: z.boolean(),
    open: z.boolean(),
    text: z.object({ ro: z.string().max(SITE_NOTICE_MAX), en: z.string().max(SITE_NOTICE_MAX) }).strict(),
  })
  .strict();

/** The stored value as this code reads it: off for anything it cannot. */
export function parseSiteNotice(value: unknown): SiteNoticeSetting {
  const parsed = siteNoticeSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_SITE_NOTICE_SETTING;
}

/** A typed text as it is kept: Windows line ends made plain, the spaces at each line's end and around the whole dropped. */
export function normalizeNoticeText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}

/**
 * The text a page in `locale` shows: nothing while the notice is off, and nothing where that
 * language is empty — never the other language's text (§352).
 */
export function noticeIn(setting: SiteNoticeSetting, locale: Locale): string | null {
  if (!setting.on) return null;
  const text = normalizeNoticeText(setting.text[locale] ?? "");
  return text === "" ? null : text;
}

/** A run of a line: plain words, or an address drawn as a link to `href`. */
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
