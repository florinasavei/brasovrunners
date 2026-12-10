import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { platformSettings } from "@/db/schema/platform-settings";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { catalogueOf } from "@/i18n/catalogue";
import type { Locale } from "@/i18n/routing";
import { recordAuditEvent } from "@/modules/audit/repository";
import { EMPTY_DOC, hasRichTextContent, readRichText, type RichTextDoc } from "@/modules/content/rich-text/domain/schema";
import { revalidatePublicContent } from "@/modules/public-cache/cache";
import { canEditAboutPage, canPublishAboutPage } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import type { TextLanguage } from "@/shared/forms/both-languages";
import {
  ABOUT_FACTS_ID,
  ABOUT_MAX_SECTIONS,
  ABOUT_SECTION_ID,
  ABOUT_TITLE_MAX,
  type AboutRow,
  type AboutTitle,
  aboutFieldName,
  aboutPageFieldsSchema,
  aboutPageTitleSchema,
  NO_TITLE,
  normalizeAboutTitle,
} from "./fields";
import { pressDoc, seededTimeline } from "./origins";

/**
 * «Despre noi» as a standard page (§1063): its address is the platform's (`/ro/despre-noi`, `/en/about`), its title too unless
 * the club names the page (§1071), and
 * since §1065 (the owner, 2026-12-04: «vreau ca la această pagină "despre noi" să fie gen secțiuni, poate editabile cu rich text ca
 * să putem modifica orice oricând») its words are sections the club writes, adds, deletes, moves and hides, as «Întrebări
 * frecvente»'s questions (§525): each an optional title over a text of the site's rich-text editor, in both languages or neither
 * (§352). One section is the site's own, the association's facts (`roots.ts`: whose the club is, the legal name, the CIF, the
 * founding day, the founder, the president, the club on Strava) — never typed here, so the club names it, moves it, hides it or
 * turns it into a text of its own (§1071), its words from then on the club's.
 *
 * One `platform_settings` row — no table, no migration for the shape: the page's DRAFT/PUBLISHED state (§28), its `version`
 * (every save bumps it, and a stale one is a CONFLICT, AGENTS.md §11.5; publishing does not), its title (§1071), the sections in
 * the page's order,
 * and the addresses of the custom page the first text came from (`movedFrom`): migration 0233 moved the club's own page «Despre
 * Noi» here, and its old addresses answer a permanent redirect to this page, so a link shared before still lands.
 *
 * Read leniently, so no migration is needed (AGENTS.md §7.6, the expand half): a row saved before the page had sections — its
 * text (`body`) and «Rădăcini»'s (`roots`) — reads as the page it showed: the text, the facts, «Cronologie» from the club's
 * file (`origins.ts`) and «Rădăcini»'s text, each a section. The first save writes `sections`, and from then on every word is
 * the club's — but «Cronologie»'s and «În presă»'s while they follow the club's file (`followsFile`, §1102), read anew at every
 * read. No row, or one this code cannot read, is a DRAFT with nothing written: putting the page on the site is the
 * Administrator's act, as every page's is.
 */

export const ABOUT_PAGE_SETTING_KEY = "aboutPage";
/** `audit_logs.entity_id` for this setting, fixed and never reused (§164); beside «Unelte»'s …e0fb. */
export const ABOUT_PAGE_SETTING_ENTITY_ID = "00000000-0000-4000-8000-00000000e0fc";

export type AboutPageStatus = "DRAFT" | "PUBLISHED";
type Pair = Record<TextLanguage, RichTextDoc>;

/**
 * A section the club writes: its title (both languages or neither) over its text (both). `followsFile`: «Cronologie» or «În presă»
 * while its «Textul vine din fișierul clubului» is ticked (§1102; the owner, 2026-12-10, of that tick: «fa tu asta pt mine… tine
 * minte!») — its text the club's file's at every read, so a release that changes the file changes the page, nobody saving.
 */
