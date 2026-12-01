import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/db/schema/audit-logs";
import { platformSettings } from "@/db/schema/platform-settings";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import { readSiteNotice, SITE_NOTICE_SETTING_ENTITY_ID, SITE_NOTICE_SETTING_KEY, updateSiteNotice } from "@/modules/appearance/site-notice";
import { EMPTY_DOC } from "@/modules/content/rich-text/domain/schema";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/** The public cache's expiry, watched: a save must expire the settings every public page reads (§333, §549). */
const cache = vi.hoisted(() => ({ revalidatePublicContent: vi.fn() }));
vi.mock("@/modules/public-cache/cache", () => cache);

/**
 * §1057, §1059 — «Anunț fixat» under «Setări» → «Aspect»: one `platform_settings` row, the
 * Administrator's (§450), audited with the words it set; a title of one line and the rich-text
 * editor's document in each language, each both languages or neither (§352); off with no row; and the
 * row of the first shape, saved before the editor, read as the new one.
 */
const NOW = new Date("2026-11-27T09:00:00.000Z");

const LINK = "https://example.org/club/";
/** A paragraph and a list with a link, as the editor posts it — Tiptap's `target`, `rel` and `class` on the link included. */
const posted = (words: string) =>
  JSON.stringify({
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: words }] },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: LINK, marks: [{ type: "link", attrs: { href: LINK, target: "_blank", rel: "noopener noreferrer nofollow", class: null } }] }],
              },
            ],
          },
        ],
      },
    ],
  });
/** The same document as the allowlist keeps it: the link's address alone. */
const kept = (words: string) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: words }] },
    {
      type: "bulletList",
      content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: LINK, marks: [{ type: "link", attrs: { href: LINK } }] }] }] }],
    },
  ],
});
const words = (text: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
/** Blocks the editor's allowlist takes and a notice does not (§1059) — what a paste can bring in. */
const one = (block: Record<string, unknown>) => JSON.stringify({ type: "doc", content: [block] });
const TABLE = one({ type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }] }] }] });
const PICTURE = one({ type: "image", attrs: { src: "/api/media/00000000-0000-4000-8000-000000000001/web.webp" } });
const FILM = one({ type: "youtube", attrs: { videoId: "dQw4w9WgXcQ" } });

