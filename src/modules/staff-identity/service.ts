import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { emailOutbox } from "@/db/schema/email-outbox";
import type { StaffUser } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";
import { recordAuditEvent } from "@/modules/audit/repository";
import { drainOutboxRowsAfterResponse, drainOutboxRowsAtTurnAfterResponse } from "@/modules/notifications/drain";
import { type DeliveryChoice, markedForNow, SENT_AT_TURN_FLAG } from "@/modules/notifications/domain/send-at-once";
import { enqueueEmail } from "@/modules/notifications/outbox";
import { assertRoomToSendNow, outboxIdsForKey } from "@/modules/notifications/send-at-once";
import { DomainError } from "@/shared/errors/domain-error";
import {
  canAssignRole,
  canCoach,
  canGrantPermission,
  canHoldMemberTier,
  canHoldPermission,
  canManageMember,
  canManageStaff,
  canTakePermission,
  isBackofficeRole,
  isSuperadmin,
  STAFF_PERMISSIONS,
  STAFF_ROLES,
  type StaffPermission,
  type StaffRole,
} from "./domain/roles";
import { findMemberTier, findMemberTierShared } from "@/modules/content/member-tiers/repository";
import { releasePlansOf } from "@/modules/training/service";
import { isUuid } from "@/shared/ids";
import { MEMBER_ROWS_MAX, type MemberRow } from "./domain/member-rows";
import { STAFF_ROLE_LABEL } from "./domain/staff-labels";
import type { SignInSteps } from "./domain/zitadel-invite";
import { signedInAtTheirDoor } from "./domain/sign-in-door";
import {
  countSuperadministrators,
  deleteStaffPermissions,
  deleteStaffUser,
  findStaffUserByEmail,
  findStaffUserById,
  findStaffUsersAmong,
  insertStaffPermission,
  insertStaffUser,
  listStaffPermissions,
  listStaffUsers,
  lockStaffUserRole,
  lockStaffUserTier,
  setStaffUserTier,
  normalizeStaffEmail,
  type StaffAccount,
  updateStaffUserRole,
} from "./repository";

/**
 * Staff administration: who exists, and what each of them may do (BR-REQ-060-01).
 *
 * The row *is* the invitation: an Administrator records the colleague's address and role, and
 * the first time that person signs in, the identity provider's subject is bound to the row
 * that was waiting for them. No row, no access, whatever a provider asserts. Since §141 the
 * platform also *tells* them — `STAFF_INVITATION`, queued in the same transaction as the row,
 * through the club's own outbox: who added them, as what, and the sign-in page. The Zitadel
 * account itself is created by the action when the club's key is set (§123), and otherwise by
 * the person at the sign-in page. Since §1000 the email says which, as numbered steps
 * (`signInSteps` in its payload), and when the action will ask Zitadel the row is held until
 * Zitadel answered (`INVITATION_HOLD_MS`, `releaseInvitationHold`): the club's email never leaves
 * before Zitadel was asked — and since §1021, when Zitadel's own email is on its way, not before a
 * minute and a half after it (`INVITATION_GAP_MS`), sent then by the press itself.
 *
 * Every function takes the acting staff user explicitly rather than reading a session. The
 * server asserts authorization here, once, and the pages and actions above pass in whoever
 * the request actually belongs to — which is what makes these rules testable without a
 * browser (BR-REQ-060-01 criterion 4).
 */

export const staffInviteSchema = z.object({
  email: z.email().max(320),
  displayName: z.string().trim().min(1).max(200),
  role: z.enum(STAFF_ROLES),
  preferredLocale: z.enum(["ro", "en"]).default("ro"),
});

export type StaffInvite = z.infer<typeof staffInviteSchema>;

function assertAdministrator(actor: Pick<StaffUser, "role">): void {
  if (!canManageStaff(actor.role)) {
    throw new DomainError("FORBIDDEN", `role ${actor.role} may not administer staff; the team is the Administrator's (§450)`);
  }
}

/** Giving `role` — an invitation or a role change: a Superadministrator only by another (§450). */
function assertMayAssign(actor: Pick<StaffUser, "role">, role: StaffRole): void {
  if (!canAssignRole(actor.role, role)) {
    throw new DomainError("FORBIDDEN", `role ${actor.role} may not give the role ${role}; only a Superadministrator makes another (§450)`);
  }
}

/** Acting on a colleague's row: a Superadministrator's row is a Superadministrator's (§450). */
function assertMayManage(actor: Pick<StaffUser, "role">, target: Pick<StaffUser, "role">): void {
  if (!canManageMember(actor.role, target.role)) {
    throw new DomainError("FORBIDDEN", `role ${actor.role} may not act on a ${target.role}'s access; only a Superadministrator does (§450)`);
  }
}

