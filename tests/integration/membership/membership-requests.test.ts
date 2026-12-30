import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs } from "@/db/schema/audit-logs";
import { emailOutbox } from "@/db/schema/email-outbox";
import { memberTiers } from "@/db/schema/member-tiers";
import { membershipRequests } from "@/db/schema/membership-requests";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import { describesMembershipRequests } from "@/modules/legal-documents/domain/merge-fields";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import { findRequestByEmail, listRequests } from "@/modules/membership/repository";
import { approveRequest, declineRequest, sendRequest, withdrawRequest } from "@/modules/membership/service";
import { resolveEntraMemberSignIn, resolveZitadelSignIn, staffTokenAt } from "@/modules/staff-identity/auth-callbacks";
import { insertStaffUser } from "@/modules/staff-identity/repository";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-060-01, BR-REQ-053-01 — «Vreau să fiu membru» (DECISIONS.md §1165): a stranger who proved their address may ask, and only
 * an Administrator's approval opens anything.
 */
const NOW = new Date("2026-12-30T10:00:00.000Z");
const ANA = { email: "Ana@Example.test" };
const fields = (over: Partial<Parameters<typeof sendRequest>[2]> = {}) => ({ displayName: "Ana Pop", about: "Alerg lunea.", tierId: "", preferredLocale: "ro", ...over });