export type AboutTextSection = { kind: "text"; id: string; visible: boolean; title: AboutTitle; body: Pair; followsFile?: true };
/** The association's facts, which the site writes: the club gives it a title (none is «Rădăcini»), moves it or hides it. */
export type AboutFactsSection = { kind: "facts"; id: typeof ABOUT_FACTS_ID; visible: boolean; title: AboutTitle };
export type AboutSection = AboutTextSection | AboutFactsSection;

export type AboutPageSettings = {
  status: AboutPageStatus;
  version: number;
  /** The page's own title (§1071), in both languages or neither: none is the platform's «Despre noi» / "About us". */
  title: AboutTitle;
  /** In the page's order; always one facts section, at most `ABOUT_MAX_SECTIONS` text sections. */
  sections: AboutSection[];
  /** The custom page's address in each language that redirects here (migration 0233), or null. */
  movedFrom: Record<TextLanguage, string | null>;
};

type Actor = Pick<StaffUser, "id" | "role">;

/** A custom page's address as `content/pages/fields.ts` allows one: lowercase words and hyphens. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function slugOf(value: unknown): string | null {
  return typeof value === "string" && value.length <= 120 && SLUG.test(value) ? value : null;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/**
 * Both languages of a stored text, each read as the public pages read a body (`readRichText`): a document the editor wrote, the
 * custom pages' older shape of sections turned into one (the text migration 0233 copied may be either), anything else empty.
 */
function pairOf(value: unknown): Pair {
  const pair = recordOf(value);
  return { ro: readRichText(pair.ro ?? EMPTY_DOC), en: readRichText(pair.en ?? EMPTY_DOC) };
}

/** A stored title: both languages, each one line within the limit, or none — never one language's alone (§352). */
function titleOf(value: unknown): AboutTitle {
  const pair = recordOf(value);
  const side = (words: unknown) => (typeof words === "string" ? normalizeAboutTitle(words) : "");
  const title = { ro: side(pair.ro), en: side(pair.en) };
  return title.ro !== "" && title.en !== "" && title.ro.length <= ABOUT_TITLE_MAX && title.en.length <= ABOUT_TITLE_MAX ? title : NO_TITLE;
}

const factsSection = (visible: boolean, title: AboutTitle = NO_TITLE): AboutFactsSection => ({ kind: "facts", id: ABOUT_FACTS_ID, visible, title });
const written = (pair: Pair) => hasRichTextContent(pair.ro) || hasRichTextContent(pair.en);

/**
 * A section's text as the club's file writes it now, in both languages: «Cronologie»'s (`origins`: the steps and the events', §1083)
 * and «În presă»'s (`press`); null for any other section, or where the file tells none. The seed of a page saved before
 * sections, since §1087 what «Ia textul din fișierul clubului la salvare» wrote on a saved one, and since §1102 what a section that
 * follows the file reads at every read.
 */
export function aboutFileText(id: string): Pair | null {
  const pair: Pair | null =
    id === "origins" ? { ro: seededTimeline("ro"), en: seededTimeline("en") } : id === "press" ? { ro: pressDoc("ro"), en: pressDoc("en") } : null;
  return pair && written(pair) ? pair : null;
}

/**
 * The page a row saved before sections showed (§1063), as sections: its text on top, the facts, «Cronologie» and «În presă»
 * (§1069) from the club's file — titled in the platform's words, the timeline's steps under a heading per year with the events'
 * among them (§1070, on the line since §1083), the press one list (§1078) — and «Rădăcini»'s text under them; each only where it
 * says something. The ids are words, the same at every read, so a form loaded from this answer saves against it.
 */
function sectionsBefore(stored: Record<string, unknown>): AboutSection[] {
  const sections: AboutSection[] = [];
  const body = pairOf(stored.body);
  if (written(body)) sections.push({ kind: "text", id: "body", visible: true, title: NO_TITLE, body });
  sections.push(factsSection(true));
  const origins = aboutFileText("origins");
  if (origins) {
    const title = { ro: catalogueOf("ro").About.originsTitle, en: catalogueOf("en").About.originsTitle };
    sections.push({ kind: "text", id: "origins", visible: true, title, body: origins, followsFile: true });
  }
  // The group in the press (§1069), its own section, the articles being more with every year; by event since §1075, one list
  // since §1078: each event in bold over one line of its sources.
  const press = aboutFileText("press");
  if (press) {
    const title = { ro: catalogueOf("ro").About.pressTitle, en: catalogueOf("en").About.pressTitle };
    sections.push({ kind: "text", id: "press", visible: true, title, body: press, followsFile: true });
  }
  const roots = pairOf(stored.roots);
  if (written(roots)) sections.push({ kind: "text", id: "roots", visible: true, title: NO_TITLE, body: roots });
  return sections;
}

