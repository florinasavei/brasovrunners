import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AdminSection, StaffActor, StaffRole } from "@/modules/staff-identity/domain/roles";
import * as roles from "@/modules/staff-identity/domain/roles";
import {
  allowedTransitions,
  assignableRoles,
  canAssignRole,
  canCreatePage,
  canDeleteEvent,
  canEditEventFields,
  canEditTexts,
  canEditTranslation,
  canHardDeleteEvent,
  canManageMember,
  canManagePlatform,
  canManageRegistrations,
  canManageStaff,
  canReadRaffle,
  canReadRegistrations,
  canSetRaffleMark,
  canSetRaffleMarkAtDesk,
  canWorkTheDesk,
  canWriteLegalTexts,
  canTransition,
  EDITORIAL_STATUSES,
  isLiveContent,
  STAFF_ROLES,
  TRANSITIONS,
  visibleAdminSections,
} from "@/modules/staff-identity/domain/roles";
import { canTakeRaffleList } from "@/modules/volunteers/raffle-list";

/**
 * BR-REQ-051-01 — editorial workflow and permissions.
 * BR-REQ-060-01 — role boundaries.
 *
 * The rules themselves, exhaustively, with no database and no browser. Every server guard in
 * the backoffice calls one of these functions, so a hole here is a hole everywhere; the
 * integration tests then prove the guards are actually consulted.
 */

const AUTHOR_ID = "11111111-1111-1111-1111-111111111111";
const OTHER_ID = "22222222-2222-2222-2222-222222222222";

describe("BR-REQ-051-01 criterion 1 a copywriter works on the words, a volunteer on none (§103)", () => {
  it("lets a copywriter edit any text, theirs or a colleague's, at any status", () => {
    for (const status of EDITORIAL_STATUSES) {
      expect(
        canEditTranslation("COPYWRITER", { editorialStatus: status, authorStaffUserId: OTHER_ID }, AUTHOR_ID),
        `copywriter editing ${status}`,
      ).toBe(true);
    }
  });

  it("refuses a volunteer every text, even a draft they are named on", () => {
    for (const status of EDITORIAL_STATUSES) {
      expect(
        canEditTranslation("CONTRIBUTOR", { editorialStatus: status, authorStaffUserId: AUTHOR_ID }, AUTHOR_ID),
        `volunteer editing ${status}`,
      ).toBe(false);
    }
  });

  it("lets a copywriter submit a draft for review and nothing else; a volunteer nothing at all", () => {
    expect(allowedTransitions("COPYWRITER", "DRAFT", true)).toEqual(["IN_REVIEW"]);
    expect(allowedTransitions("COPYWRITER", "DRAFT", false)).toEqual(["IN_REVIEW"]);
    expect(allowedTransitions("COPYWRITER", "IN_REVIEW", true)).toEqual([]);
    expect(allowedTransitions("COPYWRITER", "PUBLISHED", true)).toEqual([]);
    for (const from of EDITORIAL_STATUSES) expect(allowedTransitions("CONTRIBUTOR", from, true)).toEqual([]);
  });
});

describe("BR-REQ-051-01 criterion 3 publishing is out of a copywriter's hands", () => {
  it.each(["COPYWRITER", "CONTRIBUTOR"] as const)("never lets %s publish, whatever the starting status", (role) => {
    for (const from of EDITORIAL_STATUSES) {
      expect(canTransition(role, from, "PUBLISHED", true), `from ${from}`).toBe(false);
    }
  });

  it("keeps the event row and the pages' order and deletion above the copywriter", () => {
    expect(canEditEventFields("COPYWRITER")).toBe(false);
    expect(canEditTexts("COPYWRITER")).toBe(true);
    expect(canEditTexts("CONTRIBUTOR")).toBe(false);
    expect(canCreatePage("COPYWRITER")).toBe(true);
    expect(canCreatePage("CONTRIBUTOR")).toBe(false);
  });
});

/**
 * BR-REQ-051-01 criterion 2 and `DECISIONS.md` §201 — **crossing into or out of public view is
 * the Administrator's**.
 *
 * The owner, of his two colleagues: "[colega] e Administrator, [colegul] e Organizator dar poate
 * face prostii, deci trebuie manageuit de [ea]". The rule is one sentence — below Administrator,
 * nothing the public can see changes — and these assertions are that sentence from both sides.
 */
describe("BR-REQ-051-01 criterion 2 the Administrator publishes", () => {
  it("lets an Administrator publish a reviewed draft", () => {
    expect(canTransition("ADMIN", "IN_REVIEW", "PUBLISHED", false)).toBe(true);
  });

  it("refuses the organizer, who prepares it and asks", () => {
    expect(canTransition("MODERATOR", "IN_REVIEW", "PUBLISHED", false)).toBe(false);
  });

  it("lets an Administrator unpublish and archive what is live", () => {
    expect(canTransition("ADMIN", "PUBLISHED", "DRAFT", false)).toBe(true);
    expect(canTransition("ADMIN", "PUBLISHED", "ARCHIVED", false)).toBe(true);
  });

  it("refuses the organizer both, because both change what the public sees", () => {
    expect(canTransition("MODERATOR", "PUBLISHED", "DRAFT", false)).toBe(false);
    expect(canTransition("MODERATOR", "PUBLISHED", "ARCHIVED", false)).toBe(false);
  });

  it("leaves the organizer everything that never reaches the public", () => {
    // Returning a submission to its author, and archiving something that was never live.
    expect(canTransition("MODERATOR", "IN_REVIEW", "DRAFT", false)).toBe(true);
    expect(canTransition("MODERATOR", "DRAFT", "ARCHIVED", false)).toBe(true);
    expect(canTransition("MODERATOR", "IN_REVIEW", "ARCHIVED", false)).toBe(true);
    expect(canTransition("MODERATOR", "ARCHIVED", "DRAFT", false)).toBe(true);
  });

  it("lets an Administrator edit at any status, live included", () => {
    for (const status of EDITORIAL_STATUSES) {
      expect(
        canEditTranslation("ADMIN", { editorialStatus: status, authorStaffUserId: OTHER_ID }, AUTHOR_ID),
        `administrator editing ${status}`,
      ).toBe(true);
    }
  });

  it("lets the copywriter edit text at any status, live included, and refuses the organizer (§207)", () => {
    /*
      The open half of §201. Editing the words of a published page is the remaining way
      something reaches the public without the Administrator, and closing it would reverse
      BR-REQ-051-01 criterion 3 — "a copywriter edits live text with the acknowledgement" —
      for the copywriter as well as the organizer, because the organizer sits above them.
      That is the club's decision to take, so this asserts what is true today and will be
      changed the day the club takes it.
    */
    /*
      §207 broke the ladder at exactly one capability. "Tot ce vreau e ca organizatorul să nu fie
      și redactor… Redactorul scrie, Organizatorul organizează." A rank hierarchy cannot express
      that — rank would hand the Organizer the Redactor's work simply for sitting above them — so
      `canEditTexts` is a set, and this is both halves of it.
    */
    for (const status of EDITORIAL_STATUSES) {
      expect(
        canEditTranslation("COPYWRITER", { editorialStatus: status, authorStaffUserId: OTHER_ID }, AUTHOR_ID),
        `copywriter editing ${status}`,
      ).toBe(true);
      expect(
        canEditTranslation("MODERATOR", { editorialStatus: status, authorStaffUserId: OTHER_ID }, AUTHOR_ID),
        `organizer editing ${status}`,
      ).toBe(false);
    }
  });
});

