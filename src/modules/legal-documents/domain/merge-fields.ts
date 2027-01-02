import type { Deadlines } from "@/modules/deadlines/domain/deadlines";
import { daysPhrase, hoursPhrase, leadPhrase, minutesPhrase } from "@/modules/deadlines/domain/duration-words";
import { yearsPhrase } from "@/modules/registrations/domain/age";
import { peoplePhrase } from "@/modules/registrations/domain/address-cap";
import { isLegalDocumentBody, type LegalDocumentBody } from "./content-hash";

/**
 * The club's deadlines as merge fields (§377), for any of the three texts — unlike the fields
 * below, which only a declaration signed by one person for one event can fill. The platform's
 * templates of the terms and the privacy notice state the email link, the hold, the offer and the
 * reminder through these, so the words follow "Termene" instead of freezing today's numbers into
 * an approved text. They merge when the text is shown (`deadlineMergeValues`); the approved
 * template and its hash are untouched, as for every field (§12.5).
 *
 * **The reminder is a clause, not a number** (`reminderClause`): the club may send none by default
 * (zero), and "un memento cu 0 ore înainte" would promise a message that never goes. So the field
 * carries the whole clause with its leading comma — ", un memento cu 2 zile înainte (sau cât alege
 * evenimentul)", hedged because an event may choose its own — and, when
 * the default is none, a clause with no number that still covers an event sending its own
 * (`reminderClause` below): "confirmări, legături, lista de așteptare{{reminderClause}} și cel
 * mult o mulțumire…". A field given "" is still left out cleanly (`OMITTABLE_MERGE_FIELDS`).
 *
 * **`{{publicListPeriod}}`** (§421) is how long a public participant list stays up after the
 * event before it closes by itself — "30 de zile", the unit included like `{{holdMinutes}}` — so
 * the notice names the club's period and never a number of its own.
 */
export const DEADLINE_MERGE_FIELDS = ["confirmationHours", "holdMinutes", "offerHours", "reminderClause", "publicListPeriod"] as const;

/**
 * The fields whose empty value is an answer rather than a gap: given as "", they leave nothing
 * in the text — no dotted blank, no emphasis. Given no value at all they still show the blank,
 * like every other field, so a text previewed without the setting reads as unfilled.
 */
export const OMITTABLE_MERGE_FIELDS: ReadonlySet<string> = new Set(["reminderClause"]);

/**
 * The reminder as the clause the legal texts take, in one language. Each event may pick its own
 * reminder — 24, 48 or 72 hours, or none — so the club's default is never stated as a promise a
 * single event can break: an approved notice serves every event.
 *
 * - A default above zero names the lead and hedges it for the event's own choice: ", un memento cu
 *   2 zile înainte (sau cât alege evenimentul)" / ", a reminder 2 days before (or as the event
 *   chooses)".
 * - A default of none (zero) does **not** drop the clause — a notice listing no reminder among the
 *   messages "we send only" would be a claim one event breaks — and says, with no number,
 *   ", un memento înainte de start, dacă evenimentul trimite unul" / ", a reminder before the start
 *   where the event sends one" — never "0 ore", never a dotted blank.
 */
export function reminderClause(locale: string, reminderHours: number): string {
  if (reminderHours <= 0) {
    return locale === "en" ? ", a reminder before the start where the event sends one" : ", un memento înainte de start, dacă evenimentul trimite unul";
  }
  const lead = leadPhrase(locale, reminderHours);
  return locale === "en" ? `, a reminder ${lead} before (or as the event chooses)` : `, un memento cu ${lead} înainte (sau cât alege evenimentul)`;
}

/**
 * The deadline fields' values in one language: the same words the emails and the pages use
 * (`duration-words.ts`) — "48 de ore", "30 de minute", "24 de ore", ", un memento cu 2 zile
 * înainte (sau cât alege evenimentul)", "30 de zile".
 */
export function deadlineMergeValues(
  locale: string,
  deadlines: Pick<Deadlines, "confirmationHours" | "holdMinutes" | "offerHours" | "reminderHours" | "publicListDays">,
): Record<(typeof DEADLINE_MERGE_FIELDS)[number], string> {
  return {
    confirmationHours: hoursPhrase(locale, deadlines.confirmationHours),
    holdMinutes: minutesPhrase(locale, deadlines.holdMinutes),
    offerHours: hoursPhrase(locale, deadlines.offerHours),
    reminderClause: reminderClause(locale, deadlines.reminderHours),
    publicListPeriod: daysPhrase(locale, deadlines.publicListDays),
  };
}

/**
 * The privacy notice's marker for the public list's states (§396, amending §32 and §143), and
 * the words it is filled with.
 *
 * Since §396 the public participant list may say, beside each name, where the registration
 * stands — "Confirmat", "Înscris, în așteptarea confirmării", "Pe lista de așteptare" — and it
 * lists the pending and the waiting too, not only the confirmed. That is a wider disclosure than
 * the one the club's approved notice describes, so it is the notice that switches it on, the way
 * §330's declaration switches the minor's signature on: the platform's template names
 * `{{participantListStates}}` in the sentence that describes the list, and the list shows the
 * states only while the notice in force names it (`describesListStates`). A notice approved
 * before it does not, and the list under it is exactly what it was — confirmed names, no words.
 *
 * The field is filled, when the notice is shown, with the three words themselves, quoted
 * (`registrations/list-state-words.ts#listStatesClause`), from the same catalogue the
 * list reads — so the approved sentence and the page cannot name different words.
 */
export const LIST_STATES_MERGE_FIELD = "participantListStates";

/**
 * The privacy notice's marker for the socials beside a name on the public list (§500, widening
 * §106, which kept the Strava link and the Instagram username off the site). The same two-in-one
 * as the states above: filled, when the notice is shown, with the words of the form's own tick,
 * quoted (`registrations/list-socials-words.ts`), and the switch — the form offers that tick, the
 * service keeps it, and the list prints a runner's Strava and Instagram only while the notice in
 * force, in every language, names it (`describesListSocials`). A runner's tick is kept only when
 * the notice they were given names it, so a tick is always consent to a text that described it.
 */
export const LIST_SOCIALS_MERGE_FIELD = "participantListSocials";

/**
 * The privacy notice's marker for the race number beside a confirmed name on the public list
 * (§613, amending §396; the owner: "I also want to show the BID as a column"). The same two-in-one
 * as the states and the socials above: filled, when the notice is shown, with the words of the
 * column's own heading, quoted (`registrations/list-number-words.ts`) — «numărul de concurs» /
 * «race number» — and the switch: the list shows its «BIB» column only while the notice in force,
 * in every language, names it (`describesListNumbers`). A notice approved before it does not, and
 * the list under it is exactly what it was.
 */
export const LIST_NUMBERS_MERGE_FIELD = "participantListNumbers";

/**
 * The privacy notice's marker for a race's published results (§808, race results part 1; the owner, 2026-10-17:
 * «Aș vrea să pot pune și clasament la final după cursă»; replacing the sentence «Rezultate cu nume nu publicăm
 * încă» of section 4). The same two-in-one as the states, the socials and the numbers above: filled, when the
 * notice is shown, with the public section's own name, quoted (`results/notice-words.ts`) — «Clasament» /
 * “Results” — in the paragraph that says what the results show (the position, the race number, the time, the
 * category; the name only of those who ticked the list's own box), for how long and how the tick is withdrawn;
 * and the switch: an Administrator may make a race's results public (`setResultsPublished`), and the page shows
 * them, only while the notice in force, in every language, names it (`describesResults`). A notice approved before
 * it does not, and the club's results stay in the backoffice; `/admin/tasks` carries the row `resultsNotice`.
 */
export const RESULTS_MERGE_FIELD = "results";

/**
 * The privacy notice's marker for «Vreau să apar cu numele în clasament» (§879; the owner, 2026-11-01: «Do them all»): the tick a runner
 * who registered under a notice older than the first that described the results (`{{results}}`) finds on their own registration's page,
 * to be named in a race's published results. Filled, when the notice is shown, with the tick's own words, quoted
 * (`results/notice-words.ts`) — „Vreau să apar cu numele în clasament” / “I want to appear by name in the results”.
 *
 * **A marker of its own, not `{{results}}`, for the reason `{{rsvpAskAnswerers}}` is one (§823):** the platform's template names
 * `{{results}}` in a section that also says the older registrants appear «doar cu numărul … chiar dacă ai bifat» and that a name
 * appears only for a tick given «la înscriere» — so a gate on `{{results}}` would open the question under a text that promises the
 * opposite. This marker is silent in every notice approved before it, and in the platform's template until the club and its lawyer
 * amend that sentence and add it: the tick is offered and taken only while the notice in force names it AND `{{results}}` in every
 * language (`describesResultsNameAsk`), and a yes counts only when it was given under that version or a later one
 * (`findFirstResultsNameAskNoticeVersion`).
 */
export const RESULTS_NAME_ASK_MERGE_FIELD = "resultsNameAsk";

/**
 * The privacy notice's marker for a ranking that stays on the race's page without names (§1153; the owner, 2026-12-28, the ranking of the
 * anniversary run gone from its page thirty days after it: «de ce ai scos clasamentul de aici boss??»). Filled, when the notice is shown,
 * with what stands in a name's place, quoted (`results/notice-words.ts`) — „Participant #numărul de concurs” / “Participant #race
 * number” — in the sentence that says the names leave with the public list and the ranking stays, by number, as long as the results do.
 *
 * A marker of its own and not `{{results}}`, for the gate's sake (§823): every notice approved before it says that the whole ranking
 * closes with the public list, so it goes on closing until the notice in force names both in every language
 * (`describesResultsByNumber`).
 */
export const RESULTS_BY_NUMBER_MERGE_FIELD = "resultsByNumber";

/**
 * The privacy notice's marker for the answer «Vin!» on a turn-up event (§811, «Vin!» part 1; the owner, 2026-10-18:
 * «how do I mark myself as "Going"?»). The same two-in-one as the results above: filled, when the notice is shown, with
 * the answer's own name, quoted (`rsvp/notice-words.ts`) — «Vin!» / “I'm coming!” — in the paragraph that says what the
 * answer publishes (how many come, and the name only of those who ticked «Vreau să apar cu numele»), what is kept and for
 * how long, the two links by email and the remembered browser's cookie; and the switch: the event page offers the answer,
 * and the service takes one, only while the notice in force, in every language, names it (`describesRsvp`). A notice
 * approved before it does not, and the club's tick stays on in the editor, doing nothing; `/admin/tasks` carries the row
 * `rsvpNotice`.
 */
