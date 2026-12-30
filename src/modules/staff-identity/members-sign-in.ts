import type { Database } from "@/db/types";
import { noticeDescribesMembersSignIn } from "@/modules/legal-documents/repository";
import { env } from "@/shared/config/env";

/**
 * The club members' own sign-in (§1160): a Microsoft Entra External ID tenant, apart from the team's Zitadel, so the people
 * who run the site and the club's members are two directories — and Zitadel's free allowance of daily users is the team's
 * alone. The person is still one `staff_users` row, found by its address; the role says which door: `MEMBER` signs in at
 * Entra, every other role at Zitadel. Moving somebody between them is changing the role on «Echipa» and pressing
 * «Retrimite invitația»: the invitation says the right door's steps, and Zitadel is asked for an account only for the team.
 */

/** Auth.js's id for the provider (`next-auth/providers/microsoft-entra-id`): the callback path and `signIn`'s first argument. */
export const ENTRA_PROVIDER_ID = "microsoft-entra-id";

/** Whether this deployment can sign anybody in at Entra: real sign-in on, and the tenant's three values set (`env.ts`). */
export function isMembersEntraConfigured(): boolean {
  return (
    env.STAFF_AUTH_MODE === "provider" &&
    Boolean(env.AUTH_MICROSOFT_ENTRA_ID_ID && env.AUTH_MICROSOFT_ENTRA_ID_SECRET && env.AUTH_MICROSOFT_ENTRA_ID_ISSUER)
  );
}

/**
 * What Auth.js is told of the members' directory, from the one address in `AUTH_MICROSOFT_ENTRA_ID_ISSUER` (§1169).
 *
 * An Entra External ID directory answers at two hosts, its name's (`<name>.ciamlogin.com`) and its id's, and signs as the
 * id's at both. So the issuer, which Auth.js compares letter by letter, is always the id's, and the browser is sent to the host
 * the setting names. The name's is the one to set: Google comes back only there, and from the id's it ends in Microsoft's
 * «Requests from this IP are not allowed» (AADB2C90006, 2026-12-30). An address of any other shape is passed on as it is.
 */
export function membersEntraOptions(configured: string | undefined = env.AUTH_MICROSOFT_ENTRA_ID_ISSUER): {
  issuer?: string;
  authorization?: { url: string };
} {
  const [, host, id] = /^https:\/\/([a-z0-9-]+\.ciamlogin\.com)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/v2\.0\/?$/.exec(configured?.toLowerCase() ?? "") ?? [];
  if (!host || !id) return { issuer: configured };
  return { issuer: `https://${id}.ciamlogin.com/${id}/v2.0`, authorization: { url: `https://${host}/${id}/oauth2/v2.0/authorize` } };
}

/**
 * Whether members sign in at Entra now: configured, and the privacy notice in force names `{{membersSignIn}}` in every
 * language (BR-REQ-053-01) — a member is never sent to a provider the approved notice does not name. Until both hold,
 * members keep signing in at Zitadel exactly as before.
 */
export async function membersSignInByEntra<T extends Record<string, unknown>>(db: Database<T>, now: Date): Promise<boolean> {
  if (!isMembersEntraConfigured()) return false;
  return noticeDescribesMembersSignIn(db, now);
}

/**
 * What the privacy notice's `{{membersSignIn}}` becomes: the provider that holds the members' sign-in accounts on this
 * environment, in the reader's language. The legal entity is the one that contracts with a European customer.
 */
export function membersSignInClause(locale: string, entra: boolean = isMembersEntraConfigured()): string {
  if (!entra) return "Zitadel";
  return locale === "en"
    ? "Microsoft Ireland Operations Limited (Microsoft Entra External ID), with the data in the European Union"
    : "Microsoft Ireland Operations Limited (Microsoft Entra External ID), cu datele în Uniunea Europeană";
}

/** The notice's merge value, beside the team page's on the legal pages. */
export function membersSignInMergeValues(locale: string): { membersSignIn: string } {
  return { membersSignIn: membersSignInClause(locale) };
}
