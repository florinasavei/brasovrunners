import { isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffUser } from "@/db/schema/staff-users";
import { STAFF_ROLES, type StaffRole, visibleAdminSections } from "@/modules/staff-identity/domain/roles";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

/**
 * BR-REQ-060-01, §450 — what an Administrator and a Superadministrator see on `/admin/staff`.
 *
 * The service refuses an Administrator who reaches for a Superadministrator; this is the other
 * half, the page: a Superadministrator's row carries a line saying whose it is and no verb, and
 * every role select — the invitation's and each row's — offers exactly the roles the reader may
 * give. The page is a Server Component, so it is called and its element tree walked: the selects'
 * options are a closed menu that no static render would print.
 */
let actor: StaffUser;
let team: StaffUser[];
/** Each row's state of the team's undertaking (§1006), as `teamAgreementStates` would read it; none unless a test says. */
let agreements = new Map<string, unknown>();
/** Whether the club's members sign in at their own door (§1160), and the addresses Zitadel has no account for (§288). */
let membersAtEntra = false;
let withoutAccount = new Set<string>();

vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const ro = (await import("../../../messages/ro.json")).default;
  return {
    getTranslations: async (namespace: string) => createTranslator({ locale: "ro", messages: ro, namespace: namespace as "Admin" }),
    setRequestLocale: () => undefined,
  };
});
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/i18n/navigation", () => ({ getPathname: () => "/ro/admin/staff" }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/shared/config/env", () => ({ env: { STAFF_AUTH_MODE: "dev-switcher" } }));
vi.mock("@/modules/staff-identity/session", () => ({ requireStaff: async () => actor }));
vi.mock("@/modules/staff-identity/service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/staff-identity/service")>()),
  listStaff: async () => team,
}));
// The levels the club named (§811): the page reads them; none here.
vi.mock("@/modules/content/member-tiers/repository", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/content/member-tiers/repository")>()),
  listAllMemberTiers: async () => [],
}));
vi.mock("@/modules/membership/repository", () => ({ listRequests: async () => [] }));
vi.mock("@/modules/staff-identity/members-sign-in", () => ({ membersSignInByEntra: async () => membersAtEntra }));
vi.mock("@/modules/staff-identity/zitadel-users", () => ({ isZitadelInviteConfigured: () => false }));
vi.mock("@/modules/diagnostics/invite-key", () => ({
  checkInviteKey: async () => ({ kind: "inapplicable" }),
  hasNoAccount: (_accounts: unknown, email: string) => withoutAccount.has(email),
}));
// The dialogs' email lines come from the one builder (`confirmWords().mail`), whose own test holds its words.
vi.mock("@/shared/feedback/confirm-words", () => ({ confirmWords: async () => ({ cancel: "Renunță", mail: () => ({}), line: () => ({ text: "" }) }) }));
// «Retrimite invitația»'s two answers read the club's timing (§540); the roles do not depend on it.
vi.mock("@/modules/notifications/send-now-choice", () => ({ sendNowChoiceFor: async () => null }));
vi.mock("@/shared/forms/refusal-messages", () => ({ refusalMessages: async () => ({}) }));
// The invitations' refusals (§671) are a read of the outbox; the roles do not depend on them.
vi.mock("@/modules/notifications/delivery-evidence", () => ({ refusedInvitations: async () => new Map() }));
// The team's undertaking (§1006): each row's state, as the test sets it.
vi.mock("@/modules/staff-identity/team-agreement", () => ({ teamAgreementStates: async () => agreements }));
vi.mock("@/app/[locale]/admin/actions", () => ({
  changeStaffRoleAction: vi.fn(),
  inviteStaffAction: vi.fn(),
  inviteMembersAction: vi.fn(),
  resendStaffInviteAction: vi.fn(),
  revokeStaffAction: vi.fn(),
  sendStaffPasswordResetAction: vi.fn(),
  setMemberTierAction: vi.fn(),
  setStaffAccountActiveAction: vi.fn(),
  setStaffPermissionAction: vi.fn(),
}));

const { default: StaffPage } = await import("@/app/[locale]/admin/staff/page");

type Props = Record<string, unknown> & { children?: ReactNode };

