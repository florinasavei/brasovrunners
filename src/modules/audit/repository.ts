import { and, desc, eq, inArray, ne, or, sql, type SQLWrapper } from "drizzle-orm";
import { type AuditLog, auditLogs } from "@/db/schema/audit-logs";
import { staffUsers } from "@/db/schema/staff-users";
import type { Database } from "@/db/types";

/**
 * Writing and reading the audit trail (AGENTS.md §12.12; BR-REQ-037-03 criterion 3).
 *
 * One writer, and it is deliberately the only one: every administrative change to a
 * registration goes through `modules/registrations/admin-service.ts`, which calls this
 * immediately after the change it describes. The two rows that record what a participant did
 * rather than what staff did — the public-list answer changed from their own link, and the
 * form filled a second time (§312) — are written by the participant's own path, with no actor.
 *
 * Not inside the same transaction, and that is a trade rather than an oversight. Each of those
 * changes runs through the registration allocator, which owns its own transaction around the
 * event-row lock (§10.6); reaching inside it would mean either nesting transactions or writing
 * a second path into `registrations`, and a second write path into that table is the thing the
 * whole module exists to prevent. The consequence is bounded and worth naming: a process that
 * dies in the microseconds between the two leaves a change with no audit row — never an audit
 * row for a change that did not happen.
 *
 * `AuditAction` is a closed union rather than free text so the trail can be read months later
 * by somebody who was not here: a typo'd action string is a row nothing will ever find.
 */
