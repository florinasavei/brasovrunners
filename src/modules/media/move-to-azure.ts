import { and, asc, eq, or, type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { events, eventTranslations } from "@/db/schema/events";
import { faqQuestions } from "@/db/schema/faq";
import { mediaAssets } from "@/db/schema/gallery";
import { pageTranslations } from "@/db/schema/pages";
import { platformSettings } from "@/db/schema/platform-settings";
import { shopProducts } from "@/db/schema/shop";
import { teamMembers, teamPageBoxes } from "@/db/schema/team";
import type { Database } from "@/db/types";
import { recordAuditEvent } from "@/modules/audit/repository";
import { revalidatePublicContent } from "@/modules/public-cache/cache";
import { ladderFromStoredMaster } from "./images";
import { azureKeyPrefixOf, CLOUDFLARE_KEY_PREFIX_PATTERN, isLadderKeyPrefix, ladderWidths } from "./ladder";
import { bodyImageSrc, getStorage, isAzureStoreReady, objectKey, type Storage, type StoredVariant } from "./storage";

/**
 * Every picture on Azure (§1186; the owner, 2026-12-31 and 2027-01-01: «am zis ca pozele să stea în azure blob»). A new one goes there by
 * itself (`service.ts#newAssetKeyPrefix`); one still on Cloudflare is moved here, by the maintenance run, with nobody pressing anything.
 *
 * Its files are copied as they are to its Azure address, which is the old one with a digit changed (`ladder.ts`), so a run cut off halfway
 * is simply repeated. Then one transaction moves its row and rewrites its address in every text `references.ts` reads, each rewritten row's
 * `version` up by one: an editor open on it is refused at save instead of writing the old address back.
 *
 * The files at the old address stay, because an address may have been copied out of the site and a newsletter already sent shows it. They
 * go when the picture goes (`storage.ts#assetObjectKeys`). So never `deleteAssetObjects` on the new prefix here: it names them too.
 */

/** No picture is started after this long: a run has other things to do than copy, and the rest are the next one's. */
const MOVE_BUDGET_MS = 20_000;

export async function movePicturesToAzure<T extends Record<string, unknown>>(
  db: Database<T>,
  options: { now: Date; budgetMs?: number; clock?: () => number },
): Promise<number> {
  if (!isAzureStoreReady()) return 0;
  const waiting = await db
    .select({ id: mediaAssets.id, keyPrefix: mediaAssets.keyPrefix, width: mediaAssets.width })
    .from(mediaAssets)
    .where(sql`${mediaAssets.keyPrefix} ~ ${CLOUDFLARE_KEY_PREFIX_PATTERN}`)
    .orderBy(asc(mediaAssets.createdAt), asc(mediaAssets.id));

  const storage = getStorage();
  const clock = options.clock ?? Date.now;
  const started = clock();
  let moved = 0;
  for (const asset of waiting) {
    if (clock() - started >= (options.budgetMs ?? MOVE_BUDGET_MS)) break;
    // One picture's trouble is its own: it stays where it is, drawn as before, and is tried again next time.
    try {
      if (await moveOne(db, storage, asset)) moved += 1;
    } catch (error) {
      console.error("[media] not moved to Azure", asset.id, error);
    }
  }
  if (moved === 0) return 0;

  await recordAuditEvent(db, {
    actorStaffUserId: null,
    action: "media.moved_to_azure",
    entityType: "media_asset",
    entityId: null,
    metadata: { moved, left: waiting.length - moved },
    now: options.now,
  });
  // The addresses changed in the texts, on the covers and in the settings: every cached public read that carries one is stale (§333).
  revalidatePublicContent("events", "pages", "gallery", "settings");
  return moved;
}

async function moveOne<T extends Record<string, unknown>>(
  db: Database<T>,
  storage: Storage,
  asset: { id: string; keyPrefix: string; width: number },
): Promise<boolean> {
  const old = asset.keyPrefix;
  const next = azureKeyPrefixOf(old);
  const files = await filesOf(storage, asset);
  if (!files) {
    console.warn("[media] not moved to Azure", asset.id, "its master is missing");
    return false;
  }
  await Promise.all(files.map(([variant, body]) => storage.put(objectKey(next, variant), body, "image/webp")));

  const done = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(mediaAssets)
      .set({ keyPrefix: next })
      .where(and(eq(mediaAssets.id, asset.id), eq(mediaAssets.keyPrefix, old)))
      .returning({ id: mediaAssets.id });
    if (!row) return false;
    await rewriteAddress(tx, old, next);
    return true;
  });
  if (done) return true;

  // Another run moved it first, and these files are its own; or it was deleted meanwhile, and they are nobody's.
  const [theirs] = await db.select({ id: mediaAssets.id }).from(mediaAssets).where(eq(mediaAssets.keyPrefix, next)).limit(1);
  if (!theirs) await Promise.all(files.map(([variant]) => storage.delete(objectKey(next, variant)).catch(() => undefined)));
  return false;
}