/** Every element under `node`, depth first, through children. */
function elements(node: ReactNode, acc: ReactElement<Props>[] = []): ReactElement<Props>[] {
  if (Array.isArray(node)) {
    for (const child of node) elements(child as ReactNode, acc);
    return acc;
  }
  if (!isValidElement<Props>(node)) return acc;
  acc.push(node);
  elements(node.props.children, acc);
  return acc;
}

/** Rows nobody has signed in with, as the test sets them. */
let notYetIn = new Set<string>();

function member(id: string, role: StaffRole): StaffUser {
  return {
    id,
    email: `${id}@dev.test`,
    displayName: id,
    role,
    firstSignedInAt: notYetIn.has(id) ? null : new Date("2026-09-01T10:00:00.000Z"),
  } as unknown as StaffUser;
}

/** The tree under the first element whose `data-testid` is `testId`. */
const under = (tree: ReactElement<Props>[], testId: string) => elements(tree.find((element) => element.props["data-testid"] === testId));

/**
 * The page's tree, the «Adaugă o persoană» form's, and each member's row fold (§842) as the page draws it — its line and,
 * behind the pencil, its controls — with `controls` the fold's body alone (nothing for a row that has no fold).
 */
async function render(reader: StaffRole) {
  actor = member("reader", reader);
  team = [actor, ...STAFF_ROLES.map((role) => member(`m-${role}`, role))];
  const tree = await StaffPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve({}) });
  const all = elements(tree);
  const rowOf = (id: string) => elements(all.find((element) => element.props["data-testid"] === "staff-row" && element.props["data-staff-id"] === id));
  const rows = new Map(team.map((row) => [row.id, rowOf(row.id)]));
  const controls = new Map(
    team.map((row) => {
      const fold = rows.get(row.id)!.find((element) => element.props["data-testid"] === "staff-row-edit");
      // The fold's children: the line (`summary`) and the controls under it.
      const body = fold ? (fold.props.children as ReactNode[]).filter((child) => !(isValidElement<Props>(child) && child.props["data-testid"] === "staff-row-toggle")) : [];
      return [row.id, elements(body)];
    }),
  );
  return { all, invite: under(all, "staff-invite-form"), rows, controls };
}

/** The values a select named `role` offers inside `tree`. */
function roleOptions(tree: ReactElement<Props>[]): string[][] {
  return tree
    .filter((element) => element.props.name === "role" && element.props.select === true)
    .map((select) => elements(select.props.children).map((option) => String(option.props.value)));
}

/** The chips on a row's line, by test id, in order. */
const chips = (tree: ReactElement<Props>[]) => tree.flatMap((element) => (typeof element.props.testId === "string" ? [element.props.testId] : []));

const superadminLine = (tree: ReactElement<Props>[]) => tree.filter((element) => element.props["data-testid"] === "staff-superadmin-row");