export const RSVP_MERGE_FIELD = "rsvp";

/**
 * The privacy notice's marker for the day-before question «Vii mâine?» (§818, `rsvp/ask.ts`): filled, when the notice is shown, with
 * the newsletter topic's own name, quoted (`rsvp/notice-words.ts`) — „Întrebarea «Vii?» înaintea alergărilor” — in two paragraphs of
 * section 5: the newsletter's (the automatic question the day before a ticked event, to the subscribers of that topic and of «Toate
 * noutățile») and «Vin!»'s (the subscriber's address is written into the answers when the question is sent, unconfirmed, and deleted
 * after 7 days or at «Nu vin»). It is also the switch: the question is queued and sent, and the topic offered, only while the notice in
 * force, in every language, names it AND «Vin!» (`describesRsvpAsk`). `{{newsletterTopics}}` leaves the topic out (it lists what the club
 * writes about, `AUTOMATIC_TOPICS` aside), so only this marker names it, and the club approves it. The consent to the question is the
 * subscriber's own, given under a notice that names it: `findFirstRsvpAskNoticeVersion`. `/admin/tasks` carries the row `rsvpAskNotice`.
 */
export const RSVP_ASK_MERGE_FIELD = "rsvpAsk";

/**
 * The privacy notice's marker for the day-before question's SECOND audience (§823; the owner, 2026-10-19: «I need to set how these emails
 * are sent»): the people who answered «Vin!» at an earlier date of the same series. Filled, when the notice is shown, with the refusal
 * button's own name, quoted (`rsvp/notice-words.ts`) — „Nu mă mai întreba la seria aceasta” / “Don't ask me again for this series” — in the
 * «Vin!» paragraph of section 5, which says that the club may ask them too, with the address of the answer, while the answer is kept
 * (thirty days after the event), that the question then carries that button, and what the press keeps.
 *
 * **A marker of its own, not a sentence under `{{rsvpAsk}}`, and the reason is the gate.** Every notice approved since §818 names
 * `{{rsvpAsk}}`, so words added under it would have been «in force» the day this ships, in texts the club approved before they existed:
 * the gate would be open on nobody's reading. A new marker is silent in every notice already approved, and a person's answer records the
 * notice it was given under (`event_rsvps.privacy_notice_version`), so the rule of §421 holds line by line: the answerers' question is
 * asked only while the notice in force names this marker AND the question AND «Vin!» in every language (`describesRsvpAskAnswerers`),
 * and only of an answer given under that version or a later one (`findFirstRsvpAskAnswerersNoticeVersion`). An answer given earlier
 * agreed to being counted, not to being asked again. The club's choice of the audience in «Emailuri» is the other half of the switch;
 * `/admin/tasks` carries the row `rsvpAskAnswerersNotice` while the club chose it and the notice is silent.
 */
export const RSVP_ASK_ANSWERERS_MERGE_FIELD = "rsvpAskAnswerers";

/**
 * The privacy notice's marker for the member mark on «Cine vine» (§831; the owner, 2026-10-19: «Și aici, la „Cine vine", trebuie să pot trece
 * dacă sunt membru BVR»). Filled, when the notice is shown, with the mark's own word, quoted (`rsvp/notice-words.ts`) — „BVR” / “BVR” — in the
 * «Vin!» paragraph of section 4, which says that a person who ticked that they are a member, or who answered from the members' zone, shows that
 * word beside the name they chose to show, that the members are counted without names, that a tick is the person's claim which the club does not
 * check, and how the tick is taken back.
 *
 * **A marker of its own, not a sentence under `{{rsvp}}`, for the reason `{{rsvpAskAnswerers}}` is one:** every notice approved since §811 names
 * `{{rsvp}}`, so a sentence added under it would be «in force» the day this ships, in texts the club approved before it existed. A new marker is
 * silent in every notice already approved, and an answer records the notice it was last given under (`event_rsvps.privacy_notice_version`, set
 * when the answer is made and again when the tick is changed, `setRsvpClubMember`), so the rule of §421 holds line by line: the tick is offered and
 * taken only while the notice in force names this marker AND «Vin!» in every language (`describesRsvpMember`), and the mark and the member count
 * show only for an answer given under that version or a later one (`findFirstRsvpMemberNoticeVersion`). `/admin/tasks` carries the row
 * `rsvpMemberNotice`.
 */
export const RSVP_MEMBER_MERGE_FIELD = "rsvpMember";

/**
 * The privacy notice's marker for the club's invitations by email (§647): the backoffice section's own
 * name, quoted (`registrations/invitation-words.ts`) — «Invitații» / “Invitations” — in the sentence
 * that says the club may enter an invited person's name and address to send one invitation. Like the
 * states (§396) it is also what `/admin/tasks` reads: the row `invitationsNotice` stays open until a
 * notice naming it is in force in every language. Unlike them it switches nothing off: the club may
 * invite meanwhile, as it may register another person on one's own address (§389).
 */
export const EVENT_INVITATIONS_MERGE_FIELD = "eventInvitations";

/**
 * The privacy notice's marker for «Spune-ne ceva» (§676): the forms' name, quoted, in the reader's
 * language (`feedback/notice-words.ts`), in the paragraph that says the forms are anonymous unless the
 * person chooses to give a name (`{{feedbackFormsNamed}}`, below), that the site keeps a message only until it leaves, where each message goes and how long it is kept. The
 * gate, like the newsletter's (§445): the contact page draws the door, and the feedback page exists,
 * only while the notice in force names it in every language (`describesFeedbackForms`).
 */
export const FEEDBACK_FORMS_MERGE_FIELD = "feedbackForms";

/**
 * The privacy notice's marker for the members' shop (§683): the zone's section name, quoted, in the
 * reader's language (`content/shop/notice-words.ts`) — „Magazinul clubului” / “The club's shop” — in
 * section 5's paragraph that says what an order keeps (the member, the order, the note), why (to fulfil
 * it, art. 6(1)(b)), for how long, and that payment is outside the site. The gate, §562's and §613's
 * pattern: the members' zone draws the shop, and the order action takes an order, only while the
 * notice in force names it in every language (`describesMembersShop`).
 */
export const MEMBERS_SHOP_MERGE_FIELD = "membersShop";

/**
 * The privacy notice's marker for the training plans (§1162): the members' zone's section, quoted, in the reader's language
 * (`training/notice-words.ts`), in section 5's paragraph that says what a member writes about a workout, that it may be about
 * their health and is read by the plan's coach alone, on their explicit consent (art. 9(2)(a)), and for how long. The gate,
 * §683's pattern: the zone shows the plans, and a member joins one, only while the notice in force names it in every
 * language (`describesTrainingPlans`).
 */
export const TRAINING_PLANS_MERGE_FIELD = "trainingPlans";

/**
 * The privacy notice's marker for the members' races (§1162): «Curse» of the members' zone, quoted, in section 5's paragraph on
 * what a member writes down and who sees it once they tick, and its line in section 7. The same gate as the plans': no tab and
 * no save before the notice in force names it in every language (`describesMemberRaces`).
 */
export const MEMBER_RACES_MERGE_FIELD = "memberRaces";

/**
 * The privacy notice's marker for the workouts a member puts in for themselves (§1171): «Săptămâna mea» of the members' zone, quoted,
 * in section 5's paragraph that says what they write, that nobody else reads it, that it may be about their health, on their explicit
 * consent (art. 9(2)(a)), and its line in section 7. The same gate: none is kept before the notice in force names it in every
 * language (`describesMemberWorkouts`).
 */
export const MEMBER_WORKOUTS_MERGE_FIELD = "memberWorkouts";

/**
 * The privacy notice's marker for a member's own Strava account (§1172): «Activitățile tale din Strava» of the members' zone, quoted, in
 * section 5's paragraph that says what is read of it, for whom, that nothing is kept but the link, and what Strava does by itself, and
 * its line in section 7. The same gate: no account is linked before the notice in force names it in every language
 * (`describesStravaLink`).
 */
export const STRAVA_LINK_MERGE_FIELD = "stravaLink";

/**
 * The privacy notice's marker for what is taken of that account (§1195): «Ce vrei să vezi» of its card, quoted, in the paragraph of
 * `{{stravaLink}}`, which then says that every sport comes from Strava and that its owner chooses among them. The same gate: runs alone are
 * shown before the notice in force names both in every language (`describesStravaSports`).
 */
export const STRAVA_SPORTS_MERGE_FIELD = "stravaSports";

/**
 * The privacy notice's marker for what goes the other way (§1199): «Scrie și pe Strava» of a workout done, quoted, in the paragraph of
 * `{{stravaLink}}`, which then says what is put under a run there, that it is shown first, and who sees it. The same gate: Strava is not asked for
 * that permission, and no such press is drawn, before the notice in force names both in every language (`describesStravaWriting`).
 */
export const STRAVA_WRITING_MERGE_FIELD = "stravaWriting";

/**
 * The privacy notice's marker for a coach's sight of what a member puts in for themselves (§1195): «Pus de alergător» of the coach's pages,
 * quoted, in the paragraph of `{{memberWorkouts}}`, which then says what the coach of a plan sees of them, by whose tick and until when. The
 * same gate: no tick and no coach's sight before the notice in force names both in every language (`describesOwnWorkoutsSeen`).
 */
export const OWN_WORKOUTS_SEEN_MERGE_FIELD = "ownWorkoutsSeen";

/**
 * The privacy notice's marker for a member's own watch (§1175): «Ceasul tău Garmin» of the members' zone, quoted, in section 5's paragraph
 * that says what comes from it and what goes to it, for whom, and what its maker does by itself, and its line in section 7. The same gate:
 * no watch is linked before the notice in force names it in every language (`describesGarminLink`).
 */
export const GARMIN_LINK_MERGE_FIELD = "garminLink";

/**
 * The privacy notice's marker for a member's own page (§1176): «Profilul tău de alergător» of the members' zone, quoted, in section 5's
 * paragraph that says what a race's result holds, what the page shows, to whom, and who may stop it, and its line in section 7. The same
 * gate: no result, no picture, no link to Strava and no page before the notice in force names it in every language
 * (`describesRunnerProfile`).
 */
