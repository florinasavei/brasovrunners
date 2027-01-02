import { eq, like, or } from "drizzle-orm";
import { z } from "zod";
import { memberProfiles } from "@/db/schema/member-profiles";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { recordAuditEvent } from "@/modules/audit/repository";
import { canManageStaff, canOpenMembersZone, type StaffActor } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import { isUuid } from "@/shared/ids";
import { nameAddress, withoutDrawnLetters } from "./domain/address";

/**
 * A member's own page, written (§1176; BR-REQ-038-01, -03): who sees it is its owner's word alone, and an Administrator may stop it,
 * with a reason the owner reads. A page nobody asked for does not exist: the owner's first save makes the row.
 */
type Actor = Pick<StaffUser, "id" | "displayName"> & StaffActor;
type Db<T extends Record<string, unknown>> = Database<T>;

export const PROFILE_AUDIENCES = ["anyone", "members", "nobody"] as const;
export type ProfileAudience = (typeof PROFILE_AUDIENCES)[number];
export const STOP_REASON_MAX = 300;

const audience = z.enum(PROFILE_AUDIENCES);
/** One line, its last full stop left out: the page puts it in a sentence. */
const reasonBox = z.string().transform((value) => value.replace(/\s+/g, " ").trim().replace(/[ .]+$/, "")).pipe(z.string().min(1).max(STOP_REASON_MAX));

/** The first of `ana-exemplu`, `ana-exemplu-2`… that nobody has. */
async function freeAddress<T extends Record<string, unknown>>(db: Db<T>, name: string): Promise<string> {
  const plain = nameAddress(name);
  const rows = await db.select({ address: memberProfiles.address }).from(memberProfiles).where(or(eq(memberProfiles.address, plain), like(memberProfiles.address, `${plain}-%`)));
  const taken = new Set(rows.map(({ address }) => address));
  let nth = 1;
  while (taken.has(nameAddress(name, nth))) nth += 1;
  return nameAddress(name, nth);
}

/** The page's address, new or the one it has had since the first save. */
export async function saveProfile<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, shownTo: unknown, { noticeDescribes, now }: { noticeDescribes: boolean; now: Date }): Promise<string> {
  if (!canOpenMembersZone(actor)) throw new DomainError("FORBIDDEN", "only the members' zone has profiles");
  const chosen = audience.safeParse(shownTo);
  if (!chosen.success) throw new DomainError("VALIDATION_ERROR", "not an audience", ["shownTo"]);
  // Hidden again whatever the notice in force says: a person may always take back what they showed.
  if (!noticeDescribes && chosen.data !== "nobody") throw new DomainError("FORBIDDEN", "the privacy notice in force does not describe the runners' profiles");
  const [had] = await db.update(memberProfiles).set({ shownTo: chosen.data, updatedAt: now }).where(eq(memberProfiles.staffUserId, actor.id)).returning({ address: memberProfiles.address });
  if (had) {
    if (withoutDrawnLetters(had.address) === null) return had.address;
    // Made on the first day, with five letters after the name: the name alone from here on, and the old link leads to it (`findProfile`).
    const address = await freeAddress(db, actor.displayName);
    await db.update(memberProfiles).set({ address }).where(eq(memberProfiles.staffUserId, actor.id));
    return address;
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await db.insert(memberProfiles).values({ staffUserId: actor.id, address: await freeAddress(db, actor.displayName), shownTo: chosen.data, createdAt: now, updatedAt: now }).onConflictDoNothing();
    // Two first presses at once make one row, and both read the same address.
    const [made] = await db.update(memberProfiles).set({ shownTo: chosen.data }).where(eq(memberProfiles.staffUserId, actor.id)).returning({ address: memberProfiles.address });
    if (made) return made.address;
  }
  throw new DomainError("CONFLICT", "no free address for a profile");
}

/** «Pe profilul meu apar și antrenamentele» (§1196), ticked or taken back; the latter whatever the notice in force says. Only who has a page has the tick. */
export async function setWorkoutsShown<T extends Record<string, unknown>>(db: Db<T>, actor: Actor, on: boolean, { noticeDescribes, now }: { noticeDescribes: boolean; now: Date }): Promise<void> {
  if (!canOpenMembersZone(actor)) throw new DomainError("FORBIDDEN", "only the members' zone has profiles");
  if (on && !noticeDescribes) throw new DomainError("FORBIDDEN", "the privacy notice in force does not describe the workouts on a profile");
  const changed = await db
    .update(memberProfiles)
    .set({ workoutsShownAt: on ? now : null, updatedAt: now })
    .where(eq(memberProfiles.staffUserId, actor.id))
    .returning({ id: memberProfiles.staffUserId });
  if (changed.length === 0) throw new DomainError("NOT_FOUND", "no such profile");
}

/** Stopped with a reason, or let go again with none; audited by whose page and never by its words. */
export async function moderateProfile<T extends Record<string, unknown>>(db: Db<T>, actor: Pick<StaffUser, "id"> & StaffActor, personId: string, stop: { reason: unknown } | null, now: Date): Promise<void> {
  if (!canManageStaff(actor)) throw new DomainError("FORBIDDEN", "only an Administrator stops a profile");
  if (!isUuid(personId)) throw new DomainError("NOT_FOUND", "no such profile");
  const reason = stop ? reasonBox.safeParse(stop.reason) : null;
  if (reason && !reason.success) throw new DomainError("VALIDATION_ERROR", "a stopped profile needs its reason", ["reason"]);
  await db.transaction(async (tx) => {
    const [profile] = await tx
      .update(memberProfiles)
      .set({ stoppedAt: reason ? now : null, stoppedReason: reason?.data ?? null, updatedAt: now })
      .where(eq(memberProfiles.staffUserId, personId))
      .returning({ id: memberProfiles.staffUserId });
    if (!profile) throw new DomainError("NOT_FOUND", "no such profile");
    await recordAuditEvent(tx, { actorStaffUserId: actor.id, action: reason ? "member_profile.stopped" : "member_profile.restarted", entityType: "member_profile", entityId: profile.id, now });
  });
}