const INPUT = { on: true, open: false, titleRo: "  COMUNICARE\r\n OFICIALĂ ", titleEn: "STATEMENT", bodyRo: posted("Un paragraf."), bodyEn: posted("A paragraph.") };
const SAVED = {
  on: true,
  open: false,
  title: { ro: "COMUNICARE OFICIALĂ", en: "STATEMENT" },
  body: { ro: kept("Un paragraf."), en: kept("A paragraph.") },
};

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

  it("is off until the club saves it on, then on with its titles on one line, the documents as the allowlist keeps them, an audit row with the words and the public pages expired", async () => {
    expect(await readSiteNotice(db)).toEqual({
      setting: { on: false, open: false, title: { ro: "", en: "" }, body: { ro: EMPTY_DOC, en: EMPTY_DOC } },
      updatedAt: null,
    });

    await updateSiteNotice(db, admin, INPUT, NOW);
    expect(await readSiteNotice(db)).toEqual({ setting: SAVED, updatedAt: NOW });
    expect(cache.revalidatePublicContent).toHaveBeenCalledTimes(1);
    expect(cache.revalidatePublicContent).toHaveBeenCalledWith("settings");

    const [audit] = await auditRows();
    expect(audit.actorStaffUserId).toBe(admin.id);
    expect(audit.entityType).toBe("platform_setting");
    expect(audit.entityId).toBe(SITE_NOTICE_SETTING_ENTITY_ID);
    expect(audit.metadataJson).toEqual({
      from: { on: false, open: false },
      to: { on: true, open: false },
      title: SAVED.title,
      text: { ro: `Un paragraf.\n${LINK}`, en: `A paragraph.\n${LINK}` },
    });
  });

  it("is switched off on the same row, the words kept for next time", async () => {
    await updateSiteNotice(db, admin, { ...INPUT, open: true }, NOW);
    await updateSiteNotice(db, admin, { ...INPUT, on: false, open: true }, NOW);
    const { setting } = await readSiteNotice(db);
    expect(setting).toEqual({ ...SAVED, on: false, open: true });
    expect(await db.select().from(platformSettings).where(eq(platformSettings.key, SITE_NOTICE_SETTING_KEY))).toHaveLength(1);
    expect(await auditRows()).toHaveLength(2);
  });

  it("keeps a title alone: no text, or the editor's empty paragraph, in both languages", async () => {
    const empty = { type: "doc", content: [{ type: "paragraph" }] };
    await updateSiteNotice(db, admin, { on: true, open: false, titleRo: "Doar titlul", titleEn: "Title only", bodyRo: "", bodyEn: JSON.stringify(empty) }, NOW);
    expect((await readSiteNotice(db)).setting).toEqual({
      on: true,
      open: false,
      title: { ro: "Doar titlul", en: "Title only" },
      body: { ro: EMPTY_DOC, en: empty },
    });
  });

  it("is refused to anybody but an Administrator, with a text the editor did not write or more than words, in one language only, too long, or on with no title — nothing written or expired", async () => {
    const refusal = (input: Record<string, unknown>, fields: string[]) =>
      expect(updateSiteNotice(db, admin, { ...INPUT, ...input }, NOW)).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields });

    await expect(updateSiteNotice(db, organizer, INPUT, NOW)).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Not the editor's JSON, or a document its allowlist refuses: a link that would run script.
    await refusal({ bodyRo: "{not json" }, ["bodyRoBody"]);
    await refusal({ bodyEn: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }] }) }, ["bodyEnBody"]);
    await refusal({ bodyRo: JSON.stringify({ type: "doc", content: [{ type: "script", text: "alert(1)" }] }), bodyEn: "[]" }, ["bodyRoBody", "bodyEnBody"]);
    // Past the length of every rich text's JSON (200 000 characters), even of empty paragraphs.
    const huge = JSON.stringify({ type: "doc", content: Array.from({ length: 12_000 }, () => ({ type: "paragraph" })) });
    await refusal({ bodyRo: huge, bodyEn: huge }, ["bodyRoBody", "bodyEnBody"]);
    // Words only: a table, a picture or a film, the box that holds it named.
    await refusal({ bodyRo: TABLE }, ["bodyRoBody"]);
    await refusal({ bodyEn: PICTURE }, ["bodyEnBody"]);
    await refusal({ bodyRo: FILM, bodyEn: FILM }, ["bodyRoBody", "bodyEnBody"]);
    // One language only, the empty box named.
    await refusal({ titleEn: "  " }, ["titleEn"]);
    await refusal({ bodyEn: "" }, ["bodyEnBody"]);
    await refusal({ bodyRo: JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] }) }, ["bodyRoBody"]);
    // On with no title, in either language.
    await refusal({ titleRo: "", titleEn: "", bodyRo: "", bodyEn: "" }, ["titleRo", "titleEn"]);
    // Too long: a title past 200 characters, a text past 5000 in its words.
    await refusal({ titleRo: "x".repeat(201) }, ["titleRo"]);
    await refusal({ bodyRo: words("x".repeat(5001)) }, ["bodyRoBody"]);
    // A tick that is not one.
    await refusal({ on: "on" }, ["on"]);
    await refusal({ open: undefined }, ["open"]);

    expect((await readSiteNotice(db)).updatedAt).toBeNull();
    expect(await auditRows()).toHaveLength(0);
    expect(cache.revalidatePublicContent).not.toHaveBeenCalled();
  });

  it("may be saved off and empty in both languages", async () => {
    await updateSiteNotice(db, admin, { on: false, open: false, titleRo: "", titleEn: "", bodyRo: "", bodyEn: "" }, NOW);
    expect((await readSiteNotice(db)).setting).toEqual({ on: false, open: false, title: { ro: "", en: "" }, body: { ro: EMPTY_DOC, en: EMPTY_DOC } });
  });

  it("reads the row production saved before the editor as a title and a document, until the next save writes the new shape", async () => {
    await db.insert(platformSettings).values({
      key: SITE_NOTICE_SETTING_KEY,
      value: { on: true, open: false, text: { ro: `COMUNICARE OFICIALĂ\n\nUn paragraf.\n* ${LINK}`, en: `STATEMENT\n\nA paragraph.\n* ${LINK}` } },
      updatedAt: NOW,
    });
    expect(await readSiteNotice(db)).toEqual({ setting: SAVED, updatedAt: NOW });

    await updateSiteNotice(db, admin, { ...INPUT, on: false }, NOW);
    const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, SITE_NOTICE_SETTING_KEY));
    expect(row.value).toEqual({ ...SAVED, on: false });
    const [audit] = await auditRows();
    expect(audit.metadataJson).toMatchObject({ from: { on: true, open: false }, to: { on: false, open: false } });
  });
});
