/**
 * What is still owed before this platform can take a real entry, in the club's own terms.
 *
 * `/devs` answers "is the deployment healthy" for somebody who can read a status enum. This
 * answers a different question, for a different person: **what is waiting on me?** The club's
 * organizers are volunteers, the outstanding work is mostly theirs rather than a developer's —
 * approving legal wording, verifying a sending domain, inviting the team — and until now the
 * only record of it was prose spread across `CLAUDE.md`, `SETUP.md` and three runbooks.
 *
 * A pure function over facts the caller has already read, so the whole list is testable without
 * a database and cannot drift from what the deployment actually reports. **Nothing here is
 * ticked by hand**: every state is derived from the environment, the database or the job
 * heartbeats, which is the page's one rule. Every task states who it belongs to, because
 * "waiting on the club" and "waiting on a developer" are the difference between a list somebody
 * acts on and a list they scroll past.
 *
 * Rewritten on 2026-09-17 to today's list (`DECISIONS.md` §61): the domain is bought and bound,
 * so "register the domain" is gone; its renewal is here instead (§435).
 */

import type { CreditReading } from "@/modules/translate/credit";
import type { DomainRenewal } from "./domain/domain-renewal";
import { isNeonQuotaNearLimit } from "./domain/neon-limits";

export type TaskOwner = "club" | "developer";

/** The two owners, in the order the filter offers them; also the closed set a query value is checked against. */
export const TASK_OWNERS: readonly TaskOwner[] = ["club", "developer"];

/**
 * `blocking` is reserved for the things that stop a real person registering today. Everything
 * else is `open`: real work, no deadline attached to it by the software.
 *
 * `broken` is the fourth answer, added with the invitation key (§288): something that is set up
 * and **does not work** — red, because it needs a hand today, and not `blocking`, because it
 * stops no registration and the line above the list must go on being true. A missing key is
 * `open`; a key that authenticates and can do nothing is `broken`, and telling those two apart
 * is the whole reason the row exists.
 */
export type TaskState = "blocking" | "broken" | "open" | "done";

/**
 * What sort of work a task is (§150; the owner: "a filter by issue type and owner"). Four
 * kinds, because the list has four sorts of row and a fifth would be a kind with one member:
 * an **account** or key to create at a provider, a **decision** the club has to take, a
 * **text** to write or approve, and a **check** — a rehearsal or a monitor that has to be seen
 * running. The kind says what a volunteer needs in hand to close the row: a browser and a
 * credit card, a meeting, an afternoon of writing, or a phone on race day.
 */
export type TaskKind = "account" | "decision" | "text" | "check";

/** In the order the filter offers them, and the closed set a query value is checked against. */
export const TASK_KINDS: readonly TaskKind[] = ["account", "decision", "text", "check"];

/** Every task the list can carry. A new id is a TypeScript error until `TASK_KIND` names its kind. */
export type TaskId =
  | "approveLegalText"
  | "listStatesNotice"
  | "listSocialsNotice"
  | "listNumbersNotice"
  | "resultsNotice"
  | "rsvpNotice"
  | "rsvpAskNotice"
  | "rsvpAskAnswerersNotice"
  | "rsvpMemberNotice"
  | "resultsTerms"
  | "invitationsNotice"
  | "promoNotice"
  | "sponsorNotice"
  | "newsletterNotice"
  | "feedbackNotice"
  | "feedbackNamedNotice"
  | "feedbackSafetyGmailNotice"
  | "relayQueueNotice"
  | "shopNotice"
  | "volunteersNotice"
  | "volunteerAgreementNotice"
  | "volunteerProfileNotice"
  | "volunteerMinorsTexts"
  | "volunteersListNotice"
  | "volunteerAgreement"
  | "volunteerRoleChoicesAgreement"
  | "raffleRules"
  | "raffleNotice"
  | "teamAgreement"
  | "gmailFallbackNotice"
  | "adMeasurementNotice"
  | "siteVisitsNotice"
  | "refusalTerms"
  | "teamPageNotice"
  | "raceDeclarations"
  | "groupRunSeriesTexts"
  | "groupRunMinorText"
  | "liveEmail"
  | "emailFailSafe"
  | "emailRoadDown"
  | "relayLost"
  | "scheduler"
  | "retentionSweep"
  | "inviteStaff"
  | "membershipRequests"
  | "inviteKey"
  | "publishEvents"
  | "raceDaySheets"
  | "raceGunTime"
  | "raceAgeBands"
  | "mediaStorage"
  | "botCheck"
  | "declarationArchiveMail"
  | "vercelUsage"
  | "translation"
  | "contactForm"
  | "domainRenewal"
  | "unreachableWindow"
  | "neonLimits"
  | "retentionPeriods"
  | "clubMailboxRefusals"
  | "deliveryReports"
  | "emailAttention";

/**
 * Each task's kind, typed as a `Record` over every id so a task added without one does not
 * compile — the filter must never offer a row it cannot classify.
 */
export const TASK_KIND: Record<TaskId, TaskKind> = {
  approveLegalText: "text",
  listStatesNotice: "text",
  listSocialsNotice: "text",
  listNumbersNotice: "text",
  resultsNotice: "text",
  rsvpNotice: "text",
  rsvpAskNotice: "text",
  rsvpAskAnswerersNotice: "text",
  rsvpMemberNotice: "text",
  resultsTerms: "text",
  invitationsNotice: "text",
  promoNotice: "text",
  sponsorNotice: "text",
  newsletterNotice: "text",
  feedbackNotice: "text",
  feedbackNamedNotice: "text",
  feedbackSafetyGmailNotice: "text",
  relayQueueNotice: "text",
  shopNotice: "text",
  volunteersNotice: "text",
  volunteerAgreementNotice: "text",
  volunteerProfileNotice: "text",
  volunteerMinorsTexts: "text",
  volunteersListNotice: "text",
  volunteerAgreement: "text",
  volunteerRoleChoicesAgreement: "text",
  raffleRules: "text",
  raffleNotice: "text",
  teamAgreement: "text",
  gmailFallbackNotice: "text",
  adMeasurementNotice: "text",
  siteVisitsNotice: "text",
  refusalTerms: "text",
  teamPageNotice: "text",
  raceDeclarations: "text",
  groupRunSeriesTexts: "text",
  groupRunMinorText: "text",
  liveEmail: "account",
  emailFailSafe: "check",
  emailRoadDown: "check",
  relayLost: "check",
  scheduler: "check",
  retentionSweep: "check",
  inviteStaff: "account",
  membershipRequests: "decision",
  inviteKey: "account",
  publishEvents: "text",
  raceDaySheets: "check",
  raceGunTime: "check",
  raceAgeBands: "check",
  mediaStorage: "account",
  botCheck: "account",
  declarationArchiveMail: "decision",
  vercelUsage: "account",
  translation: "account",
  contactForm: "account",
  domainRenewal: "decision",
  unreachableWindow: "check",
  neonLimits: "decision",
  retentionPeriods: "decision",
  clubMailboxRefusals: "check",
  deliveryReports: "account",
  emailAttention: "check",
};

export type OwnerTask = {
  id: TaskId;
  owner: TaskOwner;
  state: TaskState;
  kind: TaskKind;
  /** What the page appends to the sentence, when there is something specific to say. */
  detail?: string;
  /**
   * The catalogue key under `items.<id>` whose sentence describes this state, when neither
   * `todo` nor `done` says it: a key that is set and does not work needs a third sentence, and
   * "we could not check" a fourth. Unset, the page reads `todo` or `done` from the state.
   */
  text?: string;
  /** The steps array under `items.<id>` to show instead of `how`: fixing a thing is not setting it up. */
  steps?: string;
  /**
   * The chip's word under `stateLabel.<label>` in place of `state.<state>`, when the state's colour
   * is right and its word is not: a domain thirty days from expiry is red, and still works (§435).
   */
  label?: "due";
  /**
   * The row's own key, when one id carries several rows (§671: one per race whose participants have an email
   * that needs attention); the id otherwise.
   */
  key?: string;
  /** The row's own values for its sentence (an event's title), beside the page's. */
  values?: Record<string, string>;
  /** A count the sentence is said by: the page reads `<text>.<form>` (`countForm`), never an ICU plural. */
  count?: number;
  /** The registrations list the row's work is done on, filtered by its event and «Doar cu un email respins». */
  registrationsOf?: { eventId: string; title: string };
};

