import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { locale } from "./locale";
import { participants } from "./participants";
import { registrations } from "./registrations";
import { staffUsers } from "./staff-users";

/** The message types of AGENTS.md §16.3. No message may be sent that is not one of them. */
export const emailMessageType = pgEnum("email_message_type", [
  "VERIFY_REGISTRATION_EMAIL",
  "COMPLETE_DECLARATION",
  "WAITLIST_JOINED",
  "WAITLIST_SPOT_OFFER",
  "REGISTRATION_CONFIRMED",
  "REGISTRATION_CANCELLED",
  "WAITLIST_OFFER_EXPIRED",
  "REGISTRATION_MANAGE_LINK",
  "PROFILE_MANAGE_LINK",
  "REGISTRATION_STATE_NOTICE",
  /** The reminder lead before the start — the event's or the club's, two days unset (§377) — to every confirmed participant, once (`DECISIONS.md` §81). */
  "EVENT_REMINDER",
  /** After the race, by hand, once per event, to everyone who was checked in (§82). */
  "EVENT_THANKS",
  /** Right after signing: the signed declaration as a PDF, the participant's own copy (§95). */
  "DECLARATION_SIGNED",
  // The club's archive copy of the same PDF (§99): to `DECLARATIONS_ARCHIVE_TO`, no token.
  "DECLARATION_ARCHIVE",
  // A race number given or changed by hand after confirmation (§105): the runner is told.
  "BIB_ASSIGNED",
  // A colleague added on Echipa (§141): who added them, as what, and where to sign in. No token.
  "STAFF_INVITATION",
  // "Registration is open" to an address left on the event's page before the window (§146):
  // no participant, no token; the action is the ordinary registration page.
  "REGISTRATION_OPENED",
  // "Somebody has confirmed" to the club's own mailboxes (§245): who, for which event, and
  // their number. No token and no link a participant could act on — the club signs in.
  "CLUB_CONFIRMATION_NOTICE",
  // "Detalii actualizate" (§331): the organizer ticked "Anunță participanții" on a save that
  // moved the place, the start or the programme, or wrote a note. One per active registration,
  // in its own language; the changed facts are read at send time. No token.
  "EVENT_UPDATE_NOTICE",
  // "{event} a fost anulat" (§331): the event was cancelled in the editor, with the reason the
  // organizer typed. One per active registration; the registration itself is left as it was.
  "EVENT_CANCELLED",
  // "Trimite un mesaj participanților" (§364): a message the organizer writes per send — bad
  // weather, a changed start, anything — in Romanian and English, to the registrants of one event
  // they choose (confirmed, waiting, owing the declaration, or all three). The words travel in the
  // payload; the registrant's language reads first. No token, no attachment.
  "ORGANIZER_MESSAGE",
  // The optional self-declaration signed on a group run's page (§393): the signer's copy, with the
  // PDF. No registration and no participant behind it — the declaration's own row, by id in the
  // payload. No token: there is nothing to manage.
  "GROUP_RUN_DECLARATION_SIGNED",
  // The club's archive copy of the same declaration (§393, as §99 for the race's): to the
  // declarations mailbox, the identity document masked (§320). Its own type, as §99 decided for
  // the race's archive copy: "the club's copy" is a type the emails page lists by name.
  "GROUP_RUN_DECLARATION_ARCHIVE",
  // "Ești deja înscris(ă) — vrei să înscrii pe altcineva cu aceeași adresă?" (§389): the public
  // form was sent again for an event, with an address that already holds a registration there and
  // a different runner's name. Nothing is created; this goes to the address, with a single-use
  // link to the form for the other person (the address fixed) — or, at the club's limit of
  // registrations per address, the sentence that says so and no link.
  "REGISTER_ANOTHER_PERSON",
  // The newsletter (§445), three types, none about a registration and none with a participant:
  // the double opt-in's one message to an address left in the contact page's pop-up — the link
  // that confirms the subscription, or, for an address already subscribed, the link to its own
  // page; nothing else is ever sent to an unconfirmed address.
  "NEWSLETTER_CONFIRM",
  // A newsletter the club wrote on `/admin/newsletter`, in both languages, to the subscribers of one
  // topic — its words in `newsletter_sends`, the row carrying only the send's id. The link to
  // choose topics or unsubscribe in every one.
  "NEWSLETTER",
  // "A new event is on the calendar": queued by the maintenance job once per event, the first run
  // after it is published, to the subscribers of its topics. The weekly group run never.
  "NEW_EVENT_ALERT",
  // A club member added on Echipa (§524): who added them and where to sign in for the members'
  // zone — never "the team that runs the site", which is the staff invitation's sentence. No token.
  "MEMBER_INVITATION",
  // «Locul pentru {participantName} la {event} a expirat» («Locul tău» without a name; §638): a
  // declaration hold released to somebody who wanted the place (§160) — the person who held it
  // unsigned is told, once per lapsed hold, whatever path released it. Not an offer's lapse: that
  // stays silent (§331, `WAITLIST_OFFER_EXPIRED`). No token.
  "DECLARATION_HOLD_EXPIRED",
  // "The legal templates changed: regenerate and approve" (§639): queued by the maintenance job, at most
  // once a club day as a digest from 08:00 club time (§775), to every active Administrator and Superadministrator with an
  // address. To a colleague, like the invitation: no participant, no token; the action is
  // `/admin/legal/new`, behind the sign-in.
  "LEGAL_TEMPLATES_CHANGED",
  /** A personal invitation to an event (§647): the place kept until a deadline, one link that opens the form prefilled. */
  "EVENT_INVITATION",
  // «Site-ul nu se găsește după nume» (§657): the maintenance job, reached by another address, found
  // the site's public name not resolving on two probes ten minutes apart, and holds every participant
  // deadline until it does again. Once per window, to every Administrator and Superadministrator, on
  // the club's road (Gmail: the club's own domain may be the thing that is gone). No participant, no token.
  "UNREACHABLE_WINDOW_OPENED",
  // «Ceasul termenelor a stat pe loc» (§657): a window is over — when, how it was seen, how long was
  // given back, how many deadlines moved, which claims were not revived, and what to check.
  // Once per window (a `pings` one too), to the same people.
  "UNREACHABLE_WINDOW_CLOSED",
  // The members' shop (§683): «Comanda ta a fost primită» to the member — the order and the club's
  // payment words; payment is outside the site. The order's id in the payload; no token.
  "SHOP_ORDER_PLACED",
  // «Comanda ta e plătită»: an Administrator marked the order paid. To the member, no token.
  "SHOP_ORDER_PAID",
  // One per order to «Cine primește comenzile» on «Magazin» (its own section since §687), when the club set an address:
  // who ordered what. No token; the club opens the list behind the sign-in.
  "SHOP_ORDER_CLUB_NOTICE",
  // A volunteer's sign-up on an event's page (§754): «Ți-am primit oferta de voluntar» to the person, in the
  // language of the page. The volunteer's id in the payload; no token and no link that acts — the organizers
  // confirm, the person does nothing — which is why no confirmation of the address is asked first.
  "VOLUNTEER_RECEIVED",
  // One per sign-up to each Organizer, Administrator and Superadministrator (§754): who offered for which role
  // of which event. No token; the button opens the event's «Voluntari» card behind the sign-in.
  "VOLUNTEER_CLUB_NOTICE",
  // The volunteer agreement (§758): an organizer's «Trimite linkul contractului» for a volunteer entered by hand —
  // the agreement in force, and the single-use link to accept it (minted at the send; only its hash is kept, on the
  // volunteer's row, §12.8). The volunteer's id in the payload.
  "VOLUNTEER_AGREEMENT_REQUEST",
  // «Ai acceptat contractul de voluntariat», after the link: the person's copy, the agreement as a PDF attached.
  "VOLUNTEER_AGREEMENT_ACCEPTED",
  // «Rolul tău la …» (§761): the organizers gave a volunteer a role — one short message naming it, in the person's
  // language. The volunteer's and the role's ids in the payload; withdrawn at the send when the role was changed
  // again since, or the person cancelled. No token, no link that acts.
  "VOLUNTEER_ROLE_ASSIGNED",
  // «Acordul tău pentru …» (§768): a volunteer under eighteen needs their parent's or guardian's agreement — the
  // agreement in force and the single-use link to accept it in the guardian's name, to the guardian's address
  // (minted at the send; only its hash is kept, on the volunteer's row, §12.8). The volunteer's id in the payload.
  "VOLUNTEER_GUARDIAN_REQUEST",
  // «Scrie-ne» (§149, amending it in §778): a visitor's message to the club, carried by the outbox like every
  // other mail — by the road the club chose (Gmail or Mailgun), the other when that one is down. The words the
  // visitor wrote travel in the payload until the message is delivered, and are deleted then (`body_deleted_at`);
  // no participant, no registration, no token.
  "CONTACT_MESSAGE",
  // «Spune-ne ceva» (§676, §772; amended in §778): one anonymous message of the four forms, on the same road
  // and with the same rules as the contact form's. Nothing of the sender beyond what the message carries.
  "FEEDBACK_MESSAGE",
  // «O cale de trimitere nu merge» / «Un mesaj nu a putut fi trimis» (§778): the platform's own notice to every
  // Administrator and Superadministrator — a road (Gmail or Mailgun) has been failing for a message, or a visitor's
  // message could not be delivered in a day and its words are deleted. Composed when it is queued, carried by
  // the same worker as the two above; names a road and a count, never a visitor's words or address.
  "RELAY_NOTICE",
  // «Confirmă că vii la …» (§811, «Vin!» part 1): the one message of an unverified answer «Vin!» on a turn-up event —
  // «Da, vin» confirms it, «Nu vin / Nu mai vin» takes it back — or, asked from the page's small fold, the withdraw
  // link alone. To an address nobody has confirmed, about no registration. The answer's id in the payload; both
  // links are minted at the send and only their hashes kept (`event_rsvp_tokens`, §12.8).
  "RSVP_CONFIRM",
  // «Vii mâine la …?» (§818): the day-before question to the newsletter's subscribers of a ticked turn-up event — «Vin» counts them,
  // «Nu vin» counts nobody. The subscriber and the event in the payload; the two links are minted at the send, hashes only.
  "RSVP_ASK",
  // «Te invităm să fii voluntar la …» (§820): the club's personal invitation to volunteer at an event that takes volunteers by invitation
  // only — the club's line, the roles offered, the event's facts and the single-use link to the volunteers' page (minted at the send; only
  // its hash is kept, on the invitation's row, §12.8). To an address the club typed, about no registration; the invitation's id in the payload.
  "VOLUNTEER_INVITATION",
  // «Mai sunt N locuri la …» / «Toate locurile s-au ocupat la …» (§906): an event's «Anunță-mă când rămân N
  // locuri» crossed — to every active Administrator and Superadministrator with an address, once per crossing,
  // queued in the transaction of the allocator write that crossed it. The event's id and the counts in the
  // payload; no participant, no registration, no token — the button opens the event's registrations.
  "PLACES_ALERT",
  // «Locurile nesemnate s-au eliberat la …» (§914): «Eliberează singur locurile nesemnate la termen» ran at the
  // participation window's deadline — to every active Administrator and Superadministrator with an address, once per
  // deadline, queued in the release's own transaction. The event's id, the deadline and the counts in the payload
  // (`{deadline, released, test, unsigned, free, capacity, waiting, offerOnlyTicked}`); no participant, no
  // registration, no token — the button opens the event's registrations.
  "UNSIGNED_RELEASED",
  // «Schimbă adresa» («Adresa de email a înscrierii a fost schimbată»): an Administrator moved a registration to
  // another address. To the old address, its participant's: the organizers changed the address of «name»'s
  // registration at the event, the links this address received no longer work, and the contact page to object —
  // never the new address. Queued whatever this address's refusals say; no token.
  "REGISTRATION_ADDRESS_REMOVED",
  // The same change, to the new address: from now on it receives this registration's messages, the next step
  // follows in its own email, and the contact page if the registration is not theirs. No token.
  "REGISTRATION_ADDRESS_ADDED",
  // «Punctul tău de voluntar la …» (§956): an organizer pressed «Trimite fiecăruia punctul lui» on «Planul voluntarilor» —
  // to each volunteer who stands at a point of the event's route, is not cancelled and has an address, in the language of
  // their row: the point's number, name and kilometre, what they do there, the plan's picture. The event's, the
  // volunteer's and the point's ids in the payload; everything said is read at the send, and the message is withdrawn
  // when the person no longer stands at that point, was cancelled or has another address. No token, no link that acts.
  "VOLUNTEER_POINT",
  // «La masa de ridicare a numerelor ai cerut să apari cu numele…» (§1017): a desk role recorded the runner's spoken wish to
  // appear by name on the public list and in the results — to the registration's own address, in its language, at once, with
  // the one-tap way back (a `LIST_CONSENT` link minted at the send, as the confirmation's second token is). Withdrawn at the
  // send when the name is off the list again by then or the registration is over. The registration's id is the row's own.
  "LIST_CONSENT_RECORDED",
  // «Cererea ta de membru a fost aprobată» (§1165): an Administrator approved a request made at the members' sign-in. To the
  // person: the members' zone is open to the same sign-in. No token.
  "MEMBERSHIP_APPROVED",
  // The same request, declined (§1165): said plainly, with the club's contact page. The request is deleted. No token.
  "MEMBERSHIP_DECLINED",
]);