export const RUNNER_PROFILE_MERGE_FIELD = "runnerProfile";

/**
 * The privacy notice's marker for the races a member still means to run, on that page (§1183): «Curse planificate» of the page (its name since §1193), quoted, in the
 * paragraph of `{{runnerProfile}}`, which then says that a ticked race is there before it is run too, and its goal only with a tick of its
 * own. The same gate: the page draws none of them before the notice in force names both in every language (`describesWantedRaces`).
 */
export const WANTED_RACES_MERGE_FIELD = "wantedRaces";

/**
 * The privacy notice's marker for the workouts a member puts in alone, on that page (§1196): what the tick says the page shows of one, in the
 * paragraph of `{{runnerProfile}}`, which then says by whose tick and what is never there. The same gate: no tick, and none drawn, before the
 * notice in force names both in every language (`describesProfileWorkouts`).
 */
export const PROFILE_WORKOUTS_MERGE_FIELD = "profileWorkouts";

/**
 * …and for their own picture (§1196), in the same paragraph: where it stands and that they take it off whenever they like. The same gate: none is
 * taken and none is drawn before the notice in force names both in every language (`describesMemberPicture`).
 */
export const MEMBER_PICTURE_MERGE_FIELD = "memberPicture";

/**
 * The privacy notice's marker for a membership request (§1165): the request page's title, quoted, in section 12 — what somebody
 * who asks to become a member writes, who reads it, that the member sees their own level, and until when. The gate: no request is
 * taken, and no member is shown their level, before the notice in force names it in every language (`describesMembershipRequests`).
 */
export const MEMBERSHIP_REQUESTS_MERGE_FIELD = "membershipRequests";

/**
 * The privacy notice's marker for the event volunteers (§754): the public form's name on an event's page,
 * quoted, in the reader's language (`volunteers/notice-words.ts`) — „Vreau să fiu voluntar” / “I want to
 * volunteer” — in section 5's paragraph that says what a sign-up keeps (the name, the address, the
 * telephone number, the role, the message, the organizers' note), why (to organize the help at the event,
 * art. 6(1)(a) for the public form and 6(1)(f) for a person the club enters), who sees it, how long it
 * stays (thirty days after the event) and the right to withdraw. The gate, §562's, §613's and §683's
 * pattern: the event page draws the form, and the action keeps a name, only while the notice in force
 * names it in every language (`describesVolunteers`); the club's own list works without it.
 */
export const VOLUNTEERS_MERGE_FIELD = "volunteers";

/**
 * The privacy notice's marker for the volunteer agreement (§758, amending §754): the agreement's own title,
 * quoted, in the reader's language (`volunteers/notice-words.ts`) — „Contract de voluntariat” / “Volunteer
 * agreement” — inside the volunteers' paragraph's sentence that says what an acceptance keeps (the version, the
 * moment, the way, the fingerprint, the age statement), why (art. 6(1)(b)), the PDF on the receipt and the
 * single-use link email to a person entered by hand. Its own marker, §562's, §613's and §754's pattern: a notice
 * approved from §754's template names `{{volunteers}}` but says none of this, so the public form, the link and the
 * paper record wait for a notice naming this one too (`describesVolunteerAgreement`); `/admin/tasks` carries the
 * row `volunteerAgreementNotice` meanwhile.
 */
export const VOLUNTEER_AGREEMENT_NOTICE_MERGE_FIELD = "volunteerAgreement";

/**
 * The privacy notice's marker for what a volunteer says about themselves (§765; the owner, 2026-10-14: «vârstă, sex,
 * oraș și o bifă dacă a mai fost voluntar sau nu»): the public form's boxes, quoted, in the reader's language
 * (`volunteers/notice-words.ts`) — „Vârsta”, „Sex”, „Orașul”, „Am mai fost voluntar în trecut la alte curse” — inside the
 * volunteers' paragraph's sentence that says what those answers are kept for (placing the volunteers in roles and
 * preparing the event; the club's group tick as the person's own claim and the T-shirt size, only while the club gives
 * T-shirts, said in the sentence's own words, never quoted: the tick would name the club in the approved text). Its own marker, §562's, §613's and §758's pattern: a notice
 * approved from an earlier template names `{{volunteers}}` and `{{volunteerAgreement}}` but says none of this, so the
 * public form asks those boxes — and keeps their answers — only while the notice in force names this marker too
 * (`describesVolunteerProfile`); until then it is the form of §758, with its tick «Am cel puțin 18 ani», and
 * `/admin/tasks` carries the row `volunteerProfileNotice`. The club's own list is gated by the same marker: the
 * template's sentence also covers the answers an organizer notes for a person they enter, so the card draws those
 * boxes, and `changeVolunteer` keeps their answers, only while the notice in force names it.
 */
export const VOLUNTEER_PROFILE_NOTICE_MERGE_FIELD = "volunteerProfile";

/**
 * The privacy notice's marker for volunteers under eighteen and their parent or guardian (§768; the owner, 2026-10-14:
 * «voluntarii trebuie să aibă cel puțin 14 ani, nu 18» and «fă cu acord ceva»): the form's own name for the
 * guardian's boxes, quoted, in the reader's language (`volunteers/notice-words.ts`) — „Numele părintelui sau
 * tutorelui” / “Parent's or guardian's name” — inside the volunteers' paragraph's sentence that says minors from
 * fourteen may volunteer with a parent's or guardian's agreement, that the guardian's name and address are kept for
 * that (art. 6(1)(b) and the parent's own acceptance of the agreement), who sees them and that they stay as long as the
 * volunteer's own row. Its own marker, §562's, §613's and §765's pattern: the public form takes a person under eighteen,
 * and the organizers enter one, only while the notice in force names it (`describesVolunteerMinors`) **and** the
 * volunteer agreement in force names `{{volunteerGuardian}}` (`namesVolunteerGuardian`), in every language;
 * until then a typed age under eighteen is refused with a sentence that says the club cannot take minors yet, and
 * `/admin/tasks` carries the row `volunteerMinorsTexts`.
 */
export const VOLUNTEER_MINORS_NOTICE_MERGE_FIELD = "volunteerMinors";

/**
 * The privacy notice's marker for the volunteers' public list (§821, amending §754 and §143/§396; the owner, 2026-10-19: «private vs
 * public lists of volunteers»): the tick's own words on the volunteers' form, quoted, in the reader's language
 * (`volunteers/notice-words.ts`) — „Vreau să apar pe lista publică a voluntarilor” / “I want to appear on the public list of
 * volunteers” — inside the volunteers' paragraph's sentence that says what the event's page then shows (the name and the role the
 * organizers gave, nothing else, only for a volunteer who ticked it and whom the organizers confirmed, with the rest as a count), why
 * (the person's consent, art. 6(1)(a), withdrawable by writing), and until when (thirty days after the event's start, with the rest of
 * the offer). Its own marker, §562's, §613's and §765's pattern, and the disclosure rule's gate: the event's page draws the card, the
 * form asks the tick, and the organizers record it for a person they enter, only while the notice in force names `{{volunteers}}` **and**
 * this marker in every language (`describesVolunteersList`); a volunteer who ticked under an older notice is never named
 * (`findFirstVolunteersListNoticeVersion`). `/admin/tasks` carries the row `volunteersListNotice` while an upcoming event's list is public
 * and the notice is silent.
 */
export const VOLUNTEERS_LIST_NOTICE_MERGE_FIELD = "volunteersList";

/**
 * The privacy notice's marker for «Spune-ne ceva»'s named mode (§678): the radio's own words,
 * quoted — „Cu nume și prenume” / “With my name” (`feedback/notice-words.ts`) — in the same
 * paragraph, which then says the forms are anonymous unless the person chooses to give a name, what
 * the named mode takes (a name, a way back) and that the sender chooses who hears it: the club's
 * mailbox or the person the club designated for safety. A notice approved from the template before it
 * says the forms ask for no name, so the gate is its own: the forms offer the named mode — and the
 * server reads a name — only while the notice in force names it in every language
 * (`describesFeedbackFormsNamed`); until then every form is anonymous only.
 */
export const FEEDBACK_FORMS_NAMED_MERGE_FIELD = "feedbackFormsNamed";

/**
 * The privacy notice's marker for «Prin ce trimitem» on Girl Zone (§772): the club's Gmail, said in the
 * clause that tells a person her message reaches the designated person «fără să treacă prin căsuța
 * clubului» *unless the club chooses its Gmail for her messages*. A notice approved before this release
 * promises the first without the exception, so the road is gated like the named mode: the club may
 * choose Gmail for Girl Zone — and a message for her leaves by it — only while the notice in force names
 * it in every language (`describesFeedbackSafetyGmail`); until then Girl Zone's messages leave by Mailgun.
 */
export const FEEDBACK_SAFETY_GMAIL_MERGE_FIELD = "feedbackSafetyGmail";

/**
 * The privacy notice's marker for the visitor's message queue (§778): «Scrie-ne» and «Spune-ne ceva» no longer keep
 * nothing — the message waits in the outbox, with its words, until it leaves (seconds; three days at the very most when
 * no service works) and may leave by the other email service when the first one is down. A notice approved before says
 * «platforma nu păstrează nicio copie» and names one road, so it does not describe this. The queue is not gated on it
 * (a message must never be lost to wait for a text), so the marker only tells the club: `/admin/tasks`' row
 * `relayQueueNotice` is open until a notice naming it takes effect in every language (`describesRelayQueue`).
 */
export const RELAY_QUEUE_MERGE_FIELD = "relayQueue";

/**
 * The event's own minimum age (§329) as a merge field (§440, amending §393): "16 ani" / "16
 * years", the unit included like `{{holdMinutes}}` so Romanian's "20 de ani" comes out right
 * (`yearsPhrase`). The group-run declarations state it in a sentence of its own — "Declar că am
 * cel puțin {{minimumAge}}." — filled from the event at signing and in the PDF.
 *
 * **An event with no minimum (zero) has no such sentence.** The field is then given "", and a
 * paragraph naming a field of `PARAGRAPH_MERGE_FIELDS` given "" is left out whole
 * (`dropsParagraph`): "Declar că am cel puțin ." is no sentence, and "cel puțin 0 ani" is a
 * statement about nothing. The registry had no conditional form, only `OMITTABLE_MERGE_FIELDS`,
 * which drops the field's words and keeps the sentence around them; this is the paragraph's
 * version of it. Given no value at all, the paragraph stays with its dotted blank, like every
 * field on a text previewed without an event.
 *
 * Since §515 every declaration states it — both race texts open with it, and the group runs' one
 * sentence of age is it — and no event gives "" any more: a race's is never under fourteen
 * (`effectiveMinimumAge`), a group run's never under eighteen (`groupRunMinimumAge`). The drop
 * stays for a caller that passes zero, so a sentence about no age is still never printed.
 */
