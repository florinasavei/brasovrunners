/**
 * Staff roles and what each one may do (AGENTS.md §10.2, §11.2; BR-REQ-051-01, BR-REQ-060-01).
 *
 * Pure functions over plain values: no database, no request, no React. That is what lets the
 * same rules be unit-tested exhaustively and still be the single thing the server asserts on
 * every request. BR-REQ-060-01 criterion 4 is explicit that authorization is asserted at the
 * server rather than in the interface — the backoffice hides buttons as a courtesy, and every
 * one of those buttons is checked again here when its action runs.
 *
 * ## Five roles, and they nest
 *
 * The club asked for a hierarchy, and a hierarchy is what this is: each role can do everything
 * the one below it can, plus one thing more. That single property is worth more than the
 * individual grants — it means a capability is a *threshold* rather than a list of roles, so
 * adding a role later cannot silently drop a permission somebody had, and every rule below
 * reads as one comparison.
 *
 *     CONTRIBUTOR  proposes; edits their own drafts and submits them for approval
 *     MODERATOR    reads the events, the registrations, the export and the bibs; works the queue,
 *                  the desk and the messages to participants — and changes no event (§542)
 *     DEV          the configuration report; no event, no participant list
 *     ADMIN        runs the club: every event (§542), *changing* a registration, publication, the
 *                  legal texts, the team (every role but the top one), the plans and the club's
 *                  settings (§450)
 *     SUPERADMIN   the above, plus the platform settings that can stop the service — the jobs'
 *                  throttle, the database's limits, when email leaves — and the only role that
 *                  makes, changes or removes another Superadministrator (§450)
 *
 * **DEV is the one that is not obvious, so it is written down.** It exists so somebody helping
 * with the platform can read `/devs` and reproduce a problem — fixing an event is the
 * Administrator's since §542, as it is for the Organizer below it. It sits above
 * MODERATOR only so that `canSeeDiagnostics` can be a threshold; it is not a step up in what it
 * may do to the club's participants.
 *
 * **Where the line runs, since §289.** It used to be personal data, with ADMIN on the far side of
 * it. The owner moved it: an Organizer who cannot see the start list cannot organize the race, so
 * MODERATOR reads the whole list, the spreadsheet and the race numbers. What ADMIN keeps is every
 * verb that *changes* a registration — cancel, erase, resend, correct a name, assign or mark the
 * numbers — and publication (§201). Reading against changing is the boundary now, and it is worth
 * defending in the same way the old one was: each of those verbs asserts itself in its own
 * service, never in the interface that hides its button. One mark crossed it since, on the owner's
 * word: the raffle tick (§949), which the Organizer presses too and which moves nothing a
 * registration owns — a predicate of its own, `canSetRaffleMark`, never the reading one — and, at
 * the race-day desk, every desk role presses the same mark, asked first and audited with who
 * (§1020, `canSetRaffleMarkAtDesk`).
 */

/**
 * Seven roles, in rank order (`DECISIONS.md` §103, §524). The names the club sees are in
 * `staff-labels.ts`: the member, the volunteer, the copywriter, the organizer, the developer, the
 * administrator, the superadministrator. The enum keeps `CONTRIBUTOR` for the volunteer
 * because a Postgres enum value is not renamed; what the role *does* changed in §103.
 *
 * **`MEMBER` is below the ladder's first rung, and outside the backoffice (§524).** A club member
 * with a sign-in account: the same Zitadel sign-in and the same `staff_users` allowlist row as a
 * colleague — added on the team page, invited the same way — and nothing of the backoffice. What a
 * member opens is the members' zone, one page of the club's member-only words. `isBackofficeRole`
 * is the line, and `session.ts` draws it at the door: `getCurrentStaffUser` answers null for a
 * member, so every page, action and route that asks for a staff session refuses one exactly as it
 * refuses a stranger, whatever the capability it asks next.
 */
export const STAFF_ROLES = ["MEMBER", "CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN", "SUPERADMIN"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/**
 * The hierarchy itself, and the only place it is written.
 *
 * `session.ts` used to keep a second copy of this to answer the old `requireStaffRole`, which is one
 * rule in two places and exactly what §1.5 forbids. It imports this now.
 */
const RANK: Record<StaffRole, number> = {
  // A member (§524): below the volunteer, so no threshold from the desk up ever includes one.
  MEMBER: 0,
  CONTRIBUTOR: 1,
  COPYWRITER: 2,
  MODERATOR: 3,
  DEV: 4,
  ADMIN: 5,
  SUPERADMIN: 6,
};

/** Whether `role` is at least `minimum` in the hierarchy. Every capability below is one of these. */
export function atLeast(role: StaffRole, minimum: StaffRole): boolean {
  return RANK[role] >= RANK[minimum];
}

/**
 * **Permissions per person, on top of the ladder (§687).**
 *
 * The owner, 2026-10-10: «we need to extend roles and permissions» — a person who runs the members'
 * shop without being an Administrator. Offered a new role or a grant per person, he chose the grant.
 * A rung would not do: the ladder nests (`atLeast`), so a «Responsabil magazin» rung would hand the
 * shop to every role above it or need a third set-shaped gap beside `MAY_EDIT_TEXTS`; one person
 * holds one role, so the colleague who runs the shop could not also be the Organizer; and every
 * later "X without being Administrator" would be one more role.
 *
 * A grant is one named power given to one person (`staff_user_permissions`), whatever their rung.
 * It is read only through the named predicates below — `canManageShop`, `canReadShop` — never by a
 * page or a service asking the set itself, so a page, its action and its service still name one
 * predicate (BR-REQ-060-01).
 */
/**
 * `training.coach` is «Antrenor» (§1162; the owner, 2026-12-29: «îmi trebuie un nou rol de antrenor»), a tick and not a rung
 * for the reason above: the coaches are Administrators and volunteers already, and a person holds one role.
 */
export const STAFF_PERMISSIONS = ["shop.manage", "training.coach"] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

/**
 * Who is asking: the role, and the permissions granted to that person (§687). The session carries
 * both (`session.ts`); a caller that has only the role passes the role. An actor without
 * `permissions` holds none — a forgotten read refuses, it never opens.
 */
export type StaffActor = { readonly role: StaffRole; readonly permissions?: ReadonlySet<StaffPermission> };

/**
 * What every single-role predicate below takes: a bare role — `canX(actor.role)`, as every caller
 * wrote it before §687 — or the actor, which a grant-aware predicate reads the grants of. The door
 * (`requireStaffCapability`) passes the actor, so the same predicate answers at the page, the
 * action and the service.
 */
export type StaffSubject = StaffRole | StaffActor;

/** The role of a subject — the only way a predicate below reads one. */
function roleOf(subject: StaffSubject): StaffRole {
  return typeof subject === "string" ? subject : subject.role;
}

/**
 * The rung from which a permission is part of the role, so nobody needs it granted (§687):
 * «Gestionează magazinul» is the Administrator's and the Superadministrator's since §683.
 */
const IMPLIED_FROM: Record<StaffPermission, StaffRole | null> = {
  "shop.manage": "ADMIN",
  // Nobody's by rank (§1162): the tick is who really coaches, and «Echipa» shows it. An Administrator opens the coach's side without it (`canCoach`).
  "training.coach": null,
};

/** Whether `role` has `permission` by rank alone — «Echipa» draws it ticked and greyed, «inclus în rol». */
export function impliesPermission(role: StaffRole, permission: StaffPermission): boolean {
  const from = IMPLIED_FROM[permission];
  return from !== null && atLeast(role, from);
}

/**
 * **Who may be given a permission (§687):** a backoffice role below the rung that already has it —
 * the volunteer, the Redactor, the Organizer, the Tehnic. Never a club member, who is no staff
 * (§524) and is offered no grant, and never the Administrator or the Superadministrator, whose role
 * already includes it. A grant row a role may not hold — a colleague demoted to member — grants
 * nothing: every read below asks this first.
 */
export function canHoldPermission(role: StaffRole, permission: StaffPermission): boolean {
  return isBackofficeRole(role) && !impliesPermission(role, permission);
}

/**
 * Whether `actor` may tick or untick `permission` on a colleague who holds `targetRole` (§687):
 * whoever manages that colleague (`canManageMember`, §450 — the Administrator every row but a
 * Superadministrator's, the Superadministrator every row), on a role that may hold it. The actor's
 * own row is `canTakePermission`'s to answer.
 */
export function canGrantPermission(actor: StaffSubject, targetRole: StaffRole, permission: StaffPermission): boolean {
  return canManageMember(roleOf(actor), targetRole) && canHoldPermission(targetRole, permission);
}

/**
 * Whether `actor` may tick or untick `permission` on their own row (§1173): «Antrenor» alone, a Superadministrator alone. Only another
 * Superadministrator could give it to them, and the club may have one; they give it to anybody else, so it opens nothing they could not.
 */
export function canTakePermission(actor: StaffSubject, permission: StaffPermission): boolean {
  return permission === "training.coach" && isSuperadmin(roleOf(actor));
}

/**
 * Whether a colleague holds `permission` **by a grant** that counts (§687) — a row their role may
 * hold. What «Echipa» draws a row's tick and chip from; never a door: a door asks the named
 * capability (`canManageShop`), which also counts the rank.
 */
export function holdsGrant(member: StaffActor, permission: StaffPermission): boolean {
  return canHoldPermission(member.role, permission) && (member.permissions?.has(permission) ?? false);
}

/** Whether the subject has `permission`, by rank or by a grant a role of theirs may hold (§687). */
function hasPermission(subject: StaffSubject, permission: StaffPermission): boolean {
  const role = roleOf(subject);
  if (!isBackofficeRole(role)) return false;
  if (impliesPermission(role, permission)) return true;
  return typeof subject !== "string" && holdsGrant(subject, permission);
}

/**
 * **Whether a role is staff at all — the backoffice's line (§524).** Every role from the volunteer
 * up. A member is not: `session.ts` answers "no staff session" for one, so the backoffice, `/devs`,
 * the staff preview and every staff route handler treat a member as signed out.
 */
export function isBackofficeRole(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "CONTRIBUTOR");
}