describe("BR-REQ-060-01 the team page, read by an Administrator (§450)", () => {
  let page: Awaited<ReturnType<typeof render>>;
  beforeEach(async () => {
    page = await render("ADMIN");
  });

  it("offers every role but the Superadministrator in the invitation", () => {
    const inviteSelects = roleOptions(page.invite);
    expect(inviteSelects).toEqual([["MEMBER", "CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN"]]);
  });

  it("says under the invitation's role what the volunteer's bar holds: the race day, and «PR Kit» no longer (§1015, §1097)", () => {
    // The bar offers a Voluntar «Ziua cursei», «Ghid»; «PR Kit» left it in §1097 — the owner, 2026-12-09: «Volunteers should not
    // be able to see the PR kit, just the admins and organizers» — and the words under the picker say so.
    expect(visibleAdminSections("CONTRIBUTOR")).not.toContain("prKit");
    expect(visibleAdminSections("MODERATOR")).toContain("prKit");
    const select = page.invite.find((element) => element.props.name === "role" && element.props.select === true)!;
    expect(String(select.props.helperText)).not.toContain("«PR Kit»");
    const volunteer = elements(select.props.children).find((option) => option.props.value === "CONTRIBUTOR")!;
    expect([volunteer.props.children].flat().join("")).not.toContain("«PR Kit»");
    for (const catalogue of [ro, en]) {
      expect(catalogue.Admin.staff.roleHelp).not.toContain("«PR Kit»");
      expect(catalogue.Admin.staff.roles.CONTRIBUTOR).not.toContain("«PR Kit»");
      expect(catalogue.Admin.staff.roles.MODERATOR).toContain("«PR Kit»");
    }
  });

  it("shows a Superadministrator's row as a line with no verb", () => {
    const row = page.rows.get("m-SUPERADMIN")!;
    const line = superadminLine(row);
    expect(line).toHaveLength(1);
    expect(line[0].props.children).toBe("Rolul și accesul unui Superadministrator le schimbă doar un Superadministrator.");
    expect(roleOptions(row)).toEqual([]);
    expect(row.some((element) => typeof element.props.action === "function")).toBe(false);
    // A line, not a fold: a fold that opens onto nothing is a control that lies (§842).
    expect(row.some((element) => element.props["data-testid"] === "staff-row-edit")).toBe(false);
    expect(chips(row)).toEqual(["staff-role"]);
  });

  it.each(STAFF_ROLES.filter((role) => role !== "SUPERADMIN"))("gives the %s row a role select without the top role, and no line", (role) => {
    const row = page.rows.get(`m-${role}`)!;
    expect(superadminLine(row)).toEqual([]);
    expect(roleOptions(row)).toEqual([["MEMBER", "CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN"]]);
  });

  it("offers nothing on the reader's own row: a line with «Tu», no fold and no form", () => {
    const own = page.rows.get("reader")!;
    expect(own.some((element) => element.props["data-testid"] === "staff-row-edit")).toBe(false);
    expect(own.some((element) => typeof element.props.action === "function")).toBe(false);
    expect(chips(own)).toEqual(["staff-role", "staff-you"]);
  });

  it.each(STAFF_ROLES.filter((role) => role !== "SUPERADMIN"))("folds the %s row's controls behind its line, «Retrage accesul» last", (role) => {
    const controls = page.controls.get(`m-${role}`)!;
    const forms = controls.filter((element) => typeof element.props.action === "function").map((element) => element.props["data-testid"]);
    expect(forms[0]).toBe("staff-role-form");
    expect(forms.at(-1)).toBe("staff-revoke-form");
    // Signed in: the password reset, not the invitation again (§171); both account verbs and the revoke ask first (§256, §384).
    expect(forms).toContain("staff-password-form");
    expect(forms).not.toContain("staff-resend-form");
    for (const form of controls.filter((element) => typeof element.props.action === "function")) expect(form.props.confirm, String(form.props["data-testid"])).toBeTruthy();
    const destructive = controls.filter((element) => (element.props.confirm as { destructive?: boolean } | undefined)?.destructive).map((element) => element.props["data-testid"]);
    expect(destructive).toEqual(expect.arrayContaining(["staff-deactivate-form", "staff-revoke-form"]));
  });
});

/**
 * BR-REQ-060-01, §1167 — a member whose door is Entra (§1160) has no account at Zitadel, and none is missing: the row carries no
 * mark, the list no advice to remove and add them again (which would delete what they wrote in the members' zone), and no verb that
 * acts at Zitadel. A colleague without one keeps the mark. Removing anybody says first what goes with the row.
 */
