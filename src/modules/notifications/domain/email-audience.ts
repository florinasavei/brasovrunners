import type { EmailMessageType } from "@/db/schema/email-outbox";

/**
 * Whom each message type is written for (§670; amending §320's exclusion set): the one map every
 * question about "is this the participant's own mail" is answered from.
 *
 * - **participant** — a message to the person registered (or about to be), at their own address: the
 *   ones the club gets a copy of (§320), the ones that carry the privacy line (§323), and the only ones
 *   whose refusal says anything about that person's address — «Email respins», the automatic re-send's
 *   refusal (§653) and the registration's email state read these alone.
 * - **club** — the club's own mailboxes: the declaration's archive copy (§99, §393) and «somebody has
 *   confirmed» (§245). They carry the participant's id and registration, and a club mailbox that bounces
 *   them is the club's problem, never the runner's.
 * - **staff** — a colleague or a member's account (§141, §524, §639, §657): Echipa's people.
 * - **public** — an address left by somebody who is not registered: the newsletter (§445), «registration
 *   is open» (§146), an invitation (§647).
 *
 * A `Record` over the enum, not an exclusion set: a message type added to `email_message_type` does not
 * compile until somebody chooses its audience, so nothing can become a participant's message by
 * forgetting to name it somewhere.
 */
export type EmailAudience = "participant" | "club" | "staff" | "public";

export const EMAIL_AUDIENCE = {
  VERIFY_REGISTRATION_EMAIL: "participant",
  COMPLETE_DECLARATION: "participant",
  WAITLIST_JOINED: "participant",
  WAITLIST_SPOT_OFFER: "participant",
  REGISTRATION_CONFIRMED: "participant",
  REGISTRATION_CANCELLED: "participant",
  WAITLIST_OFFER_EXPIRED: "participant",
  REGISTRATION_MANAGE_LINK: "participant",
  PROFILE_MANAGE_LINK: "participant",
  REGISTRATION_STATE_NOTICE: "participant",
  EVENT_REMINDER: "participant",
  EVENT_THANKS: "participant",
  DECLARATION_SIGNED: "participant",
  DECLARATION_ARCHIVE: "club",
  BIB_ASSIGNED: "participant",
  STAFF_INVITATION: "staff",
  REGISTRATION_OPENED: "public",
  // «Confirmă că vii» (§811, «Vin!»): to an address nobody has confirmed, about no registration — the public's road, like an invitation's.
  RSVP_CONFIRM: "public",
  // «Vii mâine la …?» (§818): to a newsletter subscriber, about no registration — the public's road, like the new-event alert.
  RSVP_ASK: "public",
  CLUB_CONFIRMATION_NOTICE: "club",
  EVENT_UPDATE_NOTICE: "participant",
  EVENT_CANCELLED: "participant",
  ORGANIZER_MESSAGE: "participant",
  // The signer's own copy (§393): to the person who signed, though no registration is behind it.
  GROUP_RUN_DECLARATION_SIGNED: "participant",
  GROUP_RUN_DECLARATION_ARCHIVE: "club",
  REGISTER_ANOTHER_PERSON: "participant",
  NEWSLETTER_CONFIRM: "public",
  NEWSLETTER: "public",
  NEW_EVENT_ALERT: "public",
  MEMBER_INVITATION: "staff",
  // The answer to a membership request (§1165): to the person who asked, as a member's invitation.
  MEMBERSHIP_APPROVED: "staff",
  MEMBERSHIP_DECLINED: "staff",
  DECLARATION_HOLD_EXPIRED: "participant",
  LEGAL_TEMPLATES_CHANGED: "staff",
  EVENT_INVITATION: "public",
  UNREACHABLE_WINDOW_OPENED: "staff",
  UNREACHABLE_WINDOW_CLOSED: "staff",
  // The members' shop (§683): to a member's account, and to the club's mailbox for orders — Echipa's
  // people and the club, about no registration: never a participant's message.
  SHOP_ORDER_PLACED: "staff",
  SHOP_ORDER_PAID: "staff",
  SHOP_ORDER_CLUB_NOTICE: "staff",
  // A volunteer's sign-up (§754): the person's «am primit» goes to an address nobody has confirmed and about no
  // registration — the public's, with its privacy line, like an invitation's; the organizers' notice is the staff's.
  VOLUNTEER_RECEIVED: "public",
  VOLUNTEER_CLUB_NOTICE: "staff",
  // The volunteer agreement (§758): the link and the accepted copy go to the volunteer — no registration
  // behind them, the public's road like the volunteer's «am primit».
  VOLUNTEER_AGREEMENT_REQUEST: "public",
  VOLUNTEER_AGREEMENT_ACCEPTED: "public",
  // The role the organizers gave a volunteer (§761): to the volunteer, the public's road like their «am primit».
  VOLUNTEER_ROLE_ASSIGNED: "public",
  // The point the organizers put a volunteer at (§956): to the volunteer, no registration behind it — the public's, as the role's.
  VOLUNTEER_POINT: "public",
  // The link to a minor volunteer's parent or guardian (§768): to an address nobody confirmed, no registration behind it — the public's road.
  VOLUNTEER_GUARDIAN_REQUEST: "public",
  // The club's invitation to volunteer (§820): to an address the club typed, no registration behind it — the public's road, like an event invitation's.
  VOLUNTEER_INVITATION: "public",
  // A visitor's message to the club and the platform's notice about a road (§778): to the club's own people, about no
  // participant — the staff's, with no privacy line and no club copy.
  CONTACT_MESSAGE: "staff",
  FEEDBACK_MESSAGE: "staff",
  RELAY_NOTICE: "staff",
  // «Anunță-mă când rămân N locuri» (§906): to the Administrators, about an event's places — no participant.
  PLACES_ALERT: "staff",
  // «Eliberează singur locurile nesemnate la termen» (§914): to the Administrators, about an event's places — no participant.
  UNSIGNED_RELEASED: "staff",
  /*
    «Schimbă adresa»: both notices are the participant's own mail — the old address's, about the registration it held
    until the move, and the new one's. A refusal of either says something about that address and nothing about the other.
  */
  REGISTRATION_ADDRESS_REMOVED: "participant",
  REGISTRATION_ADDRESS_ADDED: "participant",
  // The wish recorded at the desk (§1017): to the registration's own address, about that registration — the participant's own mail.
  LIST_CONSENT_RECORDED: "participant",
} as const satisfies Record<EmailMessageType, EmailAudience>;