export type AuditAction =
  | "registration.created_by_staff"
  | "registration.name_corrected"
  /**
   * «Modifică datele» (§645): one answer the person typed, corrected by an Administrator —
   * `{ field, from, to }`, the column and its two values, one row per changed column (the name of
   * record keeps its own `registration.name_corrected`). The values are the person's data, so they
   * go with the row: the erase and the retention sweep remove `from` and `to` as they do a rename's
   * (`scrubRegistrationsFromAudit`), and the emergency contact's seven days after the event
   * (`jobs/retention.ts`), leaving which field was corrected, by whom and when.
   */
  | "registration.answer_corrected"
  /**
   * «Completează-ți datele» (§905): the person completed, from their own link, the answers the public form
   * requires and the registration did not hold — no staff actor; `{ fields, via }`, the columns written and the
   * door (`DECLARATION` or `MANAGE_LINK`), never a value: nothing stood before them, and the values are the row's.
   */
  | "registration.answers_completed"
  /**
   * «Scoate bifa la cele {n}» (§645): one row per sweep of «Bife de membru fără cont de membru»,
   * beside each registration's own `registration.answer_corrected` — `{ count, eventId }`, the event
   * the list was scoped to or null for every event that has not started. Never who.
   */
  | "registrations.member_ticks_cleared"
  | "registration.cancelled_by_staff"
  /**
   * A participant cancelled their own registration (§547): from their manage link, «Înscrierile
   * mele» or the family's declarations wizard. No staff actor; the metadata is the state it left and
   * the door (`{ from, via }`), never the name.
   */
  | "registration.cancelled_by_participant"
  /**
   * Erasure (BR-REQ-037-06). The one action whose audit row outlives the thing it describes:
   * `entity_id` carries no foreign key, so this survives the delete and is the only remaining
   * evidence that the registration existed and who authorised its removal.
   */
  | "registration.deleted_by_staff"
  /** A refusal rather than a change — BR-REQ-037-02 criterion 5 requires it be recorded. */
  | "registration.resend_rate_limited"
  /**
   * A resend sent at once, past the scheduled pass (§540): the staff member (the actor), the outbox
   * row's id and its message type — never the address or a body.
   */
  | "registration.sent_now"
  /** «Retrimite familiei» (§588): one email for every person on the address at the event; the row it was sent for, never a name. */
  | "registration.family_resent"
  /**
   * «Retrimite declarația tuturor care nu au semnat» (§606): one row for the press, on the event —
   * the Administrator (the actor) and the counts `{ queued, skippedRecent, skippedLimited }` of real
   * registrations, the test ones apart under `test`; never a name or an address. Each row it queued
   * is a manual resend on its own registration's outbox history, as a single press leaves it.
   */
  | "registration.bulk_resend"
  /** The same press refused by its own hourly limit per event (§606), recorded as BR-REQ-037-02 criterion 5 asks. */
  | "registration.bulk_resend_rate_limited"
  /** Race numbers given to an event's confirmed registrations, as a batch (BR-REQ-038-01). */
  | "registration.bibs_assigned"
  // The desk's spare numbers reserved by a print (§444): the range, never a name.
  | "registration.bib_spares_reserved"
  /** One number typed by hand, or cleared (BR-REQ-038-01 criterion 7). */
  | "registration.bib_set"
  /**
   * «La confirmare primește un BIB gol» (§992): the confirmation of a registration whose invitation carried the tick gave it the
   * lowest free desk spare (`_given`), or found none free and gave the allocator's number (`_missed`). `{ eventId, invitationId,
   * bibNumber }` — the number it wears, never a name; the actor is the Administrator who sent the invitation, as «Elită» from
   * the send is audited (§917). About the registration, so its timeline says it.
   */
  | "registration.invitation_blank_bib_given"
  | "registration.invitation_blank_bib_missed"
  /**
   * Bibs the club says are on paper, or no longer are (§264).
   *
   * The batch's row names the event, the scope and the count and no participant — a printing
   * record is not a record of who was printed, and the count is what answers "did somebody
   * already print these".
   */
  | "registration.bibs_printed"
  | "registration.bibs_unprinted"
  /**
   * «Marchează ca elită» / «Nu mai e elită» (§897): an Administrator marked this registration's bib to print as an
   * elite bib, or took the mark off. The metadata is the new value alone (`{ elite }`) — never a name or a number:
   * the mark changes how the bib prints and nothing of the registration.
   */
  | "registration.elite_marked"
  | "registration.elite_unmarked"
  /**
   * «Eticheta pe BIB» (§975): an Administrator set, changed or cleared what this registration's elite bib prints where the
   * number goes. No metadata: the row names the registration alone — never the label, which is a person's name.
   */
  | "registration.elite_bib_label_set"
  /**
   * «Participă la tombolă» (§949): the Organizer or an Administrator took a registration off the raffle's list of its event,
   * or put it back (`raffle-mark.ts`; the row's actor says which of them) — or the tick travelled with a volunteer turned
   * runner (§953, `volunteers/transform.ts`). The metadata is the new value alone (`{ inRaffle }`): the mark changes that
   * list and nothing of the registration.
   */
  | "registration.raffle_included"
  | "registration.raffle_excluded"
  /**
   * «Marchează ca ambasador» / «Nu mai e ambasador» (§948): the club's label on a registration, and what gives it the two
   * ticks below as the elite mark does — nothing of the bib, the state or the place. The metadata is the new value alone.
   */
  | "registration.ambassador_marked"
  | "registration.ambassador_unmarked"
  /**
   * «Transformă în voluntar» (§948, `volunteers/transform.ts`): the registration was cancelled by the staff verb and its person
   * entered on the event's volunteers, in one transaction. Beside the cancellation's own row; the metadata is the volunteer's
   * id, the role given and the state the registration left — and, when the person held a raffle sign-up, its id, moved to the
   * volunteer (`raffleEntryId`, §984) — never a name.
   */
  | "registration.became_volunteer"
  /**
   * The two ticks of a registration marked «Elită» (§910): «Apare în clasament» (`_in_results` / `_out_of_results`) and
   * «Apare pe site» (`_on_site` / `_off_site`), as the Administrator set them. A staff tick only hides: ticked, the person's
   * own ticks decide. The metadata is the new value alone (`{ inResults }` or `{ onSite }`) — never a name or a number.
   */
  | "registration.elite_in_results"
  | "registration.elite_out_of_results"
  | "registration.elite_on_site"
  | "registration.elite_off_site"
  /**
   * «E de la parteneri» (the decision «De la parteneri»): the partner's or sponsor's name set, changed or cleared on this
   * registration — by the Administrator on its page, or carried from a line of the internal list or an invitation (`via`).
   * The metadata is whether a name is now present (`{ partner }`) and, carried, where from — never the name typed.
   */
  | "registration.partner_set"
  /** Confirmed at the desk: address vouched for, declaration on paper (BR-REQ-037-07). */
  | "registration.confirmed_by_staff"
  /** Given a place ahead of the queue, into a free one (BR-REQ-037-07). */
  | "registration.promoted_by_staff"
  /**
   * «Trimite-i oferta» (§615): a free place offered by the organizer to a named waiting-list
   * registration — the ordinary offer and its email, no confirmation. From and to, and how many
   * waited before this person in the line (`aheadOf`) — never a name.
   */
  | "registration.offered_by_staff"
  /**
   * «Dă-i un loc acum» (§637): an Administrator vouched for the address of a registration still
   * waiting for it and gave it a place ahead of the line, the declaration still the person's to sign.
   * From and to, how many waited at that moment (`waiting`), and `familyReservation` when the place
   * was the family's own reserved one — never a name or an address.
   */
  | "registration.address_vouched_by_staff"
  /**
   * «Direct pe lista de așteptare» (§872): the Administrator who entered the registration vouched for its
   * address at the entry, and the allocator placed it at once — `to` is the line (`WAITLISTED`) or a
   * declaration hold (`PENDING_DECLARATION`), the declaration still the person's to sign. Never a name or an address.
   */
  | "registration.address_vouched_on_entry"
  /**
   * «Schimbă adresa»: an Administrator moved the registration to another address — `participant_id` is the old
   * address's participant, the entity the registration. `{ fromParticipantId, toParticipantId, status, newParticipant,
   * linksRevoked, messagesWithdrawn, stateMessage, holdLengthened, promoWithdrawn }`: ids, counts and flags, never an
   * address. The erase removes the two participant ids with the rest of the person (`scrubRegistrationsFromAudit`).
   */
  | "registration.address_changed_by_staff"
  /**
   * «În afara locurilor» set or cleared by an Administrator (§643): `from` and `to` (the flag before
   * and after), the state the row was in and, when the change moved it, the state after — never a name.
   */
  | "registration.outside_capacity_changed"
  /**
   * A deadline of this registration moved later by the maintenance job's outage grace (§657): the
   * site's name did not resolve, or no scheduler call arrived. No actor; `kind` (which deadline),
   * `from` and `to` (instants), the window's id and `source` — never a name.
   */
  | "registration.deadline_moved_for_outage"
  /**
   * This registration's declaration hold followed its event's changed participation window (§665): the
   * actor who saved the event, `from` and `to` (instants) — never a name.
   */
  | "registration.hold_moved_by_window"
  /**
   * The outage grace did not revive this registration's lapsed claim (§657): an offer or a family's
   * reservation whose deadline passed while the platform could not be reached, and whose counted place
   * was given meanwhile. It lapses as it would have; the job seats nobody, an Administrator decides. No
   * actor; `kind`, the window's id and the `deadline` left as it was — never a name.
   */
  | "registration.not_revived_for_outage"
  /** The participant is here (BR-REQ-037-08); by staff, or by themselves. */
  | "registration.checked_in"
  | "registration.checkin_undone"
  /**
   * The registration's desk code opened at the desk (§996; the owner, 2026-11-19: «vreau si tracing pentru voluntarim [voluntari] gen cine a
   * scanat, cine a marcat prezent»): `/admin/checkin/<code>` — what the phone's camera or «Scanează» opens — drawn for a desk role,
   * not as the page coming back from a desk verb, not as a router prefetch and not from the registration's own page. One row per
   * account and registration within two minutes (`registrations/admin-service.ts#recordCodeScan`): a reload or a second look is
   * one scan. The actor is the staff account; `{ eventId }` and nothing else — never a name, never the code. About the
   * registration, so the erase scrubs it like the rest (`scrubRegistrationsFromAudit`), its timeline says it, and «Ziua cursei» →
   * «Jurnal» reads it (`race-day/journal.ts`).
   */
  | "registration.code_scanned"
  /**
   * The participant's own answer to the public list, changed after registration
   * (BR-REQ-039-01; `registrations/list-consent.ts`). The one action with no staff actor: the
   * person did it themselves, from a link. Metadata is the shape — LISTED or NOT_LISTED, before
   * and after, and which door — never the name that went on or came off the list.
   */
  | "registration.list_consent_changed"
  /**
   * The public form filled again, with the same address, for a registration that is still
   * active (§312). Written by `submitRegistration` itself, inside the transaction that queues
   * the re-send, with no staff actor: nobody at the club did anything, the person did. It is
   * here so the club can answer "she says she registered twice" from the screen — the
   * participant is told in the re-sent message (§235), and the public screen stays generic for
   * everybody (§19.4). Metadata is the state it found and the message type re-sent, or null;
   * never the address or the name that was typed.
   */
  | "registration.resubmitted"
  /**
   * «Nu înscriu această persoană» pressed on the family link (§468, amending §446): the kept form
   * of another person on one address deleted, nobody registered. No staff actor — the address
   * holder answered from their inbox; the participant is the address's own, the entity the event,
   * the metadata `{ by: "family_link" }` — never the name or birth date the form carried.
   */
  | "event.family_entry_declined"
  /**
   * Somebody at the club read a registration's emergency details — the phone, the emergency
   * contact and the health note (§322). Written each time the section is opened, with the
   * reader as the actor and no value in the metadata: Article 9 data is read by name, and the
   * trail is how the club answers "who has seen my health note".
   */
  | "registration.health_viewed"
  /**
   * «Datele înscrierii» opened (§645): every answer the person typed, the phone and the emergency
   * contact among them, so it is recorded like the emergency section beside it — the reader as the
   * actor, no value in the metadata. The health note is not among the answers and is not shown.
   */
  | "registration.answers_viewed"
  /**
   * An internal note added to a registration, or deleted (§777): the staff member (the actor) and the moment —
   * and nothing of the words, ever. The note's text lives in `registration_notes` and nowhere else; a trail row
   * that carried it would outlive the erase that removes the note with its registration (§12.12).
   */
  | "registration.note_added"
  | "registration.note_deleted"
  /**
   * Optional data withdrawn (§322): the health note and its consent, the socials, or the
   * results consent. By the participant from their own link (no staff actor, the door in the
   * metadata) or by an Administrator (the actor, and the reason typed). The metadata names the
   * fields — `["health"]`, `["socials"]` — and never what they held.
   */
  | "registration.consent_withdrawn"
  /**
   * «Vreau să primesc oferte și beneficii» switched (§562, `registrations/promo-consent.ts`): the
   * new value (`to: true | false`) and the door — the manage link, «Înscrierile mele», the
   * declaration page, or an Administrator withdrawing it for a person who wrote (the actor and the
   * reason then). Never the name or the address.
   */
  | "registration.promo_consent_changed"
  /**
   * «Vreau să apar cu numele în clasament» switched by an older notice's runner from their own manage link (§879,
   * `registrations/results-consent.ts`): the new value (`to`), the door and, for a yes, the notice version it was given under.
   * Never the name.
   */
  | "registration.results_name_consent_changed"
  /**
   * «Activitatea ta pe Strava» written or taken off by the runner from their own manage link (§1048, `registrations/strava-activity.ts`):
   * `to` — `set` or `cleared` — and the door. Never the link, which names its athlete.
   */
  | "registration.strava_activity_changed"
  /**
   * «Da, vin la cursă» pressed on the registration's own manage page, answering «Cere reconfirmarea» (the decision «Cere
   * reconfirmarea», `registrations/reconfirmation.ts`): no staff actor, the door and how many asks it answered — once,
   * a second press writes nothing. Never a name.
   */
  | "registration.reconfirmed"
  /** The registrations exported to a file (§322): the event, the format and the row count — never a row. */
  | "registration.exported"
  /**
   * One registration's signed declaration downloaded as a PDF (§324): a file that names a
   * person and an identity document and leaves the application, where no erase can reach it.
   * The reader as the actor, `{ format: "pdf" }` as the metadata — never a value.
   */
  | "registration.declaration_downloaded"
  /**
   * A declaration held for a complaint or a dispute, or released (§556): the Administrator (the
   * actor), the typed reason and the acceptance's id on the registration's trail — never the person.
   */
  | "registration.declaration_hold_set"
  | "registration.declaration_hold_cleared"
  /** Every signed declaration of one event — or of a group run, all its dates (§1154) — downloaded as one PDF (§324): the event and how many, never who. */
  | "event.declarations_downloaded"
  /**
   * One group run's optional self-declaration downloaded as a PDF from the backoffice (§393, as
   * §324 for the race's): the event as the entity, `{ format: "pdf" }` — never whose it was.
   */
  | "event.group_run_declaration_downloaded"
  /**
   * One group run's self-declaration erased by an Administrator (§393, as §67 and §88 for a
   * registration): written first, in the transaction that deletes the row. Names who acted and why
   * (the reason typed) and the event — never who had signed: the row it would name is gone.
   */
  | "event.group_run_declaration_erased"
  /**
   * A group-run declaration held for a complaint or a dispute, or released (§556): the Administrator,
   * the typed reason, the event and the declaration's id — never who had signed.
   */
  | "event.group_run_declaration_hold_set"
  | "event.group_run_declaration_hold_cleared"
  /** One event's emergency sheet rendered (§322): the event and the row count, never a value. */
  | "event.emergency_sheet_viewed"
  /**
   * Everything the platform holds about one person, downloaded as a file by an Administrator
   * (§322) — the answer to an access request (art. 15 GDPR). Counts only in the metadata.
   */
  | "participant.data_exported"
  /**
   * The answers «Vin!» and the remembered browsers of one address erased by an Administrator on the person's request (§811, art. 17
   * GDPR) — `{ answers, browsers }`, the counts, never the address or a name. The only audit row «Vin!» has: nothing else here is
   * something the staff did (a person answers and withdraws on their own).
   */
  | "participant.rsvps_erased"
  /**
   * The club's invitations to volunteer sent to one address erased by an Administrator on the person's request (§820, art. 17 GDPR) —
   * `{ invitations }`, the count, never the address, a name or the club's line.
   */
  | "participant.volunteer_invitations_erased"
  /**
   * The lines of «Lista internă de așteptare» written down with one address erased by an Administrator on the person's request
   * (§876, art. 17 GDPR) — `{ entries }`, the count, never a name, an address or the note's words.
   */
  | "participant.reserve_entries_erased"
  /**
   * The personal invitations to an event sent to one address erased by an Administrator on the person's request (§876, art. 17 GDPR) —
   * `{ withdrawn, erased, keptAccepted }`, the counts, never the address or a name. Each open one was first withdrawn through
   * «Retrage» (`event.invitation_withdrawn`, its own row), so its place went back through the allocator.
   */
  | "participant.invitations_erased"
  /** The outbox drained by hand from the backoffice, within the day's allowance (`DECISIONS.md` §80). */
  | "outbox.sent_by_staff"
  /**
   * «Reîncearcă emailurile eșuate» (§622): the week's FAILED rows put back in the queue — how many and
   * who pressed, never an address or a message.
   */
  | "email_outbox.retry_failed"
  /** The thank-you sent once per event to everyone checked in — the event and the count, never who (§82). */
  | "event.thanks_sent"
  /**
   * The event cancelled in the editor (§331): the reason the organizer typed, whether the
   * participants were told and how many were — never who they are. One row per date the save
   * cancelled, a date of the series that had already begun included: that one is marked
   * `alreadyStarted` and told nobody.
   */
  | "event.cancelled"
  /** "Detalii actualizate" queued (§331): which facts changed, the organizer's note and the count. */
  | "event.update_notice_sent"
  /**
   * "Trimite un mesaj participanților" (§364): who sent it (the actor), to which part of the
   * event's registrants, how many real ones and how many test ones, the subject in both languages
   * and the send's own id — never who received it, and never the body (§12.12: no email body).
   * The event's "Mesaje trimise" history is read from these rows.
   */
  | "event.participant_message_sent"
  /**
   * A newsletter queued from `/admin/newsletter` (§445): who (the actor), the topic, how many
   * subscribers and the subject in both languages — never an address, never the body (§12.12).
   */
  | "newsletter.sent"
  /** A subscription removed by an Administrator at the person's written request (§445) — never the address. */
  | "newsletter.address_withdrawn"
  /**
   * A subscription removed from the «Abonați» list's row (§550): who, why (the list, at the club's
   * hand) and whether it had confirmed; the subscriber's id, which no longer names a row — never the address.
   */
  | "newsletter.subscriber_unsubscribed"
  /** The «Abonați» list downloaded as a CSV (§550): who, the filter's shape and how many rows — never a row. */
  | "newsletter.subscribers_exported"
  /** Who said yes to offers and benefits, downloaded as a CSV (§562): who and how many rows — never a row. */
  | "newsletter.promo_consenters_exported"
  /**
   * «Descarcă lista pentru sponsori» (§570): the minimal CSV a partner receives — the event, or
   * null for every event, how many rows, the ids of the registrations in it (never a name or an
   * address) and the recipient the download named — required since §929, null only on an older row.
   * The file is the one copy a withdrawal cannot reach, so the trail says which registrations went
   * to whom (`listPartnerShares`), and the lists themselves are read back as «Liste date sponsorilor»
   * (`registrations/sponsor-register.ts`).
   */
  | "registrations.sponsor_list_exported"
  // «Șterge» on a row of «Liste date sponsorilor» (§948): the export's own row deleted for real — a list made by mistake —
  // and this one written about the same event: the list's moment, count and file, never whom it named or held.
  | "registrations.sponsor_list_record_deleted"
  /**
   * An event erased outright, with everyone registered for it (BR-REQ-037-06). Like
   * `registration.deleted_by_staff` it outlives what it describes, and like it, it names the
   * thing and never the people: the event's title and date, how many registrations went with
   * it, and the reason the Administrator typed. One of these, plus one
   * `registration.deleted_by_staff` per registration, is the whole record that the event and
   * its queue ever existed.
   */
  | "event.hard_deleted"
  /**
   * A series' "Publică datele noi automat" switched (§350): on the source's rule, from and to,
   * and which date's editor it was pressed from — a change to what the site will publish by
   * itself every week, so the trail says who made it.
   */
  | "event.repeat_publish_changed"
  /**
   * «Locurile din lista de așteptare se alocă automat» switched (§615): from and to, on every date a
   * save changed it — the editor's own date and each date of a series the scoped save carried it to.
   */
  | "event.waitlist_auto_offer_changed"
  /**
   * The registration controls (§906), from and to, on every date a save changed them — and «Înscrieri publice
   * deschise» from the registrations page's own tick too (`metadata.from`/`to`, `via: "registrations"`):
   * the public door, who a free place is for, and the places alert's N (null is off).
   */
  | "event.public_registration_changed"
  | "event.free_places_by_offer_only_changed"
  | "event.places_alert_changed"
  /**
   * «Istoric capacitate» (§914): the event's number of places changed, in the save's own transaction — `metadata`
   * `{from, to, occupied, offered, via, reason?, version}`: from and to (null is uncapped), the places taken under the
   * event lock when it moved, the offers the raise made to the waiting list, which save (`editor`, `series`, `import`,
   * `create`, `duplicate`, `series_generated` — the last with no actor), the reason typed under the places (at most two
   * hundred characters, never a name), and the row's new `version`, which orders the changes whatever the clock said.
   * Never a registration or a person.
   */
  | "event.capacity_changed"
  /** «Locuri păstrate pentru club» changed (§914): `{from, to, via, reason?, version}`, as the capacity's row. */
  | "event.places_kept_changed"
  /** «Eliberează singur locurile nesemnate la termen» ticked or unticked in the editor (§914): `{from, to}`. */
  | "event.release_unsigned_changed"
  /**
   * The release at the participation window's deadline ran (§914), with no actor — the maintenance run or whichever
   * transaction reached the deadline first: `{deadline, released, test, unsigned, free, waiting, offerOnlyTicked, via:
   * "deadline"}` — the deadline it ran for, the real holds released and apart the test ones, the real holds still
   * unsigned it left, the free places and the people waiting after it, and whether it ticked «Locurile libere le dau
   * doar eu» (that tick has its own `event.free_places_by_offer_only_changed` row, `via: "deadline"`). Counts only.
   */
  | "event.unsigned_released"
  /**
   * One supplementary place added by «Trimite-i oferta» on a full event (§642): the capacity from and
   * to, the Administrator (the actor), the event (the entity) and the registration offered the place
   * (`registrationId`, an id, never a name) — written in the transaction that makes the offer, under
   * the event lock. Shown on that registration's page among «Ce a făcut echipa» (`listAuditTrail`).
   */
  | "event.capacity_raised_for_offer"
  /** The same supplementary place, added by «Dă-i un loc acum» on a full event (§637, §642): same metadata. */
  | "event.capacity_raised_for_place_now"
  /**
   * The same supplementary place, added by a send of invitations on a full event (§647, §642): from and
   * to, and the invitation it was added for (`invitationId`, an id, never a name or an address).
   */
  | "event.capacity_raised_for_invitation"
  /**
   * Invitations (§647), each row about one invitation of the event (the entity), by its id in the
   * metadata — never the name or the address, which the invitation row keeps and the retention erases:
   * sent (the deadline, «În afara locurilor», whether a place was added, and the member's account when
   * one was picked), resent (the deadline before and after), withdrawn, expired (no actor: the
   * maintenance job), and accepted (no actor: the person, from the link; the registration's id).
   */
  | "event.invitation_sent"
  | "event.invitation_resent"
  | "event.invitation_withdrawn"
  | "event.invitation_expired"
  | "event.invitation_accepted"
  /**
   * «Șterge» on an invitation that ended unaccepted (§948): the invitation's id and how it had ended
   * (`ended`: withdrawn or expired) — the row, its name and its address are gone, and this is what is left.
   */
  | "event.invitation_deleted"
  /**
   * An invitation's deadline moved later by the outage grace (§657): the invitation's id, from and to,
   * the window's id and source — never a name or an address.
   */
  | "event.invitation_deadline_moved_for_outage"
  /**
   * A save of the event moved the declaration holds its participation window gave (§665): who saved,
   * how many (`moved` real, `test` apart), `to` (the instant) and how many declaration emails it queued
   * — never a name.
   */
  | "event.holds_moved_by_window"
  /**
   * A publication answered «… fără anunț» (§976; the design «telling the owner about every email a staff
   * press sends», slice 4): the event (the entity) is marked seen for the new-event alert — its `newsletter_sends` row with no
   * recipients — so the job never announces it. `emailSkipped`, never a subscriber. Written only when skipped.
   */
  | "event.new_event_alert_skipped"
  /**
   * An invitation the outage grace did not revive (§657): it lapsed while the platform could not be
   * reached and its counted place was given meanwhile. The invitation's id, the window's id and the
   * `deadline` left as it was — never a name or an address.
   */
  | "event.invitation_not_revived_for_outage"
  /**
   * «Arată public câți așteaptă» switched (§634): from and to, on every date a save changed it — the
   * editor's own date and each date of a series the scoped save carried it to.
   */
  | "event.waitlist_count_public_changed"
  /**
   * «Copertă» set, changed or removed (the facelift's phase 2, §709): the picture from and to, by id
   * (never a file name), and whether the new one is cropped — on a create that carries one, and on
   * every date a save changed it, a series' dates included.
   */
  | "event.cover_changed"
  /**
   * «Lista ascunsă» changed on an event (§647): the switch, the hidden list's first number or «Numără și
   * lista ascunsă» — `from` and `to` name only the ones that moved, on every date a save changed them.
   */
  | "event.hidden_list_changed"
  /**
   * «Arată public numărătoarea» switched (§647): from and to, on every date a save changed it. Its own
   * action, not the hidden list's: the tick acts on every event, whether it uses the hidden list or not.
   */
  | "event.participant_count_public_changed"
  /**
   * «Clubul pe lista publică» changed on an event (§753): `from` and `to` are the two modes
   * (`members_only`, `as_typed`, `hidden`), on every date a save changed it.
   */
  | "event.public_list_club_changed"
  /**
   * An event's configuration taken out as a JSON file (§751): the Administrator (the actor), the file's
   * format version and how many pictures and files it names — entity `event`. Never a word of the file:
   * it holds no registration and no person, and the row says only that it was made and by whom.
   */
  | "event.exported"
  /**
   * A JSON file brought in as a new draft event (§751): entity `event` is the new event; the metadata is
   * where the file came from (`{ environment, baseline }`), the file's own hash, how many pictures and
   * files were copied and how many could not be, and what was adjusted on the way (never a text).
   */
  | "event.imported_as_new"
  /**
   * A JSON file brought in over an existing event after its diff was confirmed (§751): entity `event` is
   * the target; the metadata is the file's origin and hash, the names of the fields that changed (never
   * their values), the registrations the event had, and the pictures copied. The editor's own save wrote
   * its own rows beside this one (a cover, a hidden list, a raised capacity's offers).
   */
  | "event.imported_over"
  /** The Mailgun plan the club says it is on, from and to, with the note (§100). */
  | "email_plan.changed"
  /** Which road each group of emails takes, Gmail's cap and pace, the overflow (§443): from and to. */
  | "email_transport.changed"
  /**
   * A visitor's message left by the other road because the chosen one failed it (§778): entity `email_outbox`, the row's id;
   * `{ type, chosen, via, failures }` — the roads and how many times the chosen one failed — never a word of the message,
   * an address or the visitor. No actor: the platform did it.
   */
  | "email_road.failed_over"
  /**
   * A visitor's message that no road carried in a day, or whose address was refused (§778): its words are deleted and the
   * Administrators told. `{ type, chosen, cause }`; never the words. No actor.
   */
  | "email_relay.lost"
  /** The Neon plan the club says it is on — Free or Launch — from and to, with the note (§280's follow-up). */
  | "neon_plan.changed"
  /** The Vercel plan the club says it is on — Hobby or Pro — and its seats, from and to, with the note (§610). */
  | "vercel_plan.changed"
  /** The minimum minutes between two real runs of each scheduled job, from and to (§334). */
  | "job_cadence.changed"
  /** The shares of the Neon quota that turn the month's budget amber and red, from and to (§447). */
  | "neon_budget_thresholds.changed"
  /** The club's deadlines ("Termene", §377): which ones moved, each from and to. */
  | "deadlines.changed"
  /** How many registrations one address may carry at one event (§389), from and to. */
  | "registrationsPerAddress.changed"
  /**
   * One press of the one-off button that gives the pictures stored before §414 their ladder
   * (§430): how many it converted, how many it could not read from the store, how many are left.
   * About no single row — a press is a batch — so `entity_id` is null.
   */
  | "media.ladder_given"
  /**
   * «Înlocuiește» (§673): a stored picture replaced in place by a new upload — `entity_id` the new
   * picture, the metadata `{ from, to, where, oldDeleted }`: the two asset ids, the place whose
   * reference moved (`{ kind: "album", albumId, itemId }`) and whether the old picture went with it
   * (it stays while anything else still uses it). Never the file's bytes or a person.
   */
  | "media.picture_replaced"
  /**
   * The database's brakes changed from `/admin/tasks` (§335): the compute's size ceiling and the
   * period's CU-hour limit, from and to as Neon stated them before and after — never the request —
   * with what was asked, the environment, and whether all of it was applied.
   */
  | "neon_limits.changed"
  | "delivery_timing.changed"
  | "contact_recipients.changed"
  /** «Adresa de contact afișată»: the mailbox, the club's Gmail, or both (§442). */
  | "shown_contact_address.changed"
  /** «Telefon public»: the number the footer's «Contact» shows, set or cleared (§565); whether one is set, never the number. */
  | "public_phone.changed"
  /** «Ce arată site-ul despre asociație»: where the name and CIF, the seat and the email show (§890); the ticks, never a value. */
  | "club_identity.changed"
  /**
   * «Spune-ne ceva» (§676): which branch was switched on or off, which recipient changed and whether
   * the safety branch's first name did — never an address, a name or a word of any message.
   */
  | "feedback_forms.changed"
  /** «Aspectul site-ului»: the public pages' light background tint, a preset or a typed colour (§488). */
  | "site_tint.changed"
  /** «Mărimea textului»: the public pages' text size, one of four steps (§530). */
  | "site_font_size.changed"
  /** «Aspectul nou»: the facelift's look on the public pages switched on or off (§708). */
  | "site_look.changed"
  /** «Anunț fixat»: the notice at the top of «Alergări», on or off, open or folded, and the words it set (§1057). */
  | "site_notice.changed"
  /** «Pagina principală»: the home page at the site's root on or off, its hero picture and its two lines (§714). */
  | "home_page.changed"
  /** «Ordinea meniului»: the site menu's one order, every entry's key from first to last (§571). */
  | "menu_order.changed"
  /** The anti-bot challenge switched on or off from the backoffice (§254). */
  | "bot_check.changed"
  /**
   * The club's checklist «De făcut» on `/admin/tasks` (§438): a line added, reworded, ticked,
   * unticked, moved or deleted. Entity `platform_setting` `…e00b`; the metadata is the line's id,
   * its words and its owner (an edit: from and to) — the club's own work, never a participant.
   */
  | "club_todo.added"
  | "club_todo.edited"
  | "club_todo.done"
  | "club_todo.reopened"
  | "club_todo.moved"
  | "club_todo.deleted"
  /**
   * An event's own to-do on its editor's «De făcut pentru pagina evenimentului» card (§749): a line
   * added, changed (words, priority, who, day), ticked, unticked or deleted. Entity `event`; the
   * metadata is the line's id, its words, its priority and — an edit — what each changed field was
   * and became. The club's own work, never a participant.
   */
  | "event_todo.added"
  | "event_todo.edited"
  | "event_todo.done"
  | "event_todo.reopened"
  | "event_todo.deleted"
  /**
   * «Lista internă de așteptare» (§854), entity `event`: a person written down, their note saved, their name corrected
   * (`event_reserve.renamed`), the line deleted, or moved to the official list (`registrationId` the registration it became) or onto the elite list
   * (`eliteEntryId` the elite line it became, §903). The metadata is ids only — never a name, an address or the
   * note's words.
   */
  | "event_reserve.added"
  | "event_reserve.note_saved"
  | "event_reserve.renamed"
  /** «E de la parteneri» on a line (the decision «De la parteneri»): `{ entryId, partner }` — whether a name is now present, never the name. */
  | "event_reserve.partner_saved"
  | "event_reserve.deleted"
  | "event_reserve.moved"
  /**
   * «Elită — doar numele pe BIB» (§895), entity `event`: a name written onto the race's elite list, or deleted from it.
   * The metadata is the line's id only — never the name or its number: the line is a name to print, not a person's file;
   * a line moved there from the internal list also names the internal line's id (`reserveEntryId`, §903).
   */
  | "event_elite.added"
  | "event_elite.deleted"
  /**
   * A line's number (§990), entity `event`: given by itself — at the add with no number typed, at a move from the internal list,
   * or by «Dă-i un număr» / «Dă număr elitelor fără număr» — `number_given` with `{ entryId, bibNumber }`; or typed in the line's
   * «Număr» box on the elite card, `number_set` with `{ entryId, from, to }` (`from` null for a line that had none). The press is
   * about the number, so the number is in it; never the name.
   */
  | "event_elite.number_given"
  | "event_elite.number_set"
  /**
   * «Eticheta pe BIB» on a line of the race's elite list (§975), entity `event`: the label set, changed or cleared. The
   * metadata is the line's id alone (`{ entryId }`) — never the label or the name.
   */
  | "event_elite.bib_label_set"
  /**
   * A line's two ticks (§910), entity `event`: «Apare în clasament» (`in_results` / `out_of_results`) and «Apare pe site»
   * (`on_site` / `off_site`). The metadata is the line's id and the tick's new value (`{ entryId, inResults }` or
   * `{ entryId, onSite }`) — never the name or its number.
   */
  | "event_elite.in_results"
  | "event_elite.out_of_results"
  | "event_elite.on_site"
  | "event_elite.off_site"
  /**
   * A line's raffle ticks (§984), entity `event`: «Participă la tombolă» (`in_raffle` / `out_of_raffle`) and «Prezent»
   * (`present` / `absent`), set on «Ziua cursei» → «Tombolă». The metadata is the line's id and the tick's new value — never the name.
   */
  | "event_elite.in_raffle"
  | "event_elite.out_of_raffle"
  | "event_elite.present"
  | "event_elite.absent"
  /**
   * «Înscrierea la tombolă» (§984, `volunteers/raffle-entries.ts`), entity `event`: a person signed up for the event's raffle —
   * the door (`method`: LINK, FORM, DESK, STAFF), the person's group (`kind`: RUNNER, ELITE, VOLUNTEER) and the entry's id — or
   * withdrew or was taken off the sign-ups (`by`: `person` from their own link, `staff` at «Șterge înscrierea»). Never a name, a
   * number or a typed word: the row the metadata names is deleted thirty days after the event, and the trail outlives it.
   */
  | "event_raffle.entry_created"
  | "event_raffle.entry_withdrawn"
  /**
   * An event's volunteers (§754), entity `event`: the switch «Primește voluntari», a role added, changed,
   * moved or removed (the club's own words), and a volunteer entered, changed, confirmed, cancelled,
   * deleted or signed up on the page (`volunteer.signed_up`, no actor). The metadata holds ids, the roles'
   * names, states and the names of the fields changed — never a volunteer's name, address, telephone
   * number or message, so deleting a volunteer leaves nothing of the person in the trail.
   */
  | "event.volunteers_switched"
  /** «Oferim tricouri voluntarilor» (§765), entity `event`: metadata `{ on }`. */
  | "event.volunteers_shirts_switched"
  // «Numerele voluntarilor încep de la» (§948): the series' first number set, moved or switched off — from, to and how many
  // confirmed volunteers the press gave a number; never a person. Written by nothing since §1023 (the box left the card); kept for its rows.
  | "event.volunteer_numbers_start_set"
  // The volunteers' V numbers (§1023) given by the maintenance job to confirmed volunteers who had none — a volunteer the code serving
  // during migration `0225` confirmed (`volunteers/volunteer-numbers.ts#numberWaitingVolunteers`), no actor: how many, the first and
  // the last number given; never a person.
  | "event.volunteer_numbers_given"
  // «Cel mult câte roluri poate bifa o persoană» (§951): the public form's limit on the roles ticked set, moved or taken off —
  // from and to (a number, or null for no limit); never a person.
  | "event.volunteer_choices_max_set"
  // «Lista pentru tombolă» downloaded (§948, `volunteers/raffle-list.ts`), entity `event`: how many runners and how many
  // volunteers the file held — never a name or a number. Since §1023 `format` says which file: `csv`, or `random-org` for
  // «Descarcă pentru random.org» (one number per line).
  | "event.raffle_list_exported"
  // The picture of «Planul voluntarilor» (§952, `volunteers/plan.ts`), entity `event`: uploaded or changed (`set`: the stored
  // picture's id and the one it replaced, null for the first) or taken off (`removed`: the id it was). Ids only — never a
  // file's name, an address or anything of a person. Since «Poze și hărți» (§978, `volunteer-plan.ts`) a plan holds
  // several pictures and links: a picture added (`added`) or removed (`removed`) carries the stored picture's id alone, a link
  // added or removed the link's row id alone — never its address or its label. `set` is the release before's, kept for its rows.
  | "event.volunteer_plan_picture_set"
  | "event.volunteer_plan_picture_added"
  | "event.volunteer_plan_picture_removed"
  | "event.volunteer_plan_link_added"
  | "event.volunteer_plan_link_removed"
  // «Trimite fiecăruia punctul lui» on «Planul voluntarilor» (§956, `volunteers/point-mail.ts`), entity `event`: one row a
  // press — how many messages it queued, how many people had already been told, stand at a point with no address or stand
  // at none, and whether it was «din nou tuturor» (`again`). Counts only: never a volunteer's id, a name, an address or a point.
  | "event.volunteer_points_sent"
  // «Punctele planului» on «Planul voluntarilor» (§961, `volunteers/plan-points.ts`), entity `event`: a point of the plan
  // added by hand, changed — or an editor's point given, moved or cleared of its coordinates — or deleted. The metadata is
  // the point's id, whether it is the plan's own, and what it said before and after (`from`, `to`: where it stands — on the
  // route or at the start–finish —, its name, its kilometre, its coordinates; null for the side that does not exist); a
  // removal also says how many people it freed (`freed`). The organizers' own words for places — never a person.
  | "volunteer_plan.point_added"
  | "volunteer_plan.point_changed"
  | "volunteer_plan.point_removed"
  // «Lucruri de adus» on «Ziua cursei» (§979, `race-day/items.ts`), entity `event`: a thing to bring added, its words changed,
  // deleted, ticked as brought or unticked. The metadata is the item's id alone — never its words, nor anything of a person.
  | "event.race_day_item_added"
  | "event.race_day_item_edited"
  | "event.race_day_item_removed"
  | "event.race_day_item_brought"
  | "event.race_day_item_unbrought"
  /** «Arată public câți voluntari mai sunt necesari» (§773), entity `event`: the metadata holds `on` and nothing of a person. */
  | "event.volunteers_counts_switched"
  | "event.volunteers_list_switched"
  /** «Arată butonul „Vreau să fiu voluntar" pe pagina evenimentului» (§835), entity `event`: metadata `{ on }` and nothing of a person. */
  | "event.volunteers_button_switched"
  /** «Cine se poate oferi» (§820), entity `event`: metadata `{ from, to }` — one of `ANYONE`, `MEMBERS`, `INVITED`; nothing of a person. */
  | "event.volunteers_access_changed"
  /**
   * An invitation to volunteer (§820), entity `event`: sent (one row per address), sent again, withdrawn, or spent by the sign-up it
   * led to (no actor: the person, from the link). The metadata holds the invitation's id — and the volunteer's id when used — and
   * never an address, a name or the club's line, so the trail names no one.
   */
  | "volunteer_invitation.sent"
  | "volunteer_invitation.resent"
  | "volunteer_invitation.withdrawn"
  | "volunteer_invitation.used"
  | "volunteer_role.added"
  | "volunteer_role.edited"
  | "volunteer_role.moved"
  | "volunteer_role.deleted"
  /**
   * An event's volunteer categories (§774), entity `event`: the category's id and names, never a contact's words —
   * `volunteer_category.contact_edited` names the boxes that changed (`contactName`, `contactPhone`, `contactEmail`), not what was typed.
   */
  | "volunteer_category.added"
  | "volunteer_category.edited"
  | "volunteer_category.moved"
  | "volunteer_category.deleted"
  | "volunteer_category.contact_edited"
  | "volunteer.added"
  | "volunteer.edited"
  | "volunteer.state_changed"
  | "volunteer.deleted"
  /**
   * «Transformă în alergător» (§948, `volunteers/transform.ts`), entity `event`: the volunteer was cancelled and entered on the
   * official waiting list's own entry, in one transaction. The metadata is the volunteer's id, the registration's and the
   * state it landed in — and, when the person held a raffle sign-up, its id, moved to the registration (`raffleEntryId`, §984)
   * — never a name or an address.
   */
  | "volunteer.became_runner"
  /**
   * «Confirmă pentru tombolă» (§1028, `volunteers/raffle-confirmation.ts`), entity `event`: the Organizer or an Administrator — the
   * actor — confirmed a volunteer who is not confirmed **for the event's raffle alone**. The metadata is the volunteer's id, whether
   * a minor, how the parent or guardian agreed (`guardianWay`: PHONE, IN_PERSON, WRITING; null for an adult), the V number and
   * whether the press drew it (`numberDrawn`), and the sign-up it wrote on an event «Cu înscriere separată» (`raffleEntryId`) —
   * never a name. «Ziua cursei» → «Jurnal» reads it: who decided, when, how the parent agreed.
   */
  | "volunteer.raffle_confirmed"
  | "volunteer.signed_up"
  | "volunteer.exported"
  /** «Dă-i rolul …» (§761, §837): the organizers gave a volunteer one more role — the volunteer's id, the role's, the roles now held and those before. */
  | "volunteer.assigned"
  /** «Ia-i rolul …» (§837): one role given was taken back — the same ids. */
  | "volunteer.unassigned"
  /**
   * An internal note added to a volunteer, changed (§964) or deleted («Note interne» for volunteers): entity `event`, the event's
   * id, and `{ volunteerId }` — the staff member (the actor) and the moment, and nothing of the words, ever: neither a change's
   * old words nor its new ones. The text lives in `event_volunteer_notes` and nowhere else; a trail row that carried it would
   * outlive the volunteer it is about.
   */
  | "volunteer.note_added"
  | "volunteer.note_edited"
  | "volunteer.note_deleted"
  /**
   * An event's checkpoints saved on its editor's «Puncte pe traseu» card (§757), or taken from the
   * route's GPX: how many were added, changed and removed, and the list before and after — each
   * point's kilometre, its name and its cut-off. Entity `event`. The club's own work about a route,
   * never a participant.
   */
  | "event_checkpoints.changed"
  /**
   * A race's results (§808), entity `event`: one row per result created, changed or deleted by «Salvează tot clasamentul» or the
   * row's own «Șterge» — the race number, the state, the times and, for a change, the names of the boxes that changed — never a
   * runner's name, sex, birth date or note, so an erased person leaves nothing of themselves in the trail. The rankings the
   * save recomputes are not audited row by row: they follow from the rows that are. «Folosește» under a line's «Timpi la sosire»
   * (§1012) writes one too — `.updated`, or `.created` for a result made again — with `chosenFromHistory: true`: a time recorded at
   * the line made the runner's.
   */
  | "event_result.created"
  | "event_result.updated"
  | "event_result.deleted"
  /**
   * «Cronometrare» (§986): a press of a number already «Sosit» — another volunteer, or the same one a different second — or of a
   * runner «Clasament» wrote off whose decision stays («Descalificat», or an «Abandon» / «Neprezentat» written after the moment
   * pressed). The stored row stays as it was; this row keeps the press's own time beside the stored one (`{ bibNumber, gunTimeMs,
   * storedGunTimeMs, storedStatus, storedResultId, finishLine: true }`; who pressed is the row's actor), so «Istoricul sosirilor»
   * shows both for the organizers to compare, and a later «Anulează» of the stored row knows its number was pressed again. A finish
   * pressed at the line marks its `event_result.created` / `.updated` with `finishLine: true` and the row's `resultId` (the undo's
   * proof the line wrote it), and the line's own «Anulează» its `event_result.deleted` with `{ finishLine: true, undo: true }`.
   * Never a name.
   */
  | "event_result.finish_duplicate"
  /**
   * «Start» and «Anulează startul» on «Cronometrare» (§986), entity `event`: the gun as an organizer pressed it at the start line
   * (`{ at, previous }`, ISO instants, `previous` null for a first press) or taken off, back to the planned gun (`{ previous }`).
   */
  | "event.race_gun_set"
  | "event.race_gun_cleared"
  /**
   * «Resetează clasamentul» on «Clasament» (§997), entity `event`: every result of a race deleted and the gun pressed on «Cronometrare»
   * taken off, before the planned start, by an Administrator — `{ results, gunCleared }`, how many rows went and whether a gun was
   * cleared; never a name, a number or a time. The moment is the row's own: a press a phone made before it is refused after it.
   */
  | "event.results_reset"
  /**
   * «Clasamentul e public pe pagina evenimentului» (§808), entity `event`: the Administrator made a race's results public or took
   * them off, and «Descarcă clasamentul (CSV)» — the file has the names, so who downloaded it and how many rows are recorded.
   */
  | "event_results.published"
  | "event_results.unpublished"
  | "event_results.exported"
  /**
   * «Toate numele în clasament» (§1029), entity `event`: an Administrator ticked or unticked the switch that names every confirmed
   * runner in the published results over their own tick — `{ on }`; never a name.
   */
  | "event_results.all_names_changed"
  /** «Comentariu public» on «Clasament» (§1031), entity `event`: an Administrator wrote, changed or took off the line under one result — `{ bibNumber, on }`; never the text. */
  | "event_results.public_note_changed"
  /** «Distanța parcursă» on «Clasament» (§1034), entity `event`: an Administrator set or cleared one result's own distance — `{ bibNumber, distanceMeters }`. */
  | "event_results.distance_changed"
  /** «Categorii de vârstă» saved on «Clasament» (§850), entity `event`: the ages the bands start at (null for the platform's) and how many stored rows were ranked again. */
  | "event_results.categories_changed"
  /** «Premii» saved on «Clasament» (§850), entity `event`: how many places each podium awards and whether the categories are awarded. */
  | "event_results.awards_changed"
  /**
   * The volunteer agreement (§758), entity `event`: an organizer's «Trimite linkul contractului» (requested),
   * the person's acceptance from the link (accepted, no actor) and a paper acceptance recorded at the desk
   * (recorded). The metadata holds the volunteer's id, the version and the way — never the person's words.
   */
  | "volunteer.agreement_requested"
  | "volunteer.agreement_accepted"
  | "volunteer.agreement_recorded"
  /** The agreement's PDF downloaded from the card (§758): a file with a name in it leaves the site; who and when. */
  | "volunteer.agreement_downloaded"
  /**
   * «Contract semnat» (§998), entity `event`: a volunteer's signed agreement attached (`uploaded`), attached in place of another
   * (`replaced`, with the old copy's length and format), deleted, and downloaded — a file with a signature leaves the site. The
   * metadata is the volunteer's id, the file's length in bytes and its format (`PDF`, `DOCX`…) — **never the file's name**, which
   * carries the person's, and never a byte of it.
   */
  | "volunteer.signed_contract_uploaded"
  | "volunteer.signed_contract_replaced"
  | "volunteer.signed_contract_deleted"
  | "volunteer.signed_contract_downloaded"
  /**
   * Every agreement of an event in one PDF, from the «Voluntari» list (§966), entity `event`: «Contractele (PDF)», or — `only`
   * «unsigned» — «De semnat pe hârtie (PDF)». The metadata counts what the file holds (the agreements, the accepted copies and the
   * sheets to sign), never a name.
   */
  | "volunteer.agreements_downloaded"
  /**
   * The parent's or guardian's agreement for a volunteer under eighteen (§768), entity `event`: an organizer's «Trimite
   * linkul părintelui» (requested, or the sign-up's own email, no actor), the guardian's acceptance from the link
   * (accepted, no actor) and a paper one recorded at the desk (recorded). The metadata holds the volunteer's id, the
   * version and the way — never the guardian's name or address.
   */
  | "volunteer.guardian_requested"
  | "volunteer.guardian_accepted"
  | "volunteer.guardian_recorded"
  /**
   * The volunteer badges (§764), entity `event`: «Cum arată ecusonul» saved (the names of the settings that
   * changed, and the design before and after — the club's own words and a picture's address, never a
   * person's), and a role's badge colour changed (the role's id and name, the colour from and to).
   */
  | "event.badge_design_changed"
  | "volunteer_role.badge_colour_changed"
  /**
   * «Ecusoane cu nume» downloaded (the hotfix of 2026-11-19, `volunteers/badges/badge-named.ts`), entity `event`: how many badges the
   * file held — never a name, a word or a colour printed on one.
   */
  | "event.badges_named_printed"
  /** A message's own words, rewritten by the club (§247). */
  | "email_copy.changed"
  /** Who at the club receives the declaration copies and the confirmation notices (§244, §245). */
  | "club_notices.changed"
  /** «Răspunsurile din calendar merg la» (§672): the club's address an invitation's answers go to, from and to; empty is off. */
  | "calendar_rsvp_to.changed"
  /** «Cui îi trimitem întrebarea „Vii?"» (§823): who the day-before question is asked of, from and to (SUBSCRIBERS, ANSWERERS or BOTH). */
  | "rsvp_ask_audience.changed"
  /**
   * An approved legal version taken out of circulation (`DECISIONS.md` §46, §53).
   *
   * The second action whose row outlives what it describes, in the sense that matters: the
   * `legal_documents` row stays, but nothing in the application will offer, render or resolve
   * it again, so this is the only place that still says the club once published those words,
   * under that number, and who decided it should stop. The metadata carries the key, the
   * version, its effective date and the content hashes — never the text itself (§12.12).
   */
  | "legal_document.withdrawn"
  /**
   * An approved legal version deleted outright (`DECISIONS.md` §151).
   *
   * The strongest case of a row that outlives what it describes: the `legal_documents` row, its
   * text and both translations are gone, so this entry is the *only* record that the club ever
   * published those words under that number — the key, the version, the date it took effect,
   * who approved it, the SHA-256 of each language's text and the reason typed by the person who
   * removed it. Never the text itself (§12.12): the hash is what makes the row checkable
   * against a copy rather than a copy in its own right.
   *
   * The number is retired in the same transaction, so nothing will ever be issued this
   * version's number again; `versionNumberRetired` says so on the row rather than leaving it to
   * be inferred from another table.
   */
  | "legal_document.deleted"
  /**
   * «Șterge» on a version somebody relied on (`DECISIONS.md` §567): retired and hidden from the
   * list, **its text kept** — signatures, events or registrations still point at it. The key, the
   * number, the reason, the counts that stood on it and the hashes; never the text (§12.12), which
   * is still on its row. Told apart from `legal_document.deleted`, which destroyed a version nothing
   * relied on.
   */
  | "legal_document_version.deleted"
  /**
   * A draft made from the platform's template by «Regenerează din șablon» — one text's press on
   * its card, or «Regenerează toate» (§532, §539). One row per draft: the key and the version it
   * was given, so "who regenerated the privacy notice, and when" has an answer. Nothing is in
   * force by it; approving stays its own press.
   */
  | "legal_document.regenerated"
  /**
   * «Echipa» (§459): a card added, written, shown or taken off, moved, or deleted, and the page
   * published, taken off or its introduction saved. The card's id, never its words or the
   * person's name (§12.12): the row says who put a person's photograph on the site, and when.
   */
  | "team_member.created"
  | "team_member.saved"
  | "team_member.shown"
  | "team_member.hidden"
  | "team_member.moved"
  | "team_member.deleted"
  | "team_page.published"
  | "team_page.unpublished"
  | "team_page.intro_saved"
  // «Casetele paginii» of «Echipa» (§691): the row by id, never its words.
  | "team.box.created"
  | "team.box.saved"
  | "team.box.moved"
  | "team.box.shown"
  | "team.box.hidden"
  | "team.box.deleted"
  /**
   * «Întrebări frecvente» (§525): the page saved as one — its introduction and every question,
   * the ids added, deleted, shown and taken off in the metadata, never the words (§12.12) — and
   * the page published or taken off.
   */
  | "faq_page.saved"
  | "faq_page.published"
  | "faq_page.unpublished"
  /** «Unelte» (§926): the page on the site or off it, and which tools it shows (the keys hidden before and after). */
  | "tools_page.published"
  | "tools_page.unpublished"
  | "tools_page.tools_changed"
  /** «Statistici» (§1134): the page published or taken off the site. */
  | "statistics_page.published"
  | "statistics_page.unpublished"
  /**
   * «Despre noi» (§1063): the page on the site or off it, and its two texts saved — which changed and whether each is
   * written, never the words (§12.12). `about_page.moved` is migration 0233's own row, with no actor: the club's custom
   * page «Despre Noi» became this page, its addresses kept for the redirect. `about_page.follows_file` is migration 0236's, with
   * no actor too: «Cronologie» set to follow the club's file (§1102), the section by id.
   */
  | "about_page.published"
  | "about_page.unpublished"
  | "about_page.saved"
  | "about_page.moved"
  | "about_page.follows_file"
  /**
   * The members' pages (§524): «Beneficiile membrilor» on or off the site, and either of its two
   * texts saved — which text, and whether it is written; never the words.
   */
  | "members_page.published"
  | "members_page.unpublished"
  | "members_page.text_saved"
  /** «Cine e membru al grupului» (§789): the club's sentence behind the «?» of the member tick, saved or cleared — whether it is written, never the words. */
  | "member_definition.saved"
  /**
   * The members' discount codes (§552): a code added, written, hidden or shown again, moved, or
   * deleted. The code's row id and the shape of the change — never the code, the partner or the words.
   */
  | "member_code.created"
  | "member_code.saved"
  | "member_code.hidden"
  | "member_code.shown"
  | "member_code.moved"
  | "member_code.deleted"
  /**
   * «Niveluri de membru» (§811): a level added, written (which parts, never the words), moved,
   * hidden or shown again, or deleted; and a member given a level or freed of it. The row's id and the
   * shape of the change — never a name, a description or a member's name or address.
   */
  | "member_tier.added"
  | "member_tier.edited"
  | "member_tier.moved"
  | "member_tier.deleted"
  | "staff.member_tier.set"
  | "staff.member_tier.cleared"
  /** A membership request decided on «Echipa» (§1165): approved, by the new row's id and the levels' — or declined, by the deleted request's id alone. Never a name, an address or what the person wrote. */
  | "staff.membership.approved"
  | "staff.membership.declined"
  /** A member's own page stopped by an Administrator, or let go again (§1176): whose, by the account's id; the reason is on the profile, for its owner. */
  | "member_profile.stopped"
  | "member_profile.restarted"
  /**
   * «Magazin» — the members' shop (§683): a product added, written, moved, archived (it had orders)
   * or deleted; the shop's settings saved; an order placed by a member, marked paid, handed over or
   * cancelled; the orders' CSV downloaded. The row's id and the shape of the change — never a title,
   * a note, a name or an address.
   */
  | "shop.product.created"
  | "shop.product.saved"
  | "shop.product.moved"
  | "shop.product.archived"
  | "shop.product.deleted"
  /** A product's strip of pictures changed (§697): added, moved, removed or recropped, and how many it has now — never a title. */
  | "shop.product.pictures_changed"
  | "shop.settings_saved"
  | "shop.order.placed"
  /** An order the club placed in a member's name (§690): the ids, the quantity and the two ticks — never a name or a note. */
  | "shop.order.placed_by_club"
  | "shop.order.paid"
  | "shop.order.handed_over"
  | "shop.order.cancelled"
  | "shop.orders_exported"
  /**
   * The training plans (§1162): a coach's plan made, saved, shown to the members, hidden, copied or deleted, and a workout
   * deleted. Ids and counts — never a title, and nothing of what a member wrote, joined or left.
   */
  | "training.plan.created"
  | "training.plan.saved"
  | "training.plan.published"
  | "training.plan.hidden"
  | "training.plan.copied"
  | "training.plan.deleted"
  | "training.workout.deleted"
  /**
   * «Adaugă mai mulți membri» (§524): one row per press — how many were added, how many were
   * already members, and each member's sign-in account by row id (created, invited, failed with
   * the provider's words, unconfigured). Never an address or a name: the ids are the staff rows.
   * The result page reads its report back from this row.
   */
  | "staff.members_invited"
  /**
   * «Retrimite invitația» sent at once, past the scheduled pass (§540): the staff member who pressed
   * (the actor), the invited row (the entity), the outbox row's id and its message type — never the
   * address.
   */
  | "staff.invitation_sent_now"
  /**
   * «Adaugă o persoană» answered «… fără invitație» (§976; the design «telling the owner about every email a staff
   * press sends», slice 4): the added row (the entity), `staffUserId`, the invitation's `messageType` and `emailSkipped` —
   * nothing was queued and Zitadel was not asked. Never an address. Written only when skipped.
   */
  | "staff.invitation_not_sent"
  /**
   * «Gestionează magazinul» ticked or unticked on «Echipa» (§687): the colleague's row (the entity),
   * `staffUserId` and the `permission`; a revoke says why — `tick`, the box unticked, or
   * `role_change`, a new role that may not hold it. Never a name or an address.
   */
  | "staff.permission.granted"
  | "staff.permission.revoked"
  /**
   * The team's undertaking accepted on `/admin/acord` (§1006): the colleague is the actor and the entity (`staff_user`); the
   * metadata is the version — `legalDocumentId`, `version`, the `locale` read — and the acceptance's row id. Never the name typed,
   * which stays on the acceptance's own row. Written once per account and version: a second press writes nothing.
   */
  | "staff.team_agreement_accepted"
  /**
   * «Tradu din română» (§464): one row per press — who, which boxes by name, how many characters
   * went to which provider. Never the words, in either language. Also the day's meter: the
   * translation budget sums these rows' `characters` since the club's midnight.
   */
  | "content.translated"
  | "translationBudget.changed"
  /**
   * «PR Kit»'s private logo (§1097), entity `pr_kit_logo` with no row id: an Administrator uploaded the designer's archive
   * (`uploaded`), or uploaded the same version again in place of the files kept (`replaced`). The metadata is the version, how
   * many files and their bytes in all — never a byte of them.
   */
  | "pr_kit.logo_uploaded"
  | "pr_kit.logo_replaced";