describe("BR-REQ-060-01 a member's row once members sign in at Entra (§1167)", () => {
  beforeEach(() => {
    withoutAccount = new Set(["m-MEMBER@dev.test", "m-DEV@dev.test"]);
  });
  afterEach(() => {
    withoutAccount = new Set();
    notYetIn = new Set();
    membersAtEntra = false;
  });
  const formsOf = (page: Awaited<ReturnType<typeof render>>, id: string) => page.controls.get(id)!.filter((element) => typeof element.props.action === "function").map((element) => element.props["data-testid"]);
  const revokeBody = (page: Awaited<ReturnType<typeof render>>, id: string) => (page.controls.get(id)!.find((element) => element.props["data-testid"] === "staff-revoke-form")!.props.confirm as { body: string }).body;

  it("marks nothing, advises nothing and offers no verb at Zitadel; the invitation again stays", async () => {
    membersAtEntra = true;
    const page = await render("ADMIN");
    expect(chips(page.rows.get("m-MEMBER")!)).not.toContain("staff-no-account");
    expect(formsOf(page, "m-MEMBER")).toEqual(["staff-role-form", "staff-resend-form", "staff-revoke-form"]);
    expect(chips(page.rows.get("m-DEV")!)).toContain("staff-no-account");
    expect(formsOf(page, "m-DEV")).toContain("staff-deactivate-form");
    expect(page.all.some((element) => element.props["data-testid"] === "staff-no-account-help")).toBe(true);
    withoutAccount = new Set(["m-MEMBER@dev.test"]);
    expect((await render("ADMIN")).all.some((element) => element.props["data-testid"] === "staff-no-account-help")).toBe(false);
  });

  it("before that, a member with no account is marked like anybody, and the way out is the invitation again, not the row's removal first", async () => {
    const page = await render("ADMIN");
    expect(chips(page.rows.get("m-MEMBER")!)).toContain("staff-no-account");
    expect(formsOf(page, "m-MEMBER")).toContain("staff-deactivate-form");
    for (const [catalogue, resend, revoke] of [[ro, "„Retrimite invitația”", "„Retrage accesul”"], [en, "“Resend the invitation”", "“Revoke access”"]] as const) {
      const help = catalogue.Admin.staff.noAccountHelp;
      expect(resend).toContain(catalogue.Admin.staff.resendInvite);
      expect(help.indexOf(resend)).toBeGreaterThan(-1);
      expect(help.indexOf(revoke)).toBeGreaterThan(help.indexOf(resend));
    }
  });

  it("says what is deleted with the row: a member's zone, and a colleague's part in it — and, while members sign in at Zitadel, that the account there stays (§1167)", async () => {
    const lost = "m-MEMBER nu mai intră în zona membrilor. Se șterge și tot ce a scris acolo: antrenamentele, cursele și obiectivele; nu se poate reveni.";
    const page = await render("ADMIN");
    expect(revokeBody(page, "m-MEMBER")).toBe(`${lost} Contul de autentificare rămâne: apasă întâi „Dezactivează contul”.`);
    expect(revokeBody(page, "m-DEV")).toContain("Se șterge și ce a scris în zona membrilor");
    membersAtEntra = true;
    expect(revokeBody(await render("ADMIN"), "m-MEMBER")).toBe(lost);
  });

  it("«Nu s-a autentificat încă» is said of who signs in at Zitadel alone: a sign-in at Entra leaves nothing on the row (§1167)", async () => {
    notYetIn = new Set(["m-MEMBER", "m-DEV"]);
    expect(chips((await render("ADMIN")).rows.get("m-MEMBER")!)).toContain("staff-pending");
    membersAtEntra = true;
    const page = await render("ADMIN");
    expect(chips(page.rows.get("m-MEMBER")!)).not.toContain("staff-pending");
    expect(chips(page.rows.get("m-DEV")!)).toContain("staff-pending");
  });
});

describe("BR-REQ-060-01 the team page, read by a Superadministrator (§450)", () => {
  let page: Awaited<ReturnType<typeof render>>;
  beforeEach(async () => {
    page = await render("SUPERADMIN");
  });

  it("offers every role in the invitation", () => {
    expect(roleOptions(page.invite)).toEqual([[...STAFF_ROLES]]);
  });

  it.each([...STAFF_ROLES])("gives the %s row every role and no read-only line", (role) => {
    const row = page.rows.get(`m-${role}`)!;
    expect(superadminLine(row)).toEqual([]);
    expect(roleOptions(row)).toEqual([[...STAFF_ROLES]]);
  });
});

describe("BR-REQ-060-01 the team page below the Administrator", () => {
  it.each(STAFF_ROLES.filter((role) => role !== "ADMIN" && role !== "SUPERADMIN"))("answers 404 to a %s", async (role) => {
    await expect(render(role)).rejects.toThrow("NOT_FOUND");
  });
});

/**
 * BR-REQ-060-01, §687 — «Gestionează magazinul» on the rows: offered where the service would accept
 * it, drawn ticked and greyed where the role has it by rank, absent elsewhere.
 */
