import { z } from "zod";
import { EMPTY_DOC, hasRichTextContent, type RichTextDoc } from "@/modules/content/rich-text/domain/schema";
import { richTextBox } from "@/modules/content/team/fields";
import { refuseOneLanguage, type TextLanguage } from "@/shared/forms/both-languages";

/**
 * «Despre noi» in sections (§1065; the owner, 2026-12-04: «vreau ca la această pagină "despre noi" să fie gen secțiuni, poate
 * editabile cu rich text ca să putem modifica orice oricând»), the whole page in one save (§28), as «Întrebări frecvente» is
 * (§525): section cards posted as `about[<n>].<box>`, in the page's order. A text section is a title, optional and in both
 * languages or neither (§352), over a text of the site's editor, required in both; the association's facts are one section of
 * their own (`ABOUT_FACTS_ID`) whose words the site writes — the club gives it a title, moves it or hides it, never deletes it,
 * or turns it into a text of its own (§1071). The page's own title is posted beside the cards (`aboutPageTitleOf`). The blank
 * spare card is not a section; a refusal names the box by its posted index (§315).
 */

/** A section's title: one line, as a heading reads. */
export const ABOUT_TITLE_MAX = 120;
/** The text sections a page may hold, the facts' section besides. */
export const ABOUT_MAX_SECTIONS = 30;
/** The association's facts: the site's own section, one per page, never deleted. */
export const ABOUT_FACTS_ID = "facts";
/** A section's id: lowercase letters, digits and hyphens — a UUID for a section the club added, a word for one the site made. */
export const ABOUT_SECTION_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** Rows past this index are never read (§483): every text section, the facts and the spare card. */
const ABOUT_MAX_ROWS = ABOUT_MAX_SECTIONS + 2;

const ROW_BOXES = ["id", "titleRo", "titleEn", "bodyRoBody", "bodyEnBody", "visible", "remove", "toText", "fromFile"] as const;
export type AboutBox = (typeof ROW_BOXES)[number];

/** The posted name of one card's box — the editor writes it, the refusal summary links to it. */
export function aboutBoxName(index: number, box: AboutBox): string {
  return `about[${index}].${box}`;
}

/** `["rows", 2, "titleEn"]` → `about[2].titleEn`. */
export function aboutFieldName(path: readonly PropertyKey[]): string {
  if (path[0] === "rows" && typeof path[1] === "number" && typeof path[2] === "string") return aboutBoxName(path[1], path[2] as AboutBox);
  if (path[0] === "rows") return "about";
  return path.map(String).join(".");
}

/** The posted cards by index; a hole is an empty card (the spare). */
export function aboutRowsOf(form: FormData): Array<Record<string, string>> {
  const rows: Array<Record<string, string>> = [];
  const pattern = new RegExp(`^about\\[(\\d{1,2})\\]\\.(${ROW_BOXES.join("|")})$`);
  for (const [key, entry] of form.entries()) {
    const match = pattern.exec(key);
    if (!match || typeof entry !== "string") continue;
    const index = Number(match[1]);
    if (index >= ABOUT_MAX_ROWS) continue;
    rows[index] = { ...(rows[index] ?? {}), [match[2]!]: entry };
  }
  return Array.from(rows, (row) => row ?? {});
}

/** A move pressed on a card, `"<n>:up"` / `"<n>:down"` — a save button, so no typed word is lost. */
export function parseAboutMove(value: string | null | undefined): { index: number; direction: "up" | "down" } | null {
  const match = /^(\d{1,2}):(up|down)$/.exec(value ?? "");
  return match ? { index: Number(match[1]), direction: match[2] as "up" | "down" } : null;
}