export function audienceOf(messageType: EmailMessageType): EmailAudience {
  return EMAIL_AUDIENCE[messageType];
}

/** Every message type written for this audience, in the enum map's order. */
export function messageTypesFor(audience: EmailAudience): EmailMessageType[] {
  return (Object.keys(EMAIL_AUDIENCE) as EmailMessageType[]).filter((type) => EMAIL_AUDIENCE[type] === audience);
}

/** The participant's own messages: the only rows whose refusal is about a participant's address. */
export const PARTICIPANT_MESSAGE_TYPES: readonly EmailMessageType[] = messageTypesFor("participant");

/** The club's own mailboxes' messages (§99, §245, §393) — a club copy of a participant's message is the club's too. */
export const CLUB_MAILBOX_MESSAGE_TYPES: readonly EmailMessageType[] = messageTypesFor("club");

/**
 * Whom one outbox row was for, by role and never by address (§670): the participant; the club's archive
 * copy of a declaration (§99, §393) or its «somebody has confirmed» notice (§245) — the club's audience,
 * told apart because the club fixes them in two different settings; a club copy of a participant's
 * message (§320, the `clubCopy` flag); or a colleague's or the public's. From the audience map, so a type
 * added tomorrow has a role the day it has an audience.
 */
export type RecipientRole = "participant" | "archive" | "notice" | "copy" | "staff" | "public";

export function recipientRoleOf(messageType: EmailMessageType, clubCopy: boolean): RecipientRole {
  if (clubCopy) return "copy";
  const audience = audienceOf(messageType);
  if (audience === "club") return messageType === "CLUB_CONFIRMATION_NOTICE" ? "notice" : "archive";
  return audience;
}

/**
 * The staff audience's messages that are still one person's own mail — a colleague's or a member's invitation, a
 * member's two shop receipts — rather than a notice to the club's people (a new order, a new volunteer, a visitor's
 * message, a road's notice). «Emailuri azi» counts the first as the person's (the design «telling the owner about
 * every email a staff press sends», Critic correction 5), and the toast after a press tells the second as the club's.
 */
export const STAFF_PERSON_TYPES: ReadonlySet<EmailMessageType> = new Set(["STAFF_INVITATION", "MEMBER_INVITATION", "MEMBERSHIP_APPROVED", "MEMBERSHIP_DECLINED", "SHOP_ORDER_PLACED", "SHOP_ORDER_PAID"]);

/**
 * Whether a row goes to the club's own side rather than to a person (the toast after a press, Critic correction 4
 * to the design): a copy, the declaration's archive, «somebody has confirmed» — and a notice to the club's people.
 */
export function isClubSide(messageType: EmailMessageType, clubCopy: boolean): boolean {
  const role = recipientRoleOf(messageType, clubCopy);
  return role === "copy" || role === "archive" || role === "notice" || (role === "staff" && !STAFF_PERSON_TYPES.has(messageType));
}
