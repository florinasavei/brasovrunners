import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { findStaffUserByEmail, insertStaffUser } from "@/modules/staff-identity/repository";
import { resolveEntraMemberSignIn, resolveZitadelSignIn, staffTokenAt } from "@/modules/staff-identity/auth-callbacks";
import { sendRequest, withdrawRequest } from "@/modules/membership/service";
import { signedInAtTheirDoor } from "@/modules/staff-identity/domain/sign-in-door";
import { membersSignInClause } from "@/modules/staff-identity/members-sign-in";
import { describesMembersSignIn } from "@/modules/legal-documents/domain/merge-fields";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-060-01 — the members' own door, DECISIONS.md §1160: club members sign in at Microsoft Entra External ID, the team at
 * Zitadel. One `staff_users` row per person, found at Entra by the address alone; the role says the door, and each door refuses
 * the other's people once members sign in at Entra.
 */
const NOW = new Date("2026-11-30T10:00:00.000Z");

describe("BR-REQ-060-01 members' sign-in at Entra (§1160)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
  });
  afterAll(async () => close());

  beforeEach(async () => {
    await resetTables(db);
  });

  it("admits a MEMBER row by its address, writing nothing on the row", async () => {
    await insertStaffUser(db, { email: "maria@example.test", displayName: "Maria", role: "MEMBER" });

    expect(await resolveEntraMemberSignIn(db, { email: "Maria@Example.test" })).toBe(true);
    const row = await findStaffUserByEmail(db, "maria@example.test");
    // `staff_users_signed_in_has_subject`: no first sign-in without a Zitadel subject, and Entra binds none.
    expect(row?.firstSignedInAt).toBeNull();
    expect(row?.zitadelSubject).toBeNull();
  });

  it("refuses an address nobody invited, a token with no email, and a colleague, who alone is told so (§1170)", async () => {
    await insertStaffUser(db, { email: "ana@example.test", displayName: "Ana", role: "ADMIN" });

    expect(await resolveEntraMemberSignIn(db, { email: "stranger@example.test" })).toBe(false);
    expect(await resolveEntraMemberSignIn(db, { email: null })).toBe(false);
    expect(await resolveEntraMemberSignIn(db, { email: "ana@example.test" })).toBe("team");
  });

  it("an address with no row comes in while requests are open; once they are shut, only somebody whose request still waits, to read it and take it back (§1167)", async () => {
    expect(await resolveEntraMemberSignIn(db, { email: "nou@example.test" }, { requestsOpen: true })).toBe(true);
    expect(await resolveEntraMemberSignIn(db, { email: "nou@example.test" })).toBe(false);
    await sendRequest(db, { email: "Nou@Example.test" }, { displayName: "Nou", about: "", tierId: "", preferredLocale: "ro" }, { open: true, now: NOW });
    expect(await resolveEntraMemberSignIn(db, { email: "nou@example.test" })).toBe(true);
    expect(await resolveEntraMemberSignIn(db, { email: "altul@example.test" })).toBe(false);
    await withdrawRequest(db, { email: "nou@example.test" });
    expect(await resolveEntraMemberSignIn(db, { email: "nou@example.test" })).toBe(false);
  });

  it("Zitadel refuses a member once members sign in at Entra, and admits them before", async () => {
    await insertStaffUser(db, { email: "ion@example.test", displayName: "Ion", role: "MEMBER" });
    const profile = { subject: "zitadel:ion", email: "ion@example.test", emailVerified: true };

    expect(await resolveZitadelSignIn(db, profile, NOW, { membersAtEntra: true })).toBe(false);
    expect((await findStaffUserByEmail(db, "ion@example.test"))?.zitadelSubject).toBeNull();

    expect(await resolveZitadelSignIn(db, profile, NOW)).toBe(true);
    // Bound already: still refused by subject once members sign in at Entra.
    expect(await resolveZitadelSignIn(db, profile, NOW, { membersAtEntra: true })).toBe(false);
  });

  it("Zitadel keeps admitting the team when members sign in at Entra", async () => {
    await insertStaffUser(db, { email: "dan@example.test", displayName: "Dan", role: "MODERATOR" });
    const profile = { subject: "zitadel:dan", email: "dan@example.test", emailVerified: true };
    expect(await resolveZitadelSignIn(db, profile, NOW, { membersAtEntra: true })).toBe(true);
  });

  it("an Entra token carries the row found by address and the door «entra»; Zitadel's the door «zitadel»", async () => {
    const member = await insertStaffUser(db, { email: "eva@example.test", displayName: "Eva", role: "MEMBER" });
    const entra = await staffTokenAt(db, {}, { subject: null, email: "eva@example.test" }, NOW);
    expect(entra).toMatchObject({ staffUserId: member.id, door: "entra", signedInAt: NOW.getTime() });

    const colleague = await insertStaffUser(db, { email: "vlad@example.test", displayName: "Vlad", role: "ADMIN" });
    await resolveZitadelSignIn(db, { subject: "zitadel:vlad", email: "vlad@example.test", emailVerified: true }, NOW);
    const zitadel = await staffTokenAt(db, {}, { subject: "zitadel:vlad", email: "vlad@example.test" }, NOW);
    expect(zitadel).toMatchObject({ staffUserId: colleague.id, door: "zitadel" });
  });

  it("the resend is offered by the door the role uses", () => {
    const at = new Date("2026-11-01T00:00:00.000Z");
    // Before members have their own door: any sign-in counts.
    expect(signedInAtTheirDoor({ role: "MEMBER", firstSignedInAt: at, zitadelSubject: "z" }, false)).toBe(true);
    expect(signedInAtTheirDoor({ role: "MEMBER", firstSignedInAt: null, zitadelSubject: null }, false)).toBe(false);
    // A member at Entra: a sign-in there writes nothing, so the invitation stays offered — even after a Zitadel sign-in before the move.
    expect(signedInAtTheirDoor({ role: "MEMBER", firstSignedInAt: at, zitadelSubject: "z" }, true)).toBe(false);
    expect(signedInAtTheirDoor({ role: "MEMBER", firstSignedInAt: null, zitadelSubject: null }, true)).toBe(false);
    // A member made a colleague: no Zitadel account yet, so the team's invitation is offered.
    expect(signedInAtTheirDoor({ role: "MODERATOR", firstSignedInAt: at, zitadelSubject: null }, true)).toBe(false);
    expect(signedInAtTheirDoor({ role: "MODERATOR", firstSignedInAt: at, zitadelSubject: "z" }, true)).toBe(true);
  });

  it("the privacy notice template names {{membersSignIn}} in both languages, filled with the provider in use", () => {
    for (const locale of ["ro", "en"] as const) {
      expect(describesMembersSignIn(locale === "ro" ? privacyNoticeRo : privacyNoticeEn)).toBe(true);
      expect(membersSignInClause(locale, false)).toBe("Zitadel");
      expect(membersSignInClause(locale, true)).toContain("Microsoft Entra External ID");
    }
  });
});
