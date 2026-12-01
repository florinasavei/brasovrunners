import { eq } from "drizzle-orm";
import { platformSettings } from "@/db/schema/platform-settings";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { recordAuditEvent } from "@/modules/audit/repository";
import { revalidatePublicContent } from "@/modules/public-cache/cache";
import { canManageClubSettings } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import { isWrittenText, missingLanguage, type TextLanguage } from "@/shared/forms/both-languages";
import {
  DEFAULT_SITE_NOTICE_SETTING,
  normalizeNoticeText,
  parseSiteNotice,
  SITE_NOTICE_MAX,
  type SiteNoticeSetting,
  siteNoticeSchema,
} from "./domain/site-notice";

/**
 * «Anunț fixat» (§1057): one `platform_settings` row, written by an Administrator under «Setări» →
 * «Aspect», audited with the text it set, read by the «Alergări» page through the public cache
 * (§333). No migration: the settings table takes any key (§100).
 */

export const SITE_NOTICE_SETTING_KEY = "siteNotice";
/** The audit row's fixed entity id for this key — one per key, never reused. */
export const SITE_NOTICE_SETTING_ENTITY_ID = "00000000-0000-4000-8000-00000000e0ff";

export type SiteNoticeState = { setting: SiteNoticeSetting; updatedAt: Date | null };

/** The form's box for each language's text: a pair «Tradu cardul» already translates (`translate/domain/fields.ts`). */
const TEXT_FIELD: Record<TextLanguage, string> = { ro: "bodyRo", en: "bodyEn" };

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
 * Saves the notice. A club setting (§450): the Administrator's, asserted here as well as at the
 * action. Both languages or neither (§352), and words in both before it can be on. Expires the
 * public cache's settings, so the next page view wears the notice as saved, or none.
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
  const raw = rawInput && typeof rawInput === "object" ? (rawInput as { on?: unknown; open?: unknown; bodyRo?: unknown; bodyEn?: unknown }) : {};
  if (typeof raw.on !== "boolean") throw new DomainError("VALIDATION_ERROR", "on: not a tick", ["on"]);
  if (typeof raw.open !== "boolean") throw new DomainError("VALIDATION_ERROR", "open: not a tick", ["open"]);
  const text: Record<TextLanguage, string> = {
    ro: typeof raw.bodyRo === "string" ? normalizeNoticeText(raw.bodyRo) : "",
    en: typeof raw.bodyEn === "string" ? normalizeNoticeText(raw.bodyEn) : "",
  };
  const tooLong = (["ro", "en"] as const).filter((language) => text[language].length > SITE_NOTICE_MAX);
  if (tooLong.length > 0) {
    throw new DomainError("VALIDATION_ERROR", `text: longer than ${SITE_NOTICE_MAX} characters`, tooLong.map((language) => TEXT_FIELD[language]));
  }
  const missing = missingLanguage(text, isWrittenText);
  if (missing) {
    throw new DomainError("VALIDATION_ERROR", `text: written in one language only, ${missing} is empty`, [TEXT_FIELD[missing]]);
  }
  if (raw.on && !isWrittenText(text.ro)) {
    throw new DomainError("VALIDATION_ERROR", "text: a notice that is on needs its words", [TEXT_FIELD.ro, TEXT_FIELD.en]);
  }
  const parsed = siteNoticeSchema.safeParse({ on: raw.on, open: raw.open, text });
  if (!parsed.success) {
    throw new DomainError("VALIDATION_ERROR", "notice: not a setting this code can store", [TEXT_FIELD.ro]);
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
      metadata: { from: { on: before.setting.on, open: before.setting.open }, to: { on: next.on, open: next.open }, text: next.text },
      now,
    });
  });
  // Every public page reads the notice from the public cache (§333).
  revalidatePublicContent("settings");
  return { setting: next, updatedAt: now };
}
