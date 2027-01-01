import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { asc, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/db/schema/audit-logs";
import { events, eventTranslations } from "@/db/schema/events";
import { faqQuestions } from "@/db/schema/faq";
import { mediaAssets } from "@/db/schema/gallery";
import { pageTranslations } from "@/db/schema/pages";
import { platformSettings } from "@/db/schema/platform-settings";
import { shopProducts } from "@/db/schema/shop";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import { teamMembers, teamPageBoxes } from "@/db/schema/team";
import { HOME_PAGE_SETTING_KEY } from "@/modules/appearance/domain/home-page";
import { TEAM_PAGE_SETTING_KEY } from "@/modules/content/team/page-settings";
import { createPage } from "@/modules/content/pages/service";
import { azureKeyPrefixOf, isAzureKeyPrefix, ladderKeyPrefixOf, ladderWidths } from "@/modules/media/ladder";
import { posterKeyPrefix } from "@/modules/media/video-poster";
import { runRegistrationMaintenance } from "@/modules/registrations/maintenance";
import { isDomainError } from "@/shared/errors/domain-error";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-054-01 (§1186, amending §430 and §1142) — every picture on Azure: the maintenance run moves what is still on Cloudflare.
 *
 * The two places have two hosts, as on the live site, so the test's addresses do too: what a text must end with is the whole new address.
 */
const BUCKET = "https://bucket.example";
const CONTAINER = "https://account.example/pictures";
const ready = vi.hoisted(() => ({ azure: true }));
vi.mock("@/modules/media/storage", async (original) => {
  const real = await original<typeof import("@/modules/media/storage")>();
  const { isAzureKeyPrefix: onAzure } = await import("@/modules/media/ladder");
  return {
    ...real,
    isAzureStoreReady: () => ready.azure,
    bodyImageSrc: (key: string) => `${onAzure(key.split("/")[1]) ? CONTAINER : BUCKET}/${key}`,
  };
});
const { movePicturesToAzure } = await import("@/modules/media/move-to-azure");
const { deleteMediaAsset, listMediaAssetsForAdmin, storedMediaBytes, sweepOrphanAssets } = await import("@/modules/media/references");
const { newAssetKeyPrefix } = await import("@/modules/media/service");
const { assetObjectKeys, bodyImageSrc, getStorage, objectKey, readLocalObject } = await import("@/modules/media/storage");

const T0 = new Date("2027-01-01T10:00:00.000Z");
const WIDTH = 800;
const addressOf = (keyPrefix: string) => bodyImageSrc(objectKey(keyPrefix, "web"));
const bytesAt = async (keyPrefix: string, variant: "web" | "thumb" | number) => (await readLocalObject(objectKey(keyPrefix, variant)))?.body ?? null;
const docWith = (src: string) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Cine suntem" }] },
    { type: "image", attrs: { src, alt: "Echipa", width: WIDTH, height: 600 } },
  ],
});