/**
 * The account verbs at the provider — the password link and switching an account off or on
 * (§171) — asked of the team's own row first (§450).
 *
 * They reach Zitadel, not `staff_users`, and used to ask only for a role at the door: the page
 * offered them on the team's rows, and the action took whatever address the form posted. Now the
 * address must be a colleague on the list, and one the actor may manage — an Administrator
 * cannot switch a Superadministrator's account off, which would lock the platform's settings
 * away from everybody while the row still said they were staff.
 */
export async function assertMayManageAccount<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: Pick<StaffUser, "role">,
  email: string,
): Promise<StaffUser> {
  assertAdministrator(actor);
  const member = await findStaffUserByEmail(db, email);
  if (!member) throw new DomainError("NOT_FOUND", "no such staff user");
  assertMayManage(actor, member);
  return member;
}

/** The team, each row with the permissions granted to that person (§687) — «Echipa»'s ticks and chips. */
export async function listStaff<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: StaffUser,
): Promise<StaffAccount[]> {
  assertAdministrator(actor);
  const [rows, grants] = await Promise.all([listStaffUsers(db), listStaffPermissions(db)]);
  return rows.map((row) => ({ ...row, permissions: grants.get(row.id) ?? new Set<StaffPermission>() }));
}

/**
 * «Gestionează magazinul» ticked or unticked on a colleague's row of «Echipa» (§687).
 *
 * Asserted here whatever the page offered (BR-REQ-060-01): the team is the actor's to manage
 * (`canManageStaff`), the colleague's row is theirs to touch and the colleague's role may hold the
 * permission (`canGrantPermission` — never a club member, never an Administrator, who has it by
 * rank, never a Superadministrator's row for an Administrator), and never the actor's own row, as a
 * role change is not, but for a Superadministrator's own «Antrenor» (`canTakePermission`, §1173). Idempotent: a second grant is the row already there and audits nothing; a
 * revoke of a grant that is not there is nothing done and audits nothing. Each change that happened
 * is one audit row — the colleague's id and the permission, never a name or an address. «Antrenor» unticked leaves their
 * training plans hidden and without a coach (`releasePlansOf`, §1167), in the same transaction; an Administrator, who coaches by rank,
 * keeps theirs (§1190).
 */
export async function setStaffPermission<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: StaffUser,
  input: { targetId: string; permission: StaffPermission; on: boolean; now?: Date },
): Promise<{ changed: boolean }> {
  assertAdministrator(actor);
  const target = await findStaffUserById(db, input.targetId);
  if (!target) throw new DomainError("NOT_FOUND", "no such staff user");
  if (target.id === actor.id && !canTakePermission(actor, input.permission)) throw new DomainError("FORBIDDEN", "an administrator cannot change their own permissions");
  if (!canGrantPermission(actor, target.role, input.permission)) {
    throw new DomainError("FORBIDDEN", `role ${actor.role} may not give ${input.permission} to a ${target.role} (§687)`);
  }
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    // The role again, under the row's lock: a role change between the check above and this
    // write would otherwise leave a grant its cleanup never saw (§687).
    const lockedRole = await lockStaffUserRole(tx, target.id);
    if (!lockedRole) throw new DomainError("NOT_FOUND", "no such staff user");
    if (input.on && !canGrantPermission(actor, lockedRole, input.permission)) {
      throw new DomainError("FORBIDDEN", `role ${actor.role} may not give ${input.permission} to a ${lockedRole} (§687)`);
    }
    const changed = input.on
      ? await insertStaffPermission(tx, { staffUserId: target.id, permission: input.permission, grantedByStaffUserId: actor.id, now })
      : (await deleteStaffPermissions(tx, target.id, input.permission)).length > 0;
    if (changed) {
      if (!input.on && input.permission === "training.coach" && !canCoach(lockedRole)) await releasePlansOf(tx, target.id, now);
      await recordAuditEvent(tx, {
        actorStaffUserId: actor.id,
        action: input.on ? "staff.permission.granted" : "staff.permission.revoked",
        entityType: "staff_user",
        entityId: target.id,
        metadata: input.on ? { staffUserId: target.id, permission: input.permission } : { staffUserId: target.id, permission: input.permission, reason: "tick" },
        now,
      });
    }
    return { changed };
  });
}