export type RecordAuditInput = {
  actorStaffUserId: string | null;
  participantId?: string | null;
  action: AuditAction;
  // `event` for the one action that is about a whole event's registrations at once;
  // `email_outbox` for the one that is about the queue itself; `legal_document` for the one
  // that is about a version of the club's own text; `participant` for the one about a person
  // across all their registrations (§322).
  // `newsletter` for a send (its id) or a subscription removed by hand (no id: the row is gone).
  // `team_member` for a card of «Echipa» (§459).
  // `content` for a translation press, about boxes in a form rather than a stored row (§472).
  // `staff_user` for the team's rows — a bulk invitation of members names no single one (§524).
  entityType:
    | "registration"
    | "event"
    | "email_outbox"
    | "platform_setting"
    | "legal_document"
    | "participant"
    | "media_asset"
    | "newsletter"
    | "team_member"
    | "content"
    | "staff_user"
    // `member_discount_code` for a code of the members' zone (§552).
    | "member_discount_code"
    // `member_tier` for a level of the members' zone (§811).
    | "member_tier"
    // `membership_request` for a request declined (§1165): the id of a row that is gone.
    | "membership_request"
    // `member_profile` for a member's own page (§1176), by the account it belongs to.
    | "member_profile"
    // `team_page_box` for a box under the chart of «Echipa» (§691).
    | "team_page_box"
    // `shop_product` and `shop_order` for the members' shop (§683).
    | "shop_product"
    | "shop_order"
    // `pr_kit_logo` for «PR Kit»'s private logo (§1097): a whole set of files, so no single row id.
    | "pr_kit_logo"
    // `training_plan` and `training_workout` for the coaches' screens (§1162).
    | "training_plan"
    | "training_workout";
  /** Null only for an act about no single row — an export of every event's registrations (§322). */
  entityId: string | null;
  /**
   * The shape of the change, never a copy of what it was about. §12.12: no email body, no raw
   * token, no declaration text, no participant export. A name before and after, a status, a
   * reason an organizer typed — those are the whole of what belongs here.
   */
  metadata?: Record<string, unknown>;
  now: Date;
};