/**
 * **The members' zone (§524)** — the club's member-only page, behind the sign-in. Every account the
 * club has made: a member, and every colleague, who is a member of the club first.
 */
export function canOpenMembersZone(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "MEMBER");
}

/**
 * **«Antrenor» (§1162)** — writing training plans in the members' zone and reading what the members of one's own plan wrote.
 * By the tick, and from the Administrator up by rank (§1190; the owner, 2027-01-01: «administratorul by default vede tot»). Which plan is
 * whose is the service's question: what the members of a plan write is read by the coach who leads it, never by a rank.
 */
export function canCoach(subject: StaffSubject): boolean {
  return atLeast(roleOf(subject), "ADMIN") || hasPermission(subject, "training.coach");
}

/**
 * Writing the members' pages — the public benefits and the member-only words (§524): words, so the
 * Redactor's and the Administrator's, like «Echipa»'s introduction (§459).
 */
export function canEditMembersPage(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canEditTexts(role);
}

/**
 * Putting «Beneficiile membrilor» on the site, or taking it off (§524): crossing public view, the
 * Administrator's since §201 — the threshold of publishing «Echipa».
 */
export function canPublishMembersPage(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * The members' discount codes (§552): adding one, the code itself, its link and its last day, hiding
 * it, moving it and deleting it — the Administrator's (and the Superadministrator's), who runs the
 * club (§450): a code is the club's word to a partner, not words on a page.
 */
export function canManageDiscountCodes(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * The member tiers (§811): naming the club's levels, putting them in order, hiding and deleting them —
 * the Administrator's (and the Superadministrator's), who runs the club (§450). Giving a member a
 * level is the team page's, so `canManageStaff`'s. A tier is a label and benefits, never a permission:
 * no function in this file reads a member's tier.
 */
export function canManageMemberTiers(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * Whether an account can hold a member tier (§811): a club member's, and nobody else's — a colleague's account
 * holds no level, and a level is a label, not a role. Asked where a level is given or kept; it answers about the
 * account's kind and never reads the level.
 */
export function canHoldMemberTier(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return !isBackofficeRole(role);
}

/**
 * The words around a code (§552) — the partner's name and the description in both languages — the
 * rule of the Membri texts (`canEditMembersPage`, §524): the Redactor's and the Administrator's.
 */
export function canEditDiscountCodeWords(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canEditMembersPage(role);
}

/**
 * **«Magazin» — the members' shop (§683).** The catalogue, the payment words, the recipient of the
 * club's order notice, and every verb on an order — marked paid, handed over, cancelled — are the
 * Administrator's and the Superadministrator's: an order is money the club collects outside the site,
 * the threshold of changing a registration (`canManageRegistrations`).
 *
 * **And, since §687, whoever holds «Gestionează magazinul» (`shop.manage`)** — a volunteer, the
 * Redactor, the Organizer or the Tehnic the Administrator ticked it for on «Echipa». The grant is
 * read only for a backoffice role (`hasPermission` asks `isBackofficeRole` first): a member with a
 * stale row gets nothing.
 */
export function canManageShop(subject: StaffSubject): boolean {
  return hasPermission(subject, "shop.manage");
}

/**
 * Reading the shop — the catalogue, the orders and their CSV — without a verb that changes one: who
 * reads the participant list (`canReadRegistrations`, §289), the Organizer included, and whoever
 * runs the shop (`canManageShop`, a grant included since §687). Otherwise the Tehnic, the Redactor
 * and the volunteer read none of it; an order names a member and what they paid.
 */
export function canReadShop(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canReadRegistrations(role) || canManageShop(subject);
}

/**
 * The ordering member's address beside an order (§683): only for the roles that already read the
 * club's members' and subscribers' addresses (§550, `canSendNewsletter`) — the same rule, read once.
 * **By the role alone (§687):** «Gestionează magazinul» opens the shop's verbs and never an address;
 * a volunteer who runs the shop reads each order's member by name.
 */
export function canSeeShopMemberAddresses(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canSendNewsletter(role);
}

export const EDITORIAL_STATUSES = ["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"] as const;
export type EditorialStatus = (typeof EDITORIAL_STATUSES)[number];

/**
 * Editorial control of what the club publishes: a Moderator and everything above.
 *
 * A Contributor proposes and does not decide, which is the whole difference between the two
 * bottom roles.
 */
export function isEditorial(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "MODERATOR");
}

/**
 * The words of any event and any page, at any status — the title, the description, the rules, the
 * programme, the SEO fields, a page's body — and nothing that is not words: no event setting, no
 * publication, no gallery, no registration (§103).
 *
 * ## The one deliberate gap in the ladder (§207)
 *
 * **This is a set, not a threshold, and it is the only capability in this file that is.** Every
 * other one reads `atLeast(role, …)`, which makes the hierarchy real: a rule written as a list
 * of roles is a rule somebody forgets to add a new role to. So a gap here has to earn itself.
 *
 * The owner, of his two colleagues: "tot ce vreau e ca organizatorul să nu fie și redactor…
 * Redactorul scrie, Organizatorul organizează", and then, asked to confirm the consequence: "da,
 * așa vreau". An Organizer runs the queue and the desk; the event's settings — the date, the
 * place, the route, the capacity, the registration window — are the Administrator's since §542.
 * A Redactor writes the words. Neither does the other's job, and
 * a rank ladder cannot express that — rank would give the Organizer the Redactor's work simply
 * for being above them, which is what the club is asking not to happen.
 *
 * `DEV` is out for the same reason it is out of everything editorial: "Tehnic" is diagnostics,
 * and it sits where it does in the ladder only so that `canSeeDiagnostics` can be a threshold.
 * `ADMIN` and `SUPERADMIN` keep it, because the Administrator is who both of the others ask.
 *
 * The volunteer (`CONTRIBUTOR`) is below all of it: the desk, and only the desk.
 */
const MAY_EDIT_TEXTS: ReadonlySet<StaffRole> = new Set<StaffRole>([
  "COPYWRITER",
  "ADMIN",
  "SUPERADMIN",
]);

export function canEditTexts(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return MAY_EDIT_TEXTS.has(role);
}

/**
 * Content that is live, or has been submitted for someone else to judge, is out of a
 * Contributor's hands (§11.2).
 *
 * The status is the *event's*, not the translation's: publication is one state per event
 * (`DECISIONS.md` §28), so a Contributor's own draft is a draft of an unpublished event. The
 * author is still per translation — somebody who wrote the Romanian half does not thereby own
 * the English one.
 */
export function canEditTranslation(
  role: StaffRole,
  translation: { editorialStatus: EditorialStatus; authorStaffUserId: string | null },
  actorId: string,
): boolean {
  // Since §103 the answer no longer depends on whose draft it is: a copywriter edits every
  // text and a volunteer none. The author stays in the signature because the callers pass it
  // and a future rule — a piece locked while under review, say — would read it.
  void actorId;
  /*
    **Live text is still editorial, and that is a question left open on purpose (§201).**

    §201 made every move that crosses public view an Administrator's. Editing the *words* of an
    already-published page is the remaining way something reaches the public without her, and
    closing it is one line here — `if (isLiveContent(...)) return atLeast(role, "ADMIN")`.

    It is not written, because it would reverse BR-REQ-051-01 criterion 3 in as many words: "a
    copywriter edits live text with the acknowledgement; a volunteer never" (§103). The club
    asked for the *organizer* to be managed by the Administrator, and the organizer sits above
    the copywriter, so the restriction cannot be applied to one without the other. That is a
    decision about how the club works, not about how this function is written, and it waits for
    the club rather than being taken here.

    What stands in the meantime: BR-REQ-051-01 criterion 4's acknowledgement, which the server
    checks, "because a warning the server does not check is a decoration".
  */
  void translation;
  return canEditTexts(role);
}

/**
 * Editing something the public can read right now needs an explicit acknowledgement from the
 * person doing it (BR-REQ-051-01 criterion 4). The interface warns; this is what makes the
 * warning binding, because a warning the server does not check is a decoration.
 */