describe("BR-REQ-054-01 (§1186) every picture on Azure", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  let admin: StaffUser;
  const run = (options: { budgetMs?: number; clock?: () => number } = {}) => movePicturesToAzure(db, { now: T0, ...options });
  const prefixOf = async (id: string) => (await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)))[0]?.keyPrefix;

  /** A picture as the site stored one on Cloudflare: with its ladder (version 8), or from before it (version 4). */
  async function onCloudflare(options: { ladder?: boolean; files?: boolean; minutes?: number } = {}) {
    const keyPrefix = options.ladder === false ? randomUUID() : ladderKeyPrefixOf(randomUUID());
    const master = await sharp({ create: { width: WIDTH, height: 600, channels: 3, background: "#2255ee" } }).webp({ quality: 88 }).toBuffer();
    if (options.files !== false) {
      await getStorage().put(objectKey(keyPrefix, "web"), master, "image/webp");
      // Each file its own bytes, so a copy that took the wrong one shows.
      for (const variant of ["thumb", ...(options.ladder === false ? [] : ladderWidths(WIDTH))] as const)
        await getStorage().put(objectKey(keyPrefix, variant), Buffer.from(`${keyPrefix} ${variant}`), "image/webp");
    }
    const at = new Date(T0.getTime() + (options.minutes ?? 0) * 60_000);
    const [row] = await db
      .insert(mediaAssets)
      .values({ keyPrefix, originalFilename: "poza.jpg", width: WIDTH, height: 600, byteSize: master.byteLength, createdAt: at, lastReferencedAt: at })
      .returning();
    return { id: row.id, old: keyPrefix, next: azureKeyPrefixOf(keyPrefix), master };
  }

  const pageWith = (body: string, slug: string) =>
    createPage(db, {
      actor: admin,
      fields: { translations: { ro: { slug, title: "Despre", body, seoTitle: "", seoDescription: "" }, en: { slug: `${slug}-en`, title: "About", body: "", seoTitle: "", seoDescription: "" } } },
      now: T0,
    });

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
  });
  afterAll(async () => close());
  beforeEach(async () => {
    ready.azure = true;
    await resetTables(db);
    [admin] = await db.insert(staffUsers).values({ email: "admin@dev.test", displayName: "Admin", role: "ADMIN" }).returning();
  });

  it("keeps a new picture on Azure, and in the bucket where the site has no container", () => {
    expect(isAzureKeyPrefix(newAssetKeyPrefix())).toBe(true);
    ready.azure = false;
    expect(isAzureKeyPrefix(newAssetKeyPrefix())).toBe(false);
  });

  it("copies a picture's files as they are, leaves the old ones, and says so once in the trail", async () => {
    const picture = await onCloudflare();
    expect(await storedMediaBytes(db)).toBe(picture.master.byteLength);
    expect(await run()).toBe(1);

    expect(await prefixOf(picture.id)).toBe(picture.next);
    expect((await bytesAt(picture.next, "web"))?.equals(picture.master)).toBe(true);
    for (const variant of ["thumb", ...ladderWidths(WIDTH)] as const) expect((await bytesAt(picture.next, variant))?.toString(), String(variant)).toBe(`${picture.old} ${variant}`);
    // An address copied out of the site does not break.
    expect(await bytesAt(picture.old, "web")).not.toBeNull();
    // The bucket's line on «Costuri» counts what is still in it.
    expect(await storedMediaBytes(db)).toBe(0);

    const [audit] = await db.select().from(auditLogs).where(eq(auditLogs.action, "media.moved_to_azure"));
    expect(audit).toMatchObject({ actorStaffUserId: null, entityType: "media_asset", entityId: null, metadataJson: { moved: 1, left: 0 } });
    // Nothing left: nothing moved, nothing written.
    expect(await run()).toBe(0);
    expect(await db.select().from(auditLogs).where(eq(auditLogs.action, "media.moved_to_azure"))).toHaveLength(1);
  });

  it("gives a picture from before the ladder, or with a file missing, its smaller ones on the way", async () => {
    const older = await onCloudflare({ ladder: false });
    const incomplete = await onCloudflare({ minutes: 1 });
    await getStorage().delete(objectKey(incomplete.old, 480));
    expect(await run()).toBe(2);
    for (const { next, master } of [older, incomplete]) {
      expect((await bytesAt(next, "web"))?.equals(master)).toBe(true);
      for (const width of ladderWidths(WIDTH)) expect((await sharp((await bytesAt(next, width))!).metadata()).width).toBe(width);
    }
  });

  it("rewrites the whole address in every text that carries it, and an editor open on one is refused at save", async () => {
    const picture = await onCloudflare();
    const other = await onCloudflare({ files: false, minutes: 1 });
    const doc = docWith(addressOf(picture.old));
    const page = await pageWith(JSON.stringify(doc), "despre");
    const [event] = await db
      .insert(events)
      .values({ type: "GROUP_RUN", startsAt: T0, timezone: "Europe/Bucharest", locationName: "Parcul Tractorul", bibDesign: { header: { src: addressOf(picture.old) } }, badgeDesign: { header: { src: addressOf(picture.old) } } })
      .returning();
    await db.insert(eventTranslations).values([
      { eventId: event.id, locale: "ro", slug: "alergare", title: "Alergare", bodyJson: doc, excerptJson: doc, rulesJson: doc, scheduleJson: doc, routeDescriptionJson: doc },
      // The other language carries another picture, whose files are missing: it keeps its address and its version.
      { eventId: event.id, locale: "en", slug: "run", title: "Run", bodyJson: docWith(addressOf(other.old)) },
    ]);
    await db.insert(teamMembers).values({ name: "Ana", position: 1, bioRoJson: doc, bioEnJson: doc });
    await db.insert(teamPageBoxes).values({ titleRo: "Parteneri", titleEn: "Partners", position: 1, bodyRoJson: doc, bodyEnJson: doc });
    await db.insert(faqQuestions).values({ questionRo: "Unde?", questionEn: "Where?", answerRoJson: doc, answerEnJson: doc, answerRo: "Aici", answerEn: "Here", position: 1 });
    await db.insert(shopProducts).values({ titleRo: "Tricou", titleEn: "T-shirt", descriptionRoJson: doc, descriptionEnJson: doc, priceBani: 4500, position: 1 });
    await db.insert(platformSettings).values([
      { key: TEAM_PAGE_SETTING_KEY, value: { status: "PUBLISHED", introRoJson: doc, introEnJson: null } },
      // The home page keeps the prefix by itself (§714).
      { key: HOME_PAGE_SETTING_KEY, value: { hero: { id: picture.id, keyPrefix: picture.old } } },
    ]);

    expect(await run()).toBe(1);

    // Every column of every table, read as text: the old address is nowhere, but in the trail.
    const columns = (
      await db.execute(sql`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND data_type IN ('json', 'jsonb', 'text', 'character varying')`)
    ).rows as { table_name: string; column_name: string }[];
    const naming: string[] = [];
    let renamed = 0;
    for (const { table_name: table, column_name: column } of columns) {
      const holding = async (words: string) =>
        Number(((await db.execute(sql`SELECT count(*) AS n FROM ${sql.identifier(table)} WHERE position(${words} in ${sql.identifier(column)}::text) > 0`)).rows[0] as { n: string }).n);
      if (await holding(picture.old)) naming.push(`${table}.${column}`);
      if (await holding(addressOf(picture.next))) renamed += 1;
    }
    expect(naming).toEqual([]);
    // Five of the event's texts, its two designs, the page, the member's two, the box's two, the answer's two, the product's two, the setting.
    expect(renamed).toBe(17);
    const [home] = await db.select().from(platformSettings).where(eq(platformSettings.key, HOME_PAGE_SETTING_KEY));
    expect(home.value).toEqual({ hero: { id: picture.id, keyPrefix: picture.next } });

    const versions = await db.select({ locale: eventTranslations.locale, version: eventTranslations.version }).from(eventTranslations).orderBy(asc(eventTranslations.locale));
    expect(versions).toEqual([{ locale: "ro", version: 2 }, { locale: "en", version: 1 }]);
    expect((await db.select().from(events))[0].version).toBe(2);
    expect((await db.select().from(pageTranslations).where(eq(pageTranslations.pageId, page.id)))[0].version).toBe(2);
    expect(await prefixOf(other.id)).toBe(other.old);
  });

  it("reads and rewrites the same texts: one added to the list of places a picture is used is moved too", () => {
    const source = (file: string) => readFileSync(path.resolve(__dirname, "../../../src/modules/media", file), "utf8");
    const read = new Set([...source("references.ts").matchAll(/names\(sql`\$\{(\w+\.\w+)\}::text`\)/g)].map(([, column]) => column));
    expect(read.size).toBeGreaterThan(15);
    read.delete("newsletterSends.body");
    for (const column of read) expect(source("move-to-azure.ts"), column).toContain(`moved(${column})`);
  });

  it("leaves what it cannot read where it is, goes on to the next, and starts nothing once its time is spent", async () => {
    const missing = await onCloudflare({ files: false });
    const broken = await onCloudflare({ ladder: false, minutes: 1 });
    await getStorage().put(objectKey(broken.old, "web"), Buffer.from("not a picture"), "image/webp");
    const fine = await onCloudflare({ minutes: 2 });
    const late = await onCloudflare({ minutes: 3 });
    // Each look at the clock is a second later: the start, then one before each picture.
    let seconds = 0;
    expect(await run({ budgetMs: 4, clock: () => seconds++ })).toBe(1);
    expect(await Promise.all([missing, broken, fine, late].map(({ id }) => prefixOf(id)))).toEqual([missing.old, broken.old, fine.next, late.old]);
    expect(await bytesAt(broken.next, "web")).toBeNull();
    expect(await run()).toBe(1);
    expect(await prefixOf(late.id)).toBe(late.next);
  });

  it("never touches a film's poster, nor anything where the site has no container", async () => {
    await db.insert(mediaAssets).values({ keyPrefix: posterKeyPrefix("dQw4w9WgXcQ"), originalFilename: "yt.jpg", width: 480, height: 360, byteSize: 1000 });
    expect(await run()).toBe(0);
    const picture = await onCloudflare();
    ready.azure = false;
    expect(await run()).toBe(0);
    expect(await prefixOf(picture.id)).toBe(picture.old);
  });

  it("keeps a picture that a text names at its old address, and takes the old files with it when it goes", async () => {
    const kept = await onCloudflare();
    const swept = await onCloudflare({ ladder: false, minutes: 1 });
    expect(await run()).toBe(2);
    // A form open since before the move, saved with the old address: nothing refuses it.
    const page = await pageWith(JSON.stringify(docWith(addressOf(kept.old))), "veche");

    expect(await sweepOrphanAssets(db, new Date(T0.getTime() + 9 * 24 * 60 * 60_000))).toBe(1);
    for (const key of assetObjectKeys(swept.next)) expect(await readLocalObject(key), key).toBeNull();
    expect(assetObjectKeys(swept.next)).toContain(objectKey(swept.old, "web"));

    const refused = await deleteMediaAsset(db, { actor: admin, assetId: kept.id }).catch((caught: unknown) => caught);
    expect(isDomainError(refused) && refused.code).toBe("VALIDATION_ERROR");
    expect(await bytesAt(kept.old, "web")).not.toBeNull();
    expect((await listMediaAssetsForAdmin(db, "ro")).find((asset) => asset.id === kept.id)?.references).toEqual([{ kind: "page", id: page.id, title: "Despre" }]);
  });

  it("rides on the maintenance run", async () => {
    await onCloudflare();
    expect(await runRegistrationMaintenance(db, T0)).toMatchObject({ picturesMoved: 1, errorCount: 0 });
  });
});