describe("BR-REQ-060-01 «Gestionează magazinul» on «Echipa» (§687)", () => {
  const tickForm = (row: ReactElement<Props>[]) => row.filter((element) => element.props["data-testid"] === "staff-permission-shop-form");
  const implied = (row: ReactElement<Props>[]) => row.filter((element) => element.props["data-testid"] === "staff-permission-shop-implied");
  /** The boxes of the shop's own form: «Antrenor» (§1162) is a second form on the row. */
  const shopForm = (row: ReactElement<Props>[]) => tickForm(row).flatMap((form) => elements(form));
  const coachForm = (row: ReactElement<Props>[]) => row.filter((element) => element.props["data-testid"] === "staff-permission-coach-form");
  const hidden = (row: ReactElement<Props>[], name: string) =>
    row.filter((element) => element.type === "input" && element.props.name === name).map((element) => element.props.value);

  it.each(["CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV"] as const)("an Administrator is offered the tick on a %s row, posting the permission and its new state", async (role) => {
    const page = await render("ADMIN");
    const row = page.rows.get(`m-${role}`)!;
    expect(tickForm(row)).toHaveLength(1);
    expect(hidden(shopForm(row), "permission")).toEqual(["shop.manage"]);
    expect(hidden(shopForm(row), "on")).toEqual(["1"]);
    expect(implied(row)).toEqual([]);
  });

  it("a row that holds it posts the tick off, and its line carries the chip «Magazin»", async () => {
    actor = member("reader", "ADMIN");
    const holder = { ...member("m-holder", "CONTRIBUTOR"), permissions: new Set(["shop.manage"]) } as unknown as StaffUser;
    team = [actor, holder, member("m-plain", "CONTRIBUTOR")];
    const tree = elements(await StaffPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve({}) }));
    const rowOf = (id: string) => elements(tree.find((element) => element.props["data-staff-id"] === id));
    const lineOf = (id: string) => elements(rowOf(id).find((element) => element.props["data-testid"] === "staff-row-toggle"));
    expect(hidden(shopForm(rowOf("m-holder")), "on")).toEqual(["0"]);
    expect(lineOf("m-holder").filter((element) => element.props.testId === "staff-permission-shop").map((element) => element.props.label)).toEqual(["Magazin"]);
    expect(lineOf("m-plain").filter((element) => element.props.testId === "staff-permission-shop")).toEqual([]);
  });

  it("«Antrenor» (§1162): offered on every backoffice row an Administrator may change, an Administrator's too, never on a member's or on the reader's own; the holder's line carries the chip", async () => {
    const page = await render("ADMIN");
    for (const role of ["CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN"]) {
      const forms = coachForm(page.rows.get(`m-${role}`)!);
      expect(forms, role).toHaveLength(1);
      expect(hidden(elements(forms[0]), "permission"), role).toEqual(["training.coach"]);
      expect(hidden(elements(forms[0]), "on"), role).toEqual(["1"]);
    }
    for (const id of ["m-MEMBER", "reader", "m-SUPERADMIN"]) expect(coachForm(page.rows.get(id)!), id).toEqual([]);

    actor = member("reader", "ADMIN");
    team = [actor, { ...member("m-coach", "CONTRIBUTOR"), permissions: new Set(["training.coach"]) } as unknown as StaffUser];
    const tree = elements(await StaffPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve({}) }));
    const row = elements(tree.find((element) => element.props["data-staff-id"] === "m-coach"));
    expect(hidden(elements(coachForm(row)[0]), "on")).toEqual(["0"]);
    expect(row.filter((element) => element.props.testId === "staff-permission-coach").map((element) => element.props.label)).toEqual(["Antrenor"]);
  });

  it("«Antrenor» asks first in the words of what it does: on an Administrator's row it only says who coaches, for they see that side anyway (§1190)", async () => {
    actor = member("reader", "SUPERADMIN");
    const ticked = (id: string, role: StaffRole) => ({ ...member(id, role), permissions: new Set(["training.coach"]) }) as unknown as StaffUser;
    team = [actor, member("m-plain", "CONTRIBUTOR"), ticked("m-coach", "CONTRIBUTOR"), member("m-admin", "ADMIN"), ticked("m-admin-coach", "ADMIN")];
    const tree = elements(await StaffPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve({}) }));
    const asks = (id: string) => (coachForm(elements(tree.find((element) => element.props["data-staff-id"] === id)))[0].props.confirm as { body: string }).body;
    expect(asks("m-plain")).toContain("va putea scrie planuri de antrenament");
    expect(asks("m-coach")).toContain("Planurile scrise se ascund");
    expect(asks("m-admin")).toContain("o vede oricum, ca administrator");
    expect(asks("m-admin-coach")).toContain("își păstrează planurile");
  });

  it("a Superadministrator's own row offers them «Antrenor» and nothing else, under the line, asked first (§1173)", async () => {
    const own = (await render("SUPERADMIN")).rows.get("reader")!;
    const forms = own.filter((element) => typeof element.props.action === "function");
    expect(forms.map((form) => form.props["data-testid"])).toEqual(["staff-permission-coach-form"]);
    expect(forms[0].props.confirm).toBeTruthy();
    expect(hidden(elements(forms[0]), "permission")).toEqual(["training.coach"]);
    expect(hidden(elements(forms[0]), "on")).toEqual(["1"]);
    expect(own.some((element) => element.props["data-testid"] === "staff-row-edit")).toBe(false);
  });

  it("filters the list by role, and by «Antrenor»: a chip per role somebody holds with how many, and anything else in the address is everybody", async () => {
    actor = member("reader", "ADMIN");
    team = [actor, member("m-1", "CONTRIBUTOR"), { ...member("m-2", "CONTRIBUTOR"), permissions: new Set(["training.coach"]) } as unknown as StaffUser];
    const draw = async (role?: string) => {
      const tree = elements(await StaffPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve({ role }) }));
      const filter = elements(tree.find((element) => element.props["data-testid"] === "staff-role-filter"));
      return {
        chips: filter.flatMap((element) => (typeof element.props.label === "string" ? [element.props.label] : [])),
        active: filter.filter((element) => element.props.active === true).map((element) => element.props.label),
        rows: tree.filter((element) => element.props["data-testid"] === "staff-row").map((element) => element.props["data-staff-id"]),
      };
    };
    expect(await draw()).toEqual({ chips: ["Toate (3)", "Administrator (1)", "Voluntar (2)", "Antrenor (1)"], active: ["Toate (3)"], rows: ["reader", "m-1", "m-2"] });
    expect(await draw("CONTRIBUTOR")).toMatchObject({ active: ["Voluntar (2)"], rows: ["m-1", "m-2"] });
    expect((await draw("COACH")).rows).toEqual(["m-2"]);
    expect((await draw("nimic")).rows).toHaveLength(3);
  });

  it("an Administrator's row is drawn ticked and greyed, «inclus în rol»; a member's row has no tick", async () => {
    const page = await render("ADMIN");
    const admin = page.rows.get("m-ADMIN")!;
    expect(tickForm(admin)).toEqual([]);
    expect(implied(admin)).toHaveLength(1);
    expect(implied(admin)[0].props.disabled).toBe(true);
    const memberRow = page.rows.get("m-MEMBER")!;
    expect(tickForm(memberRow)).toEqual([]);
    expect(implied(memberRow)).toEqual([]);
  });

  it("nothing on the reader's own row or on a Superadministrator's row an Administrator reads", async () => {
    const page = await render("ADMIN");
    expect(tickForm(page.rows.get("reader")!)).toEqual([]);
    expect(implied(page.rows.get("reader")!)).toEqual([]);
    expect(tickForm(page.rows.get("m-SUPERADMIN")!)).toEqual([]);
    expect(implied(page.rows.get("m-SUPERADMIN")!)).toEqual([]);
  });

  it("a Superadministrator is offered it on the same rows, and sees the top role's row greyed", async () => {
    const page = await render("SUPERADMIN");
    for (const role of ["CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV"] as const) expect(tickForm(page.rows.get(`m-${role}`)!), role).toHaveLength(1);
    expect(implied(page.rows.get("m-SUPERADMIN")!)).toHaveLength(1);
    expect(tickForm(page.rows.get("m-MEMBER")!)).toEqual([]);
  });
});

