import { eq } from "drizzle-orm";
import { z } from "zod";
import { type MembershipRequest, membershipRequests } from "@/db/schema/membership-requests";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { recordAuditEvent } from "@/modules/audit/repository";
import { findMemberTierShared } from "@/modules/content/member-tiers/repository";
import { enqueueEmail } from "@/modules/notifications/outbox";
import { canManageStaff } from "@/modules/staff-identity/domain/roles";
import { findStaffUserByEmail, insertStaffUser, normalizeStaffEmail } from "@/modules/staff-identity/repository";
import { DomainError } from "@/shared/errors/domain-error";
import { isUuid } from "@/shared/ids";
import { REQUEST_ABOUT_MAX, REQUEST_NAME_MAX } from "./fields";

/**
 * A request to become a member (§1165; the owner, 2026-12-30: «a sign-up option, with an approval stage»).
 *
 * The person is whoever the members' sign-in proved — `applicant.email` comes from the session, never from the form. The
 * request opens nothing; an Administrator's approval writes the `MEMBER` row that does, exactly the row «Adaugă o persoană»
 * writes. Every end of a request deletes it.
 */

const requestSchema = z.object({
  displayName: z.string().trim().min(1).max(REQUEST_NAME_MAX),
  about: z.string().trim().max(REQUEST_ABOUT_MAX),
  tierId: z.string().trim(),
  preferredLocale: z.enum(["ro", "en"]),
});

type Fields = { displayName: string; about: string; tierId: string; preferredLocale: string };

/** The level a press names: held for share, so its deletion waits; null is none. A hidden level is no longer given. */
async function tierToGive<T extends Record<string, unknown>>(tx: Database<T>, posted: string, held: string | null = null): Promise<string | null> {
  if (posted === "") return null;
  const tier = isUuid(posted) ? await findMemberTierShared(tx, posted.toLowerCase()) : undefined;
  if (!tier || (tier.hidden && tier.id !== held)) throw new DomainError("VALIDATION_ERROR", "no such member tier to give", ["tierId"]);
  return tier.id;
}

/** The request sent, or the waiting one changed: one per address. */
export async function sendRequest<T extends Record<string, unknown>>(
  db: Database<T>,
  applicant: { email: string },
  fields: Fields,
  options: { open: boolean; now: Date },
): Promise<{ changed: boolean }> {
  if (!options.open) throw new DomainError("FORBIDDEN", "membership requests are not open (§1165)");
  const parsed = requestSchema.safeParse(fields);
  if (!parsed.success) throw new DomainError("VALIDATION_ERROR", "the request's boxes", [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))]);
  const email = normalizeStaffEmail(applicant.email);
  return db.transaction(async (tx) => {
    if (await findStaffUserByEmail(tx, email)) throw new DomainError("CONFLICT", "this address has an account already");
    const [had] = await tx.select({ tierId: membershipRequests.memberTierId }).from(membershipRequests).where(eq(membershipRequests.email, email)).for("update");
    const values = {
      displayName: parsed.data.displayName,
      about: parsed.data.about || null,
      memberTierId: await tierToGive(tx, parsed.data.tierId, had?.tierId),
      preferredLocale: parsed.data.preferredLocale,
    };
    await tx.insert(membershipRequests).values({ ...values, email, createdAt: options.now }).onConflictDoUpdate({ target: membershipRequests.email, set: values });
    return { changed: had !== undefined };
  });
}

/** Taken back by the person: gone, whatever else is open or shut. */
export async function withdrawRequest<T extends Record<string, unknown>>(db: Database<T>, applicant: { email: string }): Promise<void> {
  await db.delete(membershipRequests).where(eq(membershipRequests.email, normalizeStaffEmail(applicant.email)));
}

function assertAdministrator(actor: Pick<StaffUser, "role">): void {
  if (!canManageStaff(actor.role)) throw new DomainError("FORBIDDEN", `role ${actor.role} may not decide a membership request (§1165)`);
}

/** The request under its lock, so two Administrators deciding at once decide it once. */
async function lockedRequest<T extends Record<string, unknown>>(tx: Database<T>, requestId: string): Promise<MembershipRequest> {
  const [request] = isUuid(requestId) ? await tx.select().from(membershipRequests).where(eq(membershipRequests.id, requestId)).for("update") : [];
  if (!request) throw new DomainError("NOT_FOUND", "the request was decided or taken back");
  return request;
}

async function tellThem<T extends Record<string, unknown>>(
  tx: Parameters<typeof enqueueEmail<T>>[0],
  actor: StaffUser,
  request: MembershipRequest,
  messageType: "MEMBERSHIP_APPROVED" | "MEMBERSHIP_DECLINED",
  now: Date,
): Promise<void> {
  await enqueueEmail(tx, {
    participantId: null,
    registrationId: null,
    messageType,
    locale: request.preferredLocale,
    recipientEmail: request.email,
    payload: { displayName: request.displayName },
    idempotencyKey: `membership:${request.id}:${messageType}`,
    requestedByStaffUserId: actor.id,
    now,
  });
}

/**
 * «Aprobă»: the member's row, with the level the Administrator left or chose, and the request gone, in one transaction.
 * An address somebody added on «Echipa» meanwhile is already in: the request goes, and that row stays as it is, unwritten to.
 */
export async function approveRequest<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: StaffUser,
  input: { requestId: string; tierId: string; sendEmail?: boolean; now: Date },
): Promise<{ added: boolean }> {
  assertAdministrator(actor);
  const { now } = input;
  return db.transaction(async (tx) => {
    const request = await lockedRequest(tx, input.requestId);
    const existing = await findStaffUserByEmail(tx, request.email);
    const tierId = existing ? null : await tierToGive(tx, input.tierId.trim(), request.memberTierId);
    const member =
      existing ?? (await insertStaffUser(tx, { email: request.email, displayName: request.displayName, role: "MEMBER", preferredLocale: request.preferredLocale, memberTierId: tierId }));
    await tx.delete(membershipRequests).where(eq(membershipRequests.id, request.id));
    const emailed = !existing && input.sendEmail !== false;
    if (emailed) await tellThem(tx, actor, request, "MEMBERSHIP_APPROVED", now);
    await recordAuditEvent(tx, {
      actorStaffUserId: actor.id,
      action: "staff.membership.approved",
      entityType: "staff_user",
      entityId: member.id,
      metadata: { staffUserId: member.id, tierId, askedTierId: request.memberTierId, alreadyThere: existing !== undefined, ...(emailed ? {} : { emailSkipped: true }) },
      now,
    });
    return { added: !existing };
  });
}

/** «Respinge»: the request deleted; the trail says who declined one, and nothing of whose it was. */
export async function declineRequest<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: StaffUser,
  input: { requestId: string; sendEmail?: boolean; now: Date },
): Promise<void> {
  assertAdministrator(actor);
  await db.transaction(async (tx) => {
    const request = await lockedRequest(tx, input.requestId);
    await tx.delete(membershipRequests).where(eq(membershipRequests.id, request.id));
    if (input.sendEmail !== false) await tellThem(tx, actor, request, "MEMBERSHIP_DECLINED", input.now);
    await recordAuditEvent(tx, {
      actorStaffUserId: actor.id,
      action: "staff.membership.declined",
      entityType: "membership_request",
      entityId: request.id,
      metadata: input.sendEmail === false ? { emailSkipped: true } : {},
      now: input.now,
    });
  });
}
