import { asc, count, eq } from "drizzle-orm";
import { type MembershipRequest, membershipRequests } from "@/db/schema/membership-requests";
import type { Database } from "@/db/types";
import { normalizeStaffEmail } from "@/modules/staff-identity/repository";

/** The one request an address has, for the page that shows a person their own (§1165). */
export async function findRequestByEmail<T extends Record<string, unknown>>(db: Database<T>, email: string): Promise<MembershipRequest | undefined> {
  const [row] = await db.select().from(membershipRequests).where(eq(membershipRequests.email, normalizeStaffEmail(email))).limit(1);
  return row;
}

/** Every request waiting, the oldest first: «Cereri de membru» on «Echipa», whose page asks the Administrator's door before this. */
export async function listRequests<T extends Record<string, unknown>>(db: Database<T>): Promise<MembershipRequest[]> {
  return db.select().from(membershipRequests).orderBy(asc(membershipRequests.createdAt));
}

/** How many wait: the row on «Sarcini». A count, never whose. */
export async function countRequests<T extends Record<string, unknown>>(db: Database<T>): Promise<number> {
  const [row] = await db.select({ total: count() }).from(membershipRequests);
  return row.total;
}