/**
 * §842 — «Adaugă o persoană» and «Adaugă mai mulți membri» are folds after the list, like every «Adaugă…» of the backoffice:
 * open by themselves only while there is nobody to edit — the team is the reader alone, whose own row is always on the list.
 */
describe("§842 the add folds on «Echipa»", () => {
  const folds = (tree: ReactElement<Props>[]) =>
    ["staff-invite", "staff-members"].map((testId) => (tree.find((element) => element.props["data-testid"] === testId)!.props.openWhen as { primary: boolean }).primary);

  it("stay closed while the team has someone besides the reader", async () => {
    const page = await render("ADMIN");
    expect(folds(page.all)).toEqual([false, false]);
  });

  it("open by themselves while the reader is alone on the list", async () => {
    actor = member("reader", "ADMIN");
    team = [actor];
    const tree = elements(await StaffPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve({}) }));
    expect(folds(tree)).toEqual([true, true]);
  });

  it("come after the list", async () => {
    const page = await render("ADMIN");
    const order = page.all.map((element) => element.props["data-testid"]).filter((testId) => testId === "staff-list" || testId === "staff-invite" || testId === "staff-members");
    expect(order).toEqual(["staff-list", "staff-invite", "staff-members"]);
  });
});

/**
 * «Trimite invitațiile acum» unticked on «Adaugă mai mulți membri» (the design «telling the owner about every email a
 * staff press sends», slice 4): «Nu a plecat nicio invitație» only when an invitation was kept back — never when every
 * address was already a member and nobody new was added — and «Invitațiile sunt pe drum» only when one is.
 */