/** One line, spaces collapsed, trimmed. */
export function normalizeAboutTitle(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

const oneLine = z.string().optional().default("").transform(normalizeAboutTitle).pipe(z.string().max(ABOUT_TITLE_MAX));

const rowSchema = z.object({
  id: z.string().trim().max(64).optional().default(""),
  titleRo: oneLine,
  titleEn: oneLine,
  /** Absent on the facts' card, which has no text box. */
  bodyRoBody: richTextBox,
  bodyEnBody: richTextBox,
  visible: z.string().optional(),
  remove: z.string().optional(),
  /** «Transformă în text la salvare», read on the facts' card alone (§1071). */
  toText: z.string().optional(),
  /** «Textul vine din fișierul clubului», read on a saved text card (§1087; a tick that stays since §1102). */
  fromFile: z.string().optional(),
});

type RowInput = z.output<typeof rowSchema>;

export type AboutTitle = Record<TextLanguage, string>;
export const NO_TITLE: AboutTitle = { ro: "", en: "" };

/** One card: a section to write, or an id to delete; `index` is its posted place. */
export type AboutRow =
  | {
      index: number;
      kind: "text";
      id: string | null;
      remove: false;
      visible: boolean;
      title: AboutTitle;
      body: Record<TextLanguage, RichTextDoc>;
      /** Its text the club's file's from this save on (§1087, §1102), the posted one aside: a saved card's alone. */
      fromFile: boolean;
    }
  | { index: number; kind: "facts"; id: typeof ABOUT_FACTS_ID; remove: false; visible: boolean; title: AboutTitle; toText: boolean }
  | { index: number; id: string; remove: true };

const isOn = (value: string | undefined) => value === "on" || value === "true";

/** The spare card: nothing typed and no id. */
function isSpare(row: RowInput): boolean {
  const empty = (doc: RichTextDoc | undefined) => doc === undefined || !hasRichTextContent(doc);
  return row.id === "" && row.titleRo === "" && row.titleEn === "" && empty(row.bodyRoBody) && empty(row.bodyEnBody);
}

function readRow(row: RowInput, index: number, ctx: z.RefinementCtx): AboutRow | null {
  if (row.id !== "" && !ABOUT_SECTION_ID.test(row.id)) {
    ctx.addIssue({ code: "custom", path: ["rows", index, "id"], message: "not a section of this page" });
    return null;
  }
  const facts = row.id === ABOUT_FACTS_ID;
  if (isOn(row.remove)) {
    if (!facts) return row.id === "" ? null : { index, id: row.id, remove: true };
    ctx.addIssue({ code: "custom", path: ["rows", index, "remove"], message: "the association's facts are hidden, never deleted" });
    return null;
  }
  if (!facts && isSpare(row)) return null;

  refuseOneLanguage(ctx, { ro: row.titleRo, en: row.titleEn }, { ro: ["rows", index, "titleRo"], en: ["rows", index, "titleEn"] }, `section ${index + 1}: the title`);
  const title: AboutTitle = row.titleRo !== "" && row.titleEn !== "" ? { ro: row.titleRo, en: row.titleEn } : NO_TITLE;
  if (facts) return { index, kind: "facts", id: ABOUT_FACTS_ID, remove: false, visible: isOn(row.visible), title, toText: isOn(row.toText) };

  const body = { ro: row.bodyRoBody ?? EMPTY_DOC, en: row.bodyEnBody ?? EMPTY_DOC };
  // The club's file's text takes a saved card's place at the save (§1087): its boxes may then be empty.
  const fromFile = row.id !== "" && isOn(row.fromFile);
  for (const language of ["ro", "en"] as const satisfies readonly TextLanguage[]) {
    if (!fromFile && !hasRichTextContent(body[language])) {
      ctx.addIssue({ code: "custom", path: ["rows", index, language === "ro" ? "bodyRoBody" : "bodyEnBody"], message: "the text is required in both languages" });
    }
  }
  return { index, kind: "text", id: row.id === "" ? null : row.id, remove: false, visible: isOn(row.visible), title, body, fromFile };
}

export const aboutPageFieldsSchema = z
  .object({ rows: z.array(rowSchema).max(ABOUT_MAX_ROWS).optional().default([]) })
  .transform((input, ctx): AboutRow[] => {
    const rows = input.rows.flatMap((row, index) => readRow(row, index, ctx) ?? []);
    if (rows.filter((row) => !row.remove && row.kind === "text").length > ABOUT_MAX_SECTIONS) {
      ctx.addIssue({ code: "custom", path: ["rows"], message: `at most ${ABOUT_MAX_SECTIONS} sections` });
    }
    const ids = rows.flatMap((row) => (row.id ? [row.id] : []));
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", path: ["rows"], message: "a section was posted twice" });
    }
    return rows;
  });

/** The page's own title's boxes (§1071), posted beside the cards: the refusal names them as they are posted. */
export const ABOUT_PAGE_TITLE_BOXES = { ro: "pageTitleRo", en: "pageTitleEn" } as const satisfies Record<TextLanguage, string>;

/** The page's own title as posted, or null where the form carried neither box (a crafted post): the stored one then stays. */
export function aboutPageTitleOf(form: FormData): { pageTitleRo: string; pageTitleEn: string } | null {
  const ro = form.get(ABOUT_PAGE_TITLE_BOXES.ro);
  const en = form.get(ABOUT_PAGE_TITLE_BOXES.en);
  if (typeof ro !== "string" && typeof en !== "string") return null;
  return { pageTitleRo: typeof ro === "string" ? ro : "", pageTitleEn: typeof en === "string" ? en : "" };
}

/**
 * The page's own title (§1071; the owner, 2026-12-04: «fă totul editabil», choosing «Da, doar pe pagină»): one line, in both
 * languages or neither (§352) — none is the platform's «Despre noi» / "About us". The page and the browser's tab read it; the
 * menu keeps the platform's word.
 */
export const aboutPageTitleSchema = z
  .object({ pageTitleRo: oneLine, pageTitleEn: oneLine })
  .superRefine((title, ctx) =>
    refuseOneLanguage(ctx, { ro: title.pageTitleRo, en: title.pageTitleEn }, { ro: [ABOUT_PAGE_TITLE_BOXES.ro], en: [ABOUT_PAGE_TITLE_BOXES.en] }, "the page's title"),
  )
  .transform((title): AboutTitle => (title.pageTitleRo !== "" && title.pageTitleEn !== "" ? { ro: title.pageTitleRo, en: title.pageTitleEn } : NO_TITLE));