/**
 * A member's level given, or cleared with `tierId: null` (§811): «Nivel» on a member's row of «Echipa».
 *
 * The Administrator's (`canManageStaff`), asserted here whatever the page offered. A level is given to a
 * club member's account only (`MEMBER`): a colleague is no member, and a level is a label, not a role.
 * The level must exist and not be hidden — a hidden level is no longer given — unless the member already
 * holds it (saving a row that did not change anything is not a refusal). Idempotent: the same level again
 * writes and audits nothing. The row and the level are locked (the row for update, the level for share) so
 * a role change or a deleted level runs before or after, never between. The audit row names the row, the
 * level and the one it replaces by id — never a name or an address.
 *
 * A label and its benefits, never a permission: no function that decides what a person may do reads it.
 */
export async function setMemberTier<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: StaffUser,
  input: { targetId: string; tierId: string | null; now?: Date },
): Promise<{ changed: boolean }> {
  assertAdministrator(actor);
  if (!isUuid(input.targetId)) throw new DomainError("NOT_FOUND", "no such staff user");
  if (input.tierId !== null && !isUuid(input.tierId)) throw new DomainError("VALIDATION_ERROR", "no such member tier", ["tierId"]);
  // `isUuid` is case-insensitive; the stored ids are lower case, so an id posted in capitals is the same level, not a change.
  const tierId = input.tierId?.toLowerCase() ?? null;
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const target = await lockStaffUserTier(tx, input.targetId);
    if (!target) throw new DomainError("NOT_FOUND", "no such staff user");
    if (!canHoldMemberTier(target.role)) throw new DomainError("VALIDATION_ERROR", "a level is given to a club member's account only", ["tierId"]);
    if (tierId !== null && tierId !== target.memberTierId) {
      const tier = await findMemberTierShared(tx, tierId);
      if (!tier) throw new DomainError("VALIDATION_ERROR", "no such member tier", ["tierId"]);
      if (tier.hidden) throw new DomainError("VALIDATION_ERROR", "a hidden level is no longer given", ["tierId"]);
    }
    if (target.memberTierId === tierId) return { changed: false };
    await setStaffUserTier(tx, target.id, tierId, now);
    await recordAuditEvent(tx, {
      actorStaffUserId: actor.id,
      action: tierId === null ? "staff.member_tier.cleared" : "staff.member_tier.set",
      entityType: "staff_user",
      entityId: target.id,
      metadata: { staffUserId: target.id, tierId, previousTierId: target.memberTierId, reason: "row" },
      now,
    });
    return { changed: true };
  });
}

/**
 * The level an Administrator may give now (§811, §817): it must exist and not be hidden — a hidden level is no longer
 * given — and an id that is not one is the same refusal as one that is not there. Asked before anything is written, by
 * «Adaugă o persoană» and «Adaugă mai mulți membri» alike, naming the box `tierId`. Returns the id as the database stores
 * it (lower case), which the audit row carries.
 */
async function givableTierId<T extends Record<string, unknown>>(db: Database<T>, tierId: string): Promise<string> {
  const tier = isUuid(tierId) ? await findMemberTier(db, tierId.toLowerCase()) : undefined;
  if (!tier || tier.hidden) throw new DomainError("VALIDATION_ERROR", "no such member tier to give", ["tierId"]);
  return tier.id;
}

/** The same level held for share inside the transaction that writes the rows: a delete of it waits, then counts these members. */
async function holdGivableTier<T extends Record<string, unknown>>(tx: Database<T>, tierId: string): Promise<void> {
  if (!(await findMemberTierShared(tx, tierId))) throw new DomainError("VALIDATION_ERROR", "no such member tier to give", ["tierId"]);
}

/**
 * «Adaugă o persoană» (§123). With `options.tierId` — «Nivel», chosen under the role «Membru» (§811, §817) — the level is
 * written with the row, in the same transaction, and audited as `staff.member_tier.set` with `reason: "invite"` (the row and
 * the level by id, never a name or an address). A level goes to a club member's account only (`canHoldMemberTier`): any
 * other role with a level is refused, naming the box. The invitation email is the same with or without one — the level is
 * the staff's label and the member is never told it.
 *
 * `sendEmail: false` («Adaugă fără invitație», §976 — the design «telling the owner about every email a staff press
 * sends», slice 4): the row is written as ever and no invitation is queued; one `staff.invitation_not_sent` audit row says
 * so (the row and the message by id and name, never an address). The action then asks nothing of Zitadel either, and
 * «Retrimite invitația» later sends both — making the account first when it is missing.
 *
 * `zitadelInvite` (§1000): the action will ask Zitadel for the account once this commits. The invitation then says
 * Zitadel's steps and waits (`INVITATION_HOLD_MS`) until the action lets it go (`releaseInvitationHold`) — a minute and a
 * half after Zitadel's answer when Zitadel's email is on its way (§1021); without it the steps are the person's own and the
 * row is due at once, as every invitation was.
 */