export type EmailMessageType = (typeof emailMessageType.enumValues)[number];

/** AGENTS.md §12.11. `PROCESSING` is a claimed row: a worker holds it and has not finished. */
export const emailOutboxStatus = pgEnum("email_outbox_status", [
  "PENDING",
  "PROCESSING",
  "SENT",
  "FAILED",
  "BOUNCED",
  "COMPLAINED",
]);

export type EmailOutboxStatus = (typeof emailOutboxStatus.enumValues)[number];

/**
 * The transactional outbox (AGENTS.md §12.11, §16.1; BR-REQ-080-02).
 *
 * The rule this table exists to enforce: the intention to send an email is committed in the
 * same transaction as the change that caused it, and the provider is called afterwards, from
 * a separate transaction. Mailgun is not part of the registration transaction, so a Mailgun
 * outage cannot roll back a registration and a rolled-back registration cannot leave a
 * participant holding a confirmation email for something that never happened.
 *
 * `payload_json` holds what the template needs, not the rendered message. Rendered bodies and
 * action links are produced at send time and never stored, because §14.5 forbids persisting a
 * message body or an action token where logs and backups can reach it.
 *
 * `idempotency_key` is the caller's statement of "this exact trigger, once". A deliberate
 * resend is a *different* trigger and gets its own key (§12.11), which is why retry lives in
 * `attempt_count` and never in a second row.
 */