describe("the banner after «Adaugă mai mulți membri» says an invitation was kept back only when one was", () => {
  async function banner(query: Record<string, string>) {
    actor = member("reader", "ADMIN");
    team = [actor];
    const tree = elements(await StaffPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve(query) }));
    const report = tree.find((element) => element.props["data-testid"] === "staff-members-report");
    const words = report ? (report.props.children as ReactNode[]).filter((child): child is string => typeof child === "string").join("") : null;
    return { kept: tree.some((element) => element.props["data-testid"] === "staff-invite-not-sent"), words };
  }

  it("unticked over two new members: both kept back, and said", async () => {
    expect(await banner({ saved: "membersInvited", count: "2", mailSkipped: "2" })).toEqual({ kept: true, words: "Membri adăugați: 2." });
  });

  it("unticked with every address already a member: nothing kept back, nothing said of an invitation", async () => {
    // What the press now writes (`mailSkippedOf(false, 0)` adds nothing), and a link from before, which carried `0`.
    const queries: Record<string, string>[] = [{ saved: "membersInvited", count: "0" }, { saved: "membersInvited", count: "0", mailSkipped: "0" }];
    for (const query of queries) {
      expect(await banner(query), JSON.stringify(query)).toEqual({ kept: false, words: "Membri adăugați: 0." });
    }
  });

  it("ticked: the invitations are on their way, and nothing is said kept back", async () => {
    expect(await banner({ saved: "membersInvited", count: "2" })).toEqual({ kept: false, words: "Membri adăugați: 2. Invitațiile sunt pe drum." });
  });
});

/**
 * §1000 — after «Adaugă» or «Retrimite invitația», one line on the page says what the person receives, by Zitadel's answer:
 * two emails, Zitadel's (named by its button) now and the club's a minute and a half later — the order and the gap the press
 * keeps since §1021, sending ours itself at that gap; the club's alone; or the one email with the person's own steps — a
 * refusal with its reason.
 */