export async function inviteStaffUser<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: StaffUser,
  input: unknown,
  options: { tierId?: string | null; sendEmail?: boolean; zitadelInvite?: boolean; membersAtEntra?: boolean } = {},
): Promise<StaffUser> {
  assertAdministrator(actor);

  const parsed = staffInviteSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError(
      "VALIDATION_ERROR",
      parsed.error.issues.map((i) => i.message).join("; "),
      // The boxes, so the form names them (§315) — the same names the form posts.
      [...new Set(parsed.error.issues.map((i) => i.path.join(".")).filter((path) => path !== ""))],
    );
  }
  // Before the address is looked up: whether this actor may give this role at all (§450).
  assertMayAssign(actor, parsed.data.role);
  // «Nivel» (§811): a level goes to a club member's account only, and a level that is not there or is hidden refuses
  // the add before any row is written — both naming the box.
  let tierId: string | null = null;
  if (options.tierId != null) {
    if (!canHoldMemberTier(parsed.data.role)) throw new DomainError("VALIDATION_ERROR", "a level is given to a club member's account only", ["tierId"]);
    tierId = await givableTierId(db, options.tierId);
  }

  // Checked before inserting so the Administrator gets "this person is already staff" rather
  // than a unique-violation stack. The database constraint stays the authority: two requests
  // arriving together both pass this check and exactly one insert survives.
  const existing = await findStaffUserByEmail(db, parsed.data.email);
  if (existing) {
    throw new DomainError("CONFLICT", "a staff user with this email address already exists");
  }

  const now = new Date();
  return db.transaction(async (tx) => {
    if (tierId !== null) await holdGivableTier(tx, tierId);
    const member = await insertStaffUser(tx, { ...parsed.data, email: normalizeStaffEmail(parsed.data.email), memberTierId: tierId });
    if (tierId !== null) {
      await recordAuditEvent(tx, {
        actorStaffUserId: actor.id,
        action: "staff.member_tier.set",
        entityType: "staff_user",
        entityId: member.id,
        metadata: { staffUserId: member.id, tierId, previousTierId: null, reason: "invite" },
        now,
      });
    }
    if (options.sendEmail !== false) await enqueueStaffInvitation(tx, actor, member, now, { zitadelInvite: options.zitadelInvite, membersAtEntra: options.membersAtEntra });
    else await recordInvitationNotSent(tx, actor, member, now);
    return member;
  });
}

/** The trail of an invitation left unsent at the add (slice 4): who added whom, as which message, and that nothing left. */
async function recordInvitationNotSent<T extends Record<string, unknown>>(tx: Database<T>, actor: StaffUser, member: StaffUser, now: Date): Promise<void> {
  await recordAuditEvent(tx, {
    actorStaffUserId: actor.id,
    action: "staff.invitation_not_sent",
    entityType: "staff_user",
    entityId: member.id,
    metadata: { staffUserId: member.id, messageType: invitationMessageType(member), emailSkipped: true },
    now,
  });
}

/**
 * «Adaugă mai mulți membri» (§524): several club members in one press, each a `MEMBER` row with its
 * own invitation — the whole list or nobody.
 *
 * Every row is validated before any is inserted (§457's rule for a list of addresses): one row that
 * is not an address, one address already on the team with a backoffice role, or more than
 * `MEMBER_ROWS_MAX` rows, and the press adds nobody. The refusal names the box, `members`; the
 * action names the rows. The inserts and the invitations are one transaction, so a failure half-way
 * leaves no half of the list.
 *
 * An address that is already a **member** is not a refusal but `existing` (§524): pressing again
 * with the addresses whose sign-in account the provider refused is how they are retried. Such a row
 * gets no second row and no second platform invitation — only the account step the action runs
 * after the transaction.
 *
 * The existing-address check is a courtesy, as in `inviteStaffUser`: the unique index is the
 * authority, and a colleague adding the same person at the same moment rolls the whole press back.
 *
 * `sendEmail: false` («Adaugă membrii fără invitații», slice 4, §976): the rows are written and no invitation is queued; the
 * action asks nothing of Zitadel and writes `emailSkipped` on its `staff.members_invited` row.
 *
 * `zitadelInvite` (§1000): as `inviteStaffUser`'s — each invitation says Zitadel's steps and waits until the action, member
 * by member, lets it go once Zitadel answered for that member; the press then sends those it let go with the gap at the last
 * of their turns (§1021).
 */
