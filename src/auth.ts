import NextAuth from "next-auth";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import Zitadel from "next-auth/providers/zitadel";
import { getDb } from "@/db/client";
import { membershipRequestsOpen } from "@/modules/membership/gate";
import { resolveEntraMemberSignIn, resolveZitadelSignIn, staffTokenAt } from "@/modules/staff-identity/auth-callbacks";
import { TEAM_AT_MEMBERS_DOOR } from "@/modules/staff-identity/domain/landing";
import { ENTRA_PROVIDER_ID, isMembersEntraConfigured, membersEntraOptions, membersSignInByEntra } from "@/modules/staff-identity/members-sign-in";

/**
 * Auth.js, configured with the Zitadel OAuth provider (AGENTS.md §13.1, DECISIONS.md §26).
 *
 * No adapter and no `accounts`/`sessions` tables: the JWT session strategy needs neither, and
 * `staff_users` stays the only persisted identity state, exactly as it did under the
 * development switcher. `AUTH_ZITADEL_ID`/`AUTH_ZITADEL_SECRET`/`AUTH_ZITADEL_ISSUER` are read
 * by Auth.js's own environment-variable inference — verified against the current Auth.js
 * documentation before this was written — so the provider needs no explicit config object here.
 *
 * Since §1160 the club's members have a door of their own: Microsoft Entra External ID, offered only where its three
 * `AUTH_MICROSOFT_ENTRA_ID_*` values are set (the id and the secret read the same way, by inference; the address split in two,
 * `membersEntraOptions`) and used only once the privacy notice in force names it (`membersSignInByEntra`). A `MEMBER` then signs
 * in there and is refused at Zitadel; a colleague the other way round.
 *
 * The allowlist gate and the first-sign-in binding are pure functions in
 * `modules/staff-identity/auth-callbacks.ts`; this file is wiring over them, kept thin so the
 * decision logic is testable without constructing a NextAuth instance.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: isMembersEntraConfigured() ? [Zitadel, MicrosoftEntraID(membersEntraOptions())] : [Zitadel],
  session: { strategy: "jwt" },
  // A sign-in that stopped comes back to the club's page, in the reader's language and at the door they started from
  // (`stoppedSignInOf`, §1170): Auth.js's own pages are in English and name the providers.
  pages: { signIn: "/sign-in", error: "/sign-in" },
  callbacks: {
    async signIn({ account, profile }) {
      if (!account?.providerAccountId) return false;
      const email = typeof profile?.email === "string" ? profile.email : null;
      const db = getDb();
      const now = new Date();

      if (account.provider === ENTRA_PROVIDER_ID) {
        // Never a door the approved notice does not name: until it does, Entra admits nobody.
        if (!(await membersSignInByEntra(db, now))) return false;
        // An address nobody added comes in only to ask for membership, while requests are open (§1165).
        const answer = await resolveEntraMemberSignIn(db, { email }, { requestsOpen: await membershipRequestsOpen(db, now) });
        return answer === TEAM_AT_MEMBERS_DOOR ? `/sign-in?error=${TEAM_AT_MEMBERS_DOOR}` : answer;
      }

      if (account.provider !== "zitadel") return false;
      return resolveZitadelSignIn(
        db,
        { subject: account.providerAccountId, email, emailVerified: profile?.email_verified },
        now,
        { membersAtEntra: await membersSignInByEntra(db, now) },
      );
    },

    /** Carries the row id and, since §1026, the moment of the sign-in — both written at a
     * sign-in alone (`account` is present only then) and kept as the token is refreshed
     * (`staffTokenAt`). Role and email are re-read from `staff_users` on every request
     * (`getCurrentStaffUser`), so a revoked or demoted row takes effect immediately rather than
     * waiting for the token to expire. Entra's account is found by its address alone (§1160). */
    async jwt({ token, account, profile }) {
      const email = typeof profile?.email === "string" ? profile.email : null;
      const signIn =
        account?.provider === "zitadel" && account.providerAccountId
          ? { subject: account.providerAccountId, email }
          : account?.provider === ENTRA_PROVIDER_ID
            ? { subject: null, email, name: typeof profile?.name === "string" ? profile.name : null }
            : null;
      return staffTokenAt(getDb(), token, signIn, new Date());
    },

    async session({ session, token }) {
      if (typeof token.staffUserId === "string") {
        session.staffUserId = token.staffUserId;
      }
      // The moment of the sign-in, for the team's undertaking (§1026); a token from before it has none.
      if (typeof token.signedInAt === "number") {
        session.signedInAt = token.signedInAt;
      }
      // Which door (§1160): the backoffice refuses an Entra session (`getCurrentStaffUser`).
      if (token.door === "entra" || token.door === "zitadel") {
        session.door = token.door;
      }
      // Somebody who came in only to ask for membership (§1165): who they are, read by `getCurrentApplicant` alone.
      if (typeof token.applicantEmail === "string") {
        session.applicant = { email: token.applicantEmail, name: typeof token.applicantName === "string" ? token.applicantName : "" };
      }
      return session;
    },
  },
});
