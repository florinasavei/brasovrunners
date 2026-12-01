import { eq } from "drizzle-orm";
import { platformSettings } from "@/db/schema/platform-settings";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { recordAuditEvent } from "@/modules/audit/repository";
import { EMPTY_DOC, hasRichTextContent, type RichTextDoc, richTextToPlainText } from "@/modules/content/rich-text/domain/schema";
import { hasTable, richTextBox } from "@/modules/content/team/fields";
import { revalidatePublicContent } from "@/modules/public-cache/cache";
import { canManageClubSettings } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import { isWrittenText, missingLanguage, type TextLanguage } from "@/shared/forms/both-languages";
import {
  DEFAULT_SITE_NOTICE_SETTING,
  normalizeNoticeTitle,
  parseSiteNotice,
  SITE_NOTICE_FIELDS,
  SITE_NOTICE_MAX,
  SITE_NOTICE_TITLE_MAX,
  type SiteNoticeSetting,
  siteNoticeSchema,
} from "./domain/site-notice";

/**
 * «Anunț fixat» (§1057): one `platform_settings` row, written by an Administrator under «Setări» →
 * «Aspect», audited with the words it set, read by the «Alergări» page through the public cache
 * (§333). No migration: the settings table takes any key (§100), and a row of the first shape reads
 * as the new one (§1059, `parseSiteNotice`).
 */

export const SITE_NOTICE_SETTING_KEY = "siteNotice";
/** The audit row's fixed entity id for this key — one per key, never reused. */
export const SITE_NOTICE_SETTING_ENTITY_ID = "00000000-0000-4000-8000-00000000e0ff";

export type SiteNoticeState = { setting: SiteNoticeSetting; updatedAt: Date | null };

const LANGUAGES = ["ro", "en"] as const;
const TITLE_FIELD = SITE_NOTICE_FIELDS.title;
const BODY_FIELD = SITE_NOTICE_FIELDS.body;

/** The notice in force: off with no row (`updatedAt: null`), or with a value this code cannot read. */
export async function readSiteNotice<T extends Record<string, unknown>>(db: Database<T>): Promise<SiteNoticeState> {
  const [row] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.key, SITE_NOTICE_SETTING_KEY))
    .limit(1);
  if (!row) return { setting: DEFAULT_SITE_NOTICE_SETTING, updatedAt: null };
  return { setting: parseSiteNotice(row.value), updatedAt: row.updatedAt };
}

/**
 * The editor's JSON as posted (§1059), read by the box every rich text is read by (`richTextBox`: the
 * allowlist and the JSON's length): nothing typed is the empty document; anything it refuses is null.
 */
function editorDoc(value: unknown): RichTextDoc | null {
  const parsed = richTextBox.safeParse(value ?? undefined);
  return parsed.success ? (parsed.data ?? EMPTY_DOC) : null;
}

/**
 * Words only (§1059): a picture, a film or a table — none on the editor's bar here, but a paste can bring
 * a picture or a table in — is refused at the save, as the other boxes of words refuse them.
 */
function holdsMoreThanWords(doc: RichTextDoc): boolean {
  return hasTable(doc) || (doc.content ?? []).some((block) => block.type === "image" || block.type === "youtube");
}

/**
 * Saves the notice: two ticks, a title of one line and a text from the rich-text editor in each
 * language (§1059). A club setting (§450): the Administrator's, asserted here as well as at the action.
 * Both languages or neither, the title and the text each (§352), and a title in both before it can
 * be on; a text may be empty, a title alone. Expires the public cache's settings, so the next page
 * view wears the notice as saved, or none.
 */