/** Returns the new row's id, for the one caller that shows a row back (§524); the rest ignore it. */
export async function recordAuditEvent<T extends Record<string, unknown>>(
  db: Database<T>,
  input: RecordAuditInput,
): Promise<string> {
  const [row] = await db
    .insert(auditLogs)
    .values({
      actorStaffUserId: input.actorStaffUserId,
      participantId: input.participantId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadataJson: input.metadata ?? {},
      createdAt: input.now,
    })
    .returning({ id: auditLogs.id });
  return row.id;
}

/** One audit row of one action, by id, or nothing (§524): a result page reading its own report. */
export async function findAuditEvent<T extends Record<string, unknown>>(
  db: Database<T>,
  id: string,
  action: AuditAction,
): Promise<AuditLog | undefined> {
  const [row] = await db
    .select()
    .from(auditLogs)
    .where(and(eq(auditLogs.id, id), eq(auditLogs.action, action)))
    .limit(1);
  return row;
}

/**
 * Erasure reaches the trail too (§322): the one update this table ever takes.
 *
 * The trail is insert-only because it is evidence — and a record of *what was done* stays
 * evidence without saying *to whom*. Before this, erasing a person left their participant id on
 * every row about the registration until the participant row itself went (and never, when they
 * had another registration), and a name correction kept the old and the new name in its
 * metadata for three years: the one copy of the name the erasure was asked to remove.
 *
 * So, for one registration: every row loses its `participant_id`, a name correction loses its
 * `from` and `to`, and every earlier row loses its `reason` — a cancellation's, a withdrawal's:
 * free text somebody typed about this person while they were still somebody, and the helper
 * under the field asking not to name them is a request, not a guarantee. What stays is who
 * acted, what they did and when — the deletion's own row keeps its status, its reason and its
 * bib number (§311), written under that same helper at the moment of erasing, and the one
 * sentence that says why the rest is gone. Called by `eraseRegistration` inside the transaction
 * that deletes the row, so the scrub and the delete land together or not at all.
 */
