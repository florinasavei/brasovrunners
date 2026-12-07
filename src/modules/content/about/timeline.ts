import { intlLocale } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import { hasRichTextContent, type RichTextBlock, type RichTextDoc, type RichTextText } from "@/modules/content/rich-text/domain/schema";

/**
 * «Cronologie» drawn as a timeline (§1081; the owner, 2026-12-07: «fa cronologia asta sa fie mai placut vizual, gen chair sa fie ca
 * un timeline si sa pui si today gen ca si punct si data de azi (dinamic) / si zis si acum cati ani, acest timelien trebe sa fie
 * editabil»). The club writes it as it writes any section (§1065), in the site's editor: each year a heading, the year's steps a
 * list under it, each step its day in bold, then its words, as the club's file seeds it (§1078). A text whose every heading is a
 * year is read here as a timeline, and the page draws it as one; any other text is drawn as it was written. Nothing is kept
 * apart from the text, so the timeline is edited where every section is, and a text that stops reading as one is simply a text.
 *
 * Its events in it, filtered by event (§1083; the owner, 2026-12-07: «astea sa fie combinate si editabile si filtrabile»): a step
 * whose words start with an event's name in italic, «**11 octombrie**: *Crosul aniversar* – Prima ediție…», is that event's, and
 * the page offers a filter for each event the line names; a step with none is the club's own.
 */

/** One point of the line: a list's item, or a paragraph, picture, film, table or quote written under a year. */
export type TimelineStep = {
  /** The step's day as its bold start writes it («1 martie», "1 March"), or null for a step that names none. */
  day: string | null;
  /**
   * The event the step is of, its filter: its italic start's name, without the parenthesis that may follow it («Crosul
   * aniversar»); null for a step of the club's own.
   */
  category: string | null;
  /** The event as the italic start writes it, an edition after its name included («Crosul aniversar (ediția 1)», §1085). */
  event: string | null;
  /** The step's words after its day: drawn by the site's renderer, as the editor wrote them. */
  body: RichTextDoc;
  /** Words bold from their start to their end: the club's landmark, the association's founding (§1069). */
  landmark: boolean;
};

export type TimelineYear = { year: number; steps: TimelineStep[] };

export type Timeline = {
  /** What the text says before its first year, drawn over the line; null where nothing comes before it. */
  intro: RichTextDoc | null;
  /** In the text's order. */
  years: TimelineYear[];
  /** The events its steps name, in the order they first come: the page's filters. */
  categories: string[];
};

/** A year's heading: four digits and nothing else. */
const YEAR = /^\d{4}$/;
/** A day is a few words, «14 februarie», «Toamna»; a longer bold start is a bold sentence. */
const DAY_MAX = 32;
/** What may part a bold day from its words: «**1 martie**: …», «**1 martie** – …». */
const AFTER_DAY = /^\s*[:–—-]\s*/;
/** An event's name is a few words, «Wings for Life World Run»; a longer italic start is an italic sentence. */
const CATEGORY_MAX = 48;
/** What may part an event's italic name from the words: «*Crosul aniversar* – …», «*Crosul aniversar*: …», or inside it. */
const AFTER_CATEGORY = /^\s*[:–—·-]\s*/;
const ENDS_IN_PART = /^(.*?)\s*[:–—·-]\s*$/;
/** A parenthesis after an event's name, «*Crosul aniversar (ediția 2)* – …»: the same event, under the same filter (§1085). */
const EDITION_PART = /\s*\([^()]*\)$/;

const textOf = (content: readonly RichTextText[] | undefined) => (content ?? []).map((node) => node.text).join("");
const isBold = (node: RichTextText) => (node.marks ?? []).some((mark) => mark.type === "bold");
const isLink = (node: RichTextText) => (node.marks ?? []).some((mark) => mark.type === "link");
const isItalic = (node: RichTextText) => (node.marks ?? []).some((mark) => mark.type === "italic");
/** A text node with other words, or none: the schema keeps no empty one. */
const withText = (node: RichTextText, text: string): RichTextText[] => (text === "" ? [] : [{ ...node, text }]);

/**
 * A line's day and the words after it: the bold start, up to a colon or before a colon or dash that follows it, where words follow;
 * else no day and the line as it is — a bold line alone is words, never a day.
 */