/**
 * What `checkInviteKey` answered (`diagnostics/invite-key.ts`), reduced to what a row needs:
 * the verdict, and Zitadel's own words where it gave any.
 */
export type InviteKeyState = {
  kind: "inapplicable" | "unconfigured" | "ok" | "blind" | "capped" | "refused" | "unreachable";
  reason?: string;
  /**
   * The accounts listing stopped at its ceiling (§524): the key may work, and Echipa cannot say
   * of any row that its account is missing. Set with `ok` (the reader was found) and implied by
   * `capped` (they were not, within the ceiling).
   */
  capped?: boolean;
};

export function isTaskOwner(value: string | undefined): value is TaskOwner {
  return TASK_OWNERS.some((owner) => owner === value);
}

export function isTaskKind(value: string | undefined): value is TaskKind {
  return TASK_KINDS.some((kind) => kind === value);
}

export type OwnerTaskInputs = {
  /** Is the approved privacy notice the club's own wording, or still the sample? */
  legalTextIsSample: boolean;
  /** Does an approved privacy notice exist at all? Without one, registration refuses everyone. */
  hasApprovedPrivacyNotice: boolean;
  /** Are terms in force at all (§421)? The refusal row (§636) asks for new ones only where some exist. */
  hasApprovedTerms: boolean;
  /**
   * Does the notice in force, in every language, describe the public list's states (§396,
   * `noticeDescribesListStates`)? Until it does, every public list shows confirmed names only.
   */
  listStatesDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe Strava and Instagram beside a name on
   * the public list (§500, `noticeDescribesListSocials`)? Until it does, the form does not offer
   * the tick and the list prints them for nobody.
   */
  listSocialsDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe the race number beside a confirmed name
   * on the public list (§613, `noticeDescribesListNumbers`)? Until it does, the list shows no number.
   */
  listNumbersDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe a race's published results (§808,
   * `noticeDescribesResults`)? Until it does, an Administrator cannot make a race's results public and the event
   * page shows none; the club may enter and rank them in the backoffice meanwhile.
   */
  resultsDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe the answer «Vin!» (§811, `noticeDescribesRsvp`)? Until it does, no event page
   * offers the answer or shows a count, whatever the club ticked.
   */
  rsvpDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe «Vin!» AND the day-before question «Vii mâine?» (§818, `noticeDescribesRsvpAsk`)?
   * Until it does, no subscriber is asked and the pop-up offers no such topic, whatever the club ticked; the topic is named in a notice
   * approved before only by `{{newsletterTopics}}`, which asks nobody.
   */
  rsvpAskDescribed: boolean;
  /**
   * Did the club choose to ask the people who answered «Vin!» at an earlier date of the series too (§823, the setting in «Emailuri»:
   * `ANSWERERS` or `BOTH`)? The row below exists only while it did: a club that asks its subscribers alone owes the notice nothing more.
   */
  rsvpAskAnswerersChosen: boolean;
  /**
   * The club chose the earlier answerers ALONE (`ANSWERERS`, not `BOTH`): while the notice is silent nobody at all is asked, not even the
   * subscribers, and the row says so in its own sentence (`todoOnly`) instead of «subscribers are asked as before».
   */
  rsvpAskAnswerersOnly?: boolean;
  /**
   * Does the notice in force, in every language, describe the question's second audience too (§823, `noticeDescribesRsvpAskAnswerers`:
   * `{{rsvpAskAnswerers}}`, with the question and «Vin!»)? Until it does, nobody of that audience is asked, whatever the club chose.
   */
  rsvpAskAnswerersDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe the member mark on «Cine vine» (§831, `noticeDescribesRsvpMember`: `{{rsvpMember}}`, with «Vin!»)?
   * Until it does, the form has no «Sunt membru» tick and the list shows no mark and counts no member. Absent: the page did not ask, and the row is not drawn.
   */
  rsvpMemberDescribed?: boolean;
  /** How many upcoming turn-up events the club ticked «Acceptă răspunsuri „Vin!”» on (`countRsvpEvents`): the row waits only while there is one. */
  rsvpEvents: number;
  /**
   * Do the terms in force, in every language, describe a race's published results (§808, `termsDescribeResults`)? The older terms
   * promised «te vom întreba separat» before any named result, so until the club approves terms that name `{{results}}` an Administrator
   * cannot make a race's results public either; entering and ranking them stays open.
   */
  resultsTermsDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe the club's invitations by email (§647,
   * `noticeDescribesEventInvitations`)? The club may invite meanwhile (§389's precedent); the row says
   * what the notice owes.
   */
  invitationsDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe the offers and benefits (§562,
   * `noticeDescribesPromotionalMaterials`)? Until it does, no form offers the box and nothing is kept.
   */
  promoDescribed: boolean;
  /**
   * Does the notice in force, in every language, say the club may give its partners the list for
   * sponsors (§570, `noticeDescribesPromotionalMaterialsShared`)? Until it does, «Descarcă lista
   * pentru sponsori» is off and the route refuses it.
   */
  sponsorShareDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe the newsletter (§445,
   * `noticeDescribesNewsletter`)? Until it does, the contact page offers no subscription.
   */
  newsletterDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe «Spune-ne ceva» (§676,
   * `noticeDescribesFeedbackForms`)? Until it does, the contact page draws no door and the feedback
   * page answers 404, whatever the switches on «Pagini» → «Contact» say.
   */
  feedbackDescribed: boolean;
  /** How many of «Spune-ne ceva»'s four branches the club switched on (§676). */
  feedbackBranchesOn: number;
  /**
   * Does the notice in force, in every language, describe «Spune-ne ceva»'s named mode (§678,
   * `noticeDescribesFeedbackFormsNamed`)? Until it does, every form is anonymous only.
   */
  feedbackNamedDescribed: boolean;
  /**
   * Does the notice in force, in every language, say Girl Zone's messages may leave by the club's Gmail
   * (§772, `noticeDescribesFeedbackSafetyGmail`)? Until it does, her messages leave by Mailgun whatever the card says.
   */
  feedbackSafetyGmailDescribed: boolean;
  /** Girl Zone's road is saved as Gmail (§772): the row waits only while the club chose it. */
  feedbackSafetyGmailChosen: boolean;
  /**
   * Does the notice in force, in every language, say a visitor's message waits in a queue until it leaves and may leave by the
   * other email service (§778, `noticeDescribesRelayQueue`)? Until it does the notice says the platform keeps no copy — which is
   * not true of the contact and feedback forms now. Nothing is gated on it: the message is kept either way.
   */
  relayQueueDescribed: boolean;
  /** How many raffles ahead are «Cu înscriere separată» (§984, `countRaffleSignUpEvents`): the two rows below wait only while there is one. */
  raffleSignUpEvents: number;
  /** Is «Regulamentul tombolei» in force in every language (§984, `raffleRulesInForce`)? Until it is, no door of a raffle's sign-up opens. */
  raffleRulesInForce: boolean;
  /** Does the notice in force, in every language, name `{{raffle}}` (§984, `noticeDescribesRaffle`)? Until it does, no door of a raffle's sign-up opens. */
  raffleDescribed: boolean;
  /**
   * Is a version of the team's undertaking in force (§1006, `teamAgreementInForce`)? Until one is, no colleague is asked
   * anything at sign-in — a text the club has not approved binds nobody — and the club's row says to approve it.
   */
  teamAgreementInForce: boolean;
  /**
   * Does the notice in force, in every language, describe the members' shop (§683,
   * `noticeDescribesMembersShop`)? Until it does, the members' zone draws no shop and an order is refused.
   */
  shopDescribed: boolean;
  /** How many products members would see in the shop (§683): the row waits only while there is one. */
  visibleShopProducts: number;
  /**
   * Does the notice in force, in every language, describe the event volunteers (§754,
   * `noticeDescribesVolunteers`)? Until it does, no event page offers «Vreau să fiu voluntar» and no
   * public sign-up is kept; the club's own list works regardless.
   */
  volunteersDescribed: boolean;
  /** How many events still ahead take volunteers (§754): the row waits only while there is one. */
  volunteeringEvents: number;
  /**
   * Is a volunteer agreement in force in every language (§758, `volunteerAgreementInForce`)? Until one is, no
   * event page offers «Vreau să fiu voluntar», and no link or paper acceptance can be recorded.
   */
  volunteerAgreementInForce: boolean;
  /**
   * Does the volunteer agreement in force, in every language, name the roles a person offered for (§761,
   * `volunteerAgreementNamesRoleChoices`)? Until it does, an agreement accepted before a role is given names the
   * roles ticked in the role's own blank, «în rolul Masă, Traseu», and nothing says the organizers choose.
   */
  volunteerRoleChoicesAgreement: boolean;
  /**
   * Does the notice in force, in every language, describe the agreement's acceptance (§758,
   * `noticeDescribesVolunteerAgreement`)? Until it does, the form, the link and «Semnat pe hârtie» wait.
   */
  volunteerAgreementDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe what a volunteer says about themselves (§765,
   * `noticeDescribesVolunteerProfile`)? Until it does, the form asks no age, sex, city or T-shirt and keeps no such
   * answer: it is §758's form, with its tick «Am cel puțin 18 ani».
   */
  volunteerProfileDescribed: boolean;
  /**
   * Do the notice in force (`{{volunteerMinors}}`) **and** the volunteer agreement in force (`{{volunteerGuardian}}`), each in
   * every language, describe volunteers under eighteen and their parent or guardian (§768, `volunteerMinorsOpen`)? Until
   * they do, the club takes nobody under eighteen: a typed age under eighteen is refused with a sentence that says so.
   */
  volunteerMinorsOpen: boolean;
  /**
   * Does the notice in force, in every language, describe the volunteers' public list (§821, `{{volunteersList}}`, `noticeDescribesVolunteersList`)? Until it
   * does, no event page draws its card «Voluntarii», the form asks no tick «Vreau să apar pe lista publică a voluntarilor» and the organizers record none.
   */
  volunteersListDescribed: boolean;
  /** How many events still ahead have their volunteers' list public and take volunteers (§821, `countVolunteersListEvents`): the row waits only while there is one. */
  volunteersListEvents: number;
  /**
   * Does the notice in force, in every language, say a message may leave through the club's Gmail
   * while Mailgun is stopped (§622, `noticeDescribesGmailFallback`)? Until it does, «Gmail preia când
   * Mailgun se oprește» is greyed and a Mailgun stop holds participants' mail.
   */
  gmailFallbackDescribed: boolean;
  /**
   * Is the club's Google Ads tag set on this deployment (§1111, `GOOGLE_ADS_TAG_ID`), and does the notice in force, in every
   * language, describe its measurement and, since §1117, the group run's declaration as a conversion
   * (`noticeDescribesAdGroupRunDeclaration`)? Until the measurement is described the consent banner is not drawn and the ads count
   * no registration; until the declaration is, a signed declaration counts nothing.
   */
  adTagConfigured: boolean;
  adMeasurementDescribed: boolean;
  /**
   * Is this deployment's Application Insights set (§1126, `APPLICATIONINSIGHTS_CONNECTION_STRING`), and does the notice in force, in
   * every language, describe the counting of the site's visits (`noticeDescribesSiteVisits`)? Until it does no page is counted.
   */
  siteVisitsConfigured: boolean;
  siteVisitsDescribed: boolean;
  /**
   * Do the terms in force, in every language, carry the club's right to refuse a registration on
   * objective grounds (§636, §618, `termsDescribeRefusal`)? Until they do, the form's express box and
   * the fold «Cum funcționează înscrierea» say nothing of a refusal.
   */
  refusalDescribed: boolean;
  /**
   * Does the notice in force, in every language, describe «Echipa» (§459, `noticeDescribesTeamPage`)?
   * The page shows staff and volunteers' names and photographs; the notice has to say so.
   */
  teamPageDescribed: boolean;
  /**
   * Whether both race declarations (§515) — trail and road or park — have a version in force written
   * from the platform's shared body: it states the event's minimum age through `{{minimumAge}}`. Until
   * then a road race signs the trail text, and the text in force still speaks of a minor under 14.
   */
  raceDeclarationsCurrent: boolean;
  /**
   * Whether the group-run declarations in force are the ones written for one signature per series
   * (§523, `groupRunDeclarationsSeriesCurrent`): true when every one names `{{series}}`, false while
   * one in force is older, null while none is in force — then there is nothing to approve again.
   */
  groupRunSeriesTextsCurrent: boolean | null;
  /**
   * Whether the group-run declarations in force carry the minor's paragraph (§769,
   * `groupRunDeclarationsNameMinor`): true when every one names `{{minor}}`, false while one in force is older —
   * the signing page then offers no «Semnez pentru un minor» — and null while none is in force.
   */
  groupRunMinorTextsCurrent: boolean | null;
  /**
   * How email leaves this deployment. Only `live` reaches a real participant; `allowlist` is the
   * Mailgun sandbox, which reaches five authorized addresses, and `capture` transmits nothing.
   * Going live is one thing on the club's side — the sending domain `mail.<domain>` verified at
   * Mailgun (`docs/RUNBOOKS.md`) — and one variable on the deployment.
   */
  emailDeliveryMode: "capture" | "allowlist" | "live";
  /** Which deployment this is: off production, `allowlist` is the finished state (§16.4). */
  appEnv: "local" | "test" | "qa" | "production";
  /**
   * Email that nothing is carrying (§622), from `/api/health`'s own counts (`checkEmailHealth`):
   * `stoppedLong` — Mailgun-road rows stopped (paused, deferred to the reset, or waiting because Gmail
   * could not carry them) and queued longer ago than the overdue allowance, with the fallback off or
   * Gmail's cap spent; `failed` — FAILED rows of the last seven days; `retryingLate` — rows a transient
   * refusal keeps retrying hourly past six attempts (`/api/health`'s own count).
   */
  emailFailSafe: { stoppedLong: number; failed: number; retryingLate: number };
  /**
   * The two roads emails leave by (§778): the ones that have been failing for over an hour — each with its last short code —
   * and the visitors' messages given up on in the last seven days (`relay.ts`).
   */
  emailRoads: { failing: ReadonlyArray<{ road: "gmail" | "mailgun"; error: string | null }>; lostMessages: number };
  /**
   * Each scheduled job's own liveness, not one boolean for all of them.
   *
   * It *was* one boolean, and that hid the defect it existed to catch. `SETUP.md` §26 asks for
   * **two** monitors per environment — one per job endpoint — and QA had only ever had one:
   * `email-outbox` ran every five minutes, `registration-maintenance` every two hours, on the
   * GitHub Actions backstop alone. Rolled into "are the jobs healthy", that read as a single
   * amber light somebody could explain away. Named, it says which monitor is missing.
   *
   * The two failures are not the same either. A late outbox delays a message; late maintenance
   * means a lapsed hold keeps occupying a place and the next runner is never offered it.
   */
  staleJobNames: readonly string[];
  /**
   * The jobs that run on time and fail their work (`jobs/health.ts`, `failing`, §322): today only
   * registration-maintenance, whose retention sweep failed two runs in a row. Not a stale
   * scheduler — the monitors are fine, and the steps for setting them up would send the reader
   * the wrong way — so it is its own row (§324), pointing at `/devs` and the failed steps.
   */
  failingJobNames: readonly string[];
  /**
   * How many staff accounts exist. The first Administrator is a row inserted by hand, because
   * the screen that invites people is itself behind the sign-in it would be granting; a second
   * row means somebody used `/admin/staff`, which is the whole of "the team is invited".
   */
  staffCount: number;
  /**
   * Whether the invitation key can do what "Add" on Echipa needs it for (§288), tested with a
   * real search rather than read from the environment. `inapplicable` where the development
   * switcher is the provider, and the row is then not shown at all: a laptop has no key to owe.
   */
  inviteKey: InviteKeyState;
  /** Events the club has published, so an empty site reads as work rather than as success. */
  publishedEventCount: number;
  /**
   * The events with registration on the site that started between seven and thirty days ago,
   * by title (§323). The privacy notice promises that exported lists and printed race-day sheets
   * are destroyed within 30 days of the event, and the identity numbers are gone from the
   * database after seven — so for those three weeks the copies outside it are the club's to
   * delete, and nothing in the system can see them. The row is the reminder; it goes by itself.
   */
  raceDaySheetsDue: readonly string[];
  /**
   * The published, dated races that take results and start within the next three weeks (§880), with whether the
   * club has set «Startul cursei» (`events.raceStartsAt`, the finish clock's gun) and «Categorii de vârstă»
   * (`events.resultAgeBands`) for each. Read by the page; empty means no race is coming and no row is drawn.
   */
  raceDaySettings?: ReadonlyArray<{ eventId: string; title: string; hasGunTime: boolean; hasAgeBands: boolean }>;
  /**
   * Can this environment store a photo? Derived from the five `R2_*` variables (`env.ts`,
   * `STORAGE_MODE`), so the row reads the environment and never a checklist. Local and test
   * always can — disk and memory — which is why the task can only be open on QA or production.
   */
  storageConfigured: boolean;
  /** Are both Turnstile keys set (`DECISIONS.md` §97)? Off, the honeypot and the timing check stand alone. */
  botCheckConfigured: boolean;
  /**
   * Does the configured secret actually work (§420, finding (10)'s health half,
   * `probeTurnstileSecret`)? `unreachable` and `not_configured` read the same as `ok` here —
   * this input only ever turns the row `broken` when Cloudflare itself says the secret is
   * wrong, never on a timeout or on no keys at all, which `botCheckConfigured` already covers.
   */
  botCheckHealth: "ok" | "misconfigured" | "unreachable" | "not_configured";
  /** Is `DECLARATIONS_ARCHIVE_TO` set (§99)? Off, the club downloads the bundle per event. */
  declarationArchiveConfigured: boolean;
  /** Are `VERCEL_API_TOKEN` + `VERCEL_PROJECT_ID` set (§101)? Off, `/devs` links to the dashboard. */
  vercelUsageConfigured: boolean;
  /**
   * Has the club decided how long each kind of data is kept (§803)? No setting records that yet — the
   * lane that adds one passes it here — so the page says `false` and the row «Retenția datelor» stays
   * open, informational, until then.
   */
  retentionPeriodsDecided: boolean;
  /**
   * Is «Tradu din română» set up (§464): `TRANSLATE_PROVIDER=deepl` with `DEEPL_API_KEY`, or
   * switched `off` on purpose? Off by absence, the buttons are simply not drawn.
   */
  translationConfigured: boolean;
  /**
   * The DeepL credit from DeepL's own meter (§497), as `readTranslationCredit` answered it. The
   * credit is given once: `watch` (80 %) reopens the row amber with the steps for a new one, `low`
   * (95 %) and `spent` (translation refuses everything until a new credit or key) turn it red; the figures themselves reach
   * the sentence through the page's values, and an unread credit says «—» with the reason.
   */
  translationCredit: CreditReading;
  /**
   * Can the contact form reach the club (§149, §164)? Both halves: a way to send — the Gmail
   * account and its app password, `CONTACT_FORM_MODE` (`capture` on a laptop counts, as the
   * local media store does) — and somebody to send to, from the club's own list on
   * `/admin/emails` or from `CONTACT_FORM_TO` behind it. Either one missing and the page
   * shows the club's address instead, so the row is open until both answer.
   */
  contactFormConfigured: boolean;
  /**
   * When the club's domain expires (§435, `domain/domain-renewal.ts`), from `DOMAIN_REGISTERED_ON`
   * and `DOMAIN_RENEWAL_YEARS`. It replaced §55's `.ro` row: the owner dropped the `.ro` on
   * 2026-09-26 (one address for search engines) and asked to be reminded to renew the `.com`.
   */
  domainRenewal: DomainRenewal;
  /**
   * The outage grace (§657, `unreachable_windows`, `unreachableWindowState`): `open` while a window is
   * open — the site's name does not resolve and the deadlines are held; `stuck` while a window over for
   * more than two hours still has deadlines it could not move; `notRevived` while the newest window over
   * left a claim it did not revive that is not handled yet on an event that has not started — the person
   * has not registered again (their own row is still `EXPIRED`), no new invitation went to the address,
   * the reservation not placed — for an
   * Administrator to act on with the verb the email names; `clear` otherwise.
   */
  unreachableWindow: "open" | "stuck" | "notRevived" | "clear";
  /**
   * This environment's monthly compute-time quota and this period's spend against it, both read
   * from the same Neon project row the consumption panel already fetches (§335) — never a
   * second request. `null` when Neon could not be read at all (no key, or no answer), and
   * `quotaCuHours: null` when it answered and there is no quota: the row asks for the same next
   * step either way — set a limit, or find out why it could not be checked — so both are `open`.
   */
  neonQuota: { quotaCuHours: number | null; usedCuHours: number } | null;
  /**
   * Does the site run on Azure (§1149)? Vercel's figures and Neon's limits are then nobody's to set up: the hosting and the database are
   * the credit's, on «Setări» → «Costuri», and the two rows are not on the list.
   */
  onAzure?: boolean;
  /**
   * How many of the club's own mailboxes refused its emails in the last thirty days and still ask for
   * something (§671, `clubMailboxesToFix`): red while any does. Absent where the page did not read it.
   */
  clubMailboxRefusals?: number;
  /**
   * How many of those that refused in the last thirty days have since left «Copiile clubului» (§671): nothing
   * to do, but «Setări → Emailuri» still lists them, so the green row says where they are rather than that
   * none refused.
   */
  clubMailboxesRemoved?: number;
  /**
   * Whether Mailgun's deliveries reach this deployment (§671, `readDeliveryEvidence`): the participants' own
   * messages that left by Mailgun in the last seven days, and how many of them were reported delivered. A
   * red row only when some left and none was: without the «Delivered» events no refusal ever clears.
   */
  deliveryEvidence?: { mailgunSent: number; delivered: number };
  /**
   * Per published event that has not ended, how many of its participants have an email that asks somebody
   * to act (§671, `countNeedingEmailActionByEvent`): one row each, linking its list filtered.
   */
  emailAttention?: ReadonlyArray<{ eventId: string; title: string; count: number }>;
  /** How many membership requests wait (§NNN); none, no row. */
  membershipRequests?: number;
};

