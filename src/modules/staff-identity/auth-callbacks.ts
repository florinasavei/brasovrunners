import type { Database } from "@/db/types";
import { findRequestByEmail } from "@/modules/membership/repository";
import { TEAM_AT_MEMBERS_DOOR } from "./domain/landing";
import { isBackofficeRole } from "./domain/roles";
import { findStaffUserByEmail, findStaffUserByZitadelSubject, normalizeStaffEmail, recordFirstSignIn } from "./repository";

/**
 * The allowlist gate and the first-sign-in binding (AGENTS.md §13.1, DECISIONS.md §26).
 *
 * Pulled out of `src/auth.ts` so it is testable without constructing a NextAuth instance or a
 * real Zitadel exchange — the same reasoning `staff-identity/domain/roles.ts` gives for keeping
 * authorization rules as plain functions the server re-checks. `src/auth.ts` is thin wiring
 * over these two functions and nothing else.
 */

export type ZitadelProfile = {
  /** The provider's immutable subject claim (`account.providerAccountId`). */
  subject: string;
  email: string | null;
  emailVerified: boolean | null | undefined;
};

/**
 * Why a sign-in was refused — for the server log, never for the screen.
 *
 * `NO_EMAIL_CLAIM` is the one that actually happens, and it happened twice: the Zitadel
 * application's "Include user's profile info in the ID Token" is off, so the token carries no
 * `email` and the gate has nothing to match. It is indistinguishable on screen from an
 * uninvited account, which is the point of the screen and was the whole cost of diagnosing it.
 */
export type SignInRefusal =
  | "NO_EMAIL_CLAIM"
  | "EMAIL_NOT_VERIFIED"
  | "NOT_INVITED"
  | "EMAIL_BOUND_ELSEWHERE"
  // §1160: each door its own people — a member at Zitadel once members sign in at Entra, a colleague at Entra.
  | "MEMBER_SIGNS_IN_AT_ENTRA"
  | "TEAM_SIGNS_IN_AT_ZITADEL";

function refuse(reason: SignInRefusal): false {
  /**
   * The reason, and nothing that identifies a person: no address, no subject, no display name
   * (§14.5, §19.2). Which of the four it is narrows the cause to one action, and none of them
   * needs to know *who* was refused — the four reasons are a property of the configuration or
   * of the allowlist, not of the human at the keyboard.
   */
  console.warn(`staff sign-in refused: ${reason} (AGENTS.md §13.1)`);
  return false;
}

/**
 * Whether this Zitadel account may sign in at all — steps 1-3 of §13.1.
 *
 * `true` covers two cases: a subject already bound to a `staff_users` row, or the first
 * sign-in from an invited-but-unbound row, which this function also binds as a side effect.
 * Every other case — no verified email, an uninvited address, an address already bound to a
 * different subject — returns `false` **identically to the caller**, so a stranger learns
 * nothing about which. The difference goes to the server log alone, because «Autentificarea nu a
 * mers» with no other record leaves an administrator guessing between a missing checkbox in an
 * identity provider and a row nobody inserted.
 */
export async function resolveZitadelSignIn<T extends Record<string, unknown>>(
  db: Database<T>,
  profile: ZitadelProfile,
  now: Date,
  /** §1160: members sign in at Entra now (`membersSignInByEntra`), so Zitadel refuses a `MEMBER` row. */
  options: { membersAtEntra?: boolean } = {},
): Promise<boolean> {
  if (!profile.email) return refuse("NO_EMAIL_CLAIM");
  if (!profile.emailVerified) return refuse("EMAIL_NOT_VERIFIED");

  const bySubject = await findStaffUserByZitadelSubject(db, profile.subject);
  if (bySubject) return options.membersAtEntra && !isBackofficeRole(bySubject.role) ? refuse("MEMBER_SIGNS_IN_AT_ENTRA") : true;

  const invited = await findStaffUserByEmail(db, profile.email);
  if (!invited) return refuse("NOT_INVITED");
  if (invited.zitadelSubject !== null) return refuse("EMAIL_BOUND_ELSEWHERE");
  if (options.membersAtEntra && !isBackofficeRole(invited.role)) return refuse("MEMBER_SIGNS_IN_AT_ENTRA");

  await recordFirstSignIn(db, invited.id, profile.subject, now);
  return true;
}

