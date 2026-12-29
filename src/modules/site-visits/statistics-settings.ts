import { eq } from "drizzle-orm";
import { z } from "zod";
import { platformSettings } from "@/db/schema/platform-settings";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { recordAuditEvent } from "@/modules/audit/repository";
import { revalidatePublicContent } from "@/modules/public-cache/cache";
import { canPublishStatisticsPage } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";

/**
 * «Statistici» on the site or off it (§1134): one `platform_settings` row, like «Unelte»'s (§926), and the club's only choice about the
 * page. No row, or an unreadable one, is a DRAFT: figures nobody chose to show are not shown. Published is not yet on the site: the
 * privacy notice in force has to name the page too (`statistics-on-site.ts`).
 */
export const STATISTICS_PAGE_SETTING_KEY = "statisticsPage";
/** `audit_logs.entity_id` for this setting, fixed and never reused (§164). */
export const STATISTICS_PAGE_SETTING_ENTITY_ID = "00000000-0000-4000-8000-00000000e0fd";

export type StatisticsPageStatus = "DRAFT" | "PUBLISHED";

const storedSchema = z.object({ status: z.enum(["DRAFT", "PUBLISHED"]) });

export function parseStatisticsPageStatus(value: unknown): StatisticsPageStatus {
  const parsed = storedSchema.safeParse(value);
  return parsed.success ? parsed.data.status : "DRAFT";
}

export async function readStatisticsPageStatus<T extends Record<string, unknown>>(db: Database<T>): Promise<StatisticsPageStatus> {
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, STATISTICS_PAGE_SETTING_KEY)).limit(1);
  return parseStatisticsPageStatus(row?.value);
}

/** «Publică pagina» / «Retrage de pe site»: the Administrator's (§201), audited; a press for the state it is already in writes nothing. */
export async function setStatisticsPagePublished<T extends Record<string, unknown>>(
  db: Database<T>,
  { actor, published, now = new Date() }: { actor: Pick<StaffUser, "id" | "role">; published: boolean; now?: Date },
): Promise<void> {
  if (!canPublishStatisticsPage(actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${actor.role} may not publish the statistics page`);
  }
  const status: StatisticsPageStatus = published ? "PUBLISHED" : "DRAFT";
  const wrote = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(platformSettings).where(eq(platformSettings.key, STATISTICS_PAGE_SETTING_KEY)).limit(1).for("update");
    const before = parseStatisticsPageStatus(row?.value);
    if (before === status) return false;
    const change = { value: { status }, updatedAt: now, updatedByStaffUserId: actor.id };
    await tx
      .insert(platformSettings)
      .values({ key: STATISTICS_PAGE_SETTING_KEY, ...change })
      .onConflictDoUpdate({ target: platformSettings.key, set: change });
    await recordAuditEvent(tx, {
      actorStaffUserId: actor.id,
      action: published ? "statistics_page.published" : "statistics_page.unpublished",
      entityType: "platform_setting",
      entityId: STATISTICS_PAGE_SETTING_ENTITY_ID,
      metadata: { from: before, to: status },
      now,
    });
    return true;
  });
  // The page and the footer's link read the row from the public cache under `pages` (§333).
  if (wrote) revalidatePublicContent("pages");
}
