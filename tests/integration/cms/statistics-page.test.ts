import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/db/schema/audit-logs";
import { platformSettings } from "@/db/schema/platform-settings";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import type { StaffRole } from "@/modules/staff-identity/domain/roles";
import {
  readStatisticsPageStatus,
  setStatisticsPagePublished,
  STATISTICS_PAGE_SETTING_ENTITY_ID,
  STATISTICS_PAGE_SETTING_KEY,
} from "@/modules/site-visits/statistics-settings";
import { isDomainError } from "@/shared/errors/domain-error";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

const expired = vi.hoisted(() => ({ kinds: [] as string[] }));
vi.mock("@/modules/public-cache/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/public-cache/cache")>()),
  revalidatePublicContent: (...kinds: string[]) => {
    expired.kinds.push(...kinds);
  },
}));

describe("BR-REQ-060-01 §1134 «Statistici»: the page's switch, the Administrator's", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  const staff: Partial<Record<StaffRole, StaffUser>> = {};

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
  });
  afterAll(async () => close());
  beforeEach(async () => {
    await resetTables(db);
    expired.kinds = [];
    for (const role of ["DEV", "COPYWRITER", "MODERATOR", "ADMIN", "SUPERADMIN"] as const) {
      [staff[role]] = await db
        .insert(staffUsers)
        .values({ email: `${role.toLowerCase()}@dev.test`, displayName: role, role })
        .returning();
    }
  });

  const actor = (role: StaffRole) => staff[role] as StaffUser;
  const audits = (action: string) =>
    db.select().from(auditLogs).where(and(eq(auditLogs.entityId, STATISTICS_PAGE_SETTING_ENTITY_ID), eq(auditLogs.action, action)));

  it("is off the site with no row; put on and taken off by an Administrator, each audited from → to and shown at once", async () => {
    expect(await readStatisticsPageStatus(db)).toBe("DRAFT");
    await setStatisticsPagePublished(db, { actor: actor("ADMIN"), published: true });
    expect(await readStatisticsPageStatus(db)).toBe("PUBLISHED");
    const [on] = await audits("statistics_page.published");
    expect(on).toMatchObject({ entityType: "platform_setting", actorStaffUserId: actor("ADMIN").id, metadataJson: { from: "DRAFT", to: "PUBLISHED" } });
    expect(expired.kinds).toEqual(["pages"]);

    await setStatisticsPagePublished(db, { actor: actor("SUPERADMIN"), published: false });
    expect(await readStatisticsPageStatus(db)).toBe("DRAFT");
    const [off] = await audits("statistics_page.unpublished");
    expect(off).toMatchObject({ actorStaffUserId: actor("SUPERADMIN").id, metadataJson: { from: "PUBLISHED", to: "DRAFT" } });
    expect(expired.kinds).toEqual(["pages", "pages"]);
  });

  it("writes nothing for a press that asks for the state it is in: no row, no audit, no page made again", async () => {
    await setStatisticsPagePublished(db, { actor: actor("ADMIN"), published: false });
    expect(await db.select().from(platformSettings).where(eq(platformSettings.key, STATISTICS_PAGE_SETTING_KEY))).toEqual([]);
    expect(expired.kinds).toEqual([]);
    await setStatisticsPagePublished(db, { actor: actor("ADMIN"), published: true });
    await setStatisticsPagePublished(db, { actor: actor("ADMIN"), published: true });
    expect(await audits("statistics_page.published")).toHaveLength(1);
    expect(expired.kinds).toEqual(["pages"]);
  });

  it("is refused to every other role, with nothing written", async () => {
    for (const role of ["DEV", "COPYWRITER", "MODERATOR"] as const) {
      const refused = await setStatisticsPagePublished(db, { actor: actor(role), published: true }).then(() => null, (error: unknown) => error);
      expect(isDomainError(refused) && refused.code, role).toBe("FORBIDDEN");
    }
    expect(await readStatisticsPageStatus(db)).toBe("DRAFT");
    expect(expired.kinds).toEqual([]);
  });
});
