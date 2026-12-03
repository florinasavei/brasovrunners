import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs } from "@/db/schema/audit-logs";
import { platformSettings } from "@/db/schema/platform-settings";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import {
  ABOUT_PAGE_SETTING_ENTITY_ID,
  ABOUT_PAGE_SETTING_KEY,
  aboutPageOnSite,
  aboutTextFor,
  readAboutPageSettings,
  saveAboutPageTexts,
  setAboutPagePublished,
} from "@/modules/content/about/page-settings";
import { EMPTY_DOC } from "@/modules/content/rich-text/domain/schema";
import { deleteMediaAsset, listMediaAssetsForAdmin, ORPHAN_ASSET_DAYS, sweepOrphanAssets } from "@/modules/media/references";
import { uploadBodyImage } from "@/modules/media/service";
import type { StaffRole } from "@/modules/staff-identity/domain/roles";
import { isDomainError } from "@/shared/errors/domain-error";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const box = (text: string) => JSON.stringify(doc(text));
const ALL = {
  bodyRoBody: box("Suntem clubul."),
  bodyEnBody: box("We are the club."),
  rootsRoBody: box("Am pornit în 2025."),
  rootsEnBody: box("We started in 2025."),
};

describe("§1063 «Despre noi»: the standard page, its switch the Administrator's and its two texts in both languages or neither", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  const staff: Partial<Record<StaffRole, StaffUser>> = {};

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
  });
  afterAll(async () => close());
  beforeEach(async () => {
    await resetTables(db);
    for (const role of ["CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN"] as const) {
      [staff[role]] = await db
        .insert(staffUsers)
        .values({ email: `${role.toLowerCase()}@dev.test`, displayName: role, role })
        .returning();
    }
  });

  const actor = (role: StaffRole) => staff[role] as StaffUser;
  const audits = (action: string) =>
    db.select().from(auditLogs).where(and(eq(auditLogs.entityId, ABOUT_PAGE_SETTING_ENTITY_ID), eq(auditLogs.action, action)));
  const refusal = (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error);

  it("is a draft with nothing written while there is no row: off the site, every text empty", async () => {
    const settings = await readAboutPageSettings(db);
    expect(settings).toMatchObject({ status: "DRAFT", version: 1, movedFrom: { ro: null, en: null } });
    expect(aboutPageOnSite(settings)).toBe(false);
    for (const text of ["body", "roots"] as const) {
      expect(aboutTextFor(settings, text, "ro")).toBeNull();
      expect(aboutTextFor(settings, text, "en")).toBeNull();
    }
  });

  it("put on the site and taken off by an Administrator, each audited from → to; publishing leaves the version as it was", async () => {
    await setAboutPagePublished(db, { actor: actor("ADMIN"), published: true });
    const on = await readAboutPageSettings(db);
    expect(on).toMatchObject({ status: "PUBLISHED", version: 1 });
    expect(aboutPageOnSite(on)).toBe(true);
    const [published] = await audits("about_page.published");
    expect(published).toMatchObject({ actorStaffUserId: actor("ADMIN").id, metadataJson: { from: "DRAFT", to: "PUBLISHED" } });
    // Pressing for the state it is already in writes nothing.
    await setAboutPagePublished(db, { actor: actor("ADMIN"), published: true });
    expect(await audits("about_page.published")).toHaveLength(1);

    await setAboutPagePublished(db, { actor: actor("ADMIN"), published: false });
    expect(aboutPageOnSite(await readAboutPageSettings(db))).toBe(false);
    const [unpublished] = await audits("about_page.unpublished");
    expect(unpublished).toMatchObject({ metadataJson: { from: "PUBLISHED", to: "DRAFT" } });
  });

  it("saves both texts in both languages, bumps the version, keeps the state, and audits which text changed — never the words", async () => {
    await setAboutPagePublished(db, { actor: actor("ADMIN"), published: true });
    const saved = await saveAboutPageTexts(db, { actor: actor("COPYWRITER"), expectedVersion: 1, posted: ALL });
    expect(saved).toMatchObject({ status: "PUBLISHED", version: 2 });
    const settings = await readAboutPageSettings(db);
    expect(aboutTextFor(settings, "body", "ro")).toEqual(doc("Suntem clubul."));
    expect(aboutTextFor(settings, "body", "en")).toEqual(doc("We are the club."));
    expect(aboutTextFor(settings, "roots", "ro")).toEqual(doc("Am pornit în 2025."));
    expect(aboutTextFor(settings, "roots", "en")).toEqual(doc("We started in 2025."));
    const [audit] = await audits("about_page.saved");
    expect(audit).toMatchObject({
      actorStaffUserId: actor("COPYWRITER").id,
      metadataJson: { version: 2, changed: ["body", "roots"], written: { body: true, roots: true } },
    });
    expect(JSON.stringify(audit.metadataJson)).not.toMatch(/club|2025/);

    // The same words again write nothing; «Rădăcini» emptied in both languages is a text of its own that changed.
    await saveAboutPageTexts(db, { actor: actor("ADMIN"), expectedVersion: 2, posted: ALL });
    expect(await audits("about_page.saved")).toHaveLength(1);
    await saveAboutPageTexts(db, { actor: actor("ADMIN"), expectedVersion: 2, posted: { ...ALL, rootsRoBody: "", rootsEnBody: "" } });
    const after = await readAboutPageSettings(db);
    expect(after.version).toBe(3);
    expect(after.roots).toEqual({ ro: EMPTY_DOC, en: EMPTY_DOC });
    expect(aboutTextFor(after, "roots", "ro")).toBeNull();
    const [, emptied] = await audits("about_page.saved");
    expect(emptied).toMatchObject({ metadataJson: { version: 3, changed: ["roots"], written: { body: true, roots: false } } });
  });

  it("refuses a text written in one language only, naming the empty box, and writes nothing (§352)", async () => {
    const refused = await refusal(saveAboutPageTexts(db, { actor: actor("ADMIN"), expectedVersion: 1, posted: { ...ALL, rootsEnBody: "" } }));
    expect(isDomainError(refused) && refused.code).toBe("VALIDATION_ERROR");
    expect(isDomainError(refused) && refused.fields).toEqual(["rootsEnBody"]);
    const missingRo = await refusal(saveAboutPageTexts(db, { actor: actor("ADMIN"), expectedVersion: 1, posted: { ...ALL, bodyRoBody: "" } }));
    expect(isDomainError(missingRo) && missingRo.fields).toEqual(["bodyRoBody"]);
    expect(await db.select().from(platformSettings).where(eq(platformSettings.key, ABOUT_PAGE_SETTING_KEY))).toEqual([]);
  });

  it("refuses a box that is not a document the editor writes, naming it", async () => {
    const refused = await refusal(
      saveAboutPageTexts(db, { actor: actor("ADMIN"), expectedVersion: 1, posted: { ...ALL, bodyEnBody: "{not json", rootsRoBody: JSON.stringify({ type: "script" }) } }),
    );
    expect(isDomainError(refused) && refused.code).toBe("VALIDATION_ERROR");
    expect(isDomainError(refused) && refused.fields).toEqual(["bodyEnBody", "rootsRoBody"]);
    expect(await audits("about_page.saved")).toHaveLength(0);
  });

  it("refuses a save against a version another press has moved past (CONFLICT), the newer words kept", async () => {
    await saveAboutPageTexts(db, { actor: actor("COPYWRITER"), expectedVersion: 1, posted: ALL });
    const stale = await refusal(
      saveAboutPageTexts(db, { actor: actor("ADMIN"), expectedVersion: 1, posted: { ...ALL, bodyRoBody: box("Altceva."), bodyEnBody: box("Else.") } }),
    );
    expect(isDomainError(stale) && stale.code).toBe("CONFLICT");
    expect(aboutTextFor(await readAboutPageSettings(db), "body", "ro")).toEqual(doc("Suntem clubul."));
  });

  it("keeps a picture in either text from the sweep, names where it is used, and lets it go once no text holds it", async () => {
    const T0 = new Date("2026-12-03T10:00:00Z");
    const daysLater = (days: number) => new Date(T0.getTime() + days * 24 * 60 * 60_000);
    const image = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#3355aa" } }).jpeg().toBuffer();
    const picture = await uploadBodyImage(db, { actorId: actor("ADMIN").id, file: image, originalFilename: "radacini.jpg", now: T0 });
    const withPicture = (alt: string) =>
      JSON.stringify({ type: "doc", content: [{ type: "image", attrs: { src: picture.src, alt, width: 800, height: 600 } }] });
    await saveAboutPageTexts(db, {
      actor: actor("ADMIN"),
      expectedVersion: 1,
      posted: { ...ALL, rootsRoBody: withPicture("Primul start"), rootsEnBody: withPicture("The first start") },
      now: T0,
    });

    expect(await sweepOrphanAssets(db, daysLater(ORPHAN_ASSET_DAYS * 3))).toBe(0);
    const listed = await listMediaAssetsForAdmin(db, "ro");
    expect(listed.find((row) => row.id === picture.assetId)?.references).toEqual([{ kind: "aboutPage", id: ABOUT_PAGE_SETTING_KEY, title: null }]);
    expect(await refusal(deleteMediaAsset(db, { actor: actor("ADMIN"), assetId: picture.assetId }))).toMatchObject({ code: "VALIDATION_ERROR" });

    await saveAboutPageTexts(db, { actor: actor("ADMIN"), expectedVersion: 2, posted: ALL });
    await sweepOrphanAssets(db, daysLater(ORPHAN_ASSET_DAYS * 3));
    expect(await sweepOrphanAssets(db, daysLater(ORPHAN_ASSET_DAYS * 5))).toBe(1);
  });

  it("the switch refused to every role below the Administrator, the texts to every role but the copywriter's and the Administrator's (BR-REQ-060-01)", async () => {
    for (const role of ["CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV"] as const) {
      const off = await refusal(setAboutPagePublished(db, { actor: actor(role), published: true }));
      expect(isDomainError(off) && off.code, role).toBe("FORBIDDEN");
    }
    for (const role of ["CONTRIBUTOR", "MODERATOR", "DEV"] as const) {
      const words = await refusal(saveAboutPageTexts(db, { actor: actor(role), expectedVersion: 1, posted: ALL }));
      expect(isDomainError(words) && words.code, role).toBe("FORBIDDEN");
    }
    expect(await readAboutPageSettings(db)).toMatchObject({ status: "DRAFT", version: 1 });
    expect(await db.select().from(auditLogs).where(eq(auditLogs.entityId, ABOUT_PAGE_SETTING_ENTITY_ID))).toEqual([]);
  });
});