export const MINIMUM_AGE_MERGE_FIELD = "minimumAge";

/**
 * `{{minimumAge}}`'s value: the event's minimum in words with its unit, or "" for none — the
 * answer that drops the sentence naming it (`dropsParagraph`), never "0 ani".
 */
export function minimumAgeMergeValue(minAge: number, locale: string): string {
  return minAge > 0 ? yearsPhrase(minAge, locale) : "";
}

/**
 * A group run's series (§523; the owner, 2026-09-27: "one self-declaration per series of group runs:
 * a returning runner signs once"), as the fields of the group-run declarations' **series sentence**:
 * `{{series}}` — the run's name —, `{{seriesRhythm}}` — «în fiecare marți, la 18:30» / «every
 * Tuesday at 18:30» — and `{{seriesPlace}}` — where it usually starts. Filled at signing from the
 * dates §113 groups, and kept on the row (`signed_facts`) for the PDF.
 *
 * **One text, two sentences.** A group-run declaration serves a weekly run and a one-off run alike,
 * so the template carries both: the series sentence, naming these fields, and the **one-off
 * sentence**, naming `{{event}}` and `{{eventDate}}` and no series field. The renderer picks one by
 * what it fills: a run that is one of a series gets the series values and loses the one-off
 * sentence (`dropsParagraph`: a paragraph naming `{{eventDate}}` and no series field, while
 * `{{series}}` has a value); a one-off run gets "" for the series fields, and the series sentence
 * goes as `{{minimumAge}}`'s does. A text that names no series field (every version approved before
 * §523, and the race's) is given no series value at all (`seriesMergeValues` in the group-run
 * module), so nothing of it is dropped. The approved text and its hash are untouched (§12.5).
 */
export const SERIES_MERGE_FIELDS = ["series", "seriesRhythm", "seriesPlace"] as const;

/**
 * A group run's declaration signed for a minor (§769, amending §393, §523 and §330; the owner, 2026-10-14:
 * «pt alergările de grup trebuie să facem declarația să suporte și un minor, o bifă nouă și să semneze
 * minorul + părintele»): three fields that tell the signing paths apart inside one approved text.
 *
 * - `{{minor}}` — the minor's own typed name, in the paragraph that says the minor signs for themselves
 *   and the parent or guardian signs beside them. "" on an adult's declaration, which drops that paragraph
 *   (`PARAGRAPH_MERGE_FIELDS`). **It is also the marker of the gate**: the signing page offers «Semnez pentru
 *   un minor» only while the group-run declaration in force names it, in every language
 *   (`namesGroupRunMinor`), as `{{participantIdDocument}}` gates the race's second signature (§330) — the
 *   club's approval of a text is the switch, and `/admin/tasks` carries the row `groupRunMinorText`.
 * - `{{signerAlone}}` — the adult's own typed name, in the sentence «Eu, …, semnez această declarație
 *   personal, doar pentru mine». "" on a minor's declaration, which drops that sentence.
 * - `{{minorMinimumAge}}` — the run's own minimum age when it is under eighteen ("14 ani"), in the minor's
 *   paragraph; "" when the run has none, which drops it (no minor may take part).
 *
 * The page shows the text before anybody has typed a name or ticked anything, with both left as dotted
 * blanks, so both paragraphs are read; the signed PDF keeps the one that applies. A text with neither (every
 * version approved before) is given neither value and reads as it always did.
 */
export const GROUP_RUN_MINOR_MERGE_FIELD = "minor";
export const GROUP_RUN_ALONE_MERGE_FIELD = "signerAlone";
/** `{{minorMinimumAge}}`: the run's own minimum under eighteen, with its unit; "" when the run has none, which drops the minor's paragraph. */
export const GROUP_RUN_MINOR_AGE_MERGE_FIELD = "minorMinimumAge";

/**
 * The volunteer agreement's own blanks (§758, amending §754): `{{volunteer}}` — the person's name as the row
 * holds it —, `{{volunteerRole}}` — the role's name in the text's language — and `{{volunteerTasks}}` — what
 * the club typed the role asks («descrierea rolului»), in that language. Filled when the person accepts, kept
 * on the volunteer's row (`agreement_facts`) beside the event's own fields (`{{event}}`, `{{eventDate}}`,
 * `{{eventLocation}}`), so the PDF prints what was accepted whatever the role is renamed to afterwards.
 *
 * A role with no description answers `{{volunteerTasks}}` with "", and the sentence naming it is left out
 * whole (`PARAGRAPH_MERGE_FIELDS`) — never «Atribuțiile rolului: .».
 *
 * **The roles a person offered for (§761, amending §758).** A volunteer ticks every role they would do and the
 * organizers give one later, so an agreement accepted on the form names no role given. The platform's template
 * says so in its own approved sentences, never in words the code adds: `{{volunteerRoleChoices}}` — the names of the
 * roles the person ticked, «Masă, Traseu» — in «Rolul îl stabilesc organizatorii dintre cele pentru care voluntarul
 * s-a oferit — {{volunteerRoleChoices}} — …», and `{{volunteerChoiceTasks}}` — what each asks, «Masă — dă numerele;
 * Traseu — arată drumul» — in «Ce presupune fiecare rol: …». The role's sentence and the choices' sentence each drop
 * when their field is "" (`PARAGRAPH_MERGE_FIELDS`): a role given keeps «Voluntarul are rolul {{volunteerRole}}.» and
 * loses the choices; none given keeps the choices and loses the role. A text in force that names no
 * `{{volunteerRoleChoices}}` (every version approved before) is filled with the chosen roles' names alone in
 * `{{volunteerRole}}` (`agreementRoleWords`), never a clause of the code's own; `/admin/tasks` carries the row
 * `volunteerRoleChoicesAgreement` until a text naming it is in force in every language.
 */
export const VOLUNTEER_ROLE_CHOICES_MERGE_FIELD = "volunteerRoleChoices";

/**
 * The volunteer agreement's marker for the parent or guardian of a volunteer under eighteen (§768, amending §758): the
 * guardian's name as the row holds it (`guardian_name`), in the minors' clause — «Pentru voluntarul minor, {{volunteerGuardian}},
 * părinte sau tutore, își dă acordul …». "" for a volunteer who is eighteen or older, which drops the paragraph that
 * names it (`PARAGRAPH_MERGE_FIELDS`): an adult's agreement never reads the clause. The text in force names it
 * or it does not (`namesVolunteerGuardian`): the volunteer agreement is asked of a guardian, and a person under eighteen
 * taken, only while a text naming it is in force in every language, together with a privacy notice naming
 * `{{volunteerMinors}}` — the guardian reads and accepts the text, so the text must speak to them.
 */
export const VOLUNTEER_GUARDIAN_MERGE_FIELD = "volunteerGuardian";

export const VOLUNTEER_MERGE_FIELDS = [
  "volunteer",
  "volunteerRole",
  "volunteerTasks",
  VOLUNTEER_ROLE_CHOICES_MERGE_FIELD,
  "volunteerChoiceTasks",
  VOLUNTEER_GUARDIAN_MERGE_FIELD,
] as const;

/**
 * «Regulamentul tombolei»'s own blank (§984): `{{raffleGroups}}` — who may take part, the groups the event ticks in «Cine poate
 * participa», in the text's language («alergătorii confirmați, cu număr de concurs, sportivii de top ai cursei și voluntarii confirmați, cu
 * număr de voluntar», `volunteers/raffle-words.ts#raffleGroupsPhrase`). Filled when the person accepts, beside the event's own
 * fields (`{{event}}`, `{{eventDate}}`, `{{eventLocation}}`), and kept with the acceptance (`event_raffle_entries.rules_facts`).
 */
export const RAFFLE_GROUPS_MERGE_FIELD = "raffleGroups";

/**
 * The privacy notice's marker for the raffle's sign-up (§984): filled, when the notice is shown, with the public form's own name,
 * quoted (`volunteers/raffle-words.ts#raffleClause`) — „Înscrie-te la tombolă” / “Sign up for the raffle” — in the paragraph that
 * says what a sign-up keeps (the number, the name typed, whether a volunteer, the rules' acceptance and its trace or the staff
 * member who recorded it, the notice's version), why, who sees it, for how long (thirty days after the event's start) and how to
 * withdraw. The gate, `{{rsvp}}`'s pattern (§811): no door of the raffle's sign-up opens until the notice in force names it in every
 * language (`describesRaffle`, `raffleSignUpGate`); «Din oficiu» keeps nothing more and needs none. `/admin/tasks` carries the row
 * `raffleNotice` while an event is in the sign-up mode and the notice is silent.
 */
export const RAFFLE_MERGE_FIELD = "raffle";

/**
 * The privacy notice's marker for the club's Google Ads measurement (§1111): filled, when the notice is shown, with the
 * footer's own words where a visitor changes their answer, quoted (`ad-measurement/notice-words.ts#adMeasurementClause`) —
 * „Cookie-uri și reclame” / “Cookies and ads” — in section 10's paragraph that says what Google receives once the visitor
 * presses «Accept», why, on which pages it never loads, and how to change the answer. The switch, `{{newsletterTopics}}`'
 * pattern (§445): the consent banner is drawn, and the Google Ads tag can load, only while the notice in force names it in
 * every language (`describesAdMeasurement`) and `GOOGLE_ADS_TAG_ID` is set. `/admin/tasks` carries `adMeasurementNotice`
 * while the tag is set and the notice is silent.
 */
export const AD_MEASUREMENT_MERGE_FIELD = "adMeasurement";

/**
 * The privacy notice's marker for the group run's declaration as a Google Ads conversion (§1117): filled, when the notice is
 * shown, with the button that opens the signing page, quoted (`ad-measurement/notice-words.ts#adGroupRunDeclarationClause`) —
 * „Semnează declarația” / “Sign the declaration” — in the same paragraph as `{{adMeasurement}}`, which then says that Google
 * also learns that a declaration was signed, and nothing in it. The switch: the signing page's «done» screen sends the one
 * «Înscriere trimisă» only while the notice in force names it AND `{{adMeasurement}}` in every language
 * (`describesAdGroupRunDeclaration`); a notice approved before the marker existed is silent, and sends nothing.
 */