export async function inviteMembers<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: StaffUser,
  input: { rows: readonly MemberRow[]; preferredLocale: "ro" | "en"; tierId?: string | null; sendEmail?: boolean; zitadelInvite?: boolean; membersAtEntra?: boolean },
): Promise<{ added: StaffUser[]; existing: StaffUser[] }> {
  assertAdministrator(actor);
  assertMayAssign(actor, "MEMBER");
  /*
    «Nivel» (§811): one level for every member this press adds, or none. A level that is not there, or is
    hidden, refuses the press before any row is written, naming the box. It is given to the rows ADDED
    only: an address that was already a member keeps the level it has — pressing again to retry an
    account must not change somebody's level.
  */
  const tierId = input.tierId == null ? null : await givableTierId(db, input.tierId);

  if (input.rows.length === 0) throw new DomainError("VALIDATION_ERROR", "no member rows", ["members"]);
  if (input.rows.length > MEMBER_ROWS_MAX) throw new DomainError("VALIDATION_ERROR", `more than ${MEMBER_ROWS_MAX} member rows`, ["members"]);
  const parsed = input.rows.map((row) =>
    staffInviteSchema.safeParse({ email: row.email, displayName: row.displayName, role: "MEMBER", preferredLocale: input.preferredLocale }),
  );
  if (parsed.some((result) => !result.success)) {
    throw new DomainError("VALIDATION_ERROR", "a member row is not an address", ["members"]);
  }
  const invites = parsed.map((result) => result.data as StaffInvite);
  const known = await findStaffUsersAmong(
    db,
    invites.map((invite) => invite.email),
  );
  if (known.some((row) => isBackofficeRole(row.role))) {
    throw new DomainError("CONFLICT", "some addresses are already on the team", ["members"]);
  }
  const existing = new Set(known.map((row) => row.email));

  const now = new Date();
  const added = await db.transaction(async (tx) => {
    // The level held for share while the rows are written: a delete of it waits, then counts these members.
    if (tierId !== null) await holdGivableTier(tx, tierId);
    const members: StaffUser[] = [];
    for (const invite of invites) {
      const email = normalizeStaffEmail(invite.email);
      if (existing.has(email)) continue;
      const member = await insertStaffUser(tx, { ...invite, email, memberTierId: tierId });
      if (input.sendEmail !== false) await enqueueStaffInvitation(tx, actor, member, now, { zitadelInvite: input.zitadelInvite, membersAtEntra: input.membersAtEntra });
      members.push(member);
    }
    return members;
  });
  return { added, existing: known };
}

/** The invitation again (§123, §141): a new row with its own key — a resend is a new trigger. */
export async function resendStaffInvitation<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: StaffUser,
  email: string,
  now = new Date(),
  /**
   * «now» sends it after this response, past the scheduled pass (§540), as a registration's resend
   * does; «queue», the default, leaves it to «Când pleacă emailurile».
   */
  delivery: DeliveryChoice = "queue",
  /**
   * `zitadelInvite` (§1000): the action asks Zitadel again after this — Zitadel's steps, and the hold until it answers; with
   * Zitadel's email on its way the press sends this one at the gap after it, «Trimite acum» or not (§1021).
   */
  /** `membersAtEntra` (§1160): members sign in at Entra — a member's invitation says its code, and «signed in» means at their door. */
  options: { zitadelInvite?: boolean; membersAtEntra?: boolean } = {},
): Promise<StaffUser> {
  assertAdministrator(actor);
  const member = await findStaffUserByEmail(db, email);
  if (!member) throw new DomainError("NOT_FOUND", "no such staff user");
  assertMayManage(actor, member);
  if (signedInAtTheirDoor(member, options.membersAtEntra ?? false)) throw new DomainError("CONFLICT", "this person has signed in already; there is nothing to invite them to");
  // Inside the day's allowance, asked before anything is queued (§80, §540): a refusal leaves nothing.
  if (delivery === "now") await assertRoomToSendNow(db, [invitationMessageType(member)], now);
  const key = await db.transaction(async (tx) => {
    const queued = await enqueueStaffInvitation(tx, actor, member, now, { isManualResend: true, delivery, zitadelInvite: options.zitadelInvite, membersAtEntra: options.membersAtEntra });
    // The press on the audit trail (§540): who, which message, and that it passed the round.
    if (delivery === "now" && queued.id) {
      await recordAuditEvent(tx, {
        actorStaffUserId: actor.id,
        action: "staff.invitation_sent_now",
        entityType: "staff_user",
        entityId: member.id,
        metadata: { outboxId: queued.id, messageType: invitationMessageType(member), bypassedSchedule: true },
        now,
      });
    }
    return queued.key;
  });
  // The invitation, after this response, whatever «Când pleacă emailurile» says (§540) — when the action let it go at once. One
  // the action gave the gap after Zitadel's answer is not due then, and the press's own drain at its turn sends it (§1021).
  if (delivery === "now") drainOutboxRowsAfterResponse(await outboxIdsForKey(db, key));
  return member;
}