export function ownerTasks(input: OwnerTaskInputs): OwnerTask[] {
  const tasks: OwnerTask[] = [];
  // One door for every row, so the kind is looked up and never typed: a task is its id's kind.
  const push = (id: TaskId, task: Omit<OwnerTask, "id" | "kind">) =>
    tasks.push({ id, kind: TASK_KIND[id], ...task });

  /**
   * First, because it is the one that refuses people rather than merely inconveniencing them.
   *
   * No approved privacy notice means `submitRegistration` refuses every entry (BR-REQ-053-01),
   * and sample wording means the notice on screen is not the club's promise. Both are the
   * club's to resolve, and neither can be resolved by writing code — `docs/RUNBOOKS.md` §
   * Legal document version is the procedure.
   */
  push("approveLegalText", {
    owner: "club",
    state: !input.hasApprovedPrivacyNotice
      ? "blocking"
      : input.legalTextIsSample
        ? "blocking"
        : "done",
  });

  /*
    The public list's states (§396), only once a notice is in force — without one, the row above
    is the thing to do. Open, never blocking: nothing is refused while the notice is the older
    one; the list simply shows confirmed names alone, as it always did. It closes by itself the
    day a notice naming `{{participantListStates}}` takes effect, with no setting to tick.
  */
  if (input.hasApprovedPrivacyNotice) {
    push("listStatesNotice", {
      owner: "club",
      state: input.listStatesDescribed ? "done" : "open",
    });
    /*
      Strava and Instagram beside a name (§500), the same shape: open, never blocking — nothing is
      refused, the form simply does not ask — and done by itself the day a notice naming
      `{{participantListSocials}}` takes effect.
    */
    push("listSocialsNotice", {
      owner: "club",
      state: input.listSocialsDescribed ? "done" : "open",
    });
    /*
      The race number beside a confirmed name (§613), the same shape: open, never blocking — nothing
      is refused, the list simply shows no «BIB» column — and done by itself the day a notice naming
      `{{participantListNumbers}}` takes effect.
    */
    push("listNumbersNotice", {
      owner: "club",
      state: input.listNumbersDescribed ? "done" : "open",
    });
    /*
      A race's published results (§808), the same shape: open, never blocking — the club may enter, import and
      rank the results meanwhile, and only making them public is refused — and done by itself the day a notice
      naming `{{results}}` takes effect.
    */
    push("resultsNotice", {
      owner: "club",
      state: input.resultsDescribed ? "done" : "open",
    });
    /*
      The answer «Vin!» on a turn-up event (§811), the volunteers' shape: open while an upcoming event is ticked and the notice in force
      does not name `{{rsvp}}` (the club ticked the box and the page shows nothing: it must hear why), done by itself the day a notice
      naming it takes effect, and absent while no event is ticked and the notice is silent. Never blocking: the tick stays on.
    */
    if (input.rsvpDescribed || input.rsvpEvents > 0) {
      push("rsvpNotice", {
        owner: "club",
        state: input.rsvpDescribed ? "done" : "open",
      });
    }
    /*
      The day-before question «Vii mâine?» (§818), the same shape: open while an upcoming event is ticked and the notice in force does not
      name `{{rsvpAsk}}` (nobody is asked, though the club ticked the box), done by itself the day a notice naming it takes effect, absent
      while no event is ticked and the notice is silent. Never blocking.
    */
    if (input.rsvpAskDescribed || input.rsvpEvents > 0) {
      push("rsvpAskNotice", {
        owner: "club",
        state: input.rsvpAskDescribed ? "done" : "open",
      });
    }
    /*
      The member mark on «Cine vine» (§831), the same shape: open while an upcoming event is ticked and the notice in force does not name
      `{{rsvpMember}}` (the form has no tick and the list no mark, though the club ticked the box — it must hear why), done by itself the day a
      notice naming it takes effect, absent while no event is ticked and the notice is silent. Never blocking.
    */
    if (input.rsvpMemberDescribed !== undefined && (input.rsvpMemberDescribed || input.rsvpEvents > 0)) {
      push("rsvpMemberNotice", {
        owner: "club",
        state: input.rsvpMemberDescribed ? "done" : "open",
      });
    }
    /*
      The question's second audience (§823): the people who answered «Vin!» at an earlier date of the series. The gate is real, so the
      row is the club's to see: it exists while the club CHOSE that audience («Emailuri» → «Cui îi trimitem întrebarea „Vii?”»), is open
      until a notice naming `{{rsvpAskAnswerers}}` is in force in every language (nobody of that audience is asked meanwhile, though the
      club chose it — it must hear why), and done by itself the day one takes effect. Absent while the audience is the subscribers alone.
      Never blocking: the choice stays and does nothing.
    */
    if (input.rsvpAskAnswerersChosen) {
      push("rsvpAskAnswerersNotice", {
        owner: "club",
        state: input.rsvpAskAnswerersDescribed ? "done" : "open",
        ...(!input.rsvpAskAnswerersDescribed && input.rsvpAskAnswerersOnly ? { text: "todoOnly" } : {}),
      });
    }
    /*
      The invitations by email (§647), the same shape: open, never blocking — nothing is refused, the
      club may invite while the notice is the older one, as it registers another person on one's own
      address (§389) — and done by itself the day a notice naming `{{eventInvitations}}` takes effect.
    */
    push("invitationsNotice", {
      owner: "club",
      state: input.invitationsDescribed ? "done" : "open",
    });
    /*
      The offers and benefits (§562), the same shape: open, never blocking — nothing is refused,
      the form simply does not offer the box — and done by itself the day a notice naming
      `{{promotionalMaterials}}` takes effect.
    */
    push("promoNotice", {
      owner: "club",
      state: input.promoDescribed ? "done" : "open",
    });
    /*
      The list for sponsors (§570), the same shape: open, never blocking — nothing is refused but the
      file itself — and done by itself the day a notice naming `{{promotionalMaterialsShared}}` takes
      effect.
    */
    push("sponsorNotice", {
      owner: "club",
      state: input.sponsorShareDescribed ? "done" : "open",
    });
    /*
      The newsletter (§445), the same shape: open, never blocking — nothing is refused, the contact
      page simply offers no subscription — and done by itself the day a notice naming
      `{{newsletterTopics}}` takes effect.
    */
    push("newsletterNotice", {
      owner: "club",
      state: input.newsletterDescribed ? "done" : "open",
    });
    /*
      «Spune-ne ceva» (§676), the same shape — and only once there is something to wait for: open while
      a branch is switched on and the notice in force does not name `{{feedbackForms}}` (the switch is
      on and nothing shows: the club must hear why, not find a missing door), done by itself the day a
      notice naming it takes effect, and absent while every branch is off and the notice is silent.
    */
    if (input.feedbackDescribed || input.feedbackBranchesOn > 0) {
      push("feedbackNotice", {
        owner: "club",
        state: input.feedbackDescribed ? "done" : "open",
      });
    }
    /*
      «Spune-ne ceva» with a name (§678), the same shape and its own answer: a notice approved from the
      template before the named mode says the forms ask for no name, so the forms stay anonymous only
      until one naming `{{feedbackFormsNamed}}` takes effect — open while a branch is on and it is
      missing, done by itself the day it takes effect, absent while nothing waits on it.
    */
    if (input.feedbackNamedDescribed || input.feedbackBranchesOn > 0) {
      push("feedbackNamedNotice", {
        owner: "club",
        state: input.feedbackNamedDescribed ? "done" : "open",
      });
    }
    /*
      Girl Zone by the club's Gmail (§772): the notice in force promises her messages never pass through the
      club's mailbox unless it names `{{feedbackSafetyGmail}}`, so the road cannot be chosen until one does.
      A row only while the club chose Gmail for her: open until a notice naming it takes effect, in which
      case her messages leave by Mailgun meanwhile; done by itself the day it does; absent otherwise.
    */
    if (input.feedbackSafetyGmailChosen) {
      push("feedbackSafetyGmailNotice", {
        owner: "club",
        state: input.feedbackSafetyGmailDescribed ? "done" : "open",
      });
    }
    /*
      The queue a visitor's message waits in (§778): the contact form and «Spune-ne ceva» keep the message, in the outbox, until
      it leaves — the notice approved before says the platform keeps no copy. A row for as long as the notice in force does not
      name `{{relayQueue}}` (always on: the queue always runs), done by itself the day one naming it takes effect. Nothing is
      held back meanwhile: a message must never be lost to wait for a text.
    */
    push("relayQueueNotice", {
      owner: "club",
      state: input.relayQueueDescribed ? "done" : "open",
    });
    /*
      The members' shop (§683), «Spune-ne ceva»'s shape: open while a product is visible and the notice
      in force does not name `{{membersShop}}` (the club put something in the shop and members see
      nothing: the club must hear why), done by itself the day a notice naming it takes effect, and
      absent while the shop is empty and the notice is silent.
    */
    if (input.shopDescribed || input.visibleShopProducts > 0) {
      push("shopNotice", {
        owner: "club",
        state: input.shopDescribed ? "done" : "open",
      });
    }
    /*
      The event volunteers (§754), the shop's shape: open while an event ahead takes volunteers and the
      notice in force does not name `{{volunteers}}` (the club ticked «Primește voluntari» and the page shows
      no form: the club must hear why), done by itself the day a notice naming it takes effect, and absent
      while no event takes volunteers and the notice is silent.
    */
    if (input.volunteersDescribed || input.volunteeringEvents > 0) {
      push("volunteersNotice", {
        owner: "club",
        state: input.volunteersDescribed ? "done" : "open",
      });
    }
    /*
      The volunteer agreement's acceptance in the notice (§758), the same shape: open while an event ahead takes
      volunteers and the notice in force does not name `{{volunteerAgreement}}` — a notice approved from §754's
      template says nothing of the acceptance, the age statement, the PDF or the link — done by itself the day one
      naming it takes effect, absent while no event takes volunteers and the notice is silent.
    */
    if (input.volunteerAgreementDescribed || input.volunteeringEvents > 0) {
      push("volunteerAgreementNotice", {
        owner: "club",
        state: input.volunteerAgreementDescribed ? "done" : "open",
      });
    }
    /*
      What a volunteer says about themselves in the notice (§765), the same shape: open while an event ahead takes
      volunteers and the notice in force does not name `{{volunteerProfile}}` — the form asks no age, sex, city or
      T-shirt and keeps no such answer, and nothing else is refused — done by itself the day one naming it takes
      effect, absent while no event takes volunteers and the notice is silent.
    */
    if (input.volunteerProfileDescribed || input.volunteeringEvents > 0) {
      push("volunteerProfileNotice", {
        owner: "club",
        state: input.volunteerProfileDescribed ? "done" : "open",
      });
    }
    /*
      The texts for volunteers under eighteen (§768), the same shape with two gates: open while an event ahead takes
      volunteers and the notice in force does not name `{{volunteerMinors}}` or the agreement in force does not name
      `{{volunteerGuardian}}` — the club takes nobody under eighteen and a typed age under eighteen is refused with a
      sentence that says so — done by itself the day both take effect, absent while no event takes volunteers and the
      texts are silent. Never blocking: nothing a runner does, and the adults' form is untouched.
    */
    if (input.volunteerMinorsOpen || input.volunteeringEvents > 0) {
      push("volunteerMinorsTexts", {
        owner: "club",
        state: input.volunteerMinorsOpen ? "done" : "open",
      });
    }
    /*
      The volunteers' public list in the notice (§821), the same shape: open while an event ahead has the list public («Lista voluntarilor e publică pe
      pagina evenimentului») and the notice in force does not name `{{volunteersList}}` — the page draws no card and the form asks no tick, the club must hear
      why —, done by itself the day a notice naming it takes effect, absent while no event has the list public and the notice is silent. Never blocking:
      nothing a runner does, and the volunteers' own form and list are untouched.
    */
    if (input.volunteersListDescribed || input.volunteersListEvents > 0) {
      push("volunteersListNotice", {
        owner: "club",
        state: input.volunteersListDescribed ? "done" : "open",
      });
    }
    /*
      Gmail carrying while Mailgun is stopped (§622), the same shape: open, never blocking — nothing is
      refused, a Mailgun stop simply holds the mail as it always did — and done by itself the day a
      notice naming `{{gmailFallback}}` takes effect. Its words say what to approve and why: a
      participant's name, links and signed PDF reach Google only under a notice that says so (§443).
    */
    push("gmailFallbackNotice", {
      owner: "club",
      state: input.gmailFallbackDescribed ? "done" : "open",
    });
    /*
      The club's Google Ads measurement (§1111), the same shape: open while the tag is set and the notice in force is silent —
      the banner is not drawn and nothing loads from Google, so nothing is refused and nobody is tracked —, done by itself the
      day a notice naming `{{adMeasurement}}` takes effect, and absent while there is no tag and no such notice.
    */
    if (input.adTagConfigured || input.adMeasurementDescribed) {
      push("adMeasurementNotice", {
        owner: "club",
        state: input.adMeasurementDescribed ? "done" : "open",
      });
    }
    /*
      The site's visits (§1126), the same shape again: open while the resource is set and the notice in force is silent — no page is
      counted meanwhile —, done by itself the day a notice naming `{{siteVisits}}` takes effect, and absent without either.
    */
    if (input.siteVisitsConfigured || input.siteVisitsDescribed) {
      push("siteVisitsNotice", {
        owner: "club",
        state: input.siteVisitsDescribed ? "done" : "open",
      });
    }
  }

  /*
    The volunteer agreement (§758), the volunteers' notice's shape but its own gate — the agreement, not the
    notice: open while an event ahead takes volunteers and no agreement is in force in every language (the club
    ticked «Primește voluntari» and the page shows no form: the club must hear why), done by itself the day one
    takes effect, and absent while no event takes volunteers and none was ever approved. Never blocking: the
    club's own list, the link and the paper wait on it, nothing a runner does.
  */
  if (input.volunteerAgreementInForce || input.volunteeringEvents > 0) {
    push("volunteerAgreement", {
      owner: "club",
      state: input.volunteerAgreementInForce ? "done" : "open",
    });
  }

  /*
    The agreement's sentences for several roles (§761): open while an agreement is in force, an event ahead takes
    volunteers and the text in force does not name `{{volunteerRoleChoices}}` — a sign-up then accepts «în rolul
    Masă, Traseu», the roles ticked in the one role's blank — done by itself the day a text naming it takes effect in
    every language. Absent while no agreement is in force: the row above asks for one, and approving it from the
    template answers both. Never blocking: nothing waits on it.
  */
  if (input.volunteerAgreementInForce && (input.volunteerRoleChoicesAgreement || input.volunteeringEvents > 0)) {
    push("volunteerRoleChoicesAgreement", {
      owner: "club",
      state: input.volunteerRoleChoicesAgreement ? "done" : "open",
    });
  }

  /*
    The raffle's sign-up (§984): two texts, each its own row — «Regulamentul tombolei» in force, and a notice naming `{{raffle}}`. Open
    while a raffle ahead is «Cu înscriere separată» and the text is not in force in every language (no door opens then — the club ticked
    the mode and the site shows no form: it must hear why), done by itself the day the text takes effect, absent while no raffle asks a
    sign-up and none was ever approved. Never blocking: «Din oficiu» needs neither.
  */
  if (input.raffleRulesInForce || input.raffleSignUpEvents > 0) {
    push("raffleRules", { owner: "club", state: input.raffleRulesInForce ? "done" : "open" });
  }
  if (input.raffleDescribed || input.raffleSignUpEvents > 0) {
    push("raffleNotice", { owner: "club", state: input.raffleDescribed ? "done" : "open" });
  }

  /*
    The team's undertaking (§1006): open while no version of it is in force — the volunteers, the Redactors, the Organizers and
    the Tehnic work with the participants' data having undertaken nothing, and nobody is asked at sign-in —, done by itself the
    day a version takes effect. Always on the list: every club has a team. Never blocking: nothing a runner does waits on it.
  */
  push("teamAgreement", { owner: "club", state: input.teamAgreementInForce ? "done" : "open" });

  /*
    The club's right to refuse a registration (§636, §618), the same shape in the terms: open,
    never blocking — nothing is refused, the form's box and the fold simply say nothing of a
    refusal — and done by itself the day terms spelling §618's grounds take effect in every
    language. Its own gate, the terms in force, not the notice's: without terms there is nothing
    to amend, and the terms are what it asks the club to approve.
  */
  if (input.hasApprovedTerms) {
    push("refusalTerms", {
      owner: "club",
      state: input.refusalDescribed ? "done" : "open",
    });
  }

  /*
    A race's published results, in the terms (§808): the same shape as the notice's row — open, never blocking, done by itself the day
    terms naming `{{results}}` take effect in every language. Its own gate, the terms in force: the older terms promised to ask separately
    before a named result, and publishing waits until they say what the notice says.
  */
  if (input.hasApprovedTerms) {
    push("resultsTerms", {
      owner: "club",
      state: input.resultsTermsDescribed ? "done" : "open",
    });
  }

  /*
    «Echipa» (§459): the team page publishes names and photographs, so the notice in force should
    describe it before the page goes up. Open, never blocking — the page is the club's to publish
    and nobody's registration waits on it; it closes by itself once a notice naming `{{teamPage}}`
    takes effect.
  */
  if (input.hasApprovedPrivacyNotice) {
    push("teamPageNotice", {
      owner: "club",
      state: input.teamPageDescribed ? "done" : "open",
    });
    /*
      The race's two declarations (§515): open, never blocking — a road race signs the trail text
      in force until a road one is approved, as every race did before — and done by itself once both
      kinds have a version in force from the platform's shared body.
    */
    push("raceDeclarations", {
      owner: "club",
      state: input.raceDeclarationsCurrent ? "done" : "open",
    });
    /*
      The group-run declarations once more (§523): one signature per series needs texts that say what
      they cover — the series sentence and the one-off sentence — and a privacy notice that says the
      platform keeps a series' declaration while the signer comes. Open, never blocking: a run keeps
      taking signatures under the text in force, each covering its own date as that text says; done
      by itself once every group-run text in force names `{{series}}`. Only while one is in force.
    */
    if (input.groupRunSeriesTextsCurrent !== null) {
      push("groupRunSeriesTexts", {
        owner: "club",
        state: input.groupRunSeriesTextsCurrent ? "done" : "open",
      });
    }
    /*
      The group-run declarations for a minor (§769): the signing page's «Semnez pentru un minor» waits for a text
      that names `{{minor}}`, in every language, as the race's second signature waits for one that names the
      minor's document (§330). Open, never blocking — an adult signs as before and nothing is refused — and done by
      itself the day every group-run text in force carries the paragraph. Only while one is in force.
    */
    if (input.groupRunMinorTextsCurrent !== null) {
      push("groupRunMinorText", {
        owner: "club",
        state: input.groupRunMinorTextsCurrent ? "done" : "open",
      });
    }
  }

  // Nothing reaches a real person while the site captures mail, and the sandbox that replaces
  // capture reaches five addresses. The detail names the mode, so "not live" is not a mystery.
  // On QA the mode is `allowlist` by rule (§16.4: live is refused outside production), so the
  // row would read "blocking" for ever there and mean nothing. Off production the task is done
  // when the provider is configured at all; the detail still names the mode.
  /*
    Email nothing is carrying (§622): red while a Mailgun-road row has waited past ninety minutes
    stopped with nobody to carry it, a transient refusal keeps a row retrying past six attempts, or a
    message FAILED in the last seven days; green otherwise — the row stays on the list, so the club sees
    the fail-safes are there before it needs them. Its steps name the remedies: the switch, Gmail's cap,
    the refusal that does not pass (the API base, the domain, Mailgun's logs), «Reîncearcă emailurile eșuate» and «Limita pe oră».
  */
  const stoppedOrFailed = input.emailFailSafe.stoppedLong > 0 || input.emailFailSafe.failed > 0 || input.emailFailSafe.retryingLate > 0;
  push("emailFailSafe", {
    owner: "club",
    state: stoppedOrFailed ? "broken" : "done",
    ...(stoppedOrFailed ? { text: "broken" } : {}),
  });

  /*
    A road that has been failing for over an hour (§778): Gmail or Mailgun refusing every message — a revoked app password,
    a closed key, a spent plan — while the other road carries what it can. Red, the club's; the detail names the road and
    its last short code. Green otherwise, and always on the list.
  */
  const failingRoads = input.emailRoads.failing;
  push("emailRoadDown", {
    owner: "club",
    state: failingRoads.length > 0 ? "broken" : "done",
    ...(failingRoads.length > 0 ? { text: "broken", detail: failingRoads.map((entry) => `${entry.road === "gmail" ? "Gmail" : "Mailgun"}${entry.error ? ` (${entry.error})` : ""}`).join(", ") } : {}),
  });
  // A visitor's message no road carried in a day, in the last seven days: its words are deleted, the Administrators were emailed.
  push("relayLost", {
    owner: "club",
    state: input.emailRoads.lostMessages > 0 ? "broken" : "done",
    ...(input.emailRoads.lostMessages > 0 ? { text: "broken", count: input.emailRoads.lostMessages } : {}),
  });

  const emailDone =
    input.emailDeliveryMode === "live" ||
    (input.appEnv !== "production" && input.emailDeliveryMode === "allowlist");
  push("liveEmail", {
    owner: "club",
    state: emailDone ? "done" : "blocking",
    detail: input.emailDeliveryMode === "live" ? undefined : input.emailDeliveryMode,
  });

  // The one developer-owned entry, and it earns its place: when a job stops, no message is sent
  // or no hold expires, and neither failure announces itself on the public site.
  push("scheduler", {
    owner: "developer",
    state: input.staleJobNames.length === 0 ? "done" : "blocking",
    // Carried so the page can name the job rather than say "something is late". A missing
    // monitor and a broken one look identical from here; the job name is what tells them apart.
    detail: input.staleJobNames.join(", ") || undefined,
  });

  // Only while it fails (§324): the retention sweep ran and could not do its work, two runs in a
  // row. Red, the developer's, and never folded into "scheduler", whose steps are about monitors.
  if (input.failingJobNames.length > 0) {
    push("retentionSweep", {
      owner: "developer",
      state: "broken",
      detail: input.failingJobNames.join(", "),
    });
  }

  // Not blocking: one Administrator can run a race alone. It is open because a club with one
  // account is a club whose backoffice goes with that one person's holiday.
  if (input.membershipRequests) push("membershipRequests", { owner: "club", state: "open", count: input.membershipRequests });
  push("inviteStaff", {
    owner: "club",
    state: input.staffCount > 1 ? "done" : "open",
  });

  /**
   * The key behind "Add", tested rather than merely present (§288). For two days the key was set
   * on both projects, authenticated on every call and could create nobody, and the first person
   * to know was a colleague at the sign-in page. So: no key is `open`, with the procedure; a key
   * that answers and cannot see the reader's own account, or that Zitadel refuses, is `broken`,
   * red, with the one step that was missed; a provider that did not answer is `open` with its
   * words and no verdict, because a timeout says nothing about the key.
   */
  if (input.inviteKey.kind !== "inapplicable") {
    const key = input.inviteKey;
    const broken = key.kind === "blind" || key.kind === "refused";
    // The listing's ceiling (§524): a warning, never a verdict on the key — open, with its own words.
    const capped = key.kind === "capped" || (key.kind === "ok" && key.capped === true);
    push("inviteKey", {
      owner: "club",
      state: capped ? "open" : key.kind === "ok" ? "done" : broken ? "broken" : "open",
      text: capped ? "capped" : key.kind === "ok" || key.kind === "unconfigured" ? undefined : key.kind,
      steps: capped ? "howCapped" : broken ? "howBroken" : key.kind === "unreachable" ? "howUnreachable" : undefined,
      detail: key.reason,
    });
  }

  push("publishEvents", {
    owner: "club",
    state: input.publishedEventCount > 0 ? "done" : "open",
  });

  // Only while there is something to destroy (§323): seven to thirty days after an event, open
  // and never blocking, naming the events. There is no "done" to reach — the system cannot see
  // a spreadsheet on somebody's laptop — so the row simply leaves when the window closes.
  if (input.raceDaySheetsDue.length > 0) {
    push("raceDaySheets", {
      owner: "club",
      state: "open",
      detail: input.raceDaySheetsDue.join(", "),
    });
  }

  /*
    Two settings of a coming race that nothing else reminds the club of (§880): the gun time, which the finish
    clock counts from (`raceStartsAt ?? startsAt`), and the age categories, which re-rank the stored places when
    changed after results are entered (§850). One row per race and per setting, open until it is set, done after;
    no race in the window, no row.
  */
  for (const race of input.raceDaySettings ?? []) {
    push("raceGunTime", {
      owner: "club",
      state: race.hasGunTime ? "done" : "open",
      key: `raceGunTime-${race.eventId}`,
      values: { event: race.title },
    });
    push("raceAgeBands", {
      owner: "club",
      state: race.hasAgeBands ? "done" : "open",
      key: `raceAgeBands-${race.eventId}`,
      values: { event: race.title },
    });
  }

  // Not blocking: registrations do not need photos. Open until the bucket exists, because an
  // album page without an upload button is a gallery nobody can fill (BR-REQ-054-01).
  push("mediaStorage", {
    owner: "club",
    state: input.storageConfigured ? "done" : "open",
  });

  // Not blocking either: the form already refuses the dumb bots, and a wrong secret fails open
  // (§205) — nobody is ever refused a registration by this row being red. Open until the two
  // keys exist (§97); broken, red, when they exist and Cloudflare says the secret itself is
  // wrong (§420, finding (10)) — a case the platform used to only log.
  push("botCheck", {
    owner: "club",
    state: input.botCheckHealth === "misconfigured" ? "broken" : input.botCheckConfigured ? "done" : "open",
    text: input.botCheckHealth === "misconfigured" ? "misconfigured" : undefined,
    steps: input.botCheckHealth === "misconfigured" ? "howMisconfigured" : undefined,
  });

  // Built (§99); open until the club names the mailbox, never blocking: the per-event bundle
  // on the event page is the archive meanwhile.
  push("declarationArchiveMail", {
    owner: "club",
    state: input.declarationArchiveConfigured ? "done" : "open",
  });

  // Built (§101), as far as Vercel's API allows; open until the token exists, never blocking. Not where the site runs on Azure.
  if (!input.onAzure) push("vercelUsage", {
    owner: "club",
    state: input.vercelUsageConfigured ? "done" : "open",
  });

  // «Tradu din română» (§464): built; open until DeepL's free key is on the deployment, never
  // blocking — without it the English boxes are written by hand, as before.
  // Since §497 the credit behind the key is read too: it is given once and never refilled, so a
  // key at 80 % of its credit is `open` (amber) with its own sentence and the steps for a new one,
  // and at 95 % — nearly spent or spent — it is `broken` (red): the row is where the club hears it
  // before a press fails, at the same two thresholds Costuri's line uses (`watch`, then `act`).
  // A credit DeepL would not state is «—» with the reason: a refused key or a 456 is red, a
  // DeepL that did not answer leaves the row as it was (translation may still work).
  const reading = input.translationConfigured ? input.translationCredit : null;
  const level = reading?.ok ? reading.credit.level : null;
  const unread = reading && !reading.ok && reading.reason !== "unconfigured" ? reading.reason : null;
  push("translation", {
    owner: "club",
    state: !input.translationConfigured
      ? "open"
      : level === "spent" || level === "low" || unread === "quota" || unread === "refused"
        ? "broken"
        : level === "watch"
          ? "open"
          : "done",
    ...(level === "spent" || level === "low" || level === "watch"
      ? { text: level, steps: "howCredit" }
      : level
        ? { text: "credit" }
        : unread
          ? { text: "creditUnread", ...(unread === "quota" ? { steps: "howCredit" } : {}) }
          : {}),
  });

  // Built (§149); open until the club's Gmail lends the form its app password, never
  // blocking: without it the contact page shows the club's address as a link.
  push("contactForm", {
    owner: "club",
    state: input.contactFormConfigured ? "done" : "open",
  });

  /*
    The domain's renewal (§435). Never blocking — nobody is refused a registration today — but red
    (`broken`) from thirty days out and past the day, because a lapsed domain takes the site, every
    email link and the sending domain down at once; amber (`open`) from ninety; green before that.
    Unset dates are `open` with their own sentence: a reminder nobody configured reminds nobody.
    The expiry and the days left reach the sentence through the page's values, never as `detail`.
  */
  const renewal = input.domainRenewal;
  push("domainRenewal", {
    owner: "club",
    state:
      renewal.status === "unknown" || renewal.status === "soon"
        ? "open"
        : renewal.status === "ok"
          ? "done"
          : "broken",
    text: renewal.status === "unknown" ? "unknown" : renewal.status === "expired" ? "expired" : undefined,
    // Red borrows `broken`'s colour and rank, not its word: the site still resolves until the day.
    label: renewal.status === "urgent" ? "due" : undefined,
  });

  /**
   * The monthly compute-time limit, and this period's spend against it (§335; the owner,
   * 2026-09-23, after $1.09 in two days of Launch: "I want toggles in my admin area, so I can
   * throttle myself when needed"). Not blocking: a limit is a brake the club chooses to pull,
   * not something a registration depends on. `broken` — red — at 80% of the quota is
   * deliberately the same word the invitation key's row uses for "set up and needs a hand
   * today": Neon suspends the whole database at 100%, every page down until the next billing
   * period, and a row that still had time to prevent that must not read as merely `open`.
   *
   * No quota is `open` on every environment, production included: the owner capped both
   * projects on 2026-09-23 ("I want QA to be cheaper and also Prod to be capped, not ok to leave
   * to unlimited"; `SETUP.md` §40), so a project without one is a limit still owed, and the card
   * recommends one with room plus Neon's spending alert. `input.neonQuota === null` — Neon could
   * not be read at all (no key, or no answer) — is `open` too: whether a limit exists is exactly
   * what could not be checked.
   */
  const quota = input.neonQuota?.quotaCuHours ?? null;
  const nearLimit = quota !== null && isNeonQuotaNearLimit(input.neonQuota?.usedCuHours ?? 0, quota);
  /*
    The clock stopped while the door was shut (§657): blocking while a window is open — nobody reaches
    the form by its name — and while the newest left somebody's claim lapsed whom only an Administrator
    can seat; broken while a window's moves are stuck; done otherwise.
  */
  push("unreachableWindow", {
    owner: "club",
    state:
      input.unreachableWindow === "clear"
        ? "done"
        : input.unreachableWindow === "stuck"
          ? "broken"
          : "blocking",
    ...(input.unreachableWindow === "clear" ? {} : { text: input.unreachableWindow }),
  });

  if (!input.onAzure) push("neonLimits", {
    owner: "club",
    state: quota === null ? "open" : nearLimit ? "broken" : "done",
    // `broken` needs its own sentence — the default "todo"/"done" pair cannot say "this is
    // about to suspend the database", which is the one thing this row exists to say in time.
    text: nearLimit ? "broken" : undefined,
  });

  /*
    The retention periods the club has not decided (§803; the owner, 2026-10-16: «cumva mă interesează să țin
    baza de date light long term»). Informational for now and says so: nothing in the system knows a period
    was chosen, so the row stays `open` until the lane that adds the setting turns it off. Never blocking,
    never red — the sweep already deletes on the windows the privacy notice states; what is open is
    whether to shorten them (`docs/PLATFORM.md` § Keeping the database light, long term).
  */
  push("retentionPeriods", { owner: "club", state: input.retentionPeriodsDecided ? "done" : "open" });

  /*
    The club's side of «Email respins» (§671). A club mailbox that refuses the archive copy, the
    confirmation notice or a copy is red until thirty days pass with no refusal; the page's panel says
    what to do per address. Green says «none refused» only when none did: when the only refusals are of
    addresses removed since, it says the panel still lists them, with nothing to do.
  */
  if (input.clubMailboxRefusals !== undefined) {
    push("clubMailboxRefusals", {
      owner: "club",
      state: input.clubMailboxRefusals > 0 ? "broken" : "done",
      ...(input.clubMailboxRefusals > 0
        ? { count: input.clubMailboxRefusals }
        : (input.clubMailboxesRemoved ?? 0) > 0
          ? { text: "doneRemoved" }
          : {}),
    });
  }
  // Mailgun's «Delivered» events do not arrive (§671): only when some left this week and none was reported.
  if (input.deliveryEvidence && input.emailDeliveryMode !== "capture" && input.deliveryEvidence.mailgunSent > 0 && input.deliveryEvidence.delivered === 0) {
    push("deliveryReports", { owner: "club", state: "broken" });
  }
  // One row per race whose participants have an email that asks somebody to act (§671), gone with the last of them.
  for (const event of input.emailAttention ?? []) {
    if (event.count <= 0) continue;
    push("emailAttention", {
      owner: "club",
      state: "open",
      key: `emailAttention-${event.eventId}`,
      values: { event: event.title },
      count: event.count,
      registrationsOf: { eventId: event.eventId, title: event.title },
    });
  }

  /**
   * The queued work (the owner, 2026-09-18: "all the queued work, so I can continue
   * tomorrow"): what was asked and not built yet, or built without the last mile. Static and
   * open — nothing in the system can tell when they are done; whoever finishes one removes it
   * here and records it in `DECISIONS.md`. Developer-owned, so they sort after the club's.
   * Empty since 2026-09-19 (§117, §118); the next ask goes here with its catalogue entry.
   */
  for (const id of BACKLOG) push(id, { owner: "developer", state: "open" });

  return tasks;
}

