import { eq } from "drizzle-orm";
import { platformSettings } from "@/db/schema/platform-settings";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import type { Locale } from "@/i18n/routing";
import { recordAuditEvent } from "@/modules/audit/repository";
import { EMPTY_DOC, hasRichTextContent, readRichText, type RichTextDoc } from "@/modules/content/rich-text/domain/schema";
import { richTextBox } from "@/modules/content/team/fields";
import { revalidatePublicContent } from "@/modules/public-cache/cache";
import { canEditAboutPage, canPublishAboutPage } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import { missingLanguage, type TextLanguage } from "@/shared/forms/both-languages";

/**
 * «Despre noi» as a standard page (§1063; the owner, 2026-12-03: «pagina "despre noi" trebuie să fie o pagină standard … și să
 * putem avea o secțiune "rădăcini" unde să putem pune aceste informații»): its address and its title are the platform's
 * (`/ro/despre-noi`, `/en/about`), and the club keeps two texts on it — its words about itself, and «Rădăcini», which follows the
 * facts the site states by itself from the association's records (`club/legal.json`, `CLUB_LEGAL_NAME`,
 * `CLUB_REGISTRATION_NUMBER`): the name, the CIF, the founding day, the founder and the president. Those are never typed here.
 *
 * One `platform_settings` row, like «Întrebări frecvente» (§525) — no table, no migration for the shape: the page's
 * DRAFT/PUBLISHED state (§28), its `version` (every save bumps it, and a stale one is a CONFLICT, AGENTS.md §11.5; publishing
 * does not), the two texts, each a document of the site's rich-text editor in both languages or neither (§352), and the
 * addresses of the custom page the text came from (`movedFrom`): migration 0233 moved the club's own page «Despre Noi» here,
 * and its old addresses answer a permanent redirect to this page, so a link shared before still lands.
 *
 * No row, or one this code cannot read, is a DRAFT with nothing written: putting the page on the site is the Administrator's
 * act, as every page's is.
 */

export const ABOUT_PAGE_SETTING_KEY = "aboutPage";
/** `audit_logs.entity_id` for this setting, fixed and never reused (§164); beside «Unelte»'s …e0fb. */
export const ABOUT_PAGE_SETTING_ENTITY_ID = "00000000-0000-4000-8000-00000000e0fc";

/** The page's two texts, in the order the page shows them. */
export const ABOUT_TEXTS = ["body", "roots"] as const;
export type AboutText = (typeof ABOUT_TEXTS)[number];

/**
 * The form's boxes, named as the service refuses them: rich texts «Tradu cardul» and «Copiază și tradu tot» already know
 * (`translate/domain/fields.ts`: `bodyEnBody`, `rootsEnBody`).
 */
export const ABOUT_PAGE_FIELDS = {
  body: { ro: "bodyRoBody", en: "bodyEnBody" },
  roots: { ro: "rootsRoBody", en: "rootsEnBody" },
} as const satisfies Record<AboutText, Record<TextLanguage, string>>;

const LANGUAGES = ["ro", "en"] as const satisfies readonly TextLanguage[];

export type AboutPageStatus = "DRAFT" | "PUBLISHED";
type Pair = Record<TextLanguage, RichTextDoc>;

export type AboutPageSettings = {
  status: AboutPageStatus;
  version: number;
  body: Pair;
  roots: Pair;
  /** The custom page's address in each language that redirects here (migration 0233), or null. */
  movedFrom: Record<TextLanguage, string | null>;
};

export const DEFAULT_ABOUT_PAGE: AboutPageSettings = {
  status: "DRAFT",
  version: 1,
  body: { ro: EMPTY_DOC, en: EMPTY_DOC },
  roots: { ro: EMPTY_DOC, en: EMPTY_DOC },
  movedFrom: { ro: null, en: null },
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

/** The stored value as this code reads it; an unreadable row reads as the default. */
export function parseAboutPageSettings(value: unknown): AboutPageSettings {
  const stored = recordOf(value);
  if (Object.keys(stored).length === 0) return DEFAULT_ABOUT_PAGE;
  const moved = recordOf(stored.movedFrom);
  return {
    status: stored.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT",
    version: typeof stored.version === "number" && Number.isInteger(stored.version) && stored.version >= 1 ? stored.version : 1,
    body: pairOf(stored.body),
    roots: pairOf(stored.roots),
    movedFrom: { ro: slugOf(moved.ro), en: slugOf(moved.en) },
  };
}

export async function readAboutPageSettings<T extends Record<string, unknown>>(db: Database<T>): Promise<AboutPageSettings> {
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, ABOUT_PAGE_SETTING_KEY)).limit(1);
  return row ? parseAboutPageSettings(row.value) : DEFAULT_ABOUT_PAGE;
}

