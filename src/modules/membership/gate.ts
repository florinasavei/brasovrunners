import type { Database } from "@/db/types";
import { noticeDescribesMembershipRequests } from "@/modules/legal-documents/repository";
import { membersSignInByEntra } from "@/modules/staff-identity/members-sign-in";

/**
 * Whether somebody may ask to become a member now (§1165): members sign in at Entra — the only door that proves a stranger's
 * address without the club making an account first — and the privacy notice in force describes the request in every language
 * (BR-REQ-053-01). Asked by the sign-in, the page and every press.
 */
export async function membershipRequestsOpen<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  return (await membersSignInByEntra(db, now)) && (await noticeDescribesMembershipRequests(db, now));
}