/** A picture's files, as they are. One stored before §414, or with a file missing, gets its smaller ones made from its master. */
async function filesOf(storage: Storage, asset: { keyPrefix: string; width: number }): Promise<[StoredVariant, Buffer][] | null> {
  const read = async (variant: StoredVariant) => [variant, await storage.get(objectKey(asset.keyPrefix, variant))] as const;
  const [, master] = await read("web");
  if (!master) return null;
  if (isLadderKeyPrefix(asset.keyPrefix)) {
    const smaller = await Promise.all((["thumb", ...ladderWidths(asset.width)] as const).map(read));
    const whole = smaller.flatMap(([variant, body]) => (body ? [[variant, body] as [StoredVariant, Buffer]] : []));
    if (whole.length === smaller.length) return [["web", master], ...whole];
  }
  const { thumb, rungs } = await ladderFromStoredMaster(master);
  return [["web", master], ["thumb", thumb], ...rungs.map((rung): [StoredVariant, Buffer] => [rung.width, rung.body])];
}

/**
 * The picture's address in every text that carries it. The whole address and not its prefix alone, for the host changes with it; the home
 * page's setting keeps the prefix by itself, as a value of its own (§714). Not in a newsletter already sent: its letters are in the inboxes.
 * `tests/integration/cms/pictures-to-azure.test.ts` holds this list to the one `references.ts` reads.
 */
async function rewriteAddress<T extends Record<string, unknown>>(tx: Database<T>, old: string, next: string): Promise<void> {
  const at = (keyPrefix: string) => bodyImageSrc(objectKey(keyPrefix, "web")).replace(/web\.webp$/, "");
  const moved = (column: AnyPgColumn): SQL => sql`replace(replace(${column}::text, ${at(old)}, ${at(next)}), ${`"${old}"`}, ${`"${next}"`})::jsonb`;
  const carries = (...columns: AnyPgColumn[]) => or(...columns.map((column) => sql`position(${old} in ${column}::text) > 0`));

  await tx
    .update(eventTranslations)
    .set({
      bodyJson: moved(eventTranslations.bodyJson),
      excerptJson: moved(eventTranslations.excerptJson),
      rulesJson: moved(eventTranslations.rulesJson),
      scheduleJson: moved(eventTranslations.scheduleJson),
      routeDescriptionJson: moved(eventTranslations.routeDescriptionJson),
      version: sql`${eventTranslations.version} + 1`,
    })
    .where(
      carries(
        eventTranslations.bodyJson,
        eventTranslations.excerptJson,
        eventTranslations.rulesJson,
        eventTranslations.scheduleJson,
        eventTranslations.routeDescriptionJson,
      ),
    );
  await tx
    .update(events)
    .set({ bibDesign: moved(events.bibDesign), badgeDesign: moved(events.badgeDesign), version: sql`${events.version} + 1` })
    .where(carries(events.bibDesign, events.badgeDesign));
  await tx
    .update(pageTranslations)
    .set({ bodyJson: moved(pageTranslations.bodyJson), version: sql`${pageTranslations.version} + 1` })
    .where(carries(pageTranslations.bodyJson));
  await tx
    .update(teamMembers)
    .set({ bioRoJson: moved(teamMembers.bioRoJson), bioEnJson: moved(teamMembers.bioEnJson), version: sql`${teamMembers.version} + 1` })
    .where(carries(teamMembers.bioRoJson, teamMembers.bioEnJson));
  await tx
    .update(teamPageBoxes)
    .set({ bodyRoJson: moved(teamPageBoxes.bodyRoJson), bodyEnJson: moved(teamPageBoxes.bodyEnJson), version: sql`${teamPageBoxes.version} + 1` })
    .where(carries(teamPageBoxes.bodyRoJson, teamPageBoxes.bodyEnJson));
  await tx
    .update(faqQuestions)
    .set({ answerRoJson: moved(faqQuestions.answerRoJson), answerEnJson: moved(faqQuestions.answerEnJson), version: sql`${faqQuestions.version} + 1` })
    .where(carries(faqQuestions.answerRoJson, faqQuestions.answerEnJson));
  await tx
    .update(shopProducts)
    .set({
      descriptionRoJson: moved(shopProducts.descriptionRoJson),
      descriptionEnJson: moved(shopProducts.descriptionEnJson),
      version: sql`${shopProducts.version} + 1`,
    })
    .where(carries(shopProducts.descriptionRoJson, shopProducts.descriptionEnJson));
  // Every page kept in a setting: the team's introduction, the questions', the members', the home page, «Despre noi».
  await tx.update(platformSettings).set({ value: moved(platformSettings.value) }).where(carries(platformSettings.value));
}