describe("the transition table itself", () => {
  it("never allows a draft to reach the public without a review", () => {
    // The interesting property of the table is which moves are absent.
    for (const role of STAFF_ROLES) {
      expect(canTransition(role, "DRAFT", "PUBLISHED", true), role).toBe(false);
    }
  });

  it("has no duplicate or self-referential transition", () => {
    const seen = new Set<string>();
    for (const transition of TRANSITIONS) {
      const key = `${transition.from}->${transition.to}`;
      expect(seen.has(key), `duplicate transition ${key}`).toBe(false);
      expect(transition.from, "a transition to the same status is not a transition").not.toBe(
        transition.to,
      );
      seen.add(key);
    }
  });

  it("refuses an unknown move outright", () => {
    expect(canTransition("ADMIN", "ARCHIVED", "PUBLISHED", false)).toBe(false);
  });
});

describe("BR-REQ-051-01 criterion 4 live content is content that is published", () => {
  it.each(EDITORIAL_STATUSES)("says whether %s is live", (status) => {
    expect(isLiveContent(status)).toBe(status === "PUBLISHED");
  });
});

describe("BR-REQ-060-01 what each role may reach", () => {
  it("gives the team to the Administrator and everyone above (§450)", () => {
    // The owner: "administrators should manage everything". Staff administration moved down one
    // rung; what a role could grant itself is held by `canAssignRole` and `canManageMember` below.
    expect(canManageStaff("SUPERADMIN")).toBe(true);
    expect(canManageStaff("ADMIN")).toBe(true);
    expect(canManageStaff("DEV")).toBe(false);
    expect(canManageStaff("MODERATOR")).toBe(false);
    expect(canManageStaff("COPYWRITER")).toBe(false);
    expect(canManageStaff("CONTRIBUTOR")).toBe(false);
  });

  it("lets only a Superadministrator make, change or remove a Superadministrator (§450)", () => {
    // An Administrator gives every role up to their own, and never the top one — so no
    // Administrator can promote a colleague (or a second account of their own) past themselves.
    // A club member (§524) is added on the same page, with the same invitation.
    expect(assignableRoles("ADMIN")).toEqual(["MEMBER", "CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN"]);
    expect(assignableRoles("SUPERADMIN")).toEqual([...STAFF_ROLES]);
    expect(canAssignRole("ADMIN", "SUPERADMIN")).toBe(false);
    expect(canAssignRole("SUPERADMIN", "SUPERADMIN")).toBe(true);
    expect(canManageMember("ADMIN", "SUPERADMIN")).toBe(false);
    expect(canManageMember("ADMIN", "ADMIN")).toBe(true);
    expect(canManageMember("SUPERADMIN", "SUPERADMIN")).toBe(true);

    // Below the Administrator nobody gives or touches anything, whatever the target.
    for (const actor of STAFF_ROLES.filter((role) => !canManageStaff(role))) {
      expect(assignableRoles(actor), actor).toEqual([]);
      for (const target of STAFF_ROLES) expect(canManageMember(actor, target), `${actor} on ${target}`).toBe(false);
    }
    // And the one property that makes the ladder safe: nobody gives a role above their own.
    const rank = (role: (typeof STAFF_ROLES)[number]) => STAFF_ROLES.indexOf(role);
    for (const actor of STAFF_ROLES) {
      for (const role of assignableRoles(actor)) expect(rank(role), `${actor} gives ${role}`).toBeLessThanOrEqual(rank(actor));
    }
  });

  it("gives the club's legal texts to the Administrator (§450)", () => {
    expect(canWriteLegalTexts("SUPERADMIN")).toBe(true);
    expect(canWriteLegalTexts("ADMIN")).toBe(true);
    // The Organizer and the Redactor read the texts (§208) and write none of them.
    expect(canWriteLegalTexts("DEV")).toBe(false);
    expect(canWriteLegalTexts("MODERATOR")).toBe(false);
    expect(canWriteLegalTexts("COPYWRITER")).toBe(false);
    expect(canWriteLegalTexts("CONTRIBUTOR")).toBe(false);
  });

  it("keeps the platform settings that can stop the service to the Superadministrator (§450)", () => {
    // "superadministrator is more like administrator + platform configs that can break stuff
    // (throttling, etc)": the one capability that tells the top two roles apart.
    expect(canManagePlatform("SUPERADMIN")).toBe(true);
    for (const role of STAFF_ROLES.filter((r) => r !== "SUPERADMIN")) {
      expect(canManagePlatform(role), role).toBe(false);
    }
  });

  it("reserves the hard delete — an event and everyone on it — to the Administrator, and no higher", () => {
    // Both halves of it, because it is the conjunction of two powers: deleting club content
    // and destroying participant data. The interesting assertion is the SUPERADMIN one — the
    // temptation is to reserve the most destructive verb to the highest role, and that would be
    // wrong: SUPERADMIN is defined by the platform's settings (§450), not by what destroys club
    // data, and an Administrator
    // may already erase each of these registrations one at a time. The gate that protects the
    // data is the typed title, the reason and the audit rows, not a rank.
    expect(canHardDeleteEvent("SUPERADMIN")).toBe(true);
    expect(canHardDeleteEvent("ADMIN")).toBe(true);
    // DEV is the boundary worth naming: above MODERATOR, and still on the wrong side of the
    // personal-data line this verb crosses.
    expect(canHardDeleteEvent("DEV")).toBe(false);
    expect(canHardDeleteEvent("MODERATOR")).toBe(false);
    expect(canHardDeleteEvent("COPYWRITER")).toBe(false);
    expect(canHardDeleteEvent("CONTRIBUTOR")).toBe(false);

    // And it never grants more than the two verbs it is built from: a role that may not delete
    // an event, or may not touch registrations, may not do both at once either.
    for (const role of STAFF_ROLES) {
      expect(canHardDeleteEvent(role), role).toBe(canDeleteEvent(role) && canManageRegistrations(role));
    }
  });

  it("reserves the event row — times, map link, featured — to the Administrator (§542)", () => {
    expect(canEditEventFields("ADMIN")).toBe(true);
    expect(canEditEventFields("SUPERADMIN")).toBe(true);
    expect(canEditEventFields("MODERATOR")).toBe(false);
    expect(canEditEventFields("DEV")).toBe(false);
    expect(canEditEventFields("CONTRIBUTOR")).toBe(false);
  });

  /*
    `DECISIONS.md` §289 — the Organizer reads who signed up and changes nothing.

    The owner: "ca si organizator ar trebui sa vad cine s-a inscris!", and then "organizer should
    also be able to see BIDs and export them". Asked how far, he chose the whole list — addresses,
    telephone numbers, the identity document, the signed declarations and the spreadsheet — with
    no verb on it.

    Two properties matter and both are asserted, because the change moved a boundary this file
    had defended since §10.2: reading is no longer what ADMIN is for, and DEV must not have
    followed MODERATOR through the door.
  */
  it("gives the Organizer the whole list to read, and no verb on it but the raffle tick (§289, §949)", () => {
    expect(canReadRegistrations("MODERATOR")).toBe(true);
    expect(canManageRegistrations("MODERATOR")).toBe(false);

    // Unchanged on either side of the new line.
    expect(canReadRegistrations("ADMIN")).toBe(true);
    expect(canManageRegistrations("ADMIN")).toBe(true);
    expect(canReadRegistrations("COPYWRITER")).toBe(false);
    expect(canReadRegistrations("CONTRIBUTOR")).toBe(false);
  });

  /*
    «Participă la tombolă» (§949, amending §289): the one thing the Organizer changes on a registration. It has a predicate
    of its own (§953) — the tick was first authorized by `canReadRegistrations`, a write behind the predicate that grants
    none — and that predicate is the readers' set by construction, so nobody ticks a registration they may not read and
    moving who reads moves who ticks.
  */
  it.each(STAFF_ROLES.map((role) => [role] as const))("lets %s tick the raffle exactly when it reads the registrations, both ways (§949)", (role) => {
    expect(canSetRaffleMark(role)).toBe(canReadRegistrations(role));
    // An actor with grants is asked by role, as the readers are: no grant gives the tick, none takes it away.
    expect(canSetRaffleMark({ role, permissions: new Set(["shop.manage"] as const) })).toBe(canReadRegistrations(role));
    expect(canSetRaffleMark({ role })).toBe(canReadRegistrations(role));
  });

  it("gives the raffle tick to the Organizer and the Administrators, and to nobody else — Tehnic least of all (§949)", () => {
    expect(STAFF_ROLES.filter((role) => canSetRaffleMark(role))).toEqual(["MODERATOR", "ADMIN", "SUPERADMIN"]);
    expect(STAFF_ROLES.filter((role) => !canSetRaffleMark(role))).toEqual(["MEMBER", "CONTRIBUTOR", "COPYWRITER", "DEV"]);
    // It is the one write of the Organizer's on a registration: every other is still the Administrator's.
    expect(canSetRaffleMark("MODERATOR")).toBe(true);
    expect(canManageRegistrations("MODERATOR")).toBe(false);
  });

  it("is what the raffle's press and its service ask — and what nothing else asks (§953)", () => {
    const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
    const actions = read("src/app/[locale]/admin/registrations/actions.ts");
    const action = actions.slice(actions.indexOf("export async function setRegistrationRaffleAction"));
    // The coarse gate at the door and the service's own assertion (BR-REQ-060-01): the tick's predicate, never the reading one.
    expect(action.slice(0, action.indexOf("\nexport ", 1))).toContain("requireStaffCapability(canSetRaffleMark)");
    expect(actions).not.toContain("requireStaffCapability(canReadRegistrations)");
    const service = read("src/modules/registrations/raffle-mark.ts");
    expect(service).toContain("if (!canSetRaffleMark(actor.role)) throw new DomainError(\"FORBIDDEN\"");
    expect(service).not.toContain("canReadRegistrations(");

    // No other caller: a second door for the tick, or a write borrowing the tick's predicate, is a reviewed edit of this list.
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry)) files.push(full);
      }
    };
    walk(path.join(process.cwd(), "src"));
    const naming = files.filter((file) => /\bcanSetRaffleMark\b/.test(readFileSync(file, "utf8"))).map((file) => path.relative(process.cwd(), file).split(path.sep).join("/"));
    expect(naming.sort()).toEqual(["src/app/[locale]/admin/registrations/actions.ts", "src/modules/registrations/raffle-mark.ts", "src/modules/staff-identity/domain/roles.ts"]);
  });

  it("keeps DEV away from the participant list although it outranks the Organizer (§289)", () => {
    // The assertion the whole DEV role exists for (§38): somebody helping with the platform
    // reads `/devs`, reproduces a problem and fixes an event, and never receives the club's
    // participants. A threshold at MODERATOR would have handed them over silently.
    expect(canReadRegistrations("DEV")).toBe(false);
    expect(canManageRegistrations("DEV")).toBe(false);
  });

  it("never lets a role change a registration it may not read", () => {
    // The direction that would be a real hole: managing without reading. The reverse — reading
    // without managing — is exactly what §289 introduced.
    for (const role of STAFF_ROLES) {
      if (canManageRegistrations(role)) expect(canReadRegistrations(role), role).toBe(true);
    }
  });
});