/** A club member is invited to the members' zone, never to "the team that runs the site" (§524). */
function invitationMessageType(member: StaffUser): "STAFF_INVITATION" | "MEMBER_INVITATION" {
  return isBackofficeRole(member.role) ? "STAFF_INVITATION" : "MEMBER_INVITATION";
}

/**
 * The gap between Zitadel's email and the club's (§1021, amending §1000, whose ask was «cumva trebuie un delay intre mailurile
 * de logare» — and the two still arrived together): when Zitadel answered a press with its own email on the way, the club's
 * invitation is due this long after that answer (`releaseInvitationHold`), and the press's own drain sends it then
 * (`sendInvitationsAtTheirTurn`) — so the person opens Zitadel's first, chooses the password, and finds the steps after it.
 */
export const INVITATION_GAP_MS = 90_000;

/**
 * The staff page's function ceiling, in seconds — its `export const maxDuration`, which a Server Action posted from that page
 * runs under, the press's wait for the gap included. A literal there (Next reads the segment's config statically); a test
 * keeps the two equal.
 */
export const STAFF_PRESS_MAX_DURATION_S = 300;

/**
 * How long the club's invitation waits for Zitadel (§1000, amended by §1021). A press that will ask Zitadel for the account
 * queues it with `next_attempt_at` this far ahead — the column the claim already waits on, and the one a first attempt is held
 * by too (`EnqueueEmailParams.notBefore`) — and the action moves it once Zitadel answered (`releaseInvitationHold`), before the
 * press's response: to the gap after that answer, or to now when no email of Zitadel's is coming. No drain or pinger takes it
 * before. The hold is the bound for an action that never got to the release, and it is never earlier than the gap could be:
 * a release happens inside the press's function, which lives at most `STAFF_PRESS_MAX_DURATION_S`, so the latest turn a release
 * could set is that ceiling plus the gap after the enqueue — the hold.
 */
export const INVITATION_HOLD_MS = STAFF_PRESS_MAX_DURATION_S * 1_000 + INVITATION_GAP_MS;

/** Every invitation of one person is keyed under this (`enqueueStaffInvitation`): the add's, each resend's. */
function invitationKeyPrefix(staffUserId: string): string {
  return `staff:${staffUserId}:invitation:`;
}

async function enqueueStaffInvitation<T extends Record<string, unknown>>(
  tx: Parameters<typeof enqueueEmail<T>>[0],
  actor: StaffUser,
  member: StaffUser,
  now: Date,
  how: { isManualResend?: boolean; delivery?: DeliveryChoice; zitadelInvite?: boolean; membersAtEntra?: boolean } = {},
): Promise<{ id: string | null; key: string }> {
  const delivery = how.delivery ?? "queue";
  const key = `${invitationKeyPrefix(member.id)}${now.toISOString()}`;
  // Whose the account is, said as the email's steps (§1000): Zitadel's when the action asks it, the person's otherwise; a member's
  // Entra one-time code once members sign in there (§1160), Zitadel asked nothing.
  const signInSteps: SignInSteps = !isBackofficeRole(member.role) && how.membersAtEntra ? "code" : how.zitadelInvite ? "zitadel" : "self";
  const queued = await enqueueEmail(tx, {
    participantId: null,
    registrationId: null,
    // The same row, the same sign-in, its own words (§524).
    messageType: invitationMessageType(member),
    locale: member.preferredLocale,
    recipientEmail: member.email,
    // Marked for the queue panel's «Pleacă acum» on a press that sends now (§540).
    payload: markedForNow({ displayName: member.displayName, role: STAFF_ROLE_LABEL[member.role], inviterName: actor.displayName, signInSteps }, delivery),
    idempotencyKey: key,
    requestedByStaffUserId: actor.id,
    isManualResend: how.isManualResend ?? false,
    now,
    // Held until Zitadel answered (§1000): the action lets it go, or the bound does.
    ...(signInSteps === "zitadel" ? { notBefore: new Date(now.getTime() + INVITATION_HOLD_MS) } : {}),
    // Sent now by the press's own drain after the transaction (§540), not by the timing's.
    drainAfter: delivery !== "now",
  });
  return { id: queued?.id ?? null, key };
}

/**
 * What one release let go (§1021): the rows, and the turn they wait for — null when they are due at once.
 */