export async function scrubRegistrationFromAudit<T extends Record<string, unknown>>(
  db: Database<T>,
  registrationId: string,
): Promise<void> {
  await scrubRegistrationsFromAudit(db, [registrationId]);
}

/**
 * The same scrub for a set of registrations the retention sweep is about to delete (§324): a
 * lapsed registration's rename kept both names for three years after the row itself had gone,
 * which is the leftover the manual erase was written to remove. The set is ids or a subquery of
 * them, run before the delete it describes and in its transaction.
 */
export async function scrubRegistrationsFromAudit<T extends Record<string, unknown>>(
  db: Database<T>,
  registrationIds: readonly string[] | SQLWrapper,
): Promise<void> {
  if (Array.isArray(registrationIds) && registrationIds.length === 0) return;
  const aboutThisRegistration = and(
    eq(auditLogs.entityType, "registration"),
    inArray(auditLogs.entityId, registrationIds as string[] | SQLWrapper),
  );
  await db
    .update(auditLogs)
    .set({ metadataJson: sql`(${auditLogs.metadataJson} - 'from' - 'to')` })
    // A rename's two names, and a corrected answer's two values (§645): the person's data, gone with the row.
    .where(and(aboutThisRegistration, inArray(auditLogs.action, ["registration.name_corrected", "registration.answer_corrected"])));
  // «Schimbă adresa»: the two participants a move named — the old address's and the new one's — go with the person.
  await db
    .update(auditLogs)
    .set({ metadataJson: sql`(${auditLogs.metadataJson} - 'fromParticipantId' - 'toParticipantId')` })
    .where(and(aboutThisRegistration, eq(auditLogs.action, "registration.address_changed_by_staff")));
  await db
    .update(auditLogs)
    .set({ metadataJson: sql`(${auditLogs.metadataJson} - 'reason')` })
    .where(and(aboutThisRegistration, ne(auditLogs.action, "registration.deleted_by_staff")));
  await db.update(auditLogs).set({ participantId: null }).where(aboutThisRegistration);
}