export function isLiveContent(status: EditorialStatus): boolean {
  return status === "PUBLISHED";
}

/**
 * The editorial workflow of AGENTS.md §11.2:
 *
 *     DRAFT -> IN_REVIEW -> PUBLISHED -> ARCHIVED
 *
 * A table rather than conditionals, because the interesting property is which moves are
 * *absent*: DRAFT never reaches PUBLISHED directly, so nothing goes live without passing a
 * review, and a Contributor appears in exactly one cell.
 *
 * Each row names the *minimum* role, which is what makes the hierarchy real: a rule written as
 * a list of roles is a rule somebody forgets to add a new role to.
 */
type Transition = { from: EditorialStatus; to: EditorialStatus; minimum: StaffRole };

export const TRANSITIONS: readonly Transition[] = [
  // Submit for approval: the one move a copywriter may make (§103).
  { from: "DRAFT", to: "IN_REVIEW", minimum: "COPYWRITER" },
  // Return to the contributor. Nothing public moves, so the organizer still does it.
  { from: "IN_REVIEW", to: "DRAFT", minimum: "MODERATOR" },
  /*
    **Crossing into or out of public view is an Administrator's act since §201.**

    The owner, of his two colleagues: "[colega] e Administrator, [colegul] e Organizator dar poate
    face prostii, deci trebuie manageuit de [ea]". These four rows are the whole of what the public
    can see changing — a page appearing, a page disappearing, a live page being taken down or
    put back — so raising exactly these four is what "nothing the Organizer does goes live on its own"
    means, expressed as the smallest possible change to the table.

    The organizer keeps everything that does not cross that line: writing, submitting, returning
    a draft, archiving something that was never published.
  */
  { from: "IN_REVIEW", to: "PUBLISHED", minimum: "ADMIN" },
  // Unpublish: back to a draft, so the public page 404s again.
  { from: "PUBLISHED", to: "DRAFT", minimum: "ADMIN" },
  { from: "PUBLISHED", to: "ARCHIVED", minimum: "ADMIN" },
  // Neither of these was ever public: a draft and a submission are invisible either way.
  { from: "DRAFT", to: "ARCHIVED", minimum: "MODERATOR" },
  { from: "IN_REVIEW", to: "ARCHIVED", minimum: "MODERATOR" },
  { from: "ARCHIVED", to: "DRAFT", minimum: "MODERATOR" },
] as const;

export function canTransition(
  role: StaffRole,
  from: EditorialStatus,
  to: EditorialStatus,
  isOwnDraft: boolean,
): boolean {
  const transition = TRANSITIONS.find((t) => t.from === from && t.to === to);
  if (!transition || !atLeast(role, transition.minimum)) return false;
  // A copywriter submits any draft, theirs or a colleague's (§103): the reviewer is the
  // organizer either way. `isOwnDraft` stays in the signature for the callers that compute it.
  void isOwnDraft;
  return true;
}

export function allowedTransitions(
  role: StaffRole,
  from: EditorialStatus,
  isOwnDraft: boolean,
): EditorialStatus[] {
  return TRANSITIONS.filter((t) => t.from === from && canTransition(role, from, t.to, isOwnDraft))
    .map((t) => t.to);
}

/**
 * The verbs an event's editor offers (§423): the table's, and «Publică» on a draft for a role
 * that may publish — first, the page's own verb, beside "Trimite spre verificare". The create
 * page's «Creează și publică» (§315) and the list's «Publică» (§351) already take a draft live in
 * one press; the draft's own editor now does too, and the service walks DRAFT → IN_REVIEW →
 * PUBLISHED through the table, so no move leaves it (`publishEvent`). Standing pages and albums
 * keep the plain table.
 */
export function eventEditorTransitions(
  role: StaffRole,
  from: EditorialStatus,
  isOwnDraft: boolean,
): EditorialStatus[] {
  const table = allowedTransitions(role, from, isOwnDraft).filter((to) => canTransitionEvent(role, from, to, isOwnDraft));
  if (from !== "DRAFT" || !canTransitionEvent(role, "IN_REVIEW", "PUBLISHED", isOwnDraft)) return table;
  return ["PUBLISHED", ...table.filter((to) => to !== "PUBLISHED")];
}

/**
 * **An event moves only for somebody who writes it (§542).** The table's answer, and a role that
 * writes the event's words (`canEditTexts`, the Redactor's «Trimite spre verificare») or its
 * settings (`canEditEventFields`, the Administrator). The Organizer and the Tehnic write neither,
 * so they make no move on an event — not a submission, not a return to draft, not an archive —
 * although the table's rows for pages and albums still let them (those are not events).
 */
export function canTransitionEvent(
  role: StaffRole,
  from: EditorialStatus,
  to: EditorialStatus,
  isOwnDraft: boolean,
): boolean {
  if (!canEditTexts(role) && !canEditEventFields(role)) return false;
  return canTransition(role, from, to, isOwnDraft);
}

/**
 * **The event row itself is the Administrator's (§542, amending §103, §204 and §289).** Its
 * times, its place, its route, its capacity, the registration and participation windows, the bib
 * band, its links and pictures, which event the site leads with, a series' dates, the update
 * notice and the cancellation: every save of an event, every one asserted in
 * `content/events/service.ts`.
 *
 * The owner, 2026-09-28: «Organizatorul nu ar trebui să poată edita evenimentele». It had been
 * `isEditorial` — the Organizer configured any event the Administrator created (§204). Now the
 * Organizer reads the event and runs what hangs off it — the registrations list, the export and
 * the numbers (§289), the queue, the race-day desk (§67), the messages to the participants
 * (§364) — and asks the Administrator for every change to the event. A threshold, so the Tehnic,
 * between the two, drops out with the Organizer. The Redactor keeps the words (`canEditTexts`).
 *
 * Pages and albums borrowed this gate for their own settings; they ask `isEditorial` now, so
 * nothing about them moved.
 *
 * **Two exceptions, each amending this one:** an event's «Puncte pe traseu» (§757) — where the
 * water is, by when the last runner passes — are the Organizer's to write too, through their own card
 * and service (`event-checkpoints/domain/checkpoint.ts#canEditCheckpoints`); and the volunteer
 * badges' design (§764), the column `events.badge_design`, is written by whoever runs the volunteers
 * (`canDesignVolunteerBadges`), through its own page and service
 * (`volunteers/badges/badges.ts#saveBadgeDesign`), audited as `event.badge_design_changed`. Both are
 * the preparation on the ground this section left with the Organizer, not the event's settings it
 * took away. The checkpoints reach the public page and the bib; the badges reach only the printed
 * sheet. Every change of either is audited.
 */