export type ReleasedInvitation = { ids: string[]; dueAt: Date | null };

/**
 * The club's invitation let go once Zitadel answered (§1000, amended by §1021). Only what the hold still holds: this person's
 * invitations, waiting and never tried, queued with Zitadel's steps. `steps` is what Zitadel's answer makes true
 * (`signInStepsAfter`):
 *
 * - `zitadel` — an account made, or found without a password: Zitadel's email is on its way, so the club's is due
 *   `INVITATION_GAP_MS` after `answeredAt`, marked for its press to send at that turn (`SENT_AT_TURN_FLAG`); the action hands
 *   the result to `sendInvitationsAtTheirTurn`. No drain or pinger takes it before (the claim honours `next_attempt_at`).
 * - `self` — Zitadel refused, or there was no key after all — and `ready` — the account already signs in: no email of
 *   Zitadel's is coming, so the row is due at once, as every invitation was, and its steps are rewritten to the person's own.
 *
 * Called by the action, outside the row's transaction, which had to commit before Zitadel was asked. A row let go is not held
 * any more, so a second call finds nothing.
 */
export async function releaseInvitationHold<T extends Record<string, unknown>>(
  db: Database<T>,
  staffUserId: string,
  steps: SignInSteps,
  answeredAt: Date = new Date(),
): Promise<ReleasedInvitation> {
  const prefix = invitationKeyPrefix(staffUserId);
  const gap = steps === "zitadel" ? new Date(answeredAt.getTime() + INVITATION_GAP_MS) : null;
  const released = await db
    .update(emailOutbox)
    .set(
      gap
        ? { nextAttemptAt: gap, payloadJson: sql`${emailOutbox.payloadJson} || ${JSON.stringify({ [SENT_AT_TURN_FLAG]: true })}::jsonb` }
        : { nextAttemptAt: null, payloadJson: sql`${emailOutbox.payloadJson} || ${JSON.stringify({ signInSteps: steps })}::jsonb` },
    )
    .where(
      and(
        eq(emailOutbox.status, "PENDING"),
        eq(emailOutbox.attemptCount, 0),
        isNotNull(emailOutbox.nextAttemptAt),
        // A row a provider's pause handed back (`releaseForPause`) also reads attempt 0 with a next attempt: it carries its error
        // and waits for its own moment — only the hold this press queued is let go.
        isNull(emailOutbox.lastError),
        inArray(emailOutbox.messageType, ["STAFF_INVITATION", "MEMBER_INVITATION"]),
        sql`left(${emailOutbox.idempotencyKey}, ${prefix.length}) = ${prefix}`,
        sql`(${emailOutbox.payloadJson} ->> 'signInSteps') = 'zitadel'`,
        // Never let go twice: a row already given its turn is the turn's (a retried press asks Zitadel again).
        sql`not coalesce((${emailOutbox.payloadJson} ->> ${SENT_AT_TURN_FLAG}::text) = 'true', false)`,
      ),
    )
    .returning({ id: emailOutbox.id });
  const ids = released.map((row) => row.id);
  return { ids, dueAt: gap && ids.length > 0 ? gap : null };
}

/**
 * The invitations a press let go with the gap, sent by that press itself at their turn (§1021): one bounded wait inside the
 * `after()` of its response, for the last of their turns — a members' press waits once, for the member Zitadel answered last —
 * then exactly those rows, whatever «Când pleacă emailurile» says (`drain.ts#drainOutboxRowsAtTurnAfterResponse`). Rows due at
 * once (`self`, `ready`) are not among them: they leave as every invitation did, with the drain the enqueue scheduled or
 * «Trimite acum»'s. A function stopped before the turn leaves the rows PENDING and due, for the outbox job's next pass.
 */
export function sendInvitationsAtTheirTurn(released: readonly ReleasedInvitation[]): void {
  const turn = lastTurnOf(released);
  if (turn) drainOutboxRowsAtTurnAfterResponse(turn.ids, turn.dueAt);
}

/** The rows a press let go with the gap, and the last of their turns; null when none waits for one. */
export function lastTurnOf(released: readonly ReleasedInvitation[]): { ids: string[]; dueAt: Date } | null {
  const waiting = released.filter((release): release is { ids: string[]; dueAt: Date } => release.dueAt !== null && release.ids.length > 0);
  if (waiting.length === 0) return null;
  return {
    ids: waiting.flatMap((release) => release.ids),
    dueAt: new Date(Math.max(...waiting.map((release) => release.dueAt.getTime()))),
  };
}