/**
 * A corrected answer's two values (§645, «Modifică datele»), gone when the answer itself goes: the
 * emergency contact seven days after the race, the socials when the person withdraws them or the
 * minors' sweep clears them (§322, §323). The row keeps which field was corrected, by whom and when;
 * only rows that still hold a value are touched, so a later pass writes nothing. Run in the
 * transaction that clears the columns, so the trail never outlives the data it described.
 */
export async function scrubCorrectedAnswerValues<T extends Record<string, unknown>>(
  db: Database<T>,
  registrationIds: readonly string[] | SQLWrapper,
  fields: readonly string[],
): Promise<void> {
  if (Array.isArray(registrationIds) && registrationIds.length === 0) return;
  if (fields.length === 0) return;
  await db
    .update(auditLogs)
    .set({ metadataJson: sql`(${auditLogs.metadataJson} - 'from' - 'to')` })
    .where(
      and(
        eq(auditLogs.action, "registration.answer_corrected"),
        eq(auditLogs.entityType, "registration"),
        inArray(auditLogs.entityId, registrationIds as string[] | SQLWrapper),
        inArray(sql<string>`${auditLogs.metadataJson} ->> 'field'`, [...fields]),
        sql`((${auditLogs.metadataJson} -> 'from') is not null or (${auditLogs.metadataJson} -> 'to') is not null)`,
      ),
    );
}