/**
 * Whether this Entra account may sign in (§1160): a `MEMBER` row with the same address, found by the address alone — the
 * owner's choice, 2026-11-30, no Entra subject kept. The tenant signs people in by a one-time code to the address, so the
 * address is proved by the sign-in itself. A colleague is refused here, and told so (§1170): the team signs in at Zitadel, and
 * whoever reads it has just proved the address is theirs, so a stranger learns nothing from it. Nothing is written:
 * `staff_users_signed_in_has_subject` ties `first_signed_in_at` to a Zitadel subject, and a member at Entra has none — so the
 * row reads as not yet signed in, and «Retrimite invitația» stays offered (`signedInAtTheirDoor`). Called only while
 * `membersSignInByEntra` holds — the provider is not offered otherwise.
 */
export async function resolveEntraMemberSignIn<T extends Record<string, unknown>>(
  db: Database<T>,
  profile: { email: string | null },
  /**
   * §1165: whether an address with no row may come in to ask for membership (`membershipRequestsOpen`). It opens the request
   * page alone. Somebody whose request already waits comes in either way, to read it and take it back (§1167).
   */
  options: { requestsOpen?: boolean } = {},
): Promise<boolean | typeof TEAM_AT_MEMBERS_DOOR> {
  if (!profile.email) return refuse("NO_EMAIL_CLAIM");
  const member = await findStaffUserByEmail(db, profile.email);
  if (!member) return options.requestsOpen || (await findRequestByEmail(db, profile.email)) ? true : refuse("NOT_INVITED");
  if (!isBackofficeRole(member.role)) return true;
  refuse("TEAM_SIGNS_IN_AT_ZITADEL");
  return TEAM_AT_MEMBERS_DOOR;
}

/**
 * The `staff_users.id` this account maps to, once its door allowed it: Zitadel's by the bound subject, then by the address;
 * Entra's (`subject: null`, §1160) by the address alone.
 */
export async function resolveStaffUserId<T extends Record<string, unknown>>(
  db: Database<T>,
  profile: { subject: string | null; email: string | null },
): Promise<string | undefined> {
  if (profile.subject !== null) {
    const bySubject = await findStaffUserByZitadelSubject(db, profile.subject);
    if (bySubject) return bySubject.id;
  }

  if (profile.email) {
    const byEmail = await findStaffUserByEmail(db, profile.email);
    return byEmail?.id;
  }

  return undefined;
}

/** What this application keeps in Auth.js's token: the account's id and, since §1026, the moment the session was signed in. */
export type StaffTokenClaims = {
  staffUserId?: string;
  signedInAt?: number;
  door?: SignInDoor;
  /** Somebody signed in at Entra whom no row names (§1165): the address the sign-in proved. An identity, never an access. */
  applicantEmail?: string;
  /** The name their provider gave, for the request's first box; they may change it there. */
  applicantName?: string;
};

/** Which provider signed the session in (§1160): the backoffice opens to Zitadel's alone (`getCurrentStaffUser`). */
export type SignInDoor = "zitadel" | "entra";

/**
 * The `jwt` callback's answer (AGENTS.md §13.1, DECISIONS.md §26, §1026). Auth.js hands it Zitadel's `account` at a sign-in and
 * at no other call, so `signIn` is non-null exactly then: the token gets the account's id and **the moment of this sign-in**
 * (`signedInAt`, milliseconds since the epoch — the team's undertaking is owed once per sign-in, `teamAgreementOwedThisSession`).
 * At every other call — the token refreshed on a session read, an update a browser posts to `/api/auth/session` — the token is
 * returned as it came: the moment is kept, and nothing a browser sends can write or move it. A token from before §1026 keeps
 * carrying none.
 */
export async function staffTokenAt<T extends Record<string, unknown>, Token extends StaffTokenClaims>(
  db: Database<T>,
  token: Token,
  signIn: { subject: string | null; email: string | null; name?: string | null } | null,
  now: Date,
): Promise<Token> {
  if (!signIn) return token;
  const staffUserId = await resolveStaffUserId(db, signIn);
  // The door, written at the sign-in like the moment (§1160): an Entra account comes with no subject.
  const door: SignInDoor = signIn.subject === null ? "entra" : "zitadel";
  const applicant =
    door === "entra" && !staffUserId && signIn.email
      ? { applicantEmail: normalizeStaffEmail(signIn.email), ...(signIn.name?.trim() ? { applicantName: signIn.name.trim().slice(0, 200) } : {}) }
      : {};
  return { ...token, ...(staffUserId ? { staffUserId } : {}), ...applicant, signedInAt: now.getTime(), door };
}
