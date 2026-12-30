import { describe, expect, it } from "vitest";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";

/**
 * §524 — the privacy-notice template describes the club members' accounts before an Administrator
 * invites one: section 12 names what is kept for a member, that Zitadel holds the account, what the
 * members' zone shows and how the account is deleted; the processors' line says Zitadel holds the
 * team's **and** the members' accounts. `MEMBER_INVITATION` points the member at this notice.
 */
describe("§524 the privacy notice covers the members' accounts", () => {
  const cases = [
    { lang: "ro", body: privacyNoticeRo, heading: "12. Echipa și membrii clubului", zone: "zona membrilor", processor: "Conturile de autentificare ale membrilor clubului le ține {{membersSignIn}}" },
    { lang: "en", body: privacyNoticeEn, heading: "12. The club's team and members", zone: "members' area", processor: "The club members' sign-in accounts are held by {{membersSignIn}}" },
  ] as const;

  it.each(cases)("says it in section 12 and in the processors' line ($lang)", ({ body, heading, zone, processor }) => {
    const section = body.sections.find((candidate) => candidate.heading === heading);
    expect(section, heading).toBeDefined();
    const members = section!.paragraphs.join(" ");
    expect(members).toContain(zone);
    // Who holds the account, filled with the provider in use (§1160): Zitadel, or Microsoft Entra External ID.
    expect(members).toContain("{{membersSignIn}}");
    expect(members).toContain("art. 6(1)(f)");
    expect(body.sections.flatMap((candidate) => candidate.paragraphs).some((paragraph) => paragraph.includes(processor))).toBe(true);
  });

  it("keeps the two languages the same shape", () => {
    const shape = (body: typeof privacyNoticeRo) => body.sections.map((section) => section.paragraphs.length);
    expect(shape(privacyNoticeEn)).toEqual(shape(privacyNoticeRo));
  });
});
