import { and, eq } from "drizzle-orm";
import { mediaAssets } from "@/db/schema/gallery";
import type { Database } from "@/db/types";
import { DomainError } from "@/shared/errors/domain-error";
import { isUuid } from "@/shared/ids";
import { deleteAssetsNoLongerReferenced } from "./references";
import { deleteAssetObjects, getStorage } from "./storage";

/** A picture a member put on something of theirs — a race (§1176), themselves (§1196) — and the one a save took off it. */
type Db<T extends Record<string, unknown>> = Database<T>;

/** A picture is put there by whoever uploaded it: an id typed into the form shows nobody else's. */
export async function assertOwnPicture<T extends Record<string, unknown>>(db: Db<T>, owner: { id: string }, assetId: string | null | undefined): Promise<void> {
  if (assetId === null || assetId === undefined) return;
  const [own] = isUuid(assetId) ? await db.select({ id: mediaAssets.id }).from(mediaAssets).where(and(eq(mediaAssets.id, assetId), eq(mediaAssets.createdByStaffUserId, owner.id))) : [];
  if (!own) throw new DomainError("VALIDATION_ERROR", "not a picture of theirs", ["pictureAssetId"]);
}

/** The picture a save took off: its row goes with the save, unless something else still shows it. Answers whose files `dropFiles` takes next. */
export async function takenOff<T extends Record<string, unknown>>(db: Db<T>, before: string | null, after: string | null | undefined): Promise<string[]> {
  return before !== null && after !== undefined && after !== before ? deleteAssetsNoLongerReferenced(db, [before]) : [];
}

/** The files of a picture taken off, once its row is gone. */
export async function dropFiles(keyPrefixes: readonly string[]): Promise<void> {
  if (keyPrefixes.length === 0) return;
  const storage = getStorage();
  for (const prefix of keyPrefixes) await deleteAssetObjects(storage, prefix);
}