/** Stored sections as this code reads them: an entry it cannot read is left out, the facts always there, once. */
function sectionsOf(list: readonly unknown[]): AboutSection[] {
  const sections: AboutSection[] = [];
  const seen = new Set<string>();
  let texts = 0;
  for (const entry of list) {
    const section = recordOf(entry);
    const id = typeof section.id === "string" && ABOUT_SECTION_ID.test(section.id) ? section.id : null;
    if (id === null || seen.has(id)) continue;
    if (section.kind === "facts" && id === ABOUT_FACTS_ID) {
      sections.push(factsSection(section.visible === true, titleOf(section.title)));
    } else if (section.kind === "text" && id !== ABOUT_FACTS_ID && texts < ABOUT_MAX_SECTIONS) {
      // Ticked to follow the club's file (§1102): the file's text now, whatever the row kept; one the file tells nothing for keeps its own.
      const fileText = section.followsFile === true ? aboutFileText(id) : null;
      const body = fileText ?? pairOf(section.body);
      sections.push({ kind: "text", id, visible: section.visible === true, title: titleOf(section.title), body, ...(fileText ? { followsFile: true as const } : {}) });
      texts += 1;
    } else {
      continue;
    }
    seen.add(id);
  }
  if (!seen.has(ABOUT_FACTS_ID)) sections.push(factsSection(true));
  return sections;
}

/** The stored value as this code reads it; an unreadable row reads as the default. Reading what it returns gives it again. */
export function parseAboutPageSettings(value: unknown): AboutPageSettings {
  const stored = recordOf(value);
  const moved = recordOf(stored.movedFrom);
  return {
    status: stored.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT",
    version: typeof stored.version === "number" && Number.isInteger(stored.version) && stored.version >= 1 ? stored.version : 1,
    title: titleOf(stored.title),
    sections: Array.isArray(stored.sections) ? sectionsOf(stored.sections) : sectionsBefore(stored),
    movedFrom: { ro: slugOf(moved.ro), en: slugOf(moved.en) },
  };
}

/** No row: a draft, the facts and «Cronologie» from the club's file, nothing the club wrote. */
export const DEFAULT_ABOUT_PAGE: AboutPageSettings = parseAboutPageSettings({});

export async function readAboutPageSettings<T extends Record<string, unknown>>(db: Database<T>): Promise<AboutPageSettings> {
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, ABOUT_PAGE_SETTING_KEY)).limit(1);
  return row ? parseAboutPageSettings(row.value) : DEFAULT_ABOUT_PAGE;
}

/** Whether «Despre noi» is on the site: published. The facts are on it whatever the club wrote, unless it hid them. */
export function aboutPageOnSite(settings: AboutPageSettings): boolean {
  return settings.status === "PUBLISHED";
}

/** A section's title in this language, or null where it has none — the facts' then reads «Rădăcini» on the page. */
export function aboutSectionTitle(section: AboutSection, locale: Locale): string | null {
  return section.title[locale] === "" ? null : section.title[locale];
}

/** A section as the page draws it in one language. */
export type ShownAboutSection = { kind: "facts"; id: string; title: string | null } | { kind: "text"; id: string; title: string | null; body: RichTextDoc };

/**
 * What the page shows in `locale`, in its order: every section on the site that says something in that language — a text never
 * the other language's words (§352). With no row to read (`null`: the database did not answer), the facts alone.
 */
