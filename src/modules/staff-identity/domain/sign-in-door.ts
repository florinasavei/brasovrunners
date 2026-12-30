import { isBackofficeRole, type StaffRole } from "./roles";

/**
 * Whether somebody has signed in at the door their role uses now (§1160) — what «Retrimite invitația» asks before it offers
 * itself and before it sends. Before members had a door of their own, any sign-in counted (`firstSignedInAt`). With members at
 * Entra, a role change moves a person between doors, and a sign-in at the other one invites nobody: a colleague counts as
 * signed in once Zitadel's account is bound (`zitadelSubject`); a member never does, because a sign-in at Entra writes nothing
 * on the row (`resolveEntraMemberSignIn`) — their invitation stays offered, an email and nothing more. Pure.
 */
export function signedInAtTheirDoor(
  person: { role: StaffRole; firstSignedInAt: Date | null; zitadelSubject: string | null },
  membersAtEntra: boolean,
): boolean {
  if (!membersAtEntra) return person.firstSignedInAt !== null;
  if (!isBackofficeRole(person.role)) return false;
  return person.zitadelSubject !== null;
}