export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    participantId: uuid("participant_id").references(() => participants.id, {
      onDelete: "cascade",
    }),
    registrationId: uuid("registration_id").references(() => registrations.id, {
      onDelete: "cascade",
    }),

    messageType: emailMessageType("message_type").notNull(),
    locale: locale("locale").notNull(),

    // The delivery address as the participant typed it. Identity comparisons use the
    // canonical form (AGENTS.md §10.4); mail is delivered here.
    recipientEmail: text("recipient_email").notNull(),

    payloadJson: jsonb("payload_json").notNull(),

    idempotencyKey: text("idempotency_key").notNull().unique(),

    // Populated when a staff member asked for this message (§12.11) — since the email press scope
    // (`notifications/press.ts`), by every staff press that queues one, not only by the services that pass it.
    requestedByStaffUserId: uuid("requested_by_staff_user_id").references(() => staffUsers.id, {
      onDelete: "set null",
    }),
    isManualResend: boolean("is_manual_resend").notNull().default(false),

    /*
      What queued the row, stamped from the email press scope (`notifications/press.ts`; the design «telling the
      owner about every email a staff press sends»): «Emailuri azi» groups the day's rows by press with these two,
      and the toast after a press reads its own rows back by `press_id`. Neither holds personal data.
    */
    /**
     * The press or job that queued it, as a closed token (`notifications/domain/press-causes.ts`):
     * `registrations.cancel`, `volunteers.assign`, `job.registrationMaintenance`. Null for a row a public flow
     * queued (the person's own form or link), and for every row queued before the column existed.
     */
    cause: text("cause"),
    /**
     * One id per press (or per job run): every row that press queued — the person's message, the club's copies,
     * an offer to the next in line — carries the same one. Null where `cause` is.
     */
    pressId: uuid("press_id"),

    status: emailOutboxStatus("status").notNull().default("PENDING"),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    lockedAt: timestamp("locked_at", { withTimezone: true }),

    providerMessageId: text("provider_message_id"),
    /**
     * Which road the message left by (§443): `mailgun`, or `gmail` — the club's own account over
     * SMTP. Written with `sent_at`; null on a row not sent yet and on every row sent before the
     * column existed, and a null is read as Mailgun, which is what carried all of those. It is
     * what the Mailgun allowance is counted from (`volume.ts`) and what Gmail's own daily cap is
     * counted from (`email-transport.ts`), so the two counts can never both claim one message.
     */
    transport: text("transport", { enum: ["mailgun", "gmail"] }),
    /**
     * How many recipients the send actually reached (§443): the address plus every copy the
     * environment let through, and 0 for a captured message that reached nobody. Google counts
     * recipients, not messages, so Gmail's rolling-day cap sums this; null on rows sent before it.
     */
    recipientCount: integer("recipient_count"),
    // Sanitized (§16.1): a short provider reason, never a body, a secret, or a token.
    lastError: text("last_error"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),

    /*
      What the provider said happened to the message after it left (§670; AGENTS.md §16.5) — the facts
      the registration's email state is read from (`registrations/email-state.ts`). Nothing here is a
      read receipt: open and click tracking stay off (§320).
    */
    /** Mailgun's `delivered` for this row's own recipient: the receiving server took it. Set once, never moved. */
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    /**
     * When the refusal happened: the `failed` or `complained` event's own time (Mailgun's, never the
     * moment the webhook was processed), or the moment of a refusal at the send. BOUNCED and COMPLAINED
     * rows only; null on a row refused before the column existed — read as `sent_at`, else `created_at`.
     */
    rejectedAt: timestamp("rejected_at", { withTimezone: true }),
    /** Why (`domain/rejection-cause.ts`): stored when the refusal is written, never recomputed from `last_error`. */
    rejectionCause: text("rejection_cause"),
    /** The receiving server's codes: «550 5.1.1», or Mailgun's own «605». */
    providerCode: text("provider_code"),
    /** The receiving server's words, redacted (`infrastructure/email/redact.ts`) and at most 200 characters. */
    providerDetail: text("provider_detail"),
    /**
     * On a refused participant's message: when a later message to the same address was delivered — the
     * address works again. Never on a complaint, which is the person's own word and no delivery withdraws.
     */
    laterDeliveredAt: timestamp("later_delivered_at", { withTimezone: true }),
    /**
     * On a refused participant's message: when the same message — its type, or one that carries it
     * (`notifications/domain/content-cover.ts`), for the same registration — was delivered later, or, for a
     * refusal of the club's account, left later. The refusal is over.
     */
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    /** On a refused participant's message: when the same message, or one that carries it, last left again, and by which road. */
    retriedAt: timestamp("retried_at", { withTimezone: true }),
    retriedVia: text("retried_via", { enum: ["mailgun", "gmail"] }),

    /*
      A visitor's message carried by the outbox (§778, `CONTACT_MESSAGE` and `FEEDBACK_MESSAGE`): the road
      the club chose for it, the failures each road has given it, and whether its words are gone.
    */
    /**
     * The road the club chose for this message (`gmail` or `mailgun`) — a visitor's message carries it from the
     * moment it is queued (§778), and since §841 so does any message whose press chose a road in its confirmation
     * dialog; null on every other row, whose road is its group's setting (§443, `rowTransport`). `transport` is the
     * road it left by: when the two differ the message went «prin cealaltă cale» (the chosen road was down).
     */
    road: text("road", { enum: ["mailgun", "gmail"] }),
    /**
     * What each road has failed with for this message, as `{ gmail: { count, ambiguous, lastError }, mailgun: … }`:
     * the failures that are the service's (a refused login, a 5xx, a timeout, an allowance spent), never the
     * recipient's. `count` decides when the other road is tried; `ambiguous` — the connection broke where the
     * service may already have taken the message — pins the message to that road, so it is never sent twice
     * by two roads. Short sanitized codes only, never a body, an address or a secret (§14.5).
     */
    roadFailures: jsonb("road_failures").notNull().default(sql`'{}'::jsonb`),
    /**
     * When the words of the message were deleted (§778): on delivery, and after the final failure's notice to the
     * Administrators. `payload_json` is then only `{ "deleted": true }`. Null while the words are kept — until
     * the message is delivered, minutes, never after — and on every row that never held a visitor's words.
     */
    bodyDeletedAt: timestamp("body_deleted_at", { withTimezone: true }),
  },
  (t) => [
    check("email_outbox_attempt_count_non_negative", sql`${t.attemptCount} >= 0`),

    /**
     * `sent_at` is the answer to "when did this leave", and it is set at most once, by
     * `processOutboxBatch` — never cleared afterward, the same discipline
     * `event_translations.published_at` follows. A row cannot claim SENT without a time,
     * and cannot claim it while still pending or exhausted (`PENDING`/`PROCESSING`/`FAILED`
     * never sent anything). `BOUNCED`/`COMPLAINED` are the one case that goes either way
     * (AGENTS.md §16.5): a message the provider rejected outright never has one, and a
     * message a webhook reports as bounced *after* delivery keeps the one it already had.
     */
    check(
      "email_outbox_sent_at_matches_status",
      sql`(${t.status} <> 'SENT' OR ${t.sentAt} IS NOT NULL)
          AND (${t.status} NOT IN ('PENDING', 'PROCESSING', 'FAILED') OR ${t.sentAt} IS NULL)`,
    ),

    // AGENTS.md §12.11 names both indexes: the worker's claim query and the per-registration
    // delivery history the backoffice shows (BR-REQ-037-01).
    index("email_outbox_status_next_attempt_created_idx").on(
      t.status,
      t.nextAttemptAt,
      t.createdAt,
    ),
    index("email_outbox_registration_created_idx").on(t.registrationId, t.createdAt),
    // Gmail's rolling day and its last send, read before every Gmail message (§443 review).
    index("email_outbox_transport_sent_idx").on(t.transport, t.sentAt),
    // The delivery webhook's lookup (§670): it found its row by a full scan until delivered events acted.
    index("email_outbox_provider_message_id_idx")
      .on(t.providerMessageId)
      .where(sql`${t.providerMessageId} is not null`),
    // A participant's own rows, across their registrations (§670): the email state's probe, and the
    // webhook's settling of earlier refusals by a later delivery to the same address.
    index("email_outbox_participant_idx").on(t.participantId),
    // One press's rows, read back by the toast after it and grouped by «Emailuri azi» (`notifications/press.ts`).
    index("email_outbox_press_idx")
      .on(t.pressId)
      .where(sql`${t.pressId} is not null`),
  ],
);