export async function changeStaffRole<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: StaffUser,
  targetId: string,
  role: StaffRole,
): Promise<StaffUser> {
  assertAdministrator(actor);

  const target = await findStaffUserById(db, targetId);
  if (!target) throw new DomainError("NOT_FOUND", "no such staff user");

  /**
   * Two refusals that exist to keep the club out of a locked backoffice.
   *
   * An Administrator cannot change their own role: the usual way this goes wrong is someone
   * "tidying up" their own account to MODERATOR and discovering nobody can undo it. And the last
   * Superadministrator cannot be demoted, because only a Superadministrator makes another (§450)
   * and the platform's settings would have nobody left who may change them.
   */
  if (target.id === actor.id) {
    throw new DomainError("FORBIDDEN", "an administrator cannot change their own role");
  }
  // A Superadministrator's row, and the Superadministrator's role, are a Superadministrator's
  // to touch (§450): an Administrator neither demotes the owner nor promotes a colleague to it.
  assertMayManage(actor, target);
  assertMayAssign(actor, role);
  if (
    isSuperadmin(target.role) &&
    !isSuperadmin(role) &&
    (await countSuperadministrators(db)) <= 1
  ) {
    throw new DomainError("CONFLICT", "the last superadministrator cannot be demoted");
  }

  /*
    The person's grants go with a role that may not hold them (§687), in the same transaction as the
    role: a colleague made a club member keeps no grant (a member is no staff, §524), and one made an
    Administrator has the permission by rank — a grant left behind would come back, unseen, on a
    later demotion. Each removal is audited with the reason `role_change`. Whoever coaches no more — the tick went with the role, or the
    rank that stood for it did (§1190) — leaves the plans they led (§1167).
  */
  const now = new Date();
  return db.transaction(async (tx) => {
    const updated = await updateStaffUserRole(tx, targetId, role);
    if (!updated) throw new DomainError("NOT_FOUND", "no such staff user");
    // A level belongs to a club member's account (§811): a colleague made of a member holds none, as no grant (§687) either. Audited.
    // The level re-read under the row's lock the update just took: one given between the first read and here is cleared too.
    const held = !canHoldMemberTier(role) ? (await lockStaffUserTier(tx, targetId))?.memberTierId ?? null : null;
    if (held !== null) {
      await setStaffUserTier(tx, targetId, null, now);
      await recordAuditEvent(tx, {
        actorStaffUserId: actor.id,
        action: "staff.member_tier.cleared",
        entityType: "staff_user",
        entityId: targetId,
        metadata: { staffUserId: targetId, tierId: null, previousTierId: held, reason: "role_change" },
        now,
      });
    }
    for (const permission of STAFF_PERMISSIONS) {
      if (canHoldPermission(role, permission)) continue;
      const removed = await deleteStaffPermissions(tx, targetId, permission);
      if (removed.length === 0) continue;
      await recordAuditEvent(tx, {
        actorStaffUserId: actor.id,
        action: "staff.permission.revoked",
        entityType: "staff_user",
        entityId: targetId,
        metadata: { staffUserId: targetId, permission, reason: "role_change" },
        now,
      });
    }
    const after = await findStaffUserById(tx, targetId);
    if (!after || !canCoach(after)) await releasePlansOf(tx, targetId, now);
    return updated;
  });
}

/**
 * Remove someone's access.
 *
 * The row is deleted rather than flagged: it is the allowlist, and an allowlist entry that
 * means "not allowed" is a bug waiting for a query that forgets the flag. Everything they
 * authored survives — the attribution columns are `ON DELETE SET NULL`, so a departing
 * volunteer takes no event page with them. What they wrote about themselves in the members' zone — workouts, races, a plan
 * they were in — goes with the row, as the privacy notice says and the dialog warns; the plans they coached stay, hidden and
 * without a coach (`releasePlansOf`, §1167).
 */
export async function revokeStaffUser<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: StaffUser,
  targetId: string,
): Promise<void> {
  assertAdministrator(actor);

  const target = await findStaffUserById(db, targetId);
  if (!target) throw new DomainError("NOT_FOUND", "no such staff user");

  if (target.id === actor.id) {
    throw new DomainError("FORBIDDEN", "an administrator cannot remove their own access");
  }
  assertMayManage(actor, target);
  if (isSuperadmin(target.role) && (await countSuperadministrators(db)) <= 1) {
    throw new DomainError("CONFLICT", "the last superadministrator cannot be removed");
  }

  await db.transaction(async (tx) => {
    // The person's row before their plans, the order every coach's write takes them in (§1167).
    await lockStaffUserRole(tx, targetId);
    await releasePlansOf(tx, targetId, new Date());
    await deleteStaffUser(tx, targetId);
  });
}