describe("BR-REQ-060-01 membership requests (§1165)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  let admin: StaffUser;
  const tier = async (name: string, hidden = false) => (await db.insert(memberTiers).values({ nameRo: name, nameEn: name, position: 1, hidden }).returning())[0];
  const ask = (over?: Parameters<typeof fields>[0], open = true) => sendRequest(db, ANA, fields(over), { open, now: NOW });
  const outbox = () => db.select().from(emailOutbox);

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
  });
  afterAll(async () => close());
  beforeEach(async () => {
    await resetTables(db);
    admin = await insertStaffUser(db, { email: "admin@example.test", displayName: "Admin", role: "ADMIN" });
  });

  it("lets a stranger in at Entra only while requests are open, as an applicant and nothing more", async () => {
    expect(await resolveEntraMemberSignIn(db, ANA)).toBe(false);
    expect(await resolveEntraMemberSignIn(db, ANA, { requestsOpen: true })).toBe(true);
    // Open or not, no token without an address, no colleague, and never a stranger at the team's door.
    expect(await resolveEntraMemberSignIn(db, { email: null }, { requestsOpen: true })).toBe(false);
    expect(await resolveEntraMemberSignIn(db, { email: "admin@example.test" }, { requestsOpen: true })).toBe("team");
    expect(await resolveZitadelSignIn(db, { subject: "z:ana", email: "ana@example.test", emailVerified: true }, NOW, { membersAtEntra: true })).toBe(false);

    const token = await staffTokenAt(db, {}, { subject: null, email: ANA.email, name: " Ana Pop " }, NOW);
    expect(token).toMatchObject({ applicantEmail: "ana@example.test", applicantName: "Ana Pop", door: "entra" });
    expect(token).not.toHaveProperty("staffUserId");
    // A member's token names their row and no applicant.
    await insertStaffUser(db, { email: "ion@example.test", displayName: "Ion", role: "MEMBER" });
    expect(await staffTokenAt(db, {}, { subject: null, email: "ion@example.test", name: "Ion" }, NOW)).not.toHaveProperty("applicantEmail");
  });

  it("keeps one request per address, changed by a second press, and gives no account", async () => {
    const gold = await tier("Aur");
    expect(await ask()).toEqual({ changed: false });
    expect(await ask({ displayName: " Ana Popescu ", about: " ", tierId: gold.id })).toEqual({ changed: true });
    expect(await listRequests(db)).toMatchObject([{ email: "ana@example.test", displayName: "Ana Popescu", about: null, memberTierId: gold.id }]);
    expect(await db.select().from(staffUsers)).toHaveLength(1);
    expect(await outbox()).toEqual([]);
  });

  it("refuses a request while they are shut, from an address already in, with no name, or for a level not given", async () => {
    const hidden = await tier("Vechi", true);
    await expect(ask({}, false)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(ask({ displayName: "  " })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(ask({ about: "x".repeat(501) })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(ask({ tierId: hidden.id })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(ask({ tierId: "nu" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(sendRequest(db, { email: "ADMIN@example.test" }, fields(), { open: true, now: NOW })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await listRequests(db)).toEqual([]);
  });

  it("is taken back by the person", async () => {
    await ask();
    await withdrawRequest(db, { email: "ion@example.test" });
    expect(await findRequestByEmail(db, ANA.email)).toBeDefined();
    await withdrawRequest(db, ANA);
    expect(await listRequests(db)).toEqual([]);
  });

  it("approved: a member's account with the level the Administrator chose, one email, one audit row without a name", async () => {
    const [gold, silver] = [await tier("Aur"), await tier("Argint")];
    await ask({ tierId: gold.id, preferredLocale: "en" });
    const [request] = await listRequests(db);
    expect(await approveRequest(db, admin, { requestId: request.id, tierId: silver.id, now: NOW })).toEqual({ added: true });

    const [member] = await db.select().from(staffUsers).where(eq(staffUsers.email, "ana@example.test"));
    expect(member).toMatchObject({ role: "MEMBER", displayName: "Ana Pop", preferredLocale: "en", memberTierId: silver.id });
    expect(await listRequests(db)).toEqual([]);
    expect(await outbox()).toMatchObject([{ messageType: "MEMBERSHIP_APPROVED", recipientEmail: "ana@example.test", locale: "en" }]);
    const [audit] = await db.select().from(auditLogs).where(eq(auditLogs.action, "staff.membership.approved"));
    expect(audit).toMatchObject({ actorStaffUserId: admin.id, entityId: member.id, metadataJson: { tierId: silver.id, askedTierId: gold.id } });
    expect(JSON.stringify(audit)).not.toMatch(/ana/i);
    // The same sign-in now opens the zone; a second press finds nothing.
    expect(await resolveEntraMemberSignIn(db, ANA)).toBe(true);
    await expect(approveRequest(db, admin, { requestId: request.id, tierId: "", now: NOW })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("declined: everything deleted, one email, and an audit row that does not say whose", async () => {
    await ask();
    const [request] = await listRequests(db);
    await declineRequest(db, admin, { requestId: request.id, now: NOW });
    expect(await db.select().from(membershipRequests)).toEqual([]);
    expect(await db.select().from(staffUsers)).toHaveLength(1);
    expect(await outbox()).toMatchObject([{ messageType: "MEMBERSHIP_DECLINED", recipientEmail: "ana@example.test" }]);
    const [audit] = await db.select().from(auditLogs).where(eq(auditLogs.action, "staff.membership.declined"));
    expect(audit.entityId).toBe(request.id);
    expect(JSON.stringify(audit)).not.toMatch(/ana/i);
  });

  it("answers without an email when the Administrator says so", async () => {
    await ask();
    const [request] = await listRequests(db);
    await approveRequest(db, admin, { requestId: request.id, tierId: "", sendEmail: false, now: NOW });
    expect(await outbox()).toEqual([]);
  });

  it("leaves alone an account made on «Echipa» while the request waited", async () => {
    const gold = await tier("Aur");
    await ask({ tierId: gold.id });
    const made = await insertStaffUser(db, { email: "ana@example.test", displayName: "Ana P.", role: "CONTRIBUTOR" });
    const [request] = await listRequests(db);
    expect(await approveRequest(db, admin, { requestId: request.id, tierId: gold.id, now: NOW })).toEqual({ added: false });
    const [row] = await db.select().from(staffUsers).where(eq(staffUsers.id, made.id));
    expect(row).toMatchObject({ role: "CONTRIBUTOR", displayName: "Ana P.", memberTierId: null });
    expect(await outbox()).toEqual([]);
  });

  it("is an Administrator's to answer: an Organizer, a volunteer and a member are refused", async () => {
    await ask();
    const [request] = await listRequests(db);
    for (const role of ["MODERATOR", "CONTRIBUTOR", "MEMBER"] as const) {
      const actor = await insertStaffUser(db, { email: `${role.toLowerCase()}@example.test`, displayName: role, role });
      await expect(approveRequest(db, actor, { requestId: request.id, tierId: "", now: NOW })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(declineRequest(db, actor, { requestId: request.id, now: NOW })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(await listRequests(db)).toHaveLength(1);
  });

  it("BR-REQ-053-01: is described by the notice's template in both languages, and by none without its marker", () => {
    expect(describesMembershipRequests(privacyNoticeRo)).toBe(true);
    expect(describesMembershipRequests(privacyNoticeEn)).toBe(true);
    expect(describesMembershipRequests({ sections: [] })).toBe(false);
  });
});