export const AD_GROUP_RUN_DECLARATION_MERGE_FIELD = "adGroupRunDeclaration";

/**
 * The privacy notice's marker for «Vin și eu!» as a Google Ads conversion (§1159): filled with the button's own words, quoted
 * (`ad-measurement/notice-words.ts#adRsvpClause`), in the same sentence as `{{adGroupRunDeclaration}}`. The switch: an answer on an
 * event's page sends the one «Înscriere trimisă» only while the notice in force names all three in every language (`describesAdRsvp`).
 */
export const AD_RSVP_MERGE_FIELD = "adRsvp";

/**
 * The privacy notice's marker for the site's visits, counted (§1126): filled, when the notice is shown, with the backoffice page
 * where the club reads the figures, quoted (`site-visits/notice-words.ts#siteVisitsClause`) — „Vizitatori” / “Visitors” — in
 * section 10's paragraph that says what a page tells the site as it opens, what is never kept, where the figures are, for how
 * long and how not to be counted. The switch, `{{adMeasurement}}`'s pattern (§1111): no page is counted until the notice in
 * force names it in every language (`describesSiteVisits`). `/admin/tasks` carries `siteVisitsNotice` while the club's
 * Application Insights is set and the notice is silent.
 */
export const SITE_VISITS_MERGE_FIELD = "siteVisits";

/**
 * The privacy notice's marker for the visits' totals shown on the site itself (§1134): filled, when the notice is shown, with the public
 * page's title, quoted (`site-visits/notice-words.ts#siteStatisticsClause`) — „Statistici” / “Statistics” — in the same paragraph as
 * `{{siteVisits}}`, which then says that anyone may see some of the totals, and which. A marker of its own and not a sentence under that
 * one, for the gate's sake (§823): every notice approved since §1126 names `{{siteVisits}}` and says that the organizers and the
 * administrators see the figures, so the page would have opened on a text that says the opposite. It is on the site only while the
 * notice in force names both in every language (`describesSiteStatistics`), and only if the club publishes it.
 */
export const SITE_STATISTICS_MERGE_FIELD = "siteStatistics";

/**
 * The privacy notice's marker for the town a visit comes from, looked up in the reader's internet address (§1138): filled, when the notice
 * is shown, with the name of the card that shows the totals, quoted (`site-visits/notice-words.ts#visitPlacesClause`) — „Orașe și țări” /
 * “Towns and countries” — in a paragraph of its own under `{{siteVisits}}`'s, which goes on saying that the page's message leaves without
 * the address. A marker of its own for the gate's sake (§823): every notice approved before it says only that a visit goes on without the address.
 * None is looked up until the notice in force names both in every language (`describesVisitPlaces`).
 */
export const VISIT_PLACES_MERGE_FIELD = "visitPlaces";

/** The fields whose "" drops the paragraph that names them (see `MINIMUM_AGE_MERGE_FIELD`, `SERIES_MERGE_FIELDS`, `VOLUNTEER_MERGE_FIELDS`). */
export const PARAGRAPH_MERGE_FIELDS: ReadonlySet<string> = new Set([
  MINIMUM_AGE_MERGE_FIELD,
  ...SERIES_MERGE_FIELDS,
  GROUP_RUN_MINOR_MERGE_FIELD,
  GROUP_RUN_ALONE_MERGE_FIELD,
  GROUP_RUN_MINOR_AGE_MERGE_FIELD,
  "volunteerRole",
  "volunteerTasks",
  VOLUNTEER_ROLE_CHOICES_MERGE_FIELD,
  "volunteerChoiceTasks",
  VOLUNTEER_GUARDIAN_MERGE_FIELD,
]);

const SERIES_FIELD_SET: ReadonlySet<string> = new Set(SERIES_MERGE_FIELDS);

const filled = (value: string | null | undefined): boolean => typeof value === "string" && value.trim() !== "";

/**
 * The series sentence's second shape (§523): it names `{{series}}` and `{{seriesRhythm}}` but no
 * `{{seriesPlace}}` — the sentence without «cu plecare de obicei din …», for a run whose place is not
 * written. The platform's text carries both shapes; a place keeps the first and drops this one, no
 * place ("" for `{{seriesPlace}}`, only when the text has this shape — `seriesMergeValues`) drops the
 * first and keeps this one, so the text never loses both.
 */
export function isPlacelessSeriesSentence(paragraph: string): boolean {
  const names = new Set(Array.from(paragraph.matchAll(FIELD_PATTERN), (match) => match[1]));
  return names.has("series") && names.has("seriesRhythm") && !names.has("seriesPlace");
}

/**
 * Whether a paragraph is left out of a merged text: it names a paragraph field answered with "" —
 * or it is the one-off sentence of a run that is one of a series (`SERIES_MERGE_FIELDS`): it names
 * `{{eventDate}}` and no series field, while `{{series}}` has a value — or it is the series sentence
 * without the place clause (`isPlacelessSeriesSentence`) while `{{seriesPlace}}` has a value, the
 * shape with the place being the one kept then.
 */
export function dropsParagraph(paragraph: string, values: MergeValues): boolean {
  let namesSeries = false;
  let namesEventDate = false;
  for (const match of paragraph.matchAll(FIELD_PATTERN)) {
    const name = match[1];
    if (PARAGRAPH_MERGE_FIELDS.has(name) && isMergeField(name) && values[name] === "") return true;
    if (SERIES_FIELD_SET.has(name)) namesSeries = true;
    if (name === "eventDate") namesEventDate = true;
  }
  if (namesSeries && filled(values.seriesPlace) && isPlacelessSeriesSentence(paragraph)) return true;
  return namesEventDate && !namesSeries && filled(values.series);
}

/**
 * The privacy notice's marker for the newsletter (§445), the same two-in-one as the list's states
 * above: filled, when the notice is shown, with the topics a subscriber may choose — the pop-up's
 * own words, from the same catalogue (`newsletter/topic-words.ts`) — and the switch. The contact
 * page offers the newsletter only while the notice in force, in every language, names it
 * (`describesNewsletter`): an address is personal data taken under consent, and nothing is
 * collected before the notice the club approved describes what happens to it (§146's rule).
 */
export const NEWSLETTER_MERGE_FIELD = "newsletterTopics";

/**
 * The privacy notice's marker for «Echipa» (§459): the team page shows staff and volunteers' names
 * and photographs, which is personal data, so the notice says so. Filled with the page's name in
 * the reader's language, quoted, from the catalogue the page reads (`content/team/notice-words.ts`);
 * and `/admin/tasks` and `/admin/pages/team` ask whether the notice in force names it
 * (`describesTeamPage`), so the club is told to approve a notice that describes the page.
 */
export const TEAM_PAGE_MERGE_FIELD = "teamPage";

/**
 * The privacy notice's marker for who holds the club members' sign-in accounts (§1160): filled with that provider's name in
 * the reader's language — Microsoft Entra External ID where this site signs its members in there, Zitadel otherwise
 * (`staff-identity/members-sign-in.ts`), so the approved sentence is true on every environment. A member signs in at Entra only
 * while the notice in force names it in every language (`describesMembersSignIn`).
 */
export const MEMBERS_SIGN_IN_MERGE_FIELD = "membersSignIn";

/**
 * The privacy notice's marker for the offers and benefits (§562): the register form's optional
 * «Vreau să primesc oferte și beneficii de la <club> și partenerii săi.». The same two-in-one
 * as the list's socials above: filled, when the notice is shown, with the box's own words, quoted
 * (`registrations/promo-consent-words.ts`), and the switch — the form offers the box, the service
 * keeps a tick, and a person's own page offers to switch it on, only while the notice in force names
 * it (`describesPromotionalMaterials`). A tick from the form is kept only when the notice that
 * registration records names it, so a `true` is always consent to a text that described it
 * (AGENTS.md §10.8: never collect under a notice that does not describe it).
 */
export const PROMOTIONAL_MATERIALS_MERGE_FIELD = "promotionalMaterials";

/**
 * The privacy notice's marker for the sponsor list (§570, amending §562): a notice that names it
 * says the club may give its partners — the club's sponsors and the partners of its events, named
 * as a category — the first name, the last name and the email address of whoever ticked «oferte și
 * beneficii», so they send their own offers. Filled with those three data, in words, from the
 * catalogue the sponsor list's columns come from (`registrations/promo-consent-words.ts`), and the
 * switch: «Descarcă lista pentru sponsori» is offered only while the notice in force names it in
 * every language (`describesPromotionalMaterialsShared`), and the list holds only the registrations
 * whose consent was given under a version that names it — a yes given under a text that promised
 * «partenerii nu primesc adresa ta» never reaches a partner (AGENTS.md §10.8).
 * `{{promotionalMaterials}}` stays the box itself, exactly as §562 reads it.
 */
export const PROMOTIONAL_MATERIALS_SHARED_MERGE_FIELD = "promotionalMaterialsShared";

/**
 * The privacy notice's marker for Gmail carrying the platform's mail while Mailgun is stopped
 * (§622, amending §443): a notice that names it says that when the club's email provider refuses or
 * delays sending, a message may leave through the club's Gmail mailbox (Google Ireland Ltd.) with
 * the same content and data, for the same purpose. Filled with the switch's own words, quoted
 * (`notifications/fallback-notice-words.ts`), the same two-in-one as `{{promotionalMaterials}}`:
 * «Gmail preia când Mailgun se oprește» carries a participant's message through Google only while the
 * notice in force names it in every language (`describesGmailFallback`); before that the switch is
 * greyed and Mailgun's stop holds the mail as BR-V2.53 did.
 */
export const GMAIL_FALLBACK_MERGE_FIELD = "gmailFallback";

/**
 * The club's limit per address (§389, §576; the owner, 2026-09-30: up to four people on one email
 * address, and the limit said): how many people one email address may register for one event —
 * "4 persoane" / "4 people", with the unit, in the words every page and email says it with
 * (`peoplePhrase`). The terms' sentence about registering somebody else names it, filled from the
 * club's setting («Setări» → «Termene») when the text is shown, so an approved text never freezes a
 * number the club may change.
 */
export const ADDRESS_CAP_MERGE_FIELD = "registrationsPerAddress";

