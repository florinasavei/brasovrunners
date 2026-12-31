import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { noticeDescribesGarminLink } from "@/modules/legal-documents/repository";
import { openAsk } from "@/modules/member-connections/ask";
import { linkReturn } from "@/modules/member-connections/return";
import { canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount } from "@/modules/staff-identity/session";
import type { TrainingOutcome } from "@/modules/training/outcome";
import { WatchError } from "@/modules/watch/adapter";
import { verifierOf, watchAdapter, watchCallback } from "@/modules/watch/keys";
import { linkWatch } from "@/modules/watch/service";
import { tellWatchSoon } from "@/modules/watch/soon";
import { isDomainError } from "@/shared/errors/domain-error";

/**
 * Where a watch's maker sends a member back (§1175), with the answer they gave on its own page. As with Strava's (§1172): the link is made
 * for the account that asked and only while that same account is the one signed in — `state` is ours, sealed and ten minutes long, so an
 * answer forged or carried to another session is refused before the maker is asked for anything.
 */
export const dynamic = "force-dynamic";

/** A path alone, no host (§1127), and never kept: the address that led here carries a code. */
const sendTo = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

export async function GET(request: NextRequest): Promise<Response> {
  const answer = request.nextUrl.searchParams;
  const now = new Date();
  const watch = watchAdapter();
  if (!watch) return new Response(null, { status: 404 });
  const state = answer.get("state");
  const asked = openAsk("watch", state, now);
  const locale: Locale = asked?.locale ?? "ro";
  const account = await getCurrentAccount();
  if (!account || !canOpenMembersZone(account)) return sendTo(getPathname({ locale, href: { pathname: "/sign-in", query: { to: "members" } } }));

  const linked = async (): Promise<TrainingOutcome> => {
    const code = answer.get("code");
    if (!state || asked?.who !== account.id) return "watchFailed";
    if (answer.get("error") === "access_denied") return "watchDenied";
    if (!code) return "watchFailed";
    const db = getDb();
    try {
      await linkWatch(db, watch, account, { code, verifier: verifierOf(state), callback: watchCallback() }, { noticeDescribes: await noticeDescribesGarminLink(db, now), now });
    } catch (error) {
      if (!(error instanceof WatchError) && !isDomainError(error)) throw error;
      console.error("[watch] an account was not linked", error instanceof WatchError ? error.message : error.code);
      return error instanceof WatchError && error.kind === "denied" ? "watchUnticked" : "watchFailed";
    }
    tellWatchSoon(account.id);
    return "watchLinked";
  };
  return sendTo(linkReturn(locale, await linked()));
}
