import { describe, expect, it } from "vitest";
import { TEMPLATED_MESSAGE_TYPES } from "@/modules/notifications/domain/relay";
import type { EmailMessageType } from "@/db/schema/email-outbox";
import { getPathname } from "@/i18n/navigation";
import { buildOutgoingEmail, type TemplateData } from "@/modules/notifications/templates";
import { env } from "@/shared/config/env";

/**
 * BR-REQ-080-01 — every participant message says who sends it and where the privacy notice is
 * (GDPR art. 13; `DECISIONS.md` §323).
 *
 * The line is the last thing in each language's half: "Primești acest mesaj de la <club> pentru o
 * înscriere făcută cu această adresă de e-mail. Cum folosim datele: <the notice>" (§419) — the notice in that half's own
 * language, from `APP_BASE_URL`. The club's own mail (the archive copy, the confirmation
 * notice) and the staff invitation are not a participant's message about their data and carry
 * none; the invitation says what the club keeps about its team in its own body instead.
 */
const DATA: TemplateData = {
  participantName: "Ana Pop",
  eventTitle: "Crosul aniversar",
  eventLocationName: "Parcul Tractorul",
  eventStartsAtFormatted: "duminică, 11 oct. 2026, 09:00",
  currentStatus: "CONFIRMED",
};

// A member's invitation (§524) says what the account keeps in its own body, as the colleague's does.
// The Administrators' notice of a moved legal template (§639) is about nobody's data either.
const CLUB_MAIL: readonly EmailMessageType[] = [
  "DECLARATION_ARCHIVE",
  "GROUP_RUN_DECLARATION_ARCHIVE",
  "CLUB_CONFIRMATION_NOTICE",
  "STAFF_INVITATION",
  "MEMBER_INVITATION",
  "MEMBERSHIP_APPROVED",
  "MEMBERSHIP_DECLINED",
  "LEGAL_TEMPLATES_CHANGED",
  "UNREACHABLE_WINDOW_OPENED",
  "UNREACHABLE_WINDOW_CLOSED",
  // «Anunță-mă când rămân N locuri» (§906): to the Administrators.
  "PLACES_ALERT",
  // The deadline release's summary (§914): to the Administrators.
  "UNSIGNED_RELEASED",
  // The members' shop (§683): a member's account and the club's mailbox; the notice names the shop.
  "SHOP_ORDER_PLACED",
  "SHOP_ORDER_PAID",
  "SHOP_ORDER_CLUB_NOTICE",
  // The organizers' notice of a volunteer's sign-up (§754): to colleagues; the volunteer's own receipt keeps its line.
  "VOLUNTEER_CLUB_NOTICE",
];

const noticeUrl = (locale: "ro" | "en") => `${env.APP_BASE_URL}${getPathname({ locale, href: "/legal/privacy" })}`;

function render(messageType: EmailMessageType, locale: "ro" | "en") {
  return buildOutgoingEmail({
    to: "ana@example.ro",
    locale,
    idempotencyKey: `test:privacy:${messageType}:${locale}`,
    messageType,
    data: DATA,
    actionUrl: "https://example.test/ro/inregistrari/confirmare/secret",
  });
}

describe("BR-REQ-080-01 the privacy line on every participant message (§323)", () => {
  const participantTypes = (TEMPLATED_MESSAGE_TYPES as EmailMessageType[]).filter((type) => !CLUB_MAIL.includes(type));

  for (const messageType of participantTypes) {
    for (const locale of ["ro", "en"] as const) {
      it(`${messageType} (${locale}) names the controller and links the notice in both languages`, () => {
        const email = render(messageType, locale);
        for (const half of ["ro", "en"] as const) {
          const url = noticeUrl(half);
          expect(email.text, `text links the ${half} notice`).toContain(url);
          // Nothing glued to the address in the text part, where a client links whatever touches it.
          expect(email.text, `no full stop after the ${half} address`).not.toContain(`${url}.`);
          expect(email.html, `html links the ${half} notice`).toContain(`href="${url}"`);
        }
        expect(email.text).toMatch(/Cum folosim datele( tale)?:/);
        expect(email.text).toMatch(/How we use (your|the) data:/);
      });
    }
  }

  it("says the message is about the registration, and for the opening notice that it was asked for", () => {
    const confirmation = render("REGISTRATION_CONFIRMED", "ro");
    // Neutral since §419: the registration may be a child's or a family member's made with this address.
    expect(confirmation.text).toMatch(/Primești acest mesaj de la .+ pentru o înscriere făcută cu această adresă de e-mail\. Cum folosim datele:/);
    expect(confirmation.text).toMatch(/You are receiving this message from .+ about a registration made with this email address\. How we use the data:/);
    expect(confirmation.text).not.toContain("pentru înscrierea ta");
    // "Registration is open" answers an address left on the event page, not a registration.
    const opened = render("REGISTRATION_OPENED", "en");
    expect(opened.text).toMatch(/because you asked to be told\./);
    expect(opened.text).not.toContain("about a registration");
  });

  it("names the club's legal name when the deployment has it, the club's name otherwise", () => {
    const text = render("VERIFY_REGISTRATION_EMAIL", "ro").text;
    expect(text).toContain(`de la ${env.CLUB_LEGAL_NAME ?? "Brașov Runners"} pentru`);
  });

  for (const messageType of CLUB_MAIL) {
    it(`${messageType} carries no participant privacy line`, () => {
      const email = render(messageType, "ro");
      expect(email.text).not.toMatch(/Cum folosim datele( tale)?:/);
      expect(email.text).not.toMatch(/How we use (your|the) data:/);
    });
  }

  // §324: the club's copy of a participant message (§320) lands in the club's mailbox, and a
  // line telling its reader "this comes to you about your registration" would be to the wrong reader.
  for (const messageType of ["REGISTRATION_CONFIRMED", "EVENT_REMINDER", "WAITLIST_SPOT_OFFER"] as const) {
    it(`the club's copy of ${messageType} carries no participant privacy line (§324)`, () => {
      const email = buildOutgoingEmail({
        to: "arhiva@example.ro",
        locale: "ro",
        idempotencyKey: `test:privacy:club-copy:${messageType}`,
        messageType,
        data: { ...DATA, clubCopy: true },
      });
      expect(email.text).not.toMatch(/Cum folosim datele( tale)?:/);
      expect(email.text).not.toMatch(/How we use (your|the) data:/);
      expect(email.text).not.toContain("pentru o înscriere făcută");
    });
  }

  it("tells an invited team member what the club keeps about them, with the notice", () => {
    const email = render("STAFF_INVITATION", "ro");
    expect(email.text).toContain("Pentru cont folosim Zitadel");
    expect(email.text).toContain("Your account is held by Zitadel");
    expect(email.html).toContain(`href="${noticeUrl("ro")}"`);
    expect(email.html).toContain(`href="${noticeUrl("en")}"`);
  });

  it("tells an invited club member the same, and never that they joined the team that runs the site (§524)", () => {
    const email = render("MEMBER_INVITATION", "ro");
    expect(email.text).toContain("Pentru cont folosim Zitadel");
    expect(email.text).toContain("Your account is held by Zitadel");
    expect(email.text).toContain("zona membrilor");
    expect(email.text).not.toContain("backoffice");
    expect(email.html).toContain(`href="${noticeUrl("ro")}"`);
    expect(email.html).toContain(`href="${noticeUrl("en")}"`);
  });
});