/** The limit's value in one language: "4 persoane", "o persoană" / "4 people", "one person". */
export function addressCapMergeValues(locale: string, registrationsPerAddress: number): { registrationsPerAddress: string } {
  return { registrationsPerAddress: peoplePhrase(locale, registrationsPerAddress) };
}

/**
 * The blanks in a declaration (`DECISIONS.md` §95).
 *
 * The club's own paper declaration reads "Subsemnatul/a …………, posesor al CI seria …… nr.
 * ……, declar că particip pe proprie răspundere la concursul …………, care va avea loc în data de
 * …………, în locația …………". A version approved in `/admin/legal` is one fixed text — its hash is
 * what a signature binds to — so the blanks are named fields inside that text, filled in when
 * the declaration is shown to one person for one event and again when it is printed: the
 * template is signed, the fill-ins are recorded beside it, and neither can drift from the other.
 *
 * A short, closed list. Anything else the club wants in the text — the organiser's legal name,
 * the rules — is the text's own words. A field with no value renders as the dotted blank the
 * paper form has, which is what a blank declaration printed for the desk should show.
 *
 * The identity documents, since a minor's declaration is signed by the minor and the parent
 * together (§330), are three fields that pair with the three names:
 * - `idDocument` — the **declarant's** (`{{declarant}}`): the adult's own, the parent's for a
 *   minor. Unchanged, so every text the club already approved reads as it did.
 * - `participantIdDocument` — the participant's own (`{{participant}}`): the adult's, which is
 *   the same document as `idDocument`, or the minor's.
 * - `guardianIdDocument` — the parent's or guardian's (`{{guardian}}`), and like `{{guardian}}`
 *   an em dash for an adult.
 */
export const MERGE_FIELDS = [
  "participant",
  "declarant",
  "guardian",
  "idDocument",
  "participantIdDocument",
  "guardianIdDocument",
  "event",
  "eventDate",
  "eventLocation",
  "signedAt",
  MINIMUM_AGE_MERGE_FIELD,
  ...SERIES_MERGE_FIELDS,
  GROUP_RUN_MINOR_MERGE_FIELD,
  GROUP_RUN_ALONE_MERGE_FIELD,
  GROUP_RUN_MINOR_AGE_MERGE_FIELD,
  ...VOLUNTEER_MERGE_FIELDS,
  RAFFLE_GROUPS_MERGE_FIELD,
  ...DEADLINE_MERGE_FIELDS,
  LIST_STATES_MERGE_FIELD,
  LIST_SOCIALS_MERGE_FIELD,
  LIST_NUMBERS_MERGE_FIELD,
  RESULTS_MERGE_FIELD,
  RESULTS_NAME_ASK_MERGE_FIELD,
  RESULTS_BY_NUMBER_MERGE_FIELD,
  RSVP_MERGE_FIELD,
  RSVP_ASK_MERGE_FIELD,
  RSVP_ASK_ANSWERERS_MERGE_FIELD,
  RSVP_MEMBER_MERGE_FIELD,
  NEWSLETTER_MERGE_FIELD,
  TEAM_PAGE_MERGE_FIELD,
  MEMBERS_SIGN_IN_MERGE_FIELD,
  PROMOTIONAL_MATERIALS_MERGE_FIELD,
  PROMOTIONAL_MATERIALS_SHARED_MERGE_FIELD,
  GMAIL_FALLBACK_MERGE_FIELD,
  ADDRESS_CAP_MERGE_FIELD,
  EVENT_INVITATIONS_MERGE_FIELD,
  FEEDBACK_FORMS_MERGE_FIELD,
  FEEDBACK_FORMS_NAMED_MERGE_FIELD,
  FEEDBACK_SAFETY_GMAIL_MERGE_FIELD,
  RELAY_QUEUE_MERGE_FIELD,
  MEMBERS_SHOP_MERGE_FIELD,
  TRAINING_PLANS_MERGE_FIELD,
  MEMBER_RACES_MERGE_FIELD,
  MEMBER_WORKOUTS_MERGE_FIELD,
  OWN_WORKOUTS_SEEN_MERGE_FIELD,
  STRAVA_LINK_MERGE_FIELD,
  STRAVA_SPORTS_MERGE_FIELD,
  STRAVA_WRITING_MERGE_FIELD,
  GARMIN_LINK_MERGE_FIELD,
  RUNNER_PROFILE_MERGE_FIELD,
  WANTED_RACES_MERGE_FIELD,
  PROFILE_WORKOUTS_MERGE_FIELD,
  MEMBER_PICTURE_MERGE_FIELD,
  MEMBERSHIP_REQUESTS_MERGE_FIELD,
  VOLUNTEERS_MERGE_FIELD,
  VOLUNTEER_AGREEMENT_NOTICE_MERGE_FIELD,
  VOLUNTEER_PROFILE_NOTICE_MERGE_FIELD,
  VOLUNTEER_MINORS_NOTICE_MERGE_FIELD,
  VOLUNTEERS_LIST_NOTICE_MERGE_FIELD,
  RAFFLE_MERGE_FIELD,
  AD_MEASUREMENT_MERGE_FIELD,
  AD_GROUP_RUN_DECLARATION_MERGE_FIELD,
  AD_RSVP_MERGE_FIELD,
  SITE_VISITS_MERGE_FIELD,
  SITE_STATISTICS_MERGE_FIELD,
  VISIT_PLACES_MERGE_FIELD,
] as const;

/**
 * The fields that name an identity document. A text naming any of them asks for the documents at
 * signing — one for an adult; for a minor the parent's, and the minor's as well when the text asks
 * the minor to sign (`asksForMinorSignature`, §95, §330); a text naming none asks for none.
 */
export const ID_DOCUMENT_FIELDS = ["idDocument", "participantIdDocument", "guardianIdDocument"] as const;

export type MergeField = (typeof MERGE_FIELDS)[number];

export type MergeValues = Partial<Record<MergeField, string | null | undefined>>;

/** The dotted blank of a paper form, for a field with no value yet. */
export const BLANK = "…………………";

const FIELD_PATTERN = /\{\{\s*([a-zA-Z]+)\s*\}\}/g;

/** Substitute every `{{field}}` in one string; an unknown name is left as written. */
export function mergeText(text: string, values: MergeValues): string {
  return mergeTextSegments(text, values)
    .map((segment) => segment.text)
    .join("");
}

/**
 * One piece of merged text, and whether it came out of a `{{field}}` (`DECISIONS.md` §225).
 *
 * The owner: "în declarație trebuie să fac bold la datele care sunt din binding (datele
 * participantului, datele concursului)". He is right, and the reason is not decoration. A
 * declaration is one fixed approved text with a handful of blanks filled in for one person and
 * one race; what the signer has to check before signing is exactly the filled-in part — their
 * own name, their identity document, the race and its date. Everything around it is the same
 * for everybody and was approved once. Setting the fill-ins apart is the difference between
 * reading a contract and checking a form.
 *
 * `mergeText` above is this function joined back together, so the two cannot disagree about
 * what a merge produces.
 *
 * **The dotted blank counts as filled**, because it occupies a `{{field}}` too: on the blank
 * paper form the desk prints, the places somebody must write by hand are then the emphasised
 * ones, which is what a paper form does with a rule under a gap.
 *
 * None of this touches `content_sha256`. The hash is computed over the **unmerged** template
 * (§12.5, §46), which is what a signature binds to; this is a rendering of that template and
 * changes nothing that was approved or signed.
 */
export type MergedSegment = { text: string; filled: boolean };

export function mergeTextSegments(text: string, values: MergeValues): MergedSegment[] {
  const segments: MergedSegment[] = [];
  let index = 0;

  for (const match of text.matchAll(FIELD_PATTERN)) {
    const name = match[1];
    const at = match.index ?? 0;
    // An unknown name is left as written, and left plain: it is not a blank anybody filled.
    if (!isMergeField(name)) continue;
    if (at > index) segments.push({ text: text.slice(index, at), filled: false });
    const value = values[name];
    index = at + match[0].length;
    // An omittable field answered with nothing leaves nothing (`OMITTABLE_MERGE_FIELDS`).
    if (value === "" && OMITTABLE_MERGE_FIELDS.has(name)) continue;
    segments.push({ text: value && value.trim() ? value.trim() : BLANK, filled: true });
  }

  if (index < text.length) segments.push({ text: text.slice(index), filled: false });
  return segments;
}

/** Takes the stored `body_json` as is — an unreadable body merges to no sections, as the renderer shows none. */
export function mergeLegalBody(body: unknown, values: MergeValues): LegalDocumentBody {
  const sections = isLegalDocumentBody(body) ? body.sections : [];
  return {
    sections: sections.map((section) => ({
      ...(section.heading !== undefined ? { heading: mergeText(section.heading, values) } : {}),
      paragraphs: section.paragraphs.filter((paragraph) => !dropsParagraph(paragraph, values)).map((paragraph) => mergeText(paragraph, values)),
    })),
  };
}

/** Which fields a body asks for — the form asks for an identity document only when the text does. */
export function mergeFieldsIn(body: unknown): Set<MergeField> {
  const found = new Set<MergeField>();
  for (const section of isLegalDocumentBody(body) ? body.sections : []) {
    for (const text of [section.heading ?? "", ...section.paragraphs]) {
      for (const match of text.matchAll(FIELD_PATTERN)) {
        if (isMergeField(match[1])) found.add(match[1]);
      }
    }
  }
  return found;
}

/** Whether a body asks for an identity document at all (`ID_DOCUMENT_FIELDS`). */
export function asksForIdDocument(body: unknown): boolean {
  const fields = mergeFieldsIn(body);
  return ID_DOCUMENT_FIELDS.some((field) => fields.has(field));
}

/**
 * Whether a body asks a minor to sign beside the parent or guardian, with the minor's own
 * identity document (§330): it does when it names `{{participantIdDocument}}`, the minor's own
 * document on a minor's declaration.
 *
 * The production gate for the two-signer declaration. A text the club approved before it — the
 * parent declares, with the parent's document (`{{declarant}}`, `{{idDocument}}`, §108) — does
 * not name the field, and neither does the privacy notice approved beside it describe a minor's
 * own identity number; collecting one under that notice would be data nobody was told about
 * (GDPR art. 13). So the minor is asked only once the club approves a declaration that names the
 * field — the platform's template does, and so does the notice written beside it — and a minor's
 * declaration under an older text is signed exactly as it was: once, by the parent, with one
 * document.
 *
 * `{{guardianIdDocument}}` alone does not switch it on: it is the parent's document, which the
 * parent types as the declarant anyway. Pure, like everything in this file: the page asks it of
 * the text it shows, and the service of the text it binds the signature to.
 */