export function canEditEventFields(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * **The Administrator creates events (§204).**
 *
 * The owner: "administratorul crează evenimente". It had been the same power as configuring one,
 * on the reasoning that both decide what the club advertises — and the reasoning holds for
 * *configuring*, which stays with the Organizer. Creating is the act that decides there is a
 * race at all, and since the registration block is part of the same row, it decides whether the
 * club takes entries. That is the club's decision, not the organizer's preparation of it.
 *
 * Since §542 the Organizer does not configure one either (`canEditEventFields`): they open an
 * event the Administrator created to read it and to run its queue and its desk.
 */
export function canCreateEvent(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/** A page is words; a copywriter starts one as a draft. Deleting and ordering stay editorial. */
export function canCreatePage(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canEditTexts(role);
}

/**
 * **«Echipa» — the team page's cards (§459).** A card is words and a photograph, so it is the
 * Redactor's and the Administrator's, like a page's text: adding one, writing it, putting its
 * photo, moving it, and deleting one that is not on the site. A new card starts hidden.
 */
export function canEditTeamPage(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canEditTexts(role);
}

/**
 * Showing a card on the site, or taking one off it — and deleting one that is on it — is the act
 * of crossing public view, which is the Administrator's since §201: the same threshold as
 * publishing a page, so nothing the Redactor writes goes up on its own.
 */
export function canShowTeamMember(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * **«Întrebări frecvente» — the FAQ page's questions (§525).** A question and its answer are
 * words, so writing, moving and deleting a hidden one is the Redactor's and the Administrator's,
 * as a team card is (§459).
 */
export function canEditFaqPage(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canEditTexts(role);
}

/**
 * Showing a question on the site, taking it off, deleting one that is on it, and publishing the
 * page: crossing public view, the Administrator's since §201 — «Echipa»'s threshold.
 */
export function canShowFaqItem(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * «Unelte» on the site or off it, and which of its tools it shows (§926): crossing public view, the Administrator's —
 * «Întrebări frecvente»'s threshold (§201).
 */
export function canPublishToolsPage(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/** «Statistici» on the site or off it (§1134): crossing public view, the Administrator's — «Unelte»'s threshold (§201). */
export function canPublishStatisticsPage(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * **«Despre noi» — the about page's two texts (§1063).** The club's words about itself and its «Rădăcini»: the Redactor's
 * and the Administrator's, as a standing page's text is. The facts «Rădăcini» opens with are the association's records,
 * never typed here.
 */
export function canEditAboutPage(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canEditTexts(role);
}

/** «Despre noi» on the site or off it: crossing public view, the Administrator's — «Întrebări frecvente»'s threshold (§201). */
export function canPublishAboutPage(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * Deleting is the one editorial action that destroys rather than moves, so it starts at ADMIN.
 * Archiving is what an event that happened gets; deletion is for a row that should never have
 * existed. An event with any registration against it is refused outright by the service,
 * whoever asks.
 */
export function canDeleteEvent(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * **An event as a JSON file — taking one out and bringing one in (§751).** Exporting reads a whole
 * event's configuration out of the database, importing writes one in, as a draft or over an event:
 * both are the Administrator's, the rung that creates and configures events (`canCreateEvent`,
 * `canEditEventFields`). Written as the conjunction of the two so that if either boundary ever moves,
 * this moves with it rather than keeping the old one, as `canHardDeleteEvent` does.
 */
export function canTransferEvents(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canCreateEvent(role) && canEditEventFields(role);
}

/**
 * Erasing an event **and everyone registered for it** — the hard delete (BR-REQ-037-06,
 * BR-REQ-060-01).
 *
 * Two powers at once, so it asks for both: it destroys club content (`canDeleteEvent`) and it
 * destroys participant data (`canManageRegistrations`). Writing it as the conjunction rather
 * than as `atLeast(role, "ADMIN")` is not decoration — it means that if either boundary is
 * ever moved, this moves with it instead of quietly keeping the old one.
 *
 * **Why not SUPERADMIN.** The tempting answer is "the most destructive verb belongs to the
 * highest role", and it is the wrong one. SUPERADMIN is defined by the platform — the settings
 * that can stop the service for everybody (`canManagePlatform`, §450) — and by who may join it;
 * it is deliberately *not* a tier for everything that destroys club data. The club's own data is
 * the Administrator's to run, and that line is ADMIN (see the header of this file). An Administrator may already erase every registration on an
 * event, one at a time, and then delete the event: gating the single-step version behind a
 * higher role would not protect one row, it would only make the safe path slower than the
 * unsafe one. What actually protects the data is the confirmation the service demands — the
 * event's exact title typed by hand, and a reason — the audit rows it leaves, and the fact
 * that this verb is absent from every bulk control.
 */
export function canHardDeleteEvent(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canDeleteEvent(role) && canManageRegistrations(role);
}

/**
 * **Reading who signed up (§289).**
 *
 * The owner, of his Organizer: "ca si organizator ar trebui sa vad cine s-a inscris!", and then
 * "organizer should also be able to see BIDs and export them". Asked how far it should go, he
 * chose the whole list — the addresses, the telephone numbers, the identity document, the signed
 * declarations and the spreadsheet — and no verb: no cancel, no erasure, no resend.
 *
 * That is a real narrowing of §10.2, which reserved "registrations, participants, waitlist…
 * exports" to the Administrator, and it is written here rather than argued twice because the
 * reason is the job: an Organizer who cannot see the start list cannot organize the race. What
 * the boundary between the two roles now means is **reading against changing**, not the data
 * itself — the Administrator is still the only one who cancels a place, erases a row, resends a
 * message or corrects a name, and each of those is asserted in its own service (BR-REQ-060-01).
 *
 * **This predicate answers reading, and a write never asks it (§953).** It said for a while that
 * the Organizer has no verb on a registration, and §949 then gave the Organizer one: the raffle
 * tick. That one write has a predicate of its own, `canSetRaffleMark` below — the same people, by
 * this function — as the notes have `canKeepRegistrationNotes`: a service that changes something
 * names the predicate for that change, so «may read the list» is never what authorizes a write.
 *
 * ## The second deliberate gap in the ladder, and it is `DEV`
 *
 * **A set, not a threshold**, which this file allows only where the gap earns itself (see
 * `MAY_EDIT_TEXTS`). It does here, for the one reason `DEV` exists at all: it is the role the
 * club can give somebody helping with the platform, and §38 and `roles.test.ts` both say in as
 * many words that such a person never receives the participant list. `DEV` outranks `MODERATOR`
 * only so that `canSeeDiagnostics` can be written as a threshold — it is not a step up in what a
 * role may know about a person, and a threshold here would quietly have made it one.
 *
 * The volunteer stays out too: `CONTRIBUTOR` gets the desk, which shows one runner at a time by
 * name with a state and a number and never an address (`AGENTS.md` §15.11).
 */
const MAY_READ_REGISTRATIONS: ReadonlySet<StaffRole> = new Set<StaffRole>([
  "MODERATOR",
  "ADMIN",
  "SUPERADMIN",
]);

export function canReadRegistrations(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return MAY_READ_REGISTRATIONS.has(role);
}

/**
 * **Internal notes on a registration (§777, amending §289 and §67).**
 *
 * The owner, 2026-10-15: «ca și Admins, trebuie să putem lăsa comentarii pe fiecare înscriere în parte,
 * doar pentru organizatori și administratori». The Organizer, the Administrator and the Superadministrator
 * read the notes of a registration and write them; the Tehnic role (`DEV`), the volunteer and the member
 * get nothing — not the card, not the count on the list, not an action that answers.
 *
 * **An explicit exception to §289's «reading against changing», and the reason it is one:** a note changes
 * nothing *on the registration* — no state, no place, no number, no answer — because a note is not
 * the registration, it is what the organizers say to each other about it. It is the same set as reading the
 * registrations (`MAY_READ_REGISTRATIONS`) because nobody who may not read a person may read what is said
 * about them; it is a predicate of its own so that «may read the list» and «may keep notes» can move apart
 * without a page asking one when it means the other (BR-REQ-060-01).
 *
 * Deleting a note is narrower and is the service's to decide: its author, or whoever changes
 * registrations (`canManageRegistrations`).
 */
export function canKeepRegistrationNotes(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return MAY_READ_REGISTRATIONS.has(role);
}

/**
 * **«Participă la tombolă» on a registration (§949, amending §289): the one thing the Organizer changes on a
 * registration.**
 *
 * The owner, 2026-11-16: «toată lumea poate participa la tombolă dar doar adminul și organizatorul pot bifa și
 * vedea asta». Whoever reads the registrations takes a registration off the raffle's list of its event, or puts
 * it back: the Organizer, the Administrator and the Superadministrator. The Tehnic role, the Redactor, the desk
 * Volunteer and a member are out, as they are out of the list. §289 gave the Organizer the list to read and
 * nothing on it to change; §949 amends it for this one tick, because the raffle is the organizers' own to run
 * and the tick moves nothing a registration owns — no state, no place, no number, no answer, no count, no email
 * (the tick's own service asserts this predicate again). Every other change to a registration is still
 * `canManageRegistrations`.
 *
 * **Why a predicate of its own, and why written as the readers' (§953).** §949 authorized the tick with
 * `canReadRegistrations`, so a write hid behind the predicate this file said grants none. Named, «may read the
 * list» and «may tick the raffle» are two questions a page, an action and a service ask apart (BR-REQ-060-01),
 * as `canKeepRegistrationNotes` keeps the notes apart. Written as `canReadRegistrations` rather than as a list
 * of roles, so moving who reads the list moves who ticks with it, and nobody ever ticks a registration they may
 * not read. The volunteers' own tick is `canManageVolunteers`: the same people, by the same function.
 *
 * **The tick on the registrations' list and page, not the desk's press (§1020).** At the race-day desk the same mark
 * has a door of its own for every desk role, asked first and audited with who — `canSetRaffleMarkAtDesk` below. This
 * predicate still answers the organizers' tick alone (`setRegistrationRaffleAction`, `raffle-mark.ts#setRegistrationInRaffle`),
 * and the desk's press never asks it.
 */
export function canSetRaffleMark(subject: StaffSubject): boolean {
  return canReadRegistrations(subject);
}

/**
 * **«Scoate de la tombolă» / «Pune înapoi la tombolă» at the race-day desk (§1020, amending §949 and §953 for the desk).**
 *
 * The owner, 2026-11-20: «La fel cum pot marca pe cineva să apară public ar trebui să pot să-l scot de la tombolă ca și
 * voluntar dar să fie cu extra confirmare și cu logarea în aplicație cu ce voluntar a decis că X nu participă la tombolă,
 * spre exemplu e posibil că unele elite să nu participe la tombolă». So **every staff role that works the desk**
 * (`canWorkTheDesk`: the desk Volunteer, the Redactor, the Organizer, Tehnic and the Administrators) takes a registration off
 * the event's raffle, or puts it back, on the desk's raffle line — under a row of the desk's list and on the scanned
 * person's view — written as that function so the two lines move together; never a member, who is no staff (§524).
 *
 * The same mark as the organizers' tick («Participă la tombolă»), so it moves nothing else either: no state, place,
 * number, count, email or public page, and the person is not told. What the desk adds is the question and the record:
 * the line asks first, naming the person and the number, and the one audit row carries the staff member and
 * `door: "desk"`, which «Ziua cursei» → «Jurnal» and the registration's own timeline read back. A predicate of its own —
 * never `canSetRaffleMark`, which stays the organizers' tick on the lists, nor `canWorkTheDesk` asked by name — so «may
 * work the desk» and «may take a runner off the raffle there» are two questions a page, an action and a service ask apart
 * (BR-REQ-060-01). Asserted by `checkin/raffle-actions.ts#raffleDeskExclusionAction` and again by
 * `raffle-mark.ts#setRegistrationInRaffleAtDesk`; a hidden button is not a permission.
 */
export function canSetRaffleMarkAtDesk(subject: StaffSubject): boolean {
  return canWorkTheDesk(subject);
}

/**
 * **Writing to an event's participants in the club's own words (§364)** — "Trimite un mesaj
 * participanților": bad weather, a changed start, anything the organizer has to tell the people
 * registered for one event.
 *
 * Whoever holds editorial control (`isEditorial`) and may also read who they are
 * (`canReadRegistrations`) — so the Organizer, the Administrator and the Superadministrator.
 * Written as the conjunction rather than as a new list, so that moving either boundary moves this
 * with it. It read `canEditEventFields` until §542 made the event row the Administrator's; the
 * Organizer keeps the message, which is an act on the list, not on the event.
 *
 * **The Tehnic role is out on purpose** (§364): this is a message on its own, of whatever was
 * typed, to a group the sender picks from the registrations' states — an act on the participant
 * list, and `DEV` is the role that never receives it (§38, §289). The §331 update and
 * cancellation notices ride on a save of the event, so since §542 they are the Administrator's
 * alone (`canEditEventFields`). The volunteer and the Redactor are out as they are out of the
 * participant list.
 */
export function canMessageParticipants(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return isEditorial(role) && canReadRegistrations(role);
}

/**
 * **Sending the newsletter (§445)** — a message the club writes to every subscriber of one topic.
 * The same people who may write to an event's participants (§364): the Organizer, the
 * Administrator and the Superadministrator — it is the club speaking to people who asked to hear
 * from it, the organizer's own kind of act. Since §550 these roles also read the «Abonați» list —
 * every address — and download its CSV. Removing an address — «Dezabonează» on a row, and the
 * typed-address withdrawal (the notice's "or by writing to us") — is the Administrator's, as the
 * "Anunță-mă" list's withdrawal is (§146), through `canManageRegistrations`.
 */
export function canSendNewsletter(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canMessageParticipants(role);
}

/**
 * **«Descarcă lista pentru sponsori» (§570)** — the minimal file the club gives its partners: the
 * first name, the last name, the address, the event and the moment of the yes to «oferte și
 * beneficii». Whoever reads the participant list (`canReadRegistrations`): the Organizer, the
 * Administrator and the Superadministrator — the owner's "Organizer and Administrator only". The
 * Tehnic role is out, as it is out of the list itself (§289); the volunteer, the Redactor and a
 * member likewise. Asserted in the route and in the read, never by hiding the button.
 */
export function canExportSponsorList(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canReadRegistrations(role);
}

/**
 * **An event's volunteers (§754)** — the roles the club defines for one race and the people who offered
 * to help or whom the club entered, with their name, address and telephone number: reading and writing
 * are one set, **the Organizer, the Administrator and the Superadministrator** — whoever reads the
 * participant list (`canReadRegistrations`), written as that function so moving the line moves both.
 * The Tehnic role is out (a volunteer's address is personal data, and `DEV` never receives it, §289), and
 * so are the Redactor, the desk Volunteer (`CONTRIBUTOR` — an account, not one of the event's volunteers,
 * who have none) and a member. Unlike a registration (§289), the Organizer writes here too: a volunteer
 * holds no place and binds no declaration. Asserted in the service, the actions and the export
 * route, never by hiding the card.
 */
export function canManageVolunteers(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canReadRegistrations(role);
}

/**
 * **A race's results (§808)** — «Clasament»: entering the times, importing them from a CSV and ranking them.
 * Whoever reads the participant list (`canReadRegistrations`): **the Organizer, the Administrator and the
 * Superadministrator**, written as that function so moving the line moves both. Like the volunteers (§754) and
 * unlike a registration (§289), the Organizer writes here too: a result is the race's own record, typed by whoever
 * ran the finish line, and changes no registration — no state, no place, no number, no answer. The Tehnic role
 * (`DEV`, who never receives a participant's name, §289), the Redactor, the desk Volunteer and a member are out.
 * Asserted in the page, the actions, the service and the export route, never by hiding the link.
 */
export function canEnterResults(subject: StaffSubject): boolean {
  return canReadRegistrations(subject);
}

/**
 * **Recording a finish at the line (§986, amending §850)** — «Cronometrare», «Ziua cursei»'s timing page: a race number
 * typed, or an elite's button pressed, as the runner crosses, and the press's own «Anulează» for ten minutes. The owner,
 * 2026-11-18, three days before the race: «trebuie să am un mod ușor și eficient de a cronometra pentru voluntari», and,
 * asked who: the desk's volunteers too. So **every staff role that works the desk** (`canWorkTheDesk`: the desk Volunteer,
 * the Redactor, the Organizer, Tehnic and the Administrators), written as that function so the two lines move together;
 * never a member, who is no staff (§524). A press sees what the desk already sees — a number, a name, a time — never an
 * address. Everything else about a result stays `canEnterResults`': «Start», correcting, deleting, importing and reading
 * «Clasament», and its «Istoricul sosirilor». Asserted in the page, both actions and again in the service (BR-REQ-060-01).
 */
export function canRecordFinishes(subject: StaffSubject): boolean {
  return canWorkTheDesk(subject);
}

/**
 * **«Ziua cursei» → «Tombolă» (§1014, amending §984's gate)** — an event's raffle tab: everybody of its three groups by the
 * number, whether each takes part and whether they were there, the four filters, and the desk's «Înscrie la tombolă» for a
 * runner who accepted the rules. The owner, 2026-11-20: «voluntarii logați nu văd tabul de Tombolă, doar adminii și organizatorii
 * văd acest tab». So **every staff role that works the desk** (`canWorkTheDesk`: the desk Volunteer, the Redactor, the Organizer,
 * Tehnic and the Administrators), written as that function so the two lines move together; never a member, who is no staff
 * (§524). The tab shows what the desk shows — a name, a number, a group, a state — and whether each was there, never an address,
 * an email or a telephone. What stays the organizers' (`volunteers/raffle-list.ts#canTakeRaffleList`): the two files, whose names
 * leave the site, taking a person out or putting them back, deleting a sign-up, an elite line's ticks, signing up a volunteer or a
 * line of the elite list, how and when each person signed up, and saying «scos de organizatori». Asserted in the tab's entry, the
 * page, the roster's read, the desk's sign-up action and its service (BR-REQ-060-01).
 */
export function canReadRaffle(subject: StaffSubject): boolean {
  return canWorkTheDesk(subject);
}

/**
 * **«Ziua cursei» → «Jurnal» (§996)** — who scanned a runner's code, who marked a runner present or took it back and who ticked a
 * volunteer «Prezent», for one event, newest first, with how many each staff account did. The owner, 2026-11-19: «vreau si tracing
 * pentru voluntarim [voluntari] gen cine a scanat, cine a marcat prezent». Whoever reads the participant list (`canReadRegistrations`): **the
 * Organizer, the Administrator and the Superadministrator**, written as that function so moving the line moves both — the log names
 * every runner and volunteer of the event beside the colleague who acted. The desk's other roles (the desk Volunteer, the Redactor,
 * Tehnic) work the desk and are named in the log, but read none of it: the tab is not drawn for them and the page is the 404 an
 * unknown page gets (BR-REQ-060-01); a member is no staff (§524). Reading only: nothing on the page changes anything.
 */
export function canReadRaceDayJournal(subject: StaffSubject): boolean {
  return canReadRegistrations(subject);
}

/**
 * **«Ziua cursei» → «Declarații» (§1018)** — every signed declaration of one event on one page: each registration that holds one,
 * by state, its number, its name, when and how it was signed, the version, the fingerprint, and the links to its PDF and to the
 * registration. Whoever reads the participant list (`canReadRegistrations`): **the Organizer, the Administrator and the
 * Superadministrator**, written as that function so moving the line moves both — the declarations are part of the list they read
 * already (§289), each one a link to the PDF route that asserts the same and records every download. The desk's other roles (the
 * desk Volunteer, the Redactor, Tehnic) are drawn no tab and meet the 404 an unknown page gets (BR-REQ-060-01); a member is no staff
 * (§524). Reading only: nothing on the page changes anything, and no identity document is on it — that stays in the PDF.
 */
export function canReadRaceDayDeclarations(subject: StaffSubject): boolean {
  return canReadRegistrations(subject);
}

/**
 * **Entering somebody at the race-day desk (§1025, amending §67 for the desk's walk-ins)** — «Adaugă pe cineva» on «Prezența»,
 * the staff entry it opens (`admin/registrations/new`) and that entry's action and service. The owner, 2026-11-20: «Si voluntarii
 * nu pot adauga pe cineva, doar organizatorii si administratorii pot». Whoever reads the participant list (`canReadRegistrations`):
 * **the Organizer, the Administrator and the Superadministrator**, written as that function so moving the line moves both (§953) —
 * the entry writes a person's name, address and answers onto the list those three read. The desk's other
 * roles (the desk Volunteer, the Redactor, Tehnic) keep every other desk verb — the paper confirmation, a number by hand, «Marchează
 * prezent», the raffle sign-up — and, for somebody who is not on the list, read in the button's place that an organizer adds them:
 * the button is not drawn for them, the page is the 404 an unknown page gets and the action and the service refuse (FORBIDDEN,
 * BR-REQ-060-01). A member is no staff (§524). The Administrators' own entry from the registrations list asks the same predicate.
 */
export function canEnterAtDesk(subject: StaffSubject): boolean {
  return canReadRegistrations(subject);
}

/**
 * **Publishing a race's results (§808)** — «Clasamentul e public pe pagina evenimentului»: the disclosure itself,
 * like the public participant list's switch (§201) and unlike the entering. **The Administrator and the
 * Superadministrator** alone (`canManageRegistrations`: whoever decides what the club tells the public about the
 * people it registered); the Organizer enters and reads the results and cannot make them public. Asserted in the
 * service and the action; the page draws the tick as a courtesy.
 */
export function canPublishResults(subject: StaffSubject): boolean {
  return canManageRegistrations(subject);
}

/**
 * **«Resetează clasamentul» (§997)** — a race's whole list wiped before the start: every result, its time, state and note, every
 * runner typed by hand, and the gun pressed on «Cronometrare», so race day starts from zero after the trial runs. The results'
 * one destructive verb over the whole list, so **the Administrator and the Superadministrator** alone — whoever makes the results
 * public (`canPublishResults`), written as that function so the two lines move together. The Organizer enters, imports and deletes
 * a row at a time and does not wipe the list; the Tehnic role, the Redactor, the desk Volunteer and a member are out. Asserted in
 * the service and the action; the page draws the card for nobody else.
 */
export function canResetResults(subject: StaffSubject): boolean {
  return canPublishResults(subject);
}

/**
 * **An event's volunteer badges (§764)** — «Ecusoane pentru voluntari»: designing the badge, giving each
 * role its band's colour and downloading the sheet. Whoever runs the event's volunteers
 * (`canManageVolunteers`): the Organizer, the Administrator and the Superadministrator — the owner's three
 * for this page — written as that function so the two lines move together. A badge carries no person's
 * data, but the page reads the roles the volunteers' card defines and is the same people's work. The
 * Tehnic role, the Redactor, the desk Volunteer and a member are out. Asserted in the page, the actions,
 * the service and both routes, never by hiding the link. The design is a column of the event's row: the
 * second exception `canEditEventFields` names to §542.
 */
export function canDesignVolunteerBadges(subject: StaffSubject): boolean {
  return canManageVolunteers(subject);
}

/**
 * «Tradu din română» (§464): whoever writes words the club publishes or sends — the Redactor's
 * texts (`canEditTexts`) and the Organizer's notes, reasons and messages to the participants
 * (`canMessageParticipants`). So the Redactor, the Organizer, the Administrator and the
 * Superadministrator, and a person holding the shop grant (§687); never a volunteer without it, and never
 * Tehnic, who writes no text of the club's.
 *
 * The press saves nothing — it fills a box in the browser, and the save that follows asserts its
 * own right to that box — so this gate guards the club's translation allowance, not a text.
 */
export function canTranslateTexts(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  // And whoever holds «Gestionează magazinul» (§687): the shop's forms carry the button, and a grant
  // that wrote the words may translate them. By the grant itself, never by a role.
  // A coach too (§1162), whose plans are written in Romanian and read in both languages.
  return canEditTexts(role) || canMessageParticipants(role) || hasPermission(subject, "shop.manage") || canCoach(subject);
}

/**
 * Changing a registration: cancel, erase, resend, correct a name, assign or mark the race
 * numbers, fill a queue with test rows, send the thank-you. The Administrator's, and it is where
 * the line between the two roles now sits (§289) — reading is `canReadRegistrations`. The one
 * change to a registration that is not here is the raffle tick (§949, `canSetRaffleMark`), and its
 * door at the desk (§1020, `canSetRaffleMarkAtDesk`).
 *
 * Split out from `canManageStaff`, which every one of these screens used to call. They are two
 * different powers, and they are kept apart although both are the Administrator's since §450:
 * changing a registration and deciding who is on the staff may move apart again.
 */
export function canManageRegistrations(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * The race-day desk (BR-REQ-037-07, BR-REQ-037-08; `DECISIONS.md` §67): every staff session.
 *
 * Entering somebody who is not on the list — «Adaugă pe cineva» — is narrower since §1025: the
 * Organizer's and the Administrators' (`canEnterAtDesk`); every other desk role calls one of them.
 *
 * A volunteer handing out numbers is the lowest staff role — CONTRIBUTOR; a member is no staff
 * at all (§524) and has no desk — and the desk is
 * open to them because a desk sees one runner at a time: the person standing in front of it,
 * by name, with a number and a check-in state. It never sees an address, the export, or the
 * cancel and erase verbs, which stay behind `canManageRegistrations`. What the desk *can* do
 * is everything that gets that one runner their number when the normal path failed — no
 * email arrived, no QR to show: confirm them on a paper
 * declaration, give them a number by hand, check them in. Each of those is audited under the
 * volunteer's own id. So is taking a runner off the event's raffle or putting them back, asked
 * first (§1020) — a predicate of its own, `canSetRaffleMarkAtDesk`, written as this one.
 */
export function canWorkTheDesk(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "CONTRIBUTOR");
}

/**
 * **«PR Kit» (§1015, narrowed by §1097)** — the club's logo files, the sticker sheets and the YouTube poster: the Organizer and the
 * Administrators. The owner, 2026-12-09: «Volunteers should not be able to see the PR kit, just the admins and organizers» — said
 * as the kit came to hold the club's new logo, which stays private while its trademark is examined. So not the desk Volunteer, the
 * Redactor or the Tehnic, who had it since §1015 («even the volunteers can do that»): a set, not a threshold, since the Tehnic sits
 * between the Organizer and the Administrator on the ladder. The page, the tab and every route of the kit ask it
 * (`admin/pr-kit/page.tsx`, `modules/pr-kit/http.ts`), never a hidden link alone (BR-REQ-060-01).
 */
export function canOpenPrKit(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return role === "MODERATOR" || atLeast(role, "ADMIN");
}

/**
 * **«Poze private» (§1145)** — the club's originals, the faces whole and the hour and place a camera writes in its files still in them: the
 * Administrators', whoever else works in the gallery. The tab, the page, its two deletions and the route that takes and hands out every
 * file each ask it (BR-REQ-060-01).
 */
export function canKeepPrivatePhotos(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * **«SEO» (`/admin/seo`)** — what Google Search Console knows of the club's site: the searches it was shown for, the clicks,
 * the position and the pages, read-only (the owner, 2026-12-11: «under admin I wanna have SEO»); and «Vizitatori»
 * (`/admin/seo/visits`, §1126), how many visits the site had, read-only as well. The Organizer and the
 * Administrators, as «PR Kit»: the people who speak for the club outside it. Not the platform's helper: what the public
 * searches is the club's to read.
 */
export function canReadSeo(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return role === "MODERATOR" || atLeast(role, "ADMIN");
}

/**
 * **Recording a runner's spoken wish to appear by name, at the desk (§1017, amending §143, §910, §1004)** — the desk row's eye
 * pressed: «Anonim» → «Cu nume» when the person standing at the table says they want their name on the public list and in the
 * results, and «Cu nume» → «Anonim» when they ask to be taken off. The owner, 2026-11-20: «dacă cineva are semnul ăsta de
 * „Anonim” trebuie să îl pot schimba în „Cu nume” la click, dar cu acordul lor». **Every staff role that works the desk**
 * (`canWorkTheDesk`: the desk Volunteer, the Redactor, the Organizer, Tehnic and the Administrators), written as that function so
 * the two lines move together — the volunteer is the one who hears it; never a member, who is no staff (§524).
 *
 * It is the person's own wish, recorded as theirs: asked first, one audit row naming who recorded it, and the person emailed at
 * once with the one-tap way back — no staff member decides it, and nothing else of a registration changes. A name the club hid
 * (§910) stays hidden. Asserted in the action and again in the service (BR-REQ-060-01); the row draws the press as a courtesy.
 */
export function canRecordListWishAtDesk(subject: StaffSubject): boolean {
  return canWorkTheDesk(subject);
}

/**
 * Filling an event's queue with synthetic registrations reaches `registrations` and
 * `participants`, so it sits on the same side of the line as reading them. The environment is
 * the other half of the gate: never in production, refused twice.
 */
export function canManageTestRegistrations(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * The configuration report at `/devs` (BR-REQ-090-04).
 *
 * From DEV up, and deliberately below ADMIN: it names which variables are set, never a value
 * and never anything about a participant, so it is the one screen a technical helper can be
 * given without also being given the club's participant list.
 */
export function canSeeDiagnostics(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "DEV");
}

/**
 * **The team is the Administrator's (§450).** Who is here, and as what: adding a colleague,
 * changing a role, resending an invitation, a password link, switching an account off, taking
 * access away.
 *
 * The owner: "I will make [the Administrator] superadministrator but later administrators should manage
 * everything; superadministrator is more like administrator + platform configs that can break
 * stuff (throttling, etc)". It had been the Superadministrator's alone, on the reasoning that a
 * role able to grant itself a higher one makes every rule above it decorative. That reasoning
 * still holds, and it is kept where it bites: `canAssignRole` and `canManageMember` below. An
 * Administrator manages every colleague *up to their own rank* — never makes a
 * Superadministrator, never changes or removes one — and the service refuses their own row, so
 * an Administrator promotes nobody above their own rank and cannot promote themselves.
 */
export function canManageStaff(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * Whether `actor` may give somebody `role` — on an invitation or a role change (§450).
 *
 * Everything but the top of the ladder is an Administrator's to give; the Superadministrator is
 * made only by another Superadministrator, because it is the one role whose settings can stop
 * the service, and the one role an Administrator could otherwise hand themselves through a
 * colleague's account.
 */
export function canAssignRole(actor: StaffRole, role: StaffRole): boolean {
  if (!canManageStaff(actor)) return false;
  return isSuperadmin(role) ? isSuperadmin(actor) : true;
}

/**
 * Whether `actor` may act on a colleague who currently holds `target` — change their role,
 * resend their invitation, send a password link, switch the account off, take access away
 * (§450). A Superadministrator's row is a Superadministrator's to touch: an Administrator who
 * could switch off the owner's account could lock the platform's settings away from everybody.
 */
export function canManageMember(actor: StaffRole, target: StaffRole): boolean {
  if (!canManageStaff(actor)) return false;
  return isSuperadmin(target) ? isSuperadmin(actor) : true;
}

/**
 * Whether `role` is the top of the ladder — the one a team page protects, and the one the
 * service counts so the last of them is never demoted or removed (§450). Named here so no call
 * site compares a role to a string of its own (`tests/unit/staff/no-raw-role-checks.test.ts`).
 */
export function isSuperadmin(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return role === "SUPERADMIN";
}

/** The roles `actor` may give, in rank order — what the team page's selects offer (§450). */
export function assignableRoles(actor: StaffRole): StaffRole[] {
  return STAFF_ROLES.filter((role) => canAssignRole(actor, role));
}

/**
 * **The club's legal texts are the Administrator's (§450)** — writing a version, approving it,
 * the one-press approval of the platform's texts, withdrawing and deleting one.
 *
 * They had been the Superadministrator's, riding on `canManageStaff` ("only the role that already
 * administers staff may write the club's legal text"). The Administrator runs the club, and the
 * texts are the club's own commitments, not a platform setting: an approved text is still never
 * rewritten, approval is still one-way, and deleting an approved version still asks for the typed
 * phrase and a reason — those guards are in `legal-documents/service.ts`, not in a rank.
 */
export function canWriteLegalTexts(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * **Who accepts the team's undertaking before the backoffice opens (§1006; the owner, 2026-11-19: «Voluntarii trebuie să
 * semneze acordul GDPR când intră în platformă»)** — every backoffice role below the Administrator: the volunteer, the Redactor,
 * the Organizer and the Tehnic, each of whom sees some of the participants', volunteers' or members' data under the club's
 * authority (GDPR art. 29, 32(4)). Not the Administrator or the Superadministrator, who run the club and approve the text
 * itself; and never a club member, who has no backoffice at all (§524). The gate asks this first, so an Administrator's
 * request reads nothing more (`session.ts`).
 */
export function mustAcceptTeamAgreement(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return isBackofficeRole(role) && !atLeast(role, "ADMIN");
}

/**
 * **The platform settings that can stop the service — the Superadministrator's (§450).**
 *
 * What makes a Superadministrator more than an Administrator: a setting whose wrong value takes
 * the site down or holds every message back, for every participant at once —
 *
 *     "Cât de des verifică site-ul"   the jobs' throttle (§334): a long interval delays every
 *                                       hand-over of a place and every email the jobs send
 *     "Limitele bazei de date"          Neon's size ceiling and monthly quota (§335): a quota
 *                                       reached suspends the database, and the site with it
 *     the anti-robot check              (§254, §282) the Turnstile switch: on with a broken key
 *                                       it refuses every registration; off, the form is open
 *                                       to bots — either way every participant at once
 *
 * The club's own settings — the Mailgun and Neon plans (§100, §280), the deadlines (§377) and
 * when email leaves (§221, in «Termene» since §513: nothing is lost either way), who receives the
 * club's copies — are `canManageClubSettings`, the Administrator's: each changes
 * what the club promises or pays, not whether the platform runs.
 */
export function canManagePlatform(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "SUPERADMIN");
}

/**
 * **The club's own settings — the Administrator's (§450).** The email and database plans
 * (§100, §280), the deadlines, the per-address limit and when email leaves ("Termene", §377,
 * §513), the club's notices and
 * email texts, who receives the contact form and the club's copies, "Trimite acum" within the
 * allowance (§80). Each changes what the club promises,
 * says or pays; none of them can stop the platform — those are `canManagePlatform`.
 */
export function canManageClubSettings(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "ADMIN");
}

/**
 * The backoffice's sections, and which of them a role is offered.
 *
 * A pure function because "which sections may this role see" is a rule, and §1.5 requires a
 * rule that can be a pure function to be one. It was not one, and the cost was concrete: the
 * layout tested `role === "ADMIN"` for the whole group, which is a raw equality check against a
 * hierarchy of five nesting roles (`DECISIONS.md` §38). **A SUPERADMIN was therefore shown only
 * the Events tab** — and migration `0016` made every existing ADMIN a SUPERADMIN, so the people
 * actually running the club were the ones who could not see the registrations, the legal
 * documents, the staff screen or `/devs`. A DEV was offered no `/devs`; an ADMIN was offered a
 * Staff tab that 404s on arrival.
 *
 * Nothing was exposed by any of that. Every page below asserts its own capability on the server
 * and answers 404 to a typed URL (BR-REQ-060-01) — the navigation was lying about what the
 * reader may do, not letting them do more. But a section a person cannot see is a feature they
 * conclude does not exist, which is exactly what happened.
 *
 * Each entry names the capability the page behind it actually asserts, so the two cannot drift:
 *
 *     events         everyone with a staff session — the backoffice's front door
 *     registrations  canReadRegistrations     `admin/registrations/page.tsx` — the verbs on it
 *                                             ask `canManageRegistrations` one by one (§289)
 *     declarations   canReadRegistrations     `admin/legal/declaratii/page.tsx` — «Declarații»: every
 *                                             declaration people signed (§1154), a section since §1157
 *     volunteers     canManageVolunteers      `admin/volunteers/(list)/layout.tsx` — the events'
 *                                             volunteers as one list (§839); the verbs ask again
 *     checkin        canWorkTheDesk           `admin/checkin/page.tsx` — every role, on purpose; its
 *                                             «Adaugă pe cineva» asks `canEnterAtDesk` (§1025)
 *     gallery        canReadContent           `admin/gallery/page.tsx`; its «Poze private» asks `canKeepPrivatePhotos` (§1145)
 *     pages          isEditorial              `admin/pages/page.tsx`
 *     newsletter     canSendNewsletter        `admin/newsletter/page.tsx` — the subscribers and the
 *                                             composer (§445); withdrawing an address asks
 *                                             `canManageRegistrations` for itself
 *     shop           canReadShop              `admin/shop/layout.tsx` — «Magazin», the members' shop
 *                                             (§683, its own section since §687); every verb asks
 *                                             `canManageShop`, a grant included
 *     settings       canOpenSettings          `admin/settings/layout.tsx` — «Setări» (§516), each tab
 *                                             its own gate (`settings-tabs.ts`): «Emailuri», «Termene»,
 *                                             «Aspect» canReadContent, «Costuri» and
 *                                             «Anti-robot» canManageRegistrations; the forms on them ask
 *                                             `canManageClubSettings` or `canManagePlatform` (§450)
 *     tasks          canReadContent           `admin/tasks/page.tsx` — each panel its own gate:
 *                                             «Club» canManageRegistrations, «Aplicația»
 *                                             canSeeDiagnostics (§397), «De făcut» canReadClubTodo (§438)
 *     staff          canManageStaff           `admin/staff/page.tsx` — the Administrator's since
 *                                             §450; a Superadministrator's row is not (canManageMember)
 *     legal          canReadContent           `admin/legal/page.tsx` — writing asks
 *                                             `canWriteLegalTexts` (§450)
 *     seo            canReadSeo               `admin/seo/page.tsx` — «SEO»: Google Search Console's searches,
 *                                             clicks and pages, read-only; the Organizer and the Administrators.
 *                                             `admin/seo/visits/page.tsx` — «Vizitatori» (§1126), the same people
 *     prKit          canOpenPrKit             `admin/pr-kit/page.tsx` — «PR Kit» (§1015): the logo files, the
 *                                             sticker sheets and the YouTube poster; the Organizer and the
 *                                             Administrators since §1097; its routes ask again
 *     guide          every staff session      `admin/guide/page.tsx`
 *
 * **`/devs` («Configurație») is not a section of this bar (§520).** It is the last tab of «Setări»'s
 * row (`settings-tabs.ts`'s `offersConfigurationTab`, gate `canSeeDiagnostics`), and it had its own
 * entry here as well — one page, two ways in, and the main bar lit neither on arrival. The Tehnic,
 * whose reason to open the backoffice is that page, reaches it through «Setări», which every role
 * from the Redactor up is offered; the bar lights «Setări» on `/devs` (`BackofficeShell`).
 *
 * **In the order the club opens them (§516)**, which is the array's order and the bar's: the
 * events, who signed up, what they signed (§1157), the race-day desk, the pictures, the pages, the newsletter, the shop
 * (§687), then the settings, what is owed, the team, the legal texts, the «PR Kit» (§1015) and the
 * guide. A role is offered the same order with its own gaps — the volunteer's bar is «Ziua cursei»,
 * «Ghid», and «Ziua cursei», «Magazin», «Ghid» for a volunteer who runs the shop.
 *
 * The hierarchy makes one property testable and worth stating: a higher role is offered every
 * section a lower one is. `tests/unit/staff/roles.test.ts` asserts it across every pair, which
 * is the assertion that would have caught the original defect.
 */
export const ADMIN_SECTIONS = [
  "events",
  "registrations",
  "declarations",
  "volunteers",
  "checkin",
  "gallery",
  "pages",
  "newsletter",
  "shop",
  "settings",
  "tasks",
  "staff",
  "legal",
  "seo",
  "prKit",
  "guide",
] as const;
export type AdminSection = (typeof ADMIN_SECTIONS)[number];

/**
 * **Whether a role may *look* at the club's own content (§208).**
 *
 * The capability this file did not have. Every other function here answers "may you change
 * this", and the navigation was built out of those answers — so the day the Organizer stopped
 * writing texts (§207) they also stopped being able to *see* the events list, which is not what
 * anybody asked for.
 *
 * The owner: "organizatorul vede cam tot (dar în readonly), practic organizatorul îi zice administratorului să
 * modifice X, Y lucru." So the Organizer is an observer with the desk: they read the events, the
 * pages, the gallery and the legal texts, and they ask the Administrator for every change. A
 * person who cannot see what the club publishes cannot tell her which line is wrong.
 *
 * It stops at the club's **content**. What the club still owes as the system reads it —
 * `/admin/tasks`'s «Club» — stays behind `canManageRegistrations`, because it is the
 * Administrator's own worklist; the club's typed checklist «De făcut» beside it is read by every
 * role from the copywriter up and written by the Organizer and the Administrators (§438).
 *
 * **The participant list is no longer on this side of the line (§289).** It was, on the reasoning
 * that "vede cam tot" is not an instruction to hand somebody four hundred addresses — and the
 * owner answered that question directly afterwards: the Organizer reads the whole list, the
 * export and the race numbers, and changes nothing — but, since §949, the raffle tick
 * (`canSetRaffleMark`). So the boundary this hierarchy draws is
 * reading against changing, and `canReadRegistrations` is where it is written. What a *volunteer*
 * sees of a participant is still only the desk: a name, a state and a number, never an address
 * (`AGENTS.md` §15.11).
 */
export function canReadContent(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return atLeast(role, "COPYWRITER");
}

/**
 * **The event editor's «Previzualizare» before saving (§579)** — the listing card and the event
 * page drawn from the form's unsaved values: the Redactor who writes the words, the Organizer who
 * reads the event, the Administrator who sets it. Written as the union of the three capabilities
 * those roles hold rather than as a threshold, so the Tehnic — who opens the editor only because
 * `canReadContent` is a threshold `DEV` happens to sit above — gets no render of a draft, which
 * is editorial work (`MAY_EDIT_TEXTS` says why `DEV` is out of it), and the volunteer gets none.
 * The preview writes nothing, so reading is enough; the route asserts this, never a hidden card.
 */
export function canPreviewEventDraft(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canEditTexts(role) || canEditEventFields(role) || canReadRegistrations(role);
}

/**
 * Whether «Setări» is offered at all (§516): the union of its tabs' gates, which
 * `settings-tabs.ts` spells out per tab. Written here as the threshold — every tab asks
 * `canReadContent` or the higher `canManageRegistrations` — because that module reads its
 * predicates from this one and importing back would cycle; a unit test holds the two equal.
 */
export function canOpenSettings(subject: StaffSubject): boolean {
  const role = roleOf(subject);
  return canReadContent(role);
}

export function visibleAdminSections(subject: StaffSubject): AdminSection[] {
  const role = roleOf(subject);
  /*
    Each section's own gate, filtered over `ADMIN_SECTIONS` so the bar's order is the array's —
    by how often the club opens them (§516) — and a role only ever loses a tab, never reorders one.
  */
  const offered: Record<AdminSection, boolean> = {
    // The events list, for everyone who may look at it — writing is a separate question and
    // a separate gate (§208). A volunteer's backoffice is the desk and the guide (§103).
    events: canReadContent(role),
    // Who signed up, for the roles that may read it (§289). Every verb on that screen asks
    // `canManageRegistrations` for itself, so an Organizer arrives at a list and no buttons.
    registrations: canReadRegistrations(role),
    // «Declarații» (§1157): what people signed, beside who signed up and for the same readers. It was a sub-tab of «Documente legale»
    // (§1154), the twelfth tab of the bar, and the owner asked for it again a day after it shipped.
    declarations: canReadRegistrations(role),
    // «Voluntari» (§839): the people who help at the events, across events, for whoever may manage them — the same
    // three roles as the registrations list (§754's card gate). Every verb on that screen asks the service again.
    volunteers: canManageVolunteers(role),
    // The desk: a volunteer's whole backoffice (BR-REQ-037-08), and the guide that explains it.
    checkin: canWorkTheDesk(role),
    // The gallery is pictures and the standing pages are words; both are the club's content, so
    // both are offered to whoever may read it and guarded on the way in (§208).
    gallery: canReadContent(role),
    pages: canReadContent(role),
    /*
      «Newsletter» (§445; the owner, 2026-09-26: "pentru newsletter o să fie un meniu suplimentar
      în backoffice cu «Newsletter»"): the subscribers as numbers and the composer, for whoever may
      write to them — the Organizer, the Administrator and the Superadministrator. Not the Tehnic,
      who writes to nobody (§38), which is the ladder's second deliberate hole beside the list.
    */
    newsletter: canSendNewsletter(role),
    /*
      «Magazin» (§687): the members' shop, its own section — it was a card on «Pagini» → «Membri»
      (§683), a page a volunteer cannot open, so a volunteer given «Gestionează magazinul» had no way
      in. Offered to whoever reads the shop: the Organizer and the Administrators by role, and a
      holder of the grant whatever their rung — the one entry that reads the actor, not the role.
    */
    shop: canReadShop(subject),
    /*
      «Setări» (§516): the club's settings as one row of tabs — the email page (§250, which had no
      entry at all until the owner's "I am missing the email templates config … in this navbar"),
      «Termene», «Aspect», «Costuri», «Anti-robot» («Contact» is «Pagini»'s since 2026-09-28). Offered to whoever may open one tab of
      it (`settings-tabs.ts`); the Redactor opens «Emailuri» for the words (§247).
    */
    settings: canOpenSettings(role),
    // «Sarcini»: what the *club* still owes, read from the system, for the role that answers for
    // it (BR-REQ-060-01); the «Aplicația» panel for a Tehnic (§397); and since §438 the club's own
    // checklist «De făcut», which every role that reads the club's content opens — so the whole
    // section is offered from the copywriter up, and each panel asserts its own gate
    // (`modules/diagnostics/domain/task-panels.ts`'s `canOpenTasks`). Written as the threshold
    // rather than imported, because that module reads its predicates from this one.
    tasks: canReadContent(role),
    staff: canManageStaff(role),
    // The legal texts are readable by the roles that must know what the club published; only
    // the Administrator writes one (§46, §181, §203).
    legal: canReadContent(role),
    /*
      «PR Kit» (§1015): the club's logo files, the sticker sheets and the YouTube poster — since §1097 for the Organizer and the
      Administrators alone (the owner, 2026-12-09: «Volunteers should not be able to see the PR kit, just the admins and
      organizers»), so the volunteer's bar is «Ziua cursei», «Ghid». The page and its routes ask the same gate again
      (`admin/pr-kit/page.tsx`, `modules/pr-kit/http.ts`).
    */
    prKit: canOpenPrKit(role),
    seo: canReadSeo(role),
    guide: canWorkTheDesk(role),
  };
  return ADMIN_SECTIONS.filter((section) => offered[section]);
}