export async function updateSiteNotice<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: Pick<StaffUser, "id" | "role">,
  rawInput: unknown,
  now: Date,
): Promise<SiteNoticeState> {
  if (!canManageClubSettings(actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${actor.role} may not change the site's notice`);
  }
  const raw = rawInput && typeof rawInput === "object" ? (rawInput as Record<string, unknown>) : {};
  if (typeof raw.on !== "boolean") throw new DomainError("VALIDATION_ERROR", "on: not a tick", ["on"]);
  if (typeof raw.open !== "boolean") throw new DomainError("VALIDATION_ERROR", "open: not a tick", ["open"]);
  const title: Record<TextLanguage, string> = {
    ro: typeof raw.titleRo === "string" ? normalizeNoticeTitle(raw.titleRo) : "",
    en: typeof raw.titleEn === "string" ? normalizeNoticeTitle(raw.titleEn) : "",
  };
  const posted: Record<TextLanguage, unknown> = { ro: raw.bodyRo, en: raw.bodyEn };
  const body: Record<TextLanguage, RichTextDoc> = { ro: EMPTY_DOC, en: EMPTY_DOC };
  const unreadable: TextLanguage[] = [];
  for (const language of LANGUAGES) {
    const doc = editorDoc(posted[language]);
    if (doc) body[language] = doc;
    else unreadable.push(language);
  }
  if (unreadable.length > 0) {
    throw new DomainError("VALIDATION_ERROR", "body: not a document the editor writes", unreadable.map((language) => BODY_FIELD[language]));
  }
  const notWords = LANGUAGES.filter((language) => holdsMoreThanWords(body[language]));
  if (notWords.length > 0) {
    throw new DomainError("VALIDATION_ERROR", "body: words only, no picture, film or table", notWords.map((language) => BODY_FIELD[language]));
  }
  const titleTooLong = LANGUAGES.filter((language) => title[language].length > SITE_NOTICE_TITLE_MAX);
  if (titleTooLong.length > 0) {
    throw new DomainError("VALIDATION_ERROR", `title: longer than ${SITE_NOTICE_TITLE_MAX} characters`, titleTooLong.map((language) => TITLE_FIELD[language]));
  }
  const text: Record<TextLanguage, string> = { ro: richTextToPlainText(body.ro), en: richTextToPlainText(body.en) };
  const tooLong = LANGUAGES.filter((language) => text[language].length > SITE_NOTICE_MAX);
  if (tooLong.length > 0) {
    throw new DomainError("VALIDATION_ERROR", `text: longer than ${SITE_NOTICE_MAX} characters`, tooLong.map((language) => BODY_FIELD[language]));
  }
  const titleMissing = missingLanguage(title, isWrittenText);
  if (titleMissing) {
    throw new DomainError("VALIDATION_ERROR", `title: written in one language only, ${titleMissing} is empty`, [TITLE_FIELD[titleMissing]]);
  }
  const bodyMissing = missingLanguage(body, hasRichTextContent);
  if (bodyMissing) {
    throw new DomainError("VALIDATION_ERROR", `text: written in one language only, ${bodyMissing} is empty`, [BODY_FIELD[bodyMissing]]);
  }
  if (raw.on && !isWrittenText(title.ro)) {
    throw new DomainError("VALIDATION_ERROR", "title: a notice that is on needs its title", [TITLE_FIELD.ro, TITLE_FIELD.en]);
  }
  const parsed = siteNoticeSchema.safeParse({ on: raw.on, open: raw.open, title, body });
  if (!parsed.success) {
    throw new DomainError("VALIDATION_ERROR", "notice: not a setting this code can store", [TITLE_FIELD.ro]);
  }
  const next: SiteNoticeSetting = parsed.data;

  const before = await readSiteNotice(db);
  await db.transaction(async (tx) => {
    await tx
      .insert(platformSettings)
      .values({ key: SITE_NOTICE_SETTING_KEY, value: next, updatedAt: now, updatedByStaffUserId: actor.id })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: { value: next, updatedAt: now, updatedByStaffUserId: actor.id },
      });
    await recordAuditEvent(tx, {
      actorStaffUserId: actor.id,
      action: "site_notice.changed",
      entityType: "platform_setting",
      entityId: SITE_NOTICE_SETTING_ENTITY_ID,
      // The words it set, so the trail says what the site said from when: a public text, never an address.
      metadata: { from: { on: before.setting.on, open: before.setting.open }, to: { on: next.on, open: next.open }, title: next.title, text },
      now,
    });
  });
  // Every public page reads the notice from the public cache (§333).
  revalidatePublicContent("settings");
  return { setting: next, updatedAt: now };
}