export function asksForMinorSignature(body: unknown): boolean {
  return mergeFieldsIn(body).has("participantIdDocument");
}

/**
 * Whether a group-run declaration is written for a minor (§769): it names `{{minor}}`, the minor's own
 * signature paragraph. The gate of the signing page's «Semnez pentru un minor» tick — every language of the
 * text in force, asked by `groupRunMinorPathOffered` — and of the service's refusal of a post that ticks it
 * against another text; the shape of `asksForMinorSignature` (§330) for the race. Pure.
 */
export function namesGroupRunMinor(body: unknown): boolean {
  return mergeFieldsIn(body).has(GROUP_RUN_MINOR_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the public list's states (§396): it does when it names
 * `{{participantListStates}}`, anywhere the merge would fill it. The gate for showing them, and
 * the pending and waiting groups, on every public list at once — one mechanism, the same shape
 * as `asksForMinorSignature` (§330): the club's approval of a text is the switch, with no setting
 * and no deploy. Pure; the caller asks it of the notice in force.
 */
export function describesListStates(body: unknown): boolean {
  return mergeFieldsIn(body).has(LIST_STATES_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the socials beside a name on the public list (§500): it names
 * `{{participantListSocials}}`. The gate for the form's tick, for keeping it, and for printing the
 * socials — the club's approval of such a text is the switch, as for the states (§396). Pure.
 */
export function describesListSocials(body: unknown): boolean {
  return mergeFieldsIn(body).has(LIST_SOCIALS_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the race number beside a confirmed name on the public list
 * (§613): it names `{{participantListNumbers}}`. The gate for the list's «BIB» column — the club's
 * approval of such a text is the switch, as for the states (§396) and the socials (§500). Pure.
 */
export function describesListNumbers(body: unknown): boolean {
  return mergeFieldsIn(body).has(LIST_NUMBERS_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes a race's published results (§808): it names `{{results}}`. The gate for making
 * a race's results public and for showing them — the club's approval of such a text is the switch, as for the
 * states (§396), the socials (§500) and the numbers (§613) — and what `/admin/tasks`' row `resultsNotice` reads. Pure;
 * the caller asks it of the notice in force, in every language.
 */
export function describesResults(body: unknown): boolean {
  return mergeFieldsIn(body).has(RESULTS_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes «Vreau să apar cu numele în clasament» (§879): it names `{{resultsNameAsk}}`. One half of the
 * gate for the tick on an older notice's runner's page — the other is `describesResults`, which the caller also asks, because the
 * tick names the runner in those results. Pure; the caller asks it of the notice in force, in every language.
 */
export function describesResultsNameAsk(body: unknown): boolean {
  return mergeFieldsIn(body).has(RESULTS_NAME_ASK_MERGE_FIELD);
}

/**
 * Whether a privacy notice says that a race's ranking stays on its page by race number once the names have left it (§1153): it names
 * `{{resultsByNumber}}` and the results themselves. Pure; the caller asks it of the notice in force, in every language.
 */
export function describesResultsByNumber(body: unknown): boolean {
  const fields = mergeFieldsIn(body);
  return fields.has(RESULTS_MERGE_FIELD) && fields.has(RESULTS_BY_NUMBER_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the answer «Vin!» (§811): it names `{{rsvp}}`. The gate for offering the answer and
 * for showing the count and the names (`rsvp/domain/offered.ts`) — the club's approval of such a text is the switch, as
 * for the results (§808) — and what `/admin/tasks`' row `rsvpNotice` reads. Pure; the caller asks it of the notice in
 * force, in every language.
 */
export function describesRsvp(body: unknown): boolean {
  return mergeFieldsIn(body).has(RSVP_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the day-before question «Vii mâine?» (§818): it names `{{rsvpAsk}}`. One half of the gate for
 * the question — the other is `describesRsvp`, which the caller also asks, because the question writes a «Vin!» row — and what
 * `/admin/tasks`' row `rsvpAskNotice` reads. Pure; the caller asks it of the notice in force, in every language.
 */
export function describesRsvpAsk(body: unknown): boolean {
  return mergeFieldsIn(body).has(RSVP_ASK_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the question's second audience, the earlier answerers of a series (§823): it names
 * `{{rsvpAskAnswerers}}`. The gate the club's choice of that audience waits on — together with `describesRsvpAsk` and `describesRsvp`,
 * which the caller also asks, because the question writes a «Vin!» row — and what `/admin/tasks`' row `rsvpAskAnswerersNotice` reads.
 * Pure; the caller asks it of the notice in force, in every language.
 */
export function describesRsvpAskAnswerers(body: unknown): boolean {
  return mergeFieldsIn(body).has(RSVP_ASK_ANSWERERS_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the member mark on «Cine vine» (§831): it names `{{rsvpMember}}`. The gate for offering the tick «Sunt
 * membru» on a «Vin!» answer and for showing the mark and the member count — together with `describesRsvp`, which the caller also asks, because the
 * mark is a part of that answer — and what `/admin/tasks`' row `rsvpMemberNotice` reads. Pure; the caller asks it of the notice in force, in every
 * language.
 */
export function describesRsvpMember(body: unknown): boolean {
  return mergeFieldsIn(body).has(RSVP_MEMBER_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the club's invitations by email (§647): it names
 * `{{eventInvitations}}`. What `/admin/tasks`' row `invitationsNotice` reads. Pure.
 */
export function describesEventInvitations(body: unknown): boolean {
  return mergeFieldsIn(body).has(EVENT_INVITATIONS_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the newsletter (§445): it names `{{newsletterTopics}}`. The
 * gate for the contact page's pop-up and for every subscription the service takes — the club's
 * approval of such a text is the switch, as for the list's states (§396).
 */
export function describesNewsletter(body: unknown): boolean {
  return mergeFieldsIn(body).has(NEWSLETTER_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes «Spune-ne ceva» (§676): it names `{{feedbackForms}}`. The gate
 * for the contact page's door and the feedback page, and what `/admin/tasks`' row `feedbackNotice`
 * reads. Pure; the caller asks it of the notice in force, in every language.
 */
export function describesFeedbackForms(body: unknown): boolean {
  return mergeFieldsIn(body).has(FEEDBACK_FORMS_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the members' shop (§683): it names `{{membersShop}}`. The gate
 * for the zone's «Magazinul clubului» and for every order, and what `/admin/tasks`' row `shopNotice`
 * reads. Pure.
 */
export function describesMembersShop(body: unknown): boolean {
  return mergeFieldsIn(body).has(MEMBERS_SHOP_MERGE_FIELD);
}

/** Whether a privacy notice describes the training plans (§1162): it names `{{trainingPlans}}`. Pure. */
export function describesTrainingPlans(body: unknown): boolean {
  return mergeFieldsIn(body).has(TRAINING_PLANS_MERGE_FIELD);
}

/** Whether a privacy notice describes the members' races (§1162): it names `{{memberRaces}}`. Pure. */
export function describesMemberRaces(body: unknown): boolean {
  return mergeFieldsIn(body).has(MEMBER_RACES_MERGE_FIELD);
}

/** Whether a privacy notice describes the workouts a member puts in for themselves (§1171): it names `{{memberWorkouts}}`. Pure. */
export function describesMemberWorkouts(body: unknown): boolean {
  return mergeFieldsIn(body).has(MEMBER_WORKOUTS_MERGE_FIELD);
}

/** Whether a privacy notice says that a coach may see them, once ticked (§1195): it names `{{ownWorkoutsSeen}}` beside `{{memberWorkouts}}`. Pure. */
export function describesOwnWorkoutsSeen(body: unknown): boolean {
  return describesMemberWorkouts(body) && mergeFieldsIn(body).has(OWN_WORKOUTS_SEEN_MERGE_FIELD);
}

/** Whether a privacy notice describes a member's own Strava account (§1172): it names `{{stravaLink}}`. Pure. */
export function describesStravaLink(body: unknown): boolean {
  return mergeFieldsIn(body).has(STRAVA_LINK_MERGE_FIELD);
}

/** Whether a privacy notice describes every sport of that account, and not its runs alone (§1195): it names `{{stravaSports}}` beside `{{stravaLink}}`. Pure. */
export function describesStravaSports(body: unknown): boolean {
  return describesStravaLink(body) && mergeFieldsIn(body).has(STRAVA_SPORTS_MERGE_FIELD);
}

/** Whether a privacy notice describes what a member puts under a run of theirs there (§1199): it names `{{stravaWriting}}` beside `{{stravaLink}}`. Pure. */
export function describesStravaWriting(body: unknown): boolean {
  return describesStravaLink(body) && mergeFieldsIn(body).has(STRAVA_WRITING_MERGE_FIELD);
}

/** Whether a privacy notice describes a member's own watch (§1175): it names `{{garminLink}}`. Pure. */
export function describesGarminLink(body: unknown): boolean {
  return mergeFieldsIn(body).has(GARMIN_LINK_MERGE_FIELD);
}

/** Whether a privacy notice describes a member's own page and their results (§1176): it names `{{runnerProfile}}`. Pure. */
export function describesRunnerProfile(body: unknown): boolean {
  return mergeFieldsIn(body).has(RUNNER_PROFILE_MERGE_FIELD);
}

/** Whether a privacy notice describes the races still ahead on that page (§1183): it names `{{wantedRaces}}` beside `{{runnerProfile}}`. Pure. */
export function describesWantedRaces(body: unknown): boolean {
  return describesRunnerProfile(body) && mergeFieldsIn(body).has(WANTED_RACES_MERGE_FIELD);
}

/** Whether a privacy notice describes their own workouts on that page (§1196): it names `{{profileWorkouts}}` beside `{{runnerProfile}}`. Pure. */
export function describesProfileWorkouts(body: unknown): boolean {
  return describesRunnerProfile(body) && mergeFieldsIn(body).has(PROFILE_WORKOUTS_MERGE_FIELD);
}

/** Whether a privacy notice describes a member's own picture (§1196): it names `{{memberPicture}}` beside `{{runnerProfile}}`. Pure. */
export function describesMemberPicture(body: unknown): boolean {
  return describesRunnerProfile(body) && mergeFieldsIn(body).has(MEMBER_PICTURE_MERGE_FIELD);
}

/** Whether a privacy notice describes a membership request (§1165): it names `{{membershipRequests}}`. Pure. */
export function describesMembershipRequests(body: unknown): boolean {
  return mergeFieldsIn(body).has(MEMBERSHIP_REQUESTS_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the event volunteers (§754): it names `{{volunteers}}`. The gate for
 * the event page's «Vreau să fiu voluntar» and for every public sign-up, and what `/admin/tasks`' row
 * `volunteersNotice` reads. Pure; the caller asks it of the notice in force, in every language.
 */
export function describesVolunteers(body: unknown): boolean {
  return mergeFieldsIn(body).has(VOLUNTEERS_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the volunteer agreement's acceptance (§758): it names
 * `{{volunteerAgreement}}`. With `describesVolunteers`, the gate for the public form, «Trimite linkul
 * contractului» and «Semnat pe hârtie», and what `/admin/tasks`' row `volunteerAgreementNotice` reads. Pure.
 */
export function describesVolunteerAgreement(body: unknown): boolean {
  return mergeFieldsIn(body).has(VOLUNTEER_AGREEMENT_NOTICE_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes what a volunteer says about themselves (§765): it names
 * `{{volunteerProfile}}`. The gate for the public form's age, sex, city, experience, group and T-shirt boxes — and for
 * keeping what is typed in them — and what `/admin/tasks`' row `volunteerProfileNotice` reads. Pure; the caller asks it
 * of the notice in force, in every language.
 */
export function describesVolunteerProfile(body: unknown): boolean {
  return mergeFieldsIn(body).has(VOLUNTEER_PROFILE_NOTICE_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes volunteers under eighteen and their guardian (§768): it names
 * `{{volunteerMinors}}`. With `namesVolunteerGuardian` (the agreement), the gate for taking a person under eighteen —
 * on the public form and by the organizers' hand — and what `/admin/tasks`' row `volunteerMinorsTexts` reads. Pure; the
 * caller asks it of the notice in force, in every language.
 */
export function describesVolunteerMinors(body: unknown): boolean {
  return mergeFieldsIn(body).has(VOLUNTEER_MINORS_NOTICE_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the volunteers' public list (§821): it names `{{volunteersList}}`. With `describesVolunteers` (the
 * callers ask both: the list is a part of the volunteers' paragraph), the gate for the event page's card «Voluntarii», for the form's
 * tick «Vreau să apar pe lista publică a voluntarilor» and for the organizers' record of it, and what `/admin/tasks`' row
 * `volunteersListNotice` reads. Pure; the caller asks it of the notice in force, in every language.
 */
export function describesVolunteersList(body: unknown): boolean {
  return mergeFieldsIn(body).has(VOLUNTEERS_LIST_NOTICE_MERGE_FIELD);
}

/**
 * Whether a volunteer agreement carries the minors' clause (§768): it names `{{volunteerGuardian}}`. Asked of the
 * agreement in force, in every language; with `describesVolunteerMinors`, the gate for taking a person under eighteen. Pure.
 */
export function namesVolunteerGuardian(body: unknown): boolean {
  return mergeFieldsIn(body).has(VOLUNTEER_GUARDIAN_MERGE_FIELD);
}

/**
 * Whether a volunteer agreement names the roles a person offered for (§761): it names `{{volunteerRoleChoices}}`.
 * Asked of the one version a person reads (`agreementRoleWords`: its own sentences, else the names alone in
 * `{{volunteerRole}}`), and in every language for `/admin/tasks`' row `volunteerRoleChoicesAgreement`. Pure.
 */
export function namesVolunteerRoleChoices(body: unknown): boolean {
  return mergeFieldsIn(body).has(VOLUNTEER_ROLE_CHOICES_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes «Spune-ne ceva»'s named mode (§678): it names
 * `{{feedbackFormsNamed}}`. The gate for the identity choice, the named boxes and «Cine să afle?», and
 * what `/admin/tasks`' row `feedbackNamedNotice` reads. Pure; asked of the notice in force, in every language.
 */
export function describesFeedbackFormsNamed(body: unknown): boolean {
  return mergeFieldsIn(body).has(FEEDBACK_FORMS_NAMED_MERGE_FIELD);
}

/**
 * Whether a privacy notice says Girl Zone's messages may leave by the club's Gmail (§772): it names
 * `{{feedbackSafetyGmail}}`. The gate for choosing Gmail on Girl Zone's «Prin ce trimitem», for a message
 * to leave by it, for the visitor's words about who sees the message, and what `/admin/tasks`' row
 * `feedbackSafetyGmailNotice` reads. Pure; asked of the notice in force, in every language.
 */
export function describesFeedbackSafetyGmail(body: unknown): boolean {
  return mergeFieldsIn(body).has(FEEDBACK_SAFETY_GMAIL_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the queue a visitor's message waits in (§778): it names `{{relayQueue}}`. What
 * `/admin/tasks`' row `relayQueueNotice` reads; nothing is gated on it. Pure; asked of the notice in force, in every language.
 */
export function describesRelayQueue(body: unknown): boolean {
  return mergeFieldsIn(body).has(RELAY_QUEUE_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the raffle's sign-up (§984): it names `{{raffle}}`. Half of the sign-up's gate
 * (`raffleSignUpGate`) — with «Regulamentul tombolei» in force — and what `/admin/tasks`' row `raffleNotice` reads. Pure; asked of
 * the notice in force, in every language.
 */
export function describesRaffle(body: unknown): boolean {
  return mergeFieldsIn(body).has(RAFFLE_MERGE_FIELD);
}

/** Whether a privacy notice describes the team page (§459): it names `{{teamPage}}`. Pure. */
export function describesTeamPage(body: unknown): boolean {
  return mergeFieldsIn(body).has(TEAM_PAGE_MERGE_FIELD);
}

/** Whether a privacy notice says who holds the members' sign-in accounts (§1160): it names `{{membersSignIn}}`. Pure. */
export function describesMembersSignIn(body: unknown): boolean {
  return mergeFieldsIn(body).has(MEMBERS_SIGN_IN_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the offers and benefits (§562): it names
 * `{{promotionalMaterials}}`. The gate for the form's box, for keeping a tick, and for the switch on
 * a person's own page — the club's approval of such a text is the switch, as for the list's states
 * (§396). Pure; the caller asks it of the notice in force, or of the one a registration records.
 */
export function describesPromotionalMaterials(body: unknown): boolean {
  return mergeFieldsIn(body).has(PROMOTIONAL_MATERIALS_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the sponsor list (§570): it names
 * `{{promotionalMaterialsShared}}` — that the club may give its partners the first name, the last
 * name and the email address of whoever said yes to «oferte și beneficii». The gate for offering
 * «Descarcă lista pentru sponsori», and, asked of every approved version, for which registrations
 * the list may hold (`findSponsorShareVersions`). Pure.
 */
export function describesPromotionalMaterialsShared(body: unknown): boolean {
  return mergeFieldsIn(body).has(PROMOTIONAL_MATERIALS_SHARED_MERGE_FIELD);
}

/**
 * Whether a privacy notice says a message may leave through the club's Gmail while Mailgun is
 * stopped (§622): it names `{{gmailFallback}}`. The gate for «Gmail preia când Mailgun se oprește» —
 * the club's approval of such a text is the switch's precondition, as for the list's states (§396).
 * Pure; the caller asks it of the notice in force, in every language.
 */
export function describesGmailFallback(body: unknown): boolean {
  return mergeFieldsIn(body).has(GMAIL_FALLBACK_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the club's Google Ads measurement (§1111): it names `{{adMeasurement}}`. The gate for the
 * consent banner and the tag behind its «Accept» — the club's approval of such a text is the switch, as for the newsletter
 * (§445). Pure; the caller asks it of the notice in force, in every language.
 */
export function describesAdMeasurement(body: unknown): boolean {
  return mergeFieldsIn(body).has(AD_MEASUREMENT_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the group run's declaration as a Google Ads conversion (§1117): it names
 * `{{adGroupRunDeclaration}}` and the measurement itself (`describesAdMeasurement`), because the conversion rides on the tag.
 * Pure; the caller asks it of the notice in force, in every language.
 */
export function describesAdGroupRunDeclaration(body: unknown): boolean {
  const fields = mergeFieldsIn(body);
  return fields.has(AD_MEASUREMENT_MERGE_FIELD) && fields.has(AD_GROUP_RUN_DECLARATION_MERGE_FIELD);
}

/** Whether a privacy notice describes «Vin și eu!» as a Google Ads conversion too (§1159): `{{adRsvp}}`, beside all §1117 asks. Pure. */
export function describesAdRsvp(body: unknown): boolean {
  return describesAdGroupRunDeclaration(body) && mergeFieldsIn(body).has(AD_RSVP_MERGE_FIELD);
}

/**
 * Whether a privacy notice describes the counting of the site's visits (§1126): it names `{{siteVisits}}`. The gate for the
 * counter on every public page. Pure; the caller asks it of the notice in force, in every language.
 */
export function describesSiteVisits(body: unknown): boolean {
  return mergeFieldsIn(body).has(SITE_VISITS_MERGE_FIELD);
}

/**
 * Whether a privacy notice says that some of the visits' totals are shown to anyone (§1134): it names `{{siteStatistics}}` and the counting
 * itself (`describesSiteVisits`). The gate for «Statistici». Pure; the caller asks it of the notice in force, in every language.
 */
export function describesSiteStatistics(body: unknown): boolean {
  const fields = mergeFieldsIn(body);
  return fields.has(SITE_VISITS_MERGE_FIELD) && fields.has(SITE_STATISTICS_MERGE_FIELD);
}

/**
 * Whether a privacy notice says that a visit's town is looked up in the reader's address (§1138): it names `{{visitPlaces}}` and the counting
 * itself (`describesSiteVisits`). Pure; the caller asks it of the notice in force, in every language.
 */
export function describesVisitPlaces(body: unknown): boolean {
  const fields = mergeFieldsIn(body);
  return fields.has(SITE_VISITS_MERGE_FIELD) && fields.has(VISIT_PLACES_MERGE_FIELD);
}

export function isMergeField(name: string): name is MergeField {
  return (MERGE_FIELDS as readonly string[]).includes(name);
}
