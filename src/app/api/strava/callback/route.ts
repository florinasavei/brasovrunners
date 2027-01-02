import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { allowsRuns, allowsWriting, StravaError } from "@/infrastructure/strava/strava-client";
import { noticeDescribesStravaLink } from "@/modules/legal-documents/repository";
import { canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount } from "@/modules/staff-identity/session";
import { openAsk, stravaClient } from "@/modules/strava/keys";
import { linkReturn } from "@/modules/member-connections/return";
import { linkStrava } from "@/modules/strava/service";
import type { TrainingOutcome } from "@/modules/training/outcome";
import { isDomainError } from "@/shared/errors/domain-error";

/**
 * Where Strava sends a member back (§1172), with the answer they gave on its own page. The link is made for the account that asked and
 * only while that same account is the one signed in: `state` is ours, sealed and ten minutes long, so an answer forged or carried to
 * another session is refused before Strava is asked for anything.
 */
export const dynamic = "force-dynamic";

/** A path alone, no host (§1127), and never kept: the address that led here carries a code. */
const sendTo = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

export async function GET(request: NextRequest): Promise<Response> {
  const answer = request.nextUrl.searchParams;
  const now = new Date();
  const strava = stravaClient();
  if (!strava) return new Response(null, { status: 404 });
  const asked = openAsk(answer.get("state"), now);
  const locale: Locale = asked?.locale ?? "ro";
  const account = await getCurrentAccount();
  if (!account || !canOpenMembersZone(account)) return sendTo(getPathname({ locale, href: { pathname: "/sign-in", query: { to: "members" } } }));

  const linked = async (): Promise<TrainingOutcome> => {
    const code = answer.get("code");
    if (asked?.who !== account.id) return "stravaFailed";
    if (answer.get("error") === "access_denied") return "stravaDenied";
    if (!code) return "stravaFailed";
    if (!allowsRuns(answer.get("scope"))) return "stravaUnticked";
    const db = getDb();
    try {
      await linkStrava(db, strava, account, code, { noticeDescribes: await noticeDescribesStravaLink(db, now), writes: allowsWriting(answer.get("scope")), now });
      return "stravaLinked";
    } catch (error) {
      if (!(error instanceof StravaError) && !isDomainError(error)) throw error;
      console.error("[strava] an account was not linked", error instanceof StravaError ? error.message : error.code);
      return "stravaFailed";
    }
  };
  return sendTo(linkReturn(locale, await linked()));
}