/** In the order to take them. Each has its title, its "why" and its steps in `Admin.tasks.items`. */
export const BACKLOG: readonly TaskId[] = [];

/** Blocking first, then broken, then open, then done — the order somebody scanning the page needs. */
export function sortTasks(tasks: OwnerTask[]): OwnerTask[] {
  const rank: Record<TaskState, number> = { blocking: 0, broken: 1, open: 2, done: 3 };
  return [...tasks].sort((a, b) => rank[a.state] - rank[b.state]);
}

/** The board's two filters (§150). `undefined` is "all"; a value outside the closed sets never gets here. */
export type TaskFilter = { owner?: TaskOwner; kind?: TaskKind };

/** The rows a filter keeps, in the order given. Both halves combine; an empty filter keeps everything. */
export function filterTasks(tasks: readonly OwnerTask[], filter: TaskFilter): OwnerTask[] {
  return tasks.filter(
    (task) =>
      (filter.owner === undefined || task.owner === filter.owner) &&
      (filter.kind === undefined || task.kind === filter.kind),
  );
}

/**
 * What the counter says: `pending` is everything not done — a blocking row is pending too,
 * only more so — and `done` the rest. Counted over the rows handed in, so the page counts
 * what it shows: a counter that says four while the filter shows two is a counter to distrust.
 */
export function countTasks(tasks: readonly OwnerTask[]): { pending: number; done: number } {
  let done = 0;
  for (const task of tasks) if (task.state === "done") done += 1;
  return { pending: tasks.length - done, done };
}