/** Whether «Despre noi» is on the site: published. «Rădăcini»'s facts are on it whatever the club wrote. */
export function aboutPageOnSite(settings: AboutPageSettings): boolean {
  return settings.status === "PUBLISHED";
}

/** A text in this language, or null where it says nothing — never the other language's words (§352). */
export function aboutTextFor(settings: AboutPageSettings, text: AboutText, locale: Locale): RichTextDoc | null {
  const doc = settings[text][locale];
  return doc && hasRichTextContent(doc) ? doc : null;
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

/**
 * The page's two texts saved as one (§28), against the version the form was loaded with: each box the editor's JSON as posted
 * (`richTextBox`: the allowlist and the JSON's length; nothing typed is the empty document), each text in both languages or in
 * neither (§352), the refusal naming the box. Pictures, films and tables are what a custom page may hold, so they are what this
 * one may hold: the text it took over may carry them. A save that changes nothing writes nothing.
 */
export async function saveAboutPageTexts<T extends Record<string, unknown>>(
  db: Database<T>,
  input: { actor: Actor; expectedVersion: number; posted: Readonly<Record<string, unknown>>; now?: Date },
): Promise<AboutPageSettings> {
  if (!canEditAboutPage(input.actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${input.actor.role} may not write the about page`);
  }
  const texts: Record<AboutText, Pair> = { body: { ro: EMPTY_DOC, en: EMPTY_DOC }, roots: { ro: EMPTY_DOC, en: EMPTY_DOC } };
  const unreadable: string[] = [];
  for (const text of ABOUT_TEXTS) {
    for (const language of LANGUAGES) {
      const name = ABOUT_PAGE_FIELDS[text][language];
      const raw = input.posted[name];
      const parsed = richTextBox.safeParse(typeof raw === "string" ? raw : undefined);
      if (parsed.success) texts[text][language] = parsed.data ?? EMPTY_DOC;
      else unreadable.push(name);
    }
  }
  if (unreadable.length > 0) throw new DomainError("VALIDATION_ERROR", "text: not a document the editor writes", unreadable);
  for (const text of ABOUT_TEXTS) {
    const missing = missingLanguage(texts[text], hasRichTextContent);
    if (missing) {
      throw new DomainError("VALIDATION_ERROR", `${text}: written in one language only, ${missing} is empty`, [ABOUT_PAGE_FIELDS[text][missing]]);
    }
  }

  const now = input.now ?? new Date();
  let wrote = false;
  const next = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(platformSettings).where(eq(platformSettings.key, ABOUT_PAGE_SETTING_KEY)).limit(1).for("update");
    const before = row ? parseAboutPageSettings(row.value) : DEFAULT_ABOUT_PAGE;
    if (before.version !== input.expectedVersion) {
      throw new DomainError("CONFLICT", `the about page is at version ${before.version}, the form was loaded at ${input.expectedVersion}`);
    }
    const changed = ABOUT_TEXTS.filter((text) => JSON.stringify(before[text]) !== JSON.stringify(texts[text]));
    if (changed.length === 0) return before;
    const value: AboutPageSettings = { ...before, version: before.version + 1, body: texts.body, roots: texts.roots };
    await tx
      .insert(platformSettings)
      .values({ key: ABOUT_PAGE_SETTING_KEY, value, updatedAt: now, updatedByStaffUserId: input.actor.id })
      .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedAt: now, updatedByStaffUserId: input.actor.id } });
    await recordAuditEvent(tx, {
      actorStaffUserId: input.actor.id,
      action: "about_page.saved",
      entityType: "platform_setting",
      entityId: ABOUT_PAGE_SETTING_ENTITY_ID,
      // Which text changed and whether each is written now — never the words (§12.12).
      metadata: {
        version: value.version,
        changed,
        written: { body: hasRichTextContent(value.body.ro), roots: hasRichTextContent(value.roots.ro) },
      },
      now,
    });
    wrote = true;
    return value;
  });
  if (wrote) revalidatePublicContent("pages");
  return next;
}