/**
 * BR-REQ-060-01, §1014 (amending §984's gate) — «Ziua cursei» → «Tombolă» for every role that works the desk. The owner,
 * 2026-11-20: «voluntarii logați nu văd tabul de Tombolă, doar adminii și organizatorii văd acest tab». The tab's predicate is
 * the desk's by construction, so the two lines move together; a member, who is no staff (§524), never reads it; and what stays the
 * organizers' there — the files, the exclusion, the deletion, an elite line's ticks — keeps its own, narrower predicate.
 */
describe("BR-REQ-060-01 «Tombolă» is every desk role's (§1014)", () => {
  it.each(STAFF_ROLES.map((role) => [role] as const))("lets %s read the raffle exactly when it works the desk, by role or as an actor (§1014)", (role) => {
    expect(canReadRaffle(role)).toBe(canWorkTheDesk(role));
    // A grant neither gives the tab nor takes it away: the desk's line is a rung.
    expect(canReadRaffle({ role, permissions: new Set(["shop.manage"] as const) })).toBe(canWorkTheDesk(role));
    expect(canReadRaffle({ role })).toBe(canWorkTheDesk(role));
  });

  it("is the Voluntar's, the Redactor's, the Organizer's, Tehnic's and the Administrators' — never a member's", () => {
    expect(STAFF_ROLES.filter((role) => canReadRaffle(role))).toEqual(["CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN", "SUPERADMIN"]);
    expect(canReadRaffle("MEMBER")).toBe(false);
    expect(canReadRaffle({ role: "MEMBER", permissions: new Set(["shop.manage"] as const) })).toBe(false);
  });

  it("leaves the raffle's files and the organizers' presses where they were: whoever takes them reads the tab, never the reverse", () => {
    for (const role of STAFF_ROLES) {
      if (canTakeRaffleList(role)) expect(canReadRaffle(role), role).toBe(true);
    }
    expect(STAFF_ROLES.filter((role) => canTakeRaffleList(role))).toEqual(["MODERATOR", "ADMIN", "SUPERADMIN"]);
    expect(STAFF_ROLES.filter((role) => canReadRaffle(role) && !canTakeRaffleList(role))).toEqual(["CONTRIBUTOR", "COPYWRITER", "DEV"]);
  });

  it("is what the tab's entry, its page, the roster's read and the desk's sign-up — action and service — ask (§1014)", () => {
    const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
    expect(read("src/modules/race-day/ui/RaceDayTabs.tsx")).toMatch(/eventId && canReadRaffle\(actor\) && \(await raffleTabShown\(/);
    expect(read("src/app/[locale]/admin/checkin/tombola/page.tsx")).toContain("if (!canReadRaffle(actor)) notFound();");
    expect(read("src/modules/volunteers/raffle-list.ts")).toContain('if (!canReadRaffle(actor.role)) throw new DomainError("FORBIDDEN", `role ${actor.role} may not read the raffle`);');
    const actions = read("src/app/[locale]/admin/checkin/tombola/actions.ts");
    const desk = actions.slice(actions.indexOf("export async function raffleDeskSignUpAction"));
    expect(desk).toContain("requireStaffCapability(canReadRaffle)");
    // Every other press of the tab stays the organizers'.
    for (const name of ["raffleSignUpAction", "raffleExclusionAction", "raffleElitePresentAction", "raffleDeleteEntryAction"]) {
      const body = actions.slice(actions.indexOf(`export async function ${name}`));
      expect(body.slice(0, body.indexOf("\nexport ", 1)), name).toContain("requireStaffCapability(canTakeRaffleList)");
    }
    expect(read("src/modules/volunteers/raffle-entries.ts")).toContain('if (!canReadRaffle(actor.role)) throw new DomainError("FORBIDDEN", `role ${actor.role} does not work the desk`);');
    // The file's route keeps the organizers' predicate.
    expect(read("src/app/api/admin/events/[id]/raffle/route.ts")).toContain('if (!canTakeRaffleList(actor.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });');
  });
});

/**
 * BR-REQ-060-01, §1020 (amending §949 and §953 for the desk) — «Scoate de la tombolă» / «Pune înapoi la tombolă» on the desk's raffle
 * line, for every role that works the desk. The owner, 2026-11-20: «ar trebui să pot să-l scot de la tombolă ca și voluntar dar să
 * fie cu extra confirmare și cu logarea în aplicație cu ce voluntar a decis că X nu participă la tombolă». A predicate of its own,
 * written as the desk's so the two lines move together; never a member (§524); the organizers' tick on the lists keeps its own.
 */
describe("BR-REQ-060-01 the desk's raffle press is every desk role's (§1020)", () => {
  it.each(STAFF_ROLES.map((role) => [role] as const))("lets %s take a runner off the raffle at the desk exactly when it works the desk (§1020)", (role) => {
    expect(canSetRaffleMarkAtDesk(role)).toBe(canWorkTheDesk(role));
    // A grant neither gives the press nor takes it away: the desk's line is a rung.
    expect(canSetRaffleMarkAtDesk({ role, permissions: new Set(["shop.manage"] as const) })).toBe(canWorkTheDesk(role));
    expect(canSetRaffleMarkAtDesk({ role })).toBe(canWorkTheDesk(role));
  });

  it("is the Voluntar's, the Redactor's, the Organizer's, Tehnic's and the Administrators' — never a member's", () => {
    expect(STAFF_ROLES.filter((role) => canSetRaffleMarkAtDesk(role))).toEqual(["CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN", "SUPERADMIN"]);
    expect(canSetRaffleMarkAtDesk("MEMBER")).toBe(false);
    expect(canSetRaffleMarkAtDesk({ role: "MEMBER", permissions: new Set(["shop.manage"] as const) })).toBe(false);
    // The organizers' tick on the lists is untouched: Tehnic and the desk Volunteer still have none of it.
    expect(STAFF_ROLES.filter((role) => canSetRaffleMarkAtDesk(role) && !canSetRaffleMark(role))).toEqual(["CONTRIBUTOR", "COPYWRITER", "DEV"]);
    for (const role of STAFF_ROLES) if (canSetRaffleMark(role)) expect(canSetRaffleMarkAtDesk(role), role).toBe(true);
  });

  it("is what the desk's press asks at its door and its writer asks again — and the organizers' tick never asks it (§1020)", () => {
    const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
    const press = read("src/app/[locale]/admin/checkin/raffle-actions.ts");
    expect(press).toContain("requireStaffCapability(canSetRaffleMarkAtDesk)");
    expect(press).not.toMatch(/\bcanSetRaffleMark\b|canWorkTheDesk|canTakeRaffleList/);
    const service = read("src/modules/registrations/raffle-mark.ts");
    const atDesk = service.slice(service.indexOf("export async function setRegistrationInRaffleAtDesk"));
    expect(atDesk).toContain('if (!canSetRaffleMarkAtDesk(actor.role)) throw new DomainError("FORBIDDEN"');
    // The organizers' writer, from its signature to its closing brace: its own predicate, never the desk's.
    const start = service.indexOf("export async function setRegistrationInRaffle<");
    const organizers = service.slice(start, service.indexOf("\n}\n", start) + 2);
    expect(organizers).toContain('if (!canSetRaffleMark(actor.role)) throw new DomainError("FORBIDDEN"');
    expect(organizers).not.toContain("canSetRaffleMarkAtDesk");
    // The organizers' list press still asks its own predicate, never the desk's.
    expect(read("src/app/[locale]/admin/registrations/actions.ts")).not.toContain("canSetRaffleMarkAtDesk");
  });
});

/**
 * BR-REQ-060-01 — the backoffice offers a role exactly the sections it may open.
 *
 * These exist because the layout did not consult any of the capabilities above. It tested
 * `role === "ADMIN"` for the whole group, and against five nesting roles that meant a
 * **SUPERADMIN was shown only the Events tab** — while migration `0016` had just turned every
 * existing ADMIN into a SUPERADMIN. Nothing was exposed; every page still refused on the
 * server. What broke was the reader's picture of the system, which is how four separate
 * "this feature is missing" reports came from one equality operator.
 *
 * The monotonicity test below is the one that would have caught it, and it is the reason this
 * is a pure function rather than a conditional inside a React component.
 */
describe("BR-REQ-060-01 which backoffice sections a role is offered", () => {
  it("gives each role the sections it may open and nothing it may not", () => {
    // The desk is every role's (BR-REQ-037-08, `DECISIONS.md` §67), and since §103 it is the
    // volunteer's whole backoffice: a person handing out numbers is not offered the events. «PR Kit»
    // (§1015) was every role's until §1097 — the owner, 2026-12-09: «Volunteers should not be able to see
    // the PR kit, just the admins and organizers».
    expect(visibleAdminSections("CONTRIBUTOR")).toEqual(["checkin", "guide"]);
    // A club member (§524) has no backoffice at all: not one section, not even the guide — the
    // session answers "no staff" for them before any section is asked (`session.ts`).
    expect(visibleAdminSections("MEMBER")).toEqual([]);
    /*
      From the copywriter up, the sections are what a role may *look* at (§208): reading the
      club's content and changing it are two questions now, and the navigation asks the first.
      The Organizer sees the same content as the copywriter and changes none of it — "organizatorul îi
      zice administratorului să modifice X, Y lucru".
    */
    // "emails" joined them in §253 — the messages and the words in them are the Redactor's work
    // (§247) — and is «Setări» since §516, whose other tabs gate themselves (`settings-map.test.ts`).
    // "tasks" joins them in §438: «Sarcini» → «De făcut», the club's own checklist, is read by
    // every role from the copywriter up — only the Organizer and the Administrators write it,
    // and the panels read from the system stay the Administrator's (`task-panels.test.ts`).
    // In the bar's order since §516: by how often the club opens them.
    expect(visibleAdminSections("COPYWRITER")).toEqual([
      "events",
      "checkin",
      "gallery",
      "pages",
      "settings",
      "tasks",
      "legal",
      "guide",
    ]);
    // The Organizer gained the registrations in §289 — the owner: "ca si organizator ar trebui
    // sa vad cine s-a inscris!" — and gained no verb on them. What that section offers this role
    // is the list, the export and the race numbers; `rowVerbsFor` and the panels on the page are
    // where the absence of cancel, erase and resend is asserted.
    // «Newsletter» (§445): the Organizer writes to the subscribers as they write to an event's
    // participants (§364) — the page's own entry since the owner's 2026-09-26 "un meniu suplimentar".
    expect(visibleAdminSections("MODERATOR")).toEqual([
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
      "legal",
      "seo",
      "prKit",
      "guide",
    ]);
  });

  it("gives DEV the configuration report and no participant data", () => {
    const sections = visibleAdminSections("DEV");

    // «Configurație» is «Setări»'s last tab since §520, not a section of the bar.
    expect(sections).toContain("settings");
    // Since §397, DEV (Tehnic) is also offered `tasks` — the «Aplicația» panel of it, and since
    // §438 «De făcut» read-only; the page itself refuses the club's ops panels to this role
    // (`task-panels.test.ts`).
    expect(sections).toContain("tasks");
    // The line that carries the weight (§38): DEV helps with the platform and never sees the
    // people who registered.
    expect(sections).not.toContain("registrations");
    // Nor what they signed (§1154), a section of its own since §1157.
    expect(sections).not.toContain("declarations");
    // Nor the volunteers (§839): their addresses and telephone numbers are the same kind of data (§754).
    expect(sections).not.toContain("volunteers");
    expect(sections).not.toContain("staff");
    // Nor writes to anybody: the newsletter is the club speaking, never the platform's helper (§445).
    expect(sections).not.toContain("newsletter");
    // Nor the club's private logo (§1097): «PR Kit» is the Organizer's and the Administrators'.
    expect(sections).not.toContain("prKit");
    // Nor «SEO»: what the public searches is the club's to read, as «PR Kit».
    expect(sections).not.toContain("seo");
  });

  it("gives ADMIN every section, the team included (§450)", () => {
    // The Administrator runs the club; what they cannot do on the team page — make or touch a
    // Superadministrator — is refused per row and in the service, not by hiding the section.
    expect(visibleAdminSections("ADMIN")).toEqual([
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
    ]);
  });

  it("gives SUPERADMIN every section — the case that was broken", () => {
    expect(visibleAdminSections("SUPERADMIN")).toEqual([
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
    ]);
  });

  /*
    **The one row where the table is deliberately not monotone (§289, §445).**

    DEV outranks MODERATOR, and since the Organizer was given the registrations it is offered one
    section DEV is not. That is the point of DEV rather than an oversight — it is the role the
    club hands somebody helping with the platform, and §38 and the test above both promise such a
    person never receives the participant list. «Newsletter» (§445) is the second cell of the same
    row: the Organizer writes to the subscribers as they write to an event's participants (§364,
    `canSendNewsletter` is `canMessageParticipants`), and the platform's helper writes to nobody.
    «Magazin» (§687) is the third: the Organizer reads the shop as they read the list
    (`canReadShop` reads `canReadRegistrations`), since an order names a member and what they paid.
    «PR Kit» (§1097) is the fourth: the club's private logo is the Organizer's and the Administrators'
    (`canOpenPrKit`), never the platform's helper. «SEO» is the fifth, for the same people (`canReadSeo`).

    Written as an exception the property test skips, and then asserted on its own below, so that
    it stays exactly these cells. A weakened invariant with nothing guarding the weakening is how
    the defect this whole block exists for got in.
  */
  const NOT_INHERITED_BY_DEV = new Set<AdminSection>(["registrations", "declarations", "volunteers", "newsletter", "shop", "seo", "prKit"]);

  it("never offers a higher role less than a lower one, apart from DEV, the participant list, their declarations, the newsletter, the shop, the PR Kit and SEO", () => {
    // The property, across every pair in the hierarchy. An equality test against a role name
    // fails this immediately, which is the whole point of asserting it rather than the lists.
    for (let lower = 0; lower < STAFF_ROLES.length; lower += 1) {
      for (let higher = lower; higher < STAFF_ROLES.length; higher += 1) {
        const lowerSections = visibleAdminSections(STAFF_ROLES[lower]);
        const higherSections = visibleAdminSections(STAFF_ROLES[higher]);

        for (const section of lowerSections) {
          if (STAFF_ROLES[higher] === "DEV" && NOT_INHERITED_BY_DEV.has(section)) continue;
          expect(
            higherSections,
            `${STAFF_ROLES[higher]} must be offered everything ${STAFF_ROLES[lower]} is`,
          ).toContain(section);
        }
      }
    }
  });

  it("keeps the exception to exactly those three sections, and only for DEV", () => {
    // What the skip above is allowed to hide. Any second hole in the ladder fails here rather
    // than passing quietly inside the loop.
    for (let lower = 0; lower < STAFF_ROLES.length; lower += 1) {
      for (let higher = lower; higher < STAFF_ROLES.length; higher += 1) {
        const missing = visibleAdminSections(STAFF_ROLES[lower]).filter(
          (section) => !visibleAdminSections(STAFF_ROLES[higher]).includes(section),
        );
        const allowed =
          STAFF_ROLES[higher] === "DEV" ? [...NOT_INHERITED_BY_DEV].filter((section) => missing.includes(section)) : [];

        expect(missing, `${STAFF_ROLES[higher]} against ${STAFF_ROLES[lower]}`).toEqual(allowed);
      }
    }
  });
});

/**
 * BR-REQ-060-01, §450 — the whole matrix, as data. Every single-role capability `domain/roles.ts`
 * exports, against every role, written out as the expected answer rather than derived from the
 * ladder: a change to any one cell has to be made here too, on purpose. The first test refuses a
 * capability exported without a row, so the table cannot fall behind the module.
 */
describe("BR-REQ-060-01 every capability × every role", () => {
  // Columns in STAFF_ROLES order: Membru, Voluntar, Redactor, Organizator, Tehnic, Administrator, Superadministrator.
  const ORDER = ["MEMBER", "CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN", "SUPERADMIN"] as const;
  const MATRIX: Record<string, readonly [boolean, boolean, boolean, boolean, boolean, boolean, boolean]> = {
    //                          MEMBER CONTRIB COPYW  MODER  DEV    ADMIN  SUPER
    isEditorial: /*           */ [false, false, false, true, true, true, true],
    canEditTexts: /*          */ [false, false, true, false, false, true, true],
    // §542: the event row is the Administrator's — the Organizer and the Tehnic read it.
    canEditEventFields: /*    */ [false, false, false, false, false, true, true],
    canCreateEvent: /*        */ [false, false, false, false, false, true, true],
    canCreatePage: /*         */ [false, false, true, false, false, true, true],
    canEditTeamPage: /*       */ [false, false, true, false, false, true, true],
    canShowTeamMember: /*     */ [false, false, false, false, false, true, true],
    // «Întrebări frecvente» (§525): «Echipa»'s two thresholds, for questions.
    canEditFaqPage: /*        */ [false, false, true, false, false, true, true],
    canShowFaqItem: /*        */ [false, false, false, false, false, true, true],
    canPublishToolsPage: /*   */ [false, false, false, false, false, true, true],
    canPublishStatisticsPage: [false, false, false, false, false, true, true],
    // «Despre noi» (§1063): «Întrebări frecvente»'s thresholds — the texts the copywriter's, the switch the Administrator's.
    canEditAboutPage: /*      */ [false, false, true, false, false, true, true],
    canPublishAboutPage: /*   */ [false, false, false, false, false, true, true],
    canDeleteEvent: /*        */ [false, false, false, false, false, true, true],
    canHardDeleteEvent: /*    */ [false, false, false, false, false, true, true],
    // An event as a JSON file (§751): taking one out and bringing one in is the Administrator's.
    canTransferEvents: /*     */ [false, false, false, false, false, true, true],
    canReadRegistrations: /*  */ [false, false, false, true, false, true, true],
    canMessageParticipants: /**/ [false, false, false, true, false, true, true],
    canSendNewsletter: /*     */ [false, false, false, true, false, true, true],
    // §570: the list for sponsors — the Organizer, the Administrator, the Superadministrator; never Tehnic.
    canExportSponsorList: /*  */ [false, false, false, true, false, true, true],
    // §754: an event's volunteers, with their addresses and telephone numbers — read and written by the Organizer and the Administrators; never Tehnic.
    canManageVolunteers: /*   */ [false, false, false, true, false, true, true],
    // §764: the volunteer badges — the Organizer and the Administrators, as the volunteers; never Tehnic.
    canDesignVolunteerBadges: [false, false, false, true, false, true, true],
    // §808: a race's results — the Organizer enters, imports and reads them with the Administrators; only the Administrators make them public; never Tehnic, the volunteer or a member.
    canEnterResults: /*       */ [false, false, false, true, false, true, true],
    canPublishResults: /*     */ [false, false, false, false, false, true, true],
    // §997: «Resetează clasamentul» — the whole list wiped before the start, the Administrators alone, as the publication.
    canResetResults: /*       */ [false, false, false, false, false, true, true],
    // §986: a finish recorded at the line («Cronometrare») — every role that works the desk, the desk Volunteer included; never a member.
    canRecordFinishes: /*     */ [false, true, true, true, true, true, true],
    // §1017: the desk's eye pressed — a runner's spoken wish to appear by name recorded — every role that works the desk; never a member.
    canRecordListWishAtDesk: /**/ [false, true, true, true, true, true, true],
    // §996: «Ziua cursei» → «Jurnal», who scanned and who marked present — the readers of the list; the desk's other roles are named in it, never shown it.
    canReadRaceDayJournal: /* */ [false, false, false, true, false, true, true],
    // §1018: «Ziua cursei» → «Declarații», every signed declaration of the race — the readers of the list; the desk's other roles see one runner at a time.
    canReadRaceDayDeclarations: [false, false, false, true, false, true, true],
    // §1014: «Ziua cursei» → «Tombolă» — every role that works the desk, the desk Volunteer included; never a member.
    canReadRaffle: /*         */ [false, true, true, true, true, true, true],
    // §777: internal notes on a registration — read and written by the Organizer and the Administrators; never Tehnic, the volunteer or a member.
    canKeepRegistrationNotes: [false, false, false, true, false, true, true],
    // §949: «Participă la tombolă» on a registration — the Organizer and the Administrators, the readers of the list; never Tehnic, the volunteer or a member.
    canSetRaffleMark: /*      */ [false, false, false, true, false, true, true],
    // §1020: the same mark at the race-day desk, asked first and audited with who — every role that works the desk; never a member.
    canSetRaffleMarkAtDesk: /**/ [false, true, true, true, true, true, true],
    canTranslateTexts: /*     */ [false, false, true, true, false, true, true],
    canManageRegistrations: /**/ [false, false, false, false, false, true, true],
    canWorkTheDesk: /*        */ [false, true, true, true, true, true, true],
    // §1097: «PR Kit» — the Organizer and the Administrators (the owner, 2026-12-09).
    canOpenPrKit: /*          */ [false, false, false, true, false, true, true],
    // §1145: «Poze private», the club's originals — the Administrators alone.
    canKeepPrivatePhotos: /*  */ [false, false, false, false, false, true, true],
    // «SEO»: Search Console's figures — the Organizer and the Administrators, as «PR Kit» (the owner, 2026-12-11).
    canReadSeo: /*            */ [false, false, false, true, false, true, true],
    // §1025: «Adaugă pe cineva» at the desk and the staff entry — the readers of the list; the desk's Volunteer, the Redactor and Tehnic call one of them.
    canEnterAtDesk: /*        */ [false, false, false, true, false, true, true],
    canManageTestRegistrations: [false, false, false, false, false, true, true],
    canSeeDiagnostics: /*     */ [false, false, false, false, true, true, true],
    canManageStaff: /*        */ [false, false, false, false, false, true, true],
    isSuperadmin: /*          */ [false, false, false, false, false, false, true],
    canWriteLegalTexts: /*    */ [false, false, false, false, false, true, true],
    canManagePlatform: /*     */ [false, false, false, false, false, false, true],
    canManageClubSettings: /* */ [false, false, false, false, false, true, true],
    canReadContent: /*        */ [false, false, true, true, true, true, true],
    // §579: the editor's preview before saving — the Redactor, the Organizer, the Administrators; never Tehnic.
    canPreviewEventDraft: /*  */ [false, false, true, true, false, true, true],
    // «Setări» (§516): every role that reads the club's content — the volunteer has the desk alone.
    canOpenSettings: /*       */ [false, false, true, true, true, true, true],
    // §524: the members' zone is every account's; the backoffice line and the members' pages as for «Echipa».
    isBackofficeRole: /*      */ [false, true, true, true, true, true, true],
    canOpenMembersZone: /*    */ [true, true, true, true, true, true, true],
    canEditMembersPage: /*    */ [false, false, true, false, false, true, true],
    canPublishMembersPage: /* */ [false, false, false, false, false, true, true],
    // §552: the members' discount codes are the Administrator's; their words the Membri texts' rule.
    canManageDiscountCodes: /**/ [false, false, false, false, false, true, true],
    // The member tiers (§811): named and deleted by an Administrator; held by a club member's account alone.
    canManageMemberTiers: /**/ [false, false, false, false, false, true, true],
    canHoldMemberTier: /**/ [true, false, false, false, false, false, false],
    canEditDiscountCodeWords: [false, false, true, false, false, true, true],
    // §683: the members' shop — the Administrator writes, the Organizer reads; Tehnic and the Redactor nothing.
    // §1162, §1190: the tick «Antrenor» makes a coach below the Administrator; from there up the coach's side is the rank's.
    canCoach: /*              */ [false, false, false, false, false, true, true],
    canManageShop: /*         */ [false, false, false, false, false, true, true],
    canReadShop: /*           */ [false, false, false, true, false, true, true],
    canSeeShopMemberAddresses: [false, false, false, true, false, true, true],
  };
  // Exported functions of one argument that are not about a role.
  const NOT_A_ROLE_CAPABILITY = new Set(["isLiveContent", "assignableRoles", "visibleAdminSections", "atLeast"]);
  const capability = (name: string) => (roles as unknown as Record<string, (role: StaffRole) => boolean>)[name];

  it("has a row for every capability the module exports, and the roles in their order", () => {
    expect([...STAFF_ROLES]).toEqual([...ORDER]);
    const exported = Object.entries(roles)
      .filter(([name, value]) => typeof value === "function" && /^(can|is)[A-Z]/.test(name) && !NOT_A_ROLE_CAPABILITY.has(name))
      .filter(([, value]) => (value as (...args: unknown[]) => unknown).length === 1)
      .map(([name]) => name)
      .sort();
    expect(exported).toEqual(Object.keys(MATRIX).sort());
  });

  for (const [name, row] of Object.entries(MATRIX)) {
    it.each(ORDER.map((role, index) => [role, row[index]] as const))(`${name}(%s) is %s`, (role, expected) => {
      expect(capability(name)(role)).toBe(expected);
    });
  }

  // Actor (row) × target (column), in STAFF_ROLES order. The Administrator gives and touches every
  // role but the top one; the Superadministrator every role; nobody below the Administrator any.
  const PAIRS: Record<StaffRole, readonly [boolean, boolean, boolean, boolean, boolean, boolean, boolean]> = {
    MEMBER: [false, false, false, false, false, false, false],
    CONTRIBUTOR: [false, false, false, false, false, false, false],
    COPYWRITER: [false, false, false, false, false, false, false],
    MODERATOR: [false, false, false, false, false, false, false],
    DEV: [false, false, false, false, false, false, false],
    ADMIN: [true, true, true, true, true, true, false],
    SUPERADMIN: [true, true, true, true, true, true, true],
  };
  const pairs = ORDER.flatMap((actor) => ORDER.map((target, index) => [actor, target, PAIRS[actor][index]] as const));

  it.each(pairs)("canAssignRole(%s, %s) is %s", (actor, target, expected) => {
    expect(canAssignRole(actor, target)).toBe(expected);
  });

  it.each(pairs)("canManageMember(%s, %s) is %s", (actor, target, expected) => {
    expect(canManageMember(actor, target)).toBe(expected);
  });

  it.each(ORDER)("assignableRoles(%s) is exactly the targets canAssignRole allows", (actor) => {
    expect(assignableRoles(actor)).toEqual(ORDER.filter((_, index) => PAIRS[actor][index]));
  });
});

/**
 * BR-REQ-060-01, §450 — the doors the V2.03 batch added, each on the side of the line it belongs to.
 *
 * The roles branch drew the line (the Administrator runs the club; the Superadministrator adds the
 * settings that can stop the service) while the batch was adding settings of its own. Each one is
 * pinned here by the predicate its action asks at the door and its service asserts again, so a
 * later move of any of them is made on purpose, in this file.
 */
describe("BR-REQ-060-01 the batch's own settings ask the right predicate (§450)", () => {
  const source = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
  /** The body of one exported action, up to the next export. */
  const action = (file: string, name: string) => {
    const text = source(file);
    const start = text.indexOf(`export async function ${name}(`);
    expect(start, `${file}: ${name}`).toBeGreaterThan(-1);
    const next = text.indexOf("\nexport ", start + 1);
    return text.slice(start, next === -1 ? undefined : next);
  };

  it("«Prin ce pleacă emailurile» (§443) is a club setting: the Administrator's", () => {
    expect(action("src/app/[locale]/admin/settings/emails/actions.ts", "updateEmailTransportAction")).toContain("requireStaffCapability(canManageClubSettings)");
    expect(source("src/modules/notifications/email-transport.ts")).toMatch(/if \(!canManageClubSettings\(actor\.role\)\)/);
  });

  it("«Adresa de contact afișată» (§442) is a club setting: the Administrator's", () => {
    expect(action("src/app/[locale]/admin/pages/contact/actions.ts", "updateShownContactAddressAction")).toContain("requireStaffCapability(canManageClubSettings)");
    expect(source("src/modules/contact/shown-address.ts")).toMatch(/if \(!canManageClubSettings\(actor\.role\)\)/);
  });

  it("«Fundalul site-ului» (§488) is a club setting: the Administrator's, form included", () => {
    expect(action("src/app/[locale]/admin/settings/appearance/actions.ts", "updateSiteTintAction")).toContain("requireStaffCapability(canManageClubSettings)");
    expect(source("src/modules/appearance/site-tint.ts")).toMatch(/if \(!canManageClubSettings\(actor\.role\)\)/);
    expect(source("src/app/[locale]/admin/settings/appearance/page.tsx")).toMatch(/<SiteTintPanel [^>]*mayEdit=\{canManageClubSettings\(actor\.role\)\}/);
  });

  it("«Mărimea textului» (§530) is a club setting: the Administrator's, form included", () => {
    expect(action("src/app/[locale]/admin/settings/appearance/actions.ts", "updateSiteFontSizeAction")).toContain("requireStaffCapability(canManageClubSettings)");
    expect(source("src/modules/appearance/site-font-size.ts")).toMatch(/if \(!canManageClubSettings\(actor\.role\)\)/);
    expect(source("src/app/[locale]/admin/settings/appearance/page.tsx")).toMatch(/<SiteFontSizePanel [^>]*mayEdit=\{canManageClubSettings\(actor\.role\)\}/);
  });

  it("«Tema v2» (§708) is a club setting: the Administrator's, form included", () => {
    expect(action("src/app/[locale]/admin/settings/appearance/actions.ts", "updateSiteLookAction")).toContain("requireStaffCapability(canManageClubSettings)");
    expect(source("src/modules/appearance/site-look.ts")).toMatch(/if \(!canManageClubSettings\(actor\.role\)\)/);
    expect(source("src/app/[locale]/admin/settings/appearance/page.tsx")).toMatch(/<SiteLookPanel [^>]*mayEdit=\{canManageClubSettings\(actor\.role\)\}/);
  });

  it("«Pagina principală» (§714) is a club setting: the Administrator's, form included", () => {
    expect(action("src/app/[locale]/admin/settings/appearance/actions.ts", "updateHomePageAction")).toContain("requireStaffCapability(canManageClubSettings)");
    expect(source("src/modules/appearance/home-page.ts")).toMatch(/if \(!canManageClubSettings\(actor\.role\)\)/);
    expect(source("src/app/[locale]/admin/settings/appearance/page.tsx")).toMatch(/<HomePagePanel [^>]*mayEdit=\{canManageClubSettings\(actor\.role\)\}/);
  });

  it("the month's budget thresholds (§447) are a platform setting: the Superadministrator's, form included", () => {
    expect(action("src/app/[locale]/admin/settings/costs/actions.ts", "updateBudgetThresholdsAction")).toContain("requireStaffCapability(canManagePlatform)");
    expect(source("src/modules/diagnostics/budget-thresholds.ts")).toMatch(/if \(!canManagePlatform\(actor\.role\)\)/);
    expect(source("src/app/[locale]/admin/settings/costs/page.tsx")).toMatch(/<NeonBudgetPanel [^>]*mayEdit=\{canManagePlatform\(actor\.role\)\}/);
    expect([canManagePlatform("ADMIN"), canManagePlatform("SUPERADMIN")]).toEqual([false, true]);
  });

  it("removing a newsletter address by hand (§445) is a registrations verb: the Administrator's", () => {
    expect(action("src/app/[locale]/admin/newsletter/actions.ts", "withdrawNewsletterAddressAction")).toContain("requireStaffCapability(canManageRegistrations)");
    expect(source("src/modules/newsletter/service.ts")).toMatch(/if \(!canManageRegistrations\(actor\.role\)\)/);
  });
});

/**
 * BR-REQ-060-01, §687 — permissions per person on top of the ladder: «Gestionează magazinul»
 * (`shop.manage`). A grant opens the shop's verbs to the backoffice role it is given to, never a
 * member's address, and never anything to a member.
 */
describe("BR-REQ-060-01 «Gestionează magazinul» — a grant on top of the role (§687)", () => {
  const ORDER = ["MEMBER", "CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN", "SUPERADMIN"] as const;
  const holder = (role: StaffRole): StaffActor => ({ role, permissions: new Set(["shop.manage"] as const) });
  const without = (role: StaffRole): StaffActor => ({ role, permissions: new Set() });

  it.each(["CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV"] as const)("a %s holding it runs and reads the shop, and sees addresses only as the role does", (role) => {
    expect(roles.canManageShop(holder(role))).toBe(true);
    expect(roles.canReadShop(holder(role))).toBe(true);
    expect(roles.canSeeShopMemberAddresses(holder(role))).toBe(roles.canSeeShopMemberAddresses(role));
    // Nothing else moves with it: the grant is the shop, not a rank.
    expect(roles.canManageRegistrations(holder(role))).toBe(roles.canManageRegistrations(role));
    expect(roles.canReadRegistrations(holder(role))).toBe(roles.canReadRegistrations(role));
    expect(roles.canSendNewsletter(holder(role))).toBe(roles.canSendNewsletter(role));
  });

  it("a volunteer without it — or with an empty or missing set — gets the shop no more than before", () => {
    for (const subject of [without("CONTRIBUTOR"), { role: "CONTRIBUTOR" } as StaffActor, "CONTRIBUTOR" as const]) {
      expect(roles.canManageShop(subject)).toBe(false);
      expect(roles.canReadShop(subject)).toBe(false);
    }
  });

  it("a member with a stale grant row gets nothing: a member is no staff (§524)", () => {
    expect(roles.canManageShop(holder("MEMBER"))).toBe(false);
    expect(roles.canReadShop(holder("MEMBER"))).toBe(false);
    expect(roles.canSeeShopMemberAddresses(holder("MEMBER"))).toBe(false);
    expect(visibleAdminSections(holder("MEMBER"))).toEqual([]);
  });

  it("the Administrators have it by rank, with or without a row", () => {
    for (const role of ["ADMIN", "SUPERADMIN"] as const) {
      expect(roles.canManageShop(role)).toBe(true);
      expect(roles.canManageShop(without(role))).toBe(true);
      expect(roles.impliesPermission(role, "shop.manage")).toBe(true);
    }
    expect(ORDER.filter((role) => roles.impliesPermission(role, "shop.manage"))).toEqual(["ADMIN", "SUPERADMIN"]);
  });

  it("canHoldPermission: every backoffice role below the Administrator; never a member, never the rank that has it", () => {
    expect(ORDER.map((role) => roles.canHoldPermission(role, "shop.manage"))).toEqual([false, true, true, true, true, false, false]);
  });

  // Actor (row) × target role (column), STAFF_ROLES order: who may tick «Gestionează magazinul» for whom.
  const GRANTS: Record<StaffRole, readonly boolean[]> = {
    MEMBER: [false, false, false, false, false, false, false],
    CONTRIBUTOR: [false, false, false, false, false, false, false],
    COPYWRITER: [false, false, false, false, false, false, false],
    MODERATOR: [false, false, false, false, false, false, false],
    DEV: [false, false, false, false, false, false, false],
    // An Administrator: the volunteer, the Redactor, the Organizer, the Tehnic — never a member,
    // never an Administrator (it is in the role), never a Superadministrator's row.
    ADMIN: [false, true, true, true, true, false, false],
    SUPERADMIN: [false, true, true, true, true, false, false],
  };
  const grantPairs = ORDER.flatMap((actor) => ORDER.map((target, index) => [actor, target, GRANTS[actor][index]] as const));

  it.each(grantPairs)("canGrantPermission(%s, %s, shop.manage) is %s", (actor, target, expected) => {
    expect(roles.canGrantPermission(actor, target, "shop.manage")).toBe(expected);
    // The actor's own grants change nothing about who they may grant to.
    expect(roles.canGrantPermission(holder(actor), target, "shop.manage")).toBe(expected);
  });

  it("an Administrator never grants on their own row's role, nor on a Superadministrator's; a Superadministrator's row is a Superadministrator's (§450)", () => {
    expect(roles.canGrantPermission("ADMIN", "ADMIN", "shop.manage")).toBe(false);
    expect(roles.canGrantPermission("ADMIN", "SUPERADMIN", "shop.manage")).toBe(false);
    expect(roles.canGrantPermission("SUPERADMIN", "CONTRIBUTOR", "shop.manage")).toBe(true);
  });

  it("a volunteer holding it is offered «Magazin» and nothing else new, in the bar's order", () => {
    expect(visibleAdminSections(holder("CONTRIBUTOR"))).toEqual(["checkin", "shop", "guide"]);
    expect(visibleAdminSections(without("CONTRIBUTOR"))).toEqual(["checkin", "guide"]);
    for (const role of ORDER) {
      const added = visibleAdminSections(holder(role)).filter((section) => !visibleAdminSections(role).includes(section));
      expect(added, role).toEqual(roles.canHoldPermission(role, "shop.manage") && !roles.canReadShop(role) ? ["shop"] : []);
    }
    // The Tehnic holding it reads the shop's orders by name — and still not the participant list.
    expect(visibleAdminSections(holder("DEV"))).toContain("shop");
    expect(visibleAdminSections(holder("DEV"))).not.toContain("registrations");
  });

  it("a role-only subject and an actor without grants are offered the same sections", () => {
    for (const role of ORDER) expect(visibleAdminSections(without(role)), role).toEqual(visibleAdminSections(role));
  });

  it("«Antrenor» (§1162): the tick is held by any backoffice role, implied by none, granted by an Administrator and never on a member's row; an Administrator coaches without it (§1190)", () => {
    const coach = (role: StaffRole): StaffActor => ({ role, permissions: new Set(["training.coach"] as const) });
    expect(ORDER.filter((role) => roles.impliesPermission(role, "training.coach"))).toEqual([]);
    expect(ORDER.map((role) => roles.canHoldPermission(role, "training.coach"))).toEqual([false, true, true, true, true, true, true]);
    for (const role of ORDER) {
      expect(roles.canCoach(coach(role)), role).toBe(role !== "MEMBER");
      expect(roles.canCoach(holder(role)), role).toBe(role === "ADMIN" || role === "SUPERADMIN");
      // The grant opens the plans and nothing of the backoffice.
      expect(visibleAdminSections(coach(role)), role).toEqual(visibleAdminSections(role));
    }
    expect(roles.canGrantPermission("ADMIN", "ADMIN", "training.coach")).toBe(true);
    expect(roles.canGrantPermission("ADMIN", "CONTRIBUTOR", "training.coach")).toBe(true);
    expect(roles.canGrantPermission("ADMIN", "MEMBER", "training.coach")).toBe(false);
    expect(roles.canGrantPermission("MODERATOR", "CONTRIBUTOR", "training.coach")).toBe(false);
  });

  it("a permission on one's own row (§1173): «Antrenor» alone, and a Superadministrator's alone", () => {
    for (const permission of roles.STAFF_PERMISSIONS) {
      expect(ORDER.filter((role) => roles.canTakePermission(role, permission)), permission).toEqual(permission === "training.coach" ? ["SUPERADMIN"] : []);
    }
  });

  it("the known permissions are two, and a grant is never read except through a named predicate", () => {
    expect([...roles.STAFF_PERMISSIONS]).toEqual(["shop.manage", "training.coach"]);
    // No page, action or service reads the set itself: the grant is a predicate's business.
    const offenders = (["src/app", "src/modules"] as const).flatMap((dir) => grepPermissionsHas(path.join(process.cwd(), dir)));
    expect(offenders).toEqual([]);
  });
});

/** Files under `dir` that ask `.permissions.has(` — allowed in `domain/roles.ts` alone. */
function grepPermissionsHas(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) found.push(...grepPermissionsHas(full));
    else if (/\.tsx?$/.test(entry) && !full.endsWith(path.join("domain", "roles.ts")) && /\.permissions\??\.has\(/.test(readFileSync(full, "utf8"))) {
      found.push(path.relative(process.cwd(), full));
    }
  }
  return found;
}

describe("§1006 BR-REQ-060-01 who accepts the team's undertaking before the backoffice opens", () => {
  // In STAFF_ROLES order: Membru, Voluntar, Redactor, Organizator, Tehnic, Administrator, Superadministrator.
  const ASKED: Record<StaffRole, boolean> = {
    MEMBER: false,
    CONTRIBUTOR: true,
    COPYWRITER: true,
    MODERATOR: true,
    DEV: true,
    ADMIN: false,
    SUPERADMIN: false,
  };

  it.each(STAFF_ROLES.map((role) => [role, ASKED[role]] as const))("mustAcceptTeamAgreement(%s) is %s", (role, expected) => {
    expect(roles.mustAcceptTeamAgreement(role)).toBe(expected);
  });

  it("asks every backoffice role below the Administrator, and never a club member, who has no backoffice (§524)", () => {
    expect(STAFF_ROLES.filter((role) => roles.mustAcceptTeamAgreement(role))).toEqual(["CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV"]);
    for (const role of STAFF_ROLES) {
      if (!roles.mustAcceptTeamAgreement(role)) continue;
      expect(roles.isBackofficeRole(role), role).toBe(true);
      // Nobody is asked to accept a text they could approve themselves.
      expect(roles.canWriteLegalTexts(role), role).toBe(false);
    }
  });

  it("reads the role alone: a grant on top of it (§687) neither asks nor spares anybody", () => {
    const shop: StaffActor["permissions"] = new Set(["shop.manage"]);
    expect(roles.mustAcceptTeamAgreement({ role: "CONTRIBUTOR", permissions: shop })).toBe(true);
    expect(roles.mustAcceptTeamAgreement({ role: "ADMIN", permissions: shop })).toBe(false);
  });
});