/**
 * The person, when the erasure took their last registration (§322). A row about the person
 * rather than one registration — `participant.data_exported`, the one kind today — carries
 * their participant id twice: `participant_id`, which the foreign key nulls when the
 * participant row goes, and `entity_id`, which no key reaches and would otherwise keep the
 * deleted person's uuid for three years. Both go, in the transaction that deletes the
 * participant; the row still says that a file was made, by whom and when, and of how much.
 */
export async function scrubParticipantFromAudit<T extends Record<string, unknown>>(
  db: Database<T>,
  participantId: string,
): Promise<void> {
  await db
    .update(auditLogs)
    .set({ participantId: null, entityId: null })
    .where(and(eq(auditLogs.entityType, "participant"), eq(auditLogs.entityId, participantId)));
}

export type AuditEntry = Pick<AuditLog, "action" | "metadataJson" | "createdAt" | "actorStaffUserId"> & {
  /**
   * Null in two cases the timeline must tell apart: the staff account was removed
   * (`actorStaffUserId` set, no row to join), or there never was one — the participant acted
   * from their own link (`actorStaffUserId` null).
   */
  actorName: string | null;
};

/** One file for sponsors that held a registration (§570): when, who downloaded it, whom it was given to. */
export type PartnerShare = { createdAt: Date; actorName: string | null; recipient: string | null };

