import { eq, inArray } from "drizzle-orm";
import { mediaAssets } from "@/db/schema/gallery";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { noticeDescribesMemberPicture } from "@/modules/legal-documents/repository";
import { assertOwnPicture, dropFiles, takenOff } from "@/modules/media/own-picture";
import { getStorage, objectKey } from "@/modules/media/storage";
import { canOpenMembersZone, type StaffActor } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";

/**
 * A member's own picture (§1196; the owner: «și vreau să-mi pot pune o poză de profil aici»): beside their name wherever the members' zone draws
 * a mark for it, and on their own page. Put and taken off by them alone; the file is kept as a race's picture is (§1176).
 */
type Db<T extends Record<string, unknown>> = Database<T>;
/** By whose it is, the address of the small file: a circle beside a name is never wider than that. */
export type Pictures = ReadonlyMap<string, string>;

/** The pictures of whoever among these put one; null while the privacy notice in force does not describe them, and then none is drawn (BR-REQ-053-01). */
export async function picturesOf<T extends Record<string, unknown>>(db: Db<T>, people: readonly string[], now: Date): Promise<Pictures | null> {
  if (people.length === 0) return new Map();
  if (!(await noticeDescribesMemberPicture(db, now))) return null;
  const rows = await db
    .select({ id: staffUsers.id, keyPrefix: mediaAssets.keyPrefix })
    .from(staffUsers)
    .innerJoin(mediaAssets, eq(mediaAssets.id, staffUsers.pictureAssetId))
    .where(inArray(staffUsers.id, [...new Set(people)]));
  return new Map(rows.map(({ id, keyPrefix }) => [id, getStorage().publicUrl(objectKey(keyPrefix, "thumb"))]));
}

/** Put on, changed, or with null taken off — that whatever the notice in force says. The one before it goes with the save, its files too. */
export async function saveOwnPicture<T extends Record<string, unknown>>(db: Db<T>, actor: Pick<StaffUser, "id"> & StaffActor, assetId: string | null, { noticeDescribes, now }: { noticeDescribes: boolean; now: Date }): Promise<void> {
  if (!canOpenMembersZone(actor)) throw new DomainError("FORBIDDEN", "only the members' zone has pictures");
  if (assetId !== null && !noticeDescribes) throw new DomainError("FORBIDDEN", "the privacy notice in force does not describe the members' pictures");
  const gone = await db.transaction(async (tx) => {
    const [had] = await tx.select({ pictureAssetId: staffUsers.pictureAssetId }).from(staffUsers).where(eq(staffUsers.id, actor.id)).for("update");
    if (!had) throw new DomainError("NOT_FOUND", "no such account");
    await assertOwnPicture(tx, actor, assetId);
    await tx.update(staffUsers).set({ pictureAssetId: assetId, updatedAt: now }).where(eq(staffUsers.id, actor.id));
    return takenOff(tx, had.pictureAssetId, assetId);
  });
  await dropFiles(gone);
}