export function aboutSectionsShown(settings: AboutPageSettings | null, locale: Locale): ShownAboutSection[] {
  if (!settings) return [{ kind: "facts", id: ABOUT_FACTS_ID, title: null }];
  return settings.sections.flatMap((section): ShownAboutSection[] => {
    if (!section.visible) return [];
    const title = aboutSectionTitle(section, locale);
    if (section.kind === "facts") return [{ kind: "facts", id: section.id, title }];
    const body = section.body[locale];
    return hasRichTextContent(body) ? [{ kind: "text", id: section.id, title, body }] : [];
  });
}

/** Whether `slug` is the address, in `locale`, of the custom page this page took over (migration 0233). */
export function isMovedAboutAddress(settings: AboutPageSettings, locale: Locale, slug: string): boolean {
  const moved = settings.movedFrom[locale];
  return moved !== null && moved === slug;
}

/** «Publică pagina» / «Retrage de pe site»: the Administrator's (§201). Publishing changes neither the words nor the version. */
export async function setAboutPagePublished<T extends Record<string, unknown>>(
  db: Database<T>,
  input: { actor: Actor; published: boolean; now?: Date },
): Promise<AboutPageSettings> {
  if (!canPublishAboutPage(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not publish the about page`);
  }
  const now = input.now ?? new Date();
  const status: AboutPageStatus = input.published ? "PUBLISHED" : "DRAFT";
  let wrote = false;
  const next = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(platformSettings).where(eq(platformSettings.key, ABOUT_PAGE_SETTING_KEY)).limit(1).for("update");
    const before = row ? parseAboutPageSettings(row.value) : DEFAULT_ABOUT_PAGE;
    if (before.status === status) return before;
    const value: AboutPageSettings = { ...before, status };
    await tx
      .insert(platformSettings)
      .values({ key: ABOUT_PAGE_SETTING_KEY, value, updatedAt: now, updatedByStaffUserId: input.actor.id })
      .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedAt: now, updatedByStaffUserId: input.actor.id } });
    await recordAuditEvent(tx, {
      actorStaffUserId: input.actor.id,
      action: input.published ? "about_page.published" : "about_page.unpublished",
      entityType: "platform_setting",
      entityId: ABOUT_PAGE_SETTING_ENTITY_ID,
      metadata: { from: before.status, to: value.status },
      now,
    });
    wrote = true;
    return value;
  });
  // The page, its menu entry, the sitemap and the old address's redirect read the row from the public cache under `pages` (§333).
  if (wrote) revalidatePublicContent("pages");
  return next;
}

/** The kept cards in the posted order, with the pressed arrow's swap applied (`parseAboutMove`). */
function ordered(rows: readonly AboutRow[], move: { index: number; direction: "up" | "down" } | null): Array<Exclude<AboutRow, { remove: true }>> {
  const kept = rows.filter((row): row is Exclude<AboutRow, { remove: true }> => !row.remove);
  if (!move) return kept;
  const at = kept.findIndex((row) => row.index === move.index);
  const to = move.direction === "up" ? at - 1 : at + 1;
  if (at === -1 || to < 0 || to >= kept.length) return kept;
  [kept[at], kept[to]] = [kept[to]!, kept[at]!];
  return kept;
}

/**
 * The page's sections saved as one (§28), against the version the form was loaded with: the cards in their posted order, an
 * arrow's swap applied, a ticked «Șterge la salvare» gone, a new card added with an id of its own, and the page's own title as
 * posted (§1071). The facts' «Transformă în text la salvare» (§1071) adds, under the card, a text of what it says now
 * (`factsText`), under the card's title or «Rădăcini»; for the Administrator the text takes the card's tick and the card goes
 * off the site, kept on the screen to put back. «Ia textul din fișierul clubului la salvare» (§1087) writes a saved section's text
 * as the club's file does now (`aboutFileText`), its title as posted; refused on one the file has no text for. Since §1102 the tick
 * stays, «Textul vine din fișierul clubului»: the section follows the file from then on, at every read, until a save posts it
 * unticked — the posted words then the club's. Asserted here
 * (BR-REQ-060-01): the words are `canEditAboutPage`'s, the Redactor's and the Administrator's; «Pe site» and deleting a section
 * that is on the site cross public view, the Administrator's (§201) — for anybody else the tick is ignored and a new section
 * starts hidden. Pictures, films and tables are what a custom page may hold, so they are what a section may hold. A section the
 * form did not carry (a crafted post) keeps its place after the posted ones. A save that changes nothing writes nothing; one
 * audit row names sections by id, never words (§12.12); expires the `pages` cache (§333).
 */
export async function saveAboutPage<T extends Record<string, unknown>>(
  db: Database<T>,
  input: {
    actor: Actor;
    expectedVersion: number;
    /** The posted cards (`aboutRowsOf`). */
    rows: unknown;
    /** An arrow pressed on a card (`parseAboutMove`). */
    move?: { index: number; direction: "up" | "down" } | null;
    /** The page's own title as posted (`aboutPageTitleOf`); absent, the stored one stays. */
    title?: unknown;
    /** What the facts' card says now, in both languages (`factsDoc`): asked only when its «Transformă în text la salvare» is ticked. */
    factsText?: () => Promise<Pair>;
    now?: Date;
  },
): Promise<AboutPageSettings> {
  if (!canEditAboutPage(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not write the about page`);
  }
  const parsed = aboutPageFieldsSchema.safeParse({ rows: input.rows });
  const titled = input.title === undefined ? null : aboutPageTitleSchema.safeParse(input.title);
  const issues = [...(parsed.success ? [] : parsed.error.issues), ...(titled && !titled.success ? titled.error.issues : [])];
  if (!parsed.success || issues.length > 0) {
    throw new DomainError(
      "VALIDATION_ERROR",
      issues.map((issue) => `${aboutFieldName(issue.path)}: ${issue.message}`).join("; "),
      [...new Set(issues.map((issue) => aboutFieldName(issue.path)))],
    );
  }
  const rows = parsed.data;
  const pageTitle = titled?.success ? titled.data : null;
  const mayShow = canPublishAboutPage(input.actor.role);
  const now = input.now ?? new Date();
  // The facts turned into a text (§1071): what the card says now, read before the row is locked.
  const converting = rows.some((row) => !row.remove && row.kind === "facts" && row.toText);
  const factsText = converting ? await input.factsText?.() : undefined;
  if (converting && !factsText) throw new DomainError("VALIDATION_ERROR", "the facts' words could not be read to turn them into a text", ["about"]);

  let wrote = false;
  const next = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(platformSettings).where(eq(platformSettings.key, ABOUT_PAGE_SETTING_KEY)).limit(1).for("update");
    const before = row ? parseAboutPageSettings(row.value) : DEFAULT_ABOUT_PAGE;
    if (before.version !== input.expectedVersion) {
      throw new DomainError("CONFLICT", `the about page is at version ${before.version}, the form was loaded at ${input.expectedVersion}`);
    }
    const byId = new Map(before.sections.map((section) => [section.id, section]));
    for (const posted of rows) {
      if (posted.id && !byId.has(posted.id)) throw new DomainError("NOT_FOUND", "a section on this screen is no longer on the page");
    }
    const removed = rows.filter((posted): posted is Extract<AboutRow, { remove: true }> => posted.remove);
    if (!mayShow && removed.some((posted) => byId.get(posted.id)?.visible)) {
      throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not delete a section that is on the site`);
    }

    const created: string[] = [];
    const shown: string[] = [];
    const hidden: string[] = [];
    const changed: string[] = [];
    const fromFile: string[] = [];
    const leftFile: string[] = [];
    const sections = ordered(rows, input.move ?? null).flatMap((posted): AboutSection[] => {
      const was = posted.id ? byId.get(posted.id) : undefined;
      if (!was) {
        // A card with no id is a text the club adds (`fields.ts`: only the facts' card carries the facts' id).
        const id = randomUUID();
        const visible = mayShow && posted.visible;
        created.push(id);
        if (visible) shown.push(id);
        return [{ kind: "text", id, visible, title: posted.title, body: posted.kind === "text" ? posted.body : { ro: EMPTY_DOC, en: EMPTY_DOC } }];
      }
      // The facts turned into a text (§1071): for the Administrator, the card goes off the site and the text takes its tick.
      const toText = posted.kind === "facts" && posted.toText ? factsText : undefined;
      const visible = toText && mayShow ? false : mayShow ? posted.visible : was.visible;
      if (visible !== was.visible) (visible ? shown : hidden).push(was.id);
      // The club's file's text in the posted one's place (§1087).
      const fileText = posted.kind === "text" && posted.fromFile ? aboutFileText(was.id) : null;
      const followed = was.kind === "text" && was.followsFile === true;
      if (posted.kind === "text" && posted.fromFile) {
        if (!fileText) throw new DomainError("VALIDATION_ERROR", "the club's file has no text for this section", ["about"]);
        // Named once, as it starts to follow the file (§1102): one that follows already takes nothing new at a save.
        if (!followed) fromFile.push(was.id);
      } else if (followed) {
        leftFile.push(was.id);
      }
      const section: AboutSection =
        was.kind === "facts" || posted.kind === "facts"
          ? factsSection(visible, posted.title)
          : { kind: "text", id: was.id, visible, title: posted.title, body: fileText ?? posted.body, ...(fileText ? { followsFile: true as const } : {}) };
      const words = (one: AboutSection) => JSON.stringify([one.title, one.kind === "text" ? one.body : null]);
      if (words(section) !== words(was)) changed.push(was.id);
      if (!toText) return [section];
      // The text in the card's place, under the card's own title or «Rădăcini», as the page named it; a new section's id.
      const id = randomUUID();
      const textVisible = mayShow && posted.visible;
      created.push(id);
      if (textVisible) shown.push(id);
      const title = posted.title.ro !== "" ? posted.title : { ro: catalogueOf("ro").About.rootsTitle, en: catalogueOf("en").About.rootsTitle };
      return [section, { kind: "text", id, visible: textVisible, title, body: toText }];
    });
    // A section the form did not carry keeps its words and its tick, after the posted ones; the facts are always on the page.
    const posted = new Set(rows.flatMap((one) => (one.id ? [one.id] : [])));
    sections.push(...before.sections.filter((section) => !posted.has(section.id)));
    if (sections.filter((section) => section.kind === "text").length > ABOUT_MAX_SECTIONS) {
      throw new DomainError("VALIDATION_ERROR", `at most ${ABOUT_MAX_SECTIONS} sections`, ["about"]);
    }
    const title = pageTitle ?? before.title;
    const retitled = JSON.stringify(title) !== JSON.stringify(before.title);
    if (!retitled && JSON.stringify(sections) === JSON.stringify(before.sections)) return before;

    const order = (list: readonly AboutSection[]) => list.map((section) => section.id).filter((id) => byId.has(id) && !removed.some((one) => one.id === id));
    const value: AboutPageSettings = { status: before.status, version: before.version + 1, title, sections, movedFrom: before.movedFrom };
    await tx
      .insert(platformSettings)
      .values({ key: ABOUT_PAGE_SETTING_KEY, value, updatedAt: now, updatedByStaffUserId: input.actor.id })
      .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedAt: now, updatedByStaffUserId: input.actor.id } });
    await recordAuditEvent(tx, {
      actorStaffUserId: input.actor.id,
      action: "about_page.saved",
      entityType: "platform_setting",
      entityId: ABOUT_PAGE_SETTING_ENTITY_ID,
      // Which sections were added, deleted, shown, hidden or rewritten, by id, whether the order moved, whether the page was
      // retitled, the facts turned into a text (§1071), which took their text from the club's file (§1087) — to follow it, since
      // §1102 — and which stopped following it — never the words (§12.12).
      metadata: {
        titled: retitled,
        factsToText: converting,
        fromFile,
        leftFile,
        version: value.version,
        sections: sections.length,
        created,
        deleted: removed.map((one) => one.id),
        shown,
        hidden,
        changed,
        moved: JSON.stringify(order(before.sections)) !== JSON.stringify(order(sections)),
      },
      now,
    });
    wrote = true;
    return value;
  });
  if (wrote) revalidatePublicContent("pages");
  return next;
}