/**
 * Every list for sponsors a registration was in, newest first (§570, review finding): the export's
 * audit row keeps the ids of the registrations in the file and the recipient the download named, so
 * a withdrawal or an access request can be answered — which partner received this person's data,
 * and when — after the club's own copy is deleted (the notice's art. 15 and 19 promise).
 */
export async function listPartnerShares<T extends Record<string, unknown>>(db: Database<T>, registrationId: string): Promise<PartnerShare[]> {
  const rows = await db
    .select({ createdAt: auditLogs.createdAt, actorName: staffUsers.displayName, metadataJson: auditLogs.metadataJson })
    .from(auditLogs)
    .leftJoin(staffUsers, eq(staffUsers.id, auditLogs.actorStaffUserId))
    .where(
      and(
        eq(auditLogs.action, "registrations.sponsor_list_exported"),
        sql`(${auditLogs.metadataJson} -> 'registrationIds') @> jsonb_build_array(${registrationId}::text)`,
      ),
    )
    .orderBy(desc(auditLogs.createdAt));
  return rows.map((row) => {
    const recipient = (row.metadataJson as { recipient?: unknown } | null)?.recipient;
    return { createdAt: row.createdAt, actorName: row.actorName, recipient: typeof recipient === "string" ? recipient : null };
  });
}

/**
 * Everything that happened to one entity, newest first, with the actor named where there is one —
 * and, for a registration, the supplementary place «Trimite-i oferta» or «Dă-i un loc acum» added to
 * the event for it (`event.capacity_raised_for_offer`, `event.capacity_raised_for_place_now`, §642): a
 * row about the event that names the registration in its metadata, so the registration's page says who
 * added the place and from how many to how many.
 *
 * Both halves name the indexed key (`audit_logs_entity_idx`, entity type and id): the registration's
 * own rows, and its event's rows narrowed to the two actions and the registration in the metadata. A
 * test on the metadata alone could use no index and would read the whole table on every page view, a
 * cost on the database's month (§327); with the event's id the planner ORs two index scans, and another
 * event's raises are never read.
 */
export async function listAuditTrail<T extends Record<string, unknown>>(
  db: Database<T>,
  entityType: "registration",
  entityId: string,
  /** The registration's event: the entity of the raise rows that name it (§642). */
  eventId: string,
): Promise<AuditEntry[]> {
  return db
    .select({
      action: auditLogs.action,
      metadataJson: auditLogs.metadataJson,
      createdAt: auditLogs.createdAt,
      actorStaffUserId: auditLogs.actorStaffUserId,
      actorName: staffUsers.displayName,
    })
    .from(auditLogs)
    .leftJoin(staffUsers, eq(staffUsers.id, auditLogs.actorStaffUserId))
    .where(
      or(
        and(eq(auditLogs.entityType, entityType), eq(auditLogs.entityId, entityId)),
        and(
          eq(auditLogs.entityType, "event"),
          eq(auditLogs.entityId, eventId),
          inArray(auditLogs.action, ["event.capacity_raised_for_offer", "event.capacity_raised_for_place_now"]),
          sql`(${auditLogs.metadataJson} ->> 'registrationId') = ${entityId}`,
        ),
      ),
    )
    .orderBy(desc(auditLogs.createdAt));
}