describe("§1000 the inviter's one line after a press, as the page draws it", () => {
  async function line(query: Record<string, string>) {
    actor = member("reader", "ADMIN");
    team = [actor];
    const tree = elements(await StaffPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve(query) }));
    const alerts = tree.filter((element) => element.props["data-testid"] === "staff-invite-line");
    return alerts.map((alert) => ({ severity: alert.props.severity, words: alert.props.children }));
  }

  it("after «Adaugă», for each answer Zitadel gives", async () => {
    expect(await line({ saved: "invited", invite: "invited" })).toEqual([
      {
        severity: "success",
        words: "Adăugat. Primește două emailuri: unul de la Zitadel acum, cu butonul „Acceptare invitație”, pentru parolă, și, după un minut și jumătate, unul de la noi, cu pașii.",
      },
    ]);
    expect((await line({ saved: "invited", invite: "exists" }))[0].words).toContain("cu un cod nou");
    expect((await line({ saved: "invited", invite: "ready" }))[0].words).toContain("primește doar emailul nostru");
    expect((await line({ saved: "invited", invite: "unconfigured" }))[0].words).toContain("un singur email, de la noi");
    expect(await line({ saved: "invited", invite: "failed", reason: "403 permission denied" })).toEqual([
      {
        severity: "warning",
        words: "Adăugat, dar Zitadel nu a făcut contul (403 permission denied): primește doar emailul nostru, cu pașii ca să-și facă singur contul din pagina de autentificare.",
      },
    ]);
  });

  it("after «Retrimite invitația», and none after «… fără invitație» or another press", async () => {
    expect((await line({ saved: "reinvited", invite: "invited" }))[0]).toEqual({
      severity: "success",
      words: "Trimisă din nou. Primește două emailuri: unul de la Zitadel acum, cu un cod nou (cel vechi nu mai merge), și, după un minut și jumătate, unul de la noi, cu pașii.",
    });
    expect((await line({ saved: "reinvited", invite: "ready" }))[0].words).toContain("doar de la noi");
    expect((await line({ saved: "reinvited", invite: "unconfigured" }))[0].severity).toBe("info");
    expect((await line({ saved: "reinvited", invite: "failed", reason: "x" }))[0].severity).toBe("warning");
    expect(await line({ saved: "invited", mailSkipped: "1" })).toEqual([]);
    expect(await line({ saved: "passwordReset", account: "done" })).toEqual([]);
  });
});

describe("§1006 BR-REQ-060-01 «Echipa» says where each colleague stands with the team's undertaking", () => {
  const lineOf = (tree: ReactElement<Props>[]) => tree.find((element) => element.props["data-testid"] === "staff-team-agreement");
  const words = (node: ReactNode): string => (Array.isArray(node) ? node.map(words).join("") : typeof node === "string" || typeof node === "number" ? String(node) : isValidElement<Props>(node) ? words(node.props.children) : "");

  it("draws, on each row, «Acceptat» with the version, the day and the name typed, «Neacceptat», or «Nu e cerut»", async () => {
    agreements = new Map<string, unknown>([
      ["m-CONTRIBUTOR", { kind: "accepted", version: 2, acceptedAt: new Date("2026-11-19T09:30:00.000Z"), typedName: "Ana Maria Pop" }],
      ["m-MODERATOR", { kind: "notAccepted" }],
      ["m-ADMIN", { kind: "notRequired" }],
      ["m-MEMBER", { kind: "notRequired" }],
    ]);
    const page = await render("ADMIN");
    expect(words(lineOf(page.rows.get("m-CONTRIBUTOR")!)?.props.children)).toBe("Angajamentul echipei: Acceptat — versiunea 2, 19 noiembrie 2026, ca „Ana Maria Pop”");
    expect(lineOf(page.rows.get("m-CONTRIBUTOR")!)?.props["data-state"]).toBe("accepted");
    expect(words(lineOf(page.rows.get("m-MODERATOR")!)?.props.children)).toBe("Angajamentul echipei: Neacceptat");
    expect(words(lineOf(page.rows.get("m-ADMIN")!)?.props.children)).toBe("Angajamentul echipei: Nu e cerut");
    expect(words(lineOf(page.rows.get("m-MEMBER")!)?.props.children)).toBe("Angajamentul echipei: Nu e cerut");
    // A row the read did not answer for draws no line at all, never a guess.
    expect(lineOf(page.rows.get("m-DEV")!)).toBeUndefined();
  });

  it("is on the reader's own row and on a Superadministrator's locked row too: a line of words, never a control", async () => {
    agreements = new Map<string, unknown>([
      ["reader", { kind: "notRequired" }],
      ["m-SUPERADMIN", { kind: "notRequired" }],
    ]);
    const page = await render("ADMIN");
    expect(lineOf(page.rows.get("reader")!)?.props["data-state"]).toBe("notRequired");
    expect(lineOf(page.rows.get("m-SUPERADMIN")!)?.props["data-state"]).toBe("notRequired");
    agreements = new Map();
  });
});
