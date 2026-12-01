import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/db/schema/audit-logs";
import { platformSettings } from "@/db/schema/platform-settings";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import { readSiteNotice, SITE_NOTICE_SETTING_ENTITY_ID, SITE_NOTICE_SETTING_KEY, updateSiteNotice } from "@/modules/appearance/site-notice";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/** The public cache's expiry, watched: a save must expire the settings every public page reads (§333, §549). */
const cache = vi.hoisted(() => ({ revalidatePublicContent: vi.fn() }));
vi.mock("@/modules/public-cache/cache", () => cache);

/**
 * §1057 — «Anunț fixat» under «Setări» → «Aspect»: one `platform_settings` row, the
 * Administrator's (§450), audited with the words it set, both languages or neither (§352); off with no row.
 */
const NOW = new Date("2026-11-27T09:00:00.000Z");
const TEXT_RO = "COMUNICARE\r\n\r\nUn paragraf.\r\n* https://example.org/club/  ";
const TEXT_EN = "STATEMENT\n\nA paragraph.\n* https://example.org/club/";

describe("the pinned notice setting", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  let admin: StaffUser;
  let organizer: StaffUser;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
  });
  afterAll(async () => close());
  beforeEach(async () => {
    await resetTables(db);
    cache.revalidatePublicContent.mockClear();
    [admin] = await db.insert(staffUsers).values({ email: "admin@dev.test", displayName: "Admin", role: "ADMIN" }).returning();
    [organizer] = await db.insert(staffUsers).values({ email: "org@dev.test", displayName: "Org", role: "MODERATOR" }).returning();
  });

  const auditRows = () => db.select().from(auditLogs).where(eq(auditLogs.action, "site_notice.changed"));

  it("is off until the club saves it on, then on with both texts kept plain, an audit row with the words and the public pages expired", async () => {
    expect(await readSiteNotice(db)).toEqual({ setting: { on: false, open: false, text: { ro: "", en: "" } }, updatedAt: null });

    await updateSiteNotice(db, admin, { on: true, open: false, bodyRo: TEXT_RO, bodyEn: TEXT_EN }, NOW);
    const saved = { on: true, open: false, text: { ro: "COMUNICARE\n\nUn paragraf.\n* https://example.org/club/", en: TEXT_EN } };
    expect(await readSiteNotice(db)).toEqual({ setting: saved, updatedAt: NOW });
    expect(cache.revalidatePublicContent).toHaveBeenCalledTimes(1);
    expect(cache.revalidatePublicContent).toHaveBeenCalledWith("settings");

    const [audit] = await auditRows();
    expect(audit.actorStaffUserId).toBe(admin.id);
    expect(audit.entityType).toBe("platform_setting");
    expect(audit.entityId).toBe(SITE_NOTICE_SETTING_ENTITY_ID);
    expect(audit.metadataJson).toEqual({ from: { on: false, open: false }, to: { on: true, open: false }, text: saved.text });
  });

  it("is switched off on the same row, the text kept for next time", async () => {
    await updateSiteNotice(db, admin, { on: true, open: true, bodyRo: TEXT_RO, bodyEn: TEXT_EN }, NOW);
    await updateSiteNotice(db, admin, { on: false, open: true, bodyRo: TEXT_RO, bodyEn: TEXT_EN }, NOW);
    const { setting } = await readSiteNotice(db);
    expect(setting.on).toBe(false);
    expect(setting.text.en).toBe(TEXT_EN);
    expect(await db.select().from(platformSettings).where(eq(platformSettings.key, SITE_NOTICE_SETTING_KEY))).toHaveLength(1);
    expect(await auditRows()).toHaveLength(2);
  });

  it("is refused to anybody but an Administrator, in one language only, or on with no words — nothing written or expired", async () => {
    await expect(updateSiteNotice(db, organizer, { on: true, open: false, bodyRo: TEXT_RO, bodyEn: TEXT_EN }, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(updateSiteNotice(db, admin, { on: true, open: false, bodyRo: TEXT_RO, bodyEn: "  " }, NOW)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      fields: ["bodyEn"],
    });
    await expect(updateSiteNotice(db, admin, { on: false, open: false, bodyRo: "", bodyEn: TEXT_EN }, NOW)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      fields: ["bodyRo"],
    });
    await expect(updateSiteNotice(db, admin, { on: true, open: false, bodyRo: "", bodyEn: "" }, NOW)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      fields: ["bodyRo", "bodyEn"],
    });
    await expect(updateSiteNotice(db, admin, { on: true, open: false, bodyRo: "x".repeat(5001), bodyEn: TEXT_EN }, NOW)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      fields: ["bodyRo"],
    });
    await expect(updateSiteNotice(db, admin, { on: "on", open: false, bodyRo: TEXT_RO, bodyEn: TEXT_EN }, NOW)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      fields: ["on"],
    });
    expect((await readSiteNotice(db)).updatedAt).toBeNull();
    expect(await auditRows()).toHaveLength(0);
    expect(cache.revalidatePublicContent).not.toHaveBeenCalled();
  });

  it("may be saved off and empty in both languages", async () => {
    await updateSiteNotice(db, admin, { on: false, open: false, bodyRo: "", bodyEn: "" }, NOW);
    expect((await readSiteNotice(db)).setting).toEqual({ on: false, open: false, text: { ro: "", en: "" } });
  });
});