function dayOf(content: readonly RichTextText[]): { day: string | null; words: RichTextText[] } {
  const none = { day: null, words: [...content] };
  const [first, ...others] = content;
  if (!first || !isBold(first) || isLink(first)) return none;
  // «23 iulie: Se înființează…» all bold, the landmark: the day is up to the first colon that ends a word.
  const inside = /^(.*?):(?:\s|$)/.exec(first.text);
  let day: string;
  let words: RichTextText[];
  if (inside) {
    day = inside[1]!.trim();
    words = [...withText(first, first.text.slice(inside[0].length)), ...others];
  } else {
    const [next, ...rest] = others;
    if (!next || !AFTER_DAY.test(next.text)) return none;
    day = first.text.trim();
    words = [...withText(next, next.text.replace(AFTER_DAY, "")), ...rest];
  }
  if (day === "" || day.length > DAY_MAX || !words.some((node) => node.text.trim() !== "")) return none;
  // The words start at their first letter: «**1 martie:** Amalia…» leaves a space after the bold colon.
  const [start, ...after] = words;
  return { day, words: [...withText(start!, start!.text.trimStart()), ...after] };
}

/**
 * The event a step's words are of and the words after its name: their italic start, up to a colon, dash or « · » that ends it or
 * follows it, where words follow; else no event and the words as they are — an italic sentence is words, never an event.
 */
function categoryOf(words: RichTextText[]): { category: string | null; event: string | null; words: RichTextText[] } {
  const none = { category: null, event: null, words };
  const [first, ...others] = words;
  if (!first || !isItalic(first) || isLink(first)) return none;
  const inside = ENDS_IN_PART.exec(first.text);
  let event: string;
  let rest: RichTextText[];
  if (inside && inside[1]!.trim() !== "") {
    event = inside[1]!.trim();
    rest = others;
  } else {
    const [next, ...after] = others;
    if (!next || !AFTER_CATEGORY.test(next.text)) return none;
    event = first.text.trim();
    rest = [...withText(next, next.text.replace(AFTER_CATEGORY, "")), ...after];
  }
  if (event === "" || event.length > CATEGORY_MAX || !rest.some((node) => node.text.trim() !== "")) return none;
  const [start, ...tail] = rest;
  return { category: event.replace(EDITION_PART, "").trim() || event, event, words: [...withText(start!, start!.text.trimStart()), ...tail] };
}

/** A list item's or a paragraph's step: its day and its event off its first line; none for a line with nothing in it. */
function stepOf(paragraphs: ReadonlyArray<Extract<RichTextBlock, { type: "paragraph" }>>): TimelineStep[] {
  const [first, ...others] = paragraphs;
  if (!first) return [];
  const { day, words: afterDay } = dayOf(first.content ?? []);
  const { category, event, words } = categoryOf(afterDay);
  const body: RichTextDoc = { type: "doc", content: [...(words.length > 0 ? [{ ...first, content: words }] : []), ...others] };
  if (!hasRichTextContent(body)) return [];
  const said = words.filter((node) => node.text.trim() !== "");
  return [{ day, category, event, body, landmark: said.length > 0 && said.every(isBold) }];
}

/** The steps a block under a year makes: one per list item; a paragraph one; anything else a step of its own, with no day. */
function stepsOf(block: RichTextBlock): TimelineStep[] {
  if (block.type === "bulletList" || block.type === "orderedList") return block.content.flatMap((item) => stepOf(item.content));
  if (block.type === "paragraph") return stepOf([block]);
  return [{ day: null, category: null, event: null, body: { type: "doc", content: [block] }, landmark: false }];
}

/** The text as a timeline: null unless it has a heading and every heading is a year. */
export function timelineOf(doc: RichTextDoc): Timeline | null {
  const blocks = doc.content ?? [];
  const headings = blocks.filter((block) => block.type === "heading");
  if (headings.length === 0 || !headings.every((heading) => YEAR.test(textOf(heading.content).trim()))) return null;
  const intro: RichTextBlock[] = [];
  const years: TimelineYear[] = [];
  for (const block of blocks) {
    if (block.type === "heading") {
      years.push({ year: Number(textOf(block.content).trim()), steps: [] });
      continue;
    }
    const year = years.at(-1);
    if (year) year.steps.push(...stepsOf(block));
    else intro.push(block);
  }
  const before: RichTextDoc = { type: "doc", content: intro };
  const categories = [...new Set(years.flatMap((year) => year.steps.flatMap((step) => (step.category ? [step.category] : []))))];
  return { intro: hasRichTextContent(before) ? before : null, years, categories };
}

/**
 * Where «Azi» stands among the years: after every year up to `currentYear` in a line that runs forward (the club's file's order),
 * before them in one that runs back from the newest; a year still to come stays on the other side of it.
 */
export function todayIndex(years: readonly TimelineYear[], currentYear: number): number {
  const forward = years.length < 2 || years[0]!.year <= years.at(-1)!.year;
  const at = years.findIndex((one) => (forward ? one.year > currentYear : one.year <= currentYear));
  return at === -1 ? years.length : at;
}

/** How long ago a year was, in the language's own words: «acum 3 ani», «anul trecut», «anul acesta»; "3 years ago", "last year". */
export function yearsAgoWords(locale: Locale, year: number, currentYear: number): string {
  return new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" }).format(year - currentYear, "year");
}
