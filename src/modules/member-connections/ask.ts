import type { Locale } from "@/i18n/routing";
import { openFormDraft, purposeSecret, sealFormDraft } from "@/modules/registrations/form-draft";

/**
 * What a member's link with another service keeps closed (§1172, §1175): sealed for one purpose each with the deployment's secret (§142,
 * §322), so a key is never opened as an ask, nor the other way, and one service's never as another's.
 */
export function sealFor(purpose: string, values: Record<string, string>): string {
  // It stands in the database or in an address, never in a cookie: a cookie's four kilobytes are not its limit.
  return sealFormDraft(values, purposeSecret(purpose), Number.POSITIVE_INFINITY) as string;
}

/** Null for what was sealed for something else, or before the deployment's secret was changed. */
export const openFor = (purpose: string, sealed: string): Readonly<Record<string, string>> | null => openFormDraft(sealed, purposeSecret(purpose));

const ASK_MS = 10 * 60_000;

/**
 * What goes to the service as `state` and comes back with the person: whose link this is, in which language they asked, and when. It is
 * read again beside the session, so an answer made for one account can never be opened in another's (a forged link, a shared computer).
 */
export function sealAsk(service: "strava" | "watch", { who, locale }: { who: string; locale: Locale }, now: Date): string {
  return sealFor(`${service}-ask`, { who, locale, at: now.toISOString() });
}

export function openAsk(service: "strava" | "watch", state: string | null, now: Date): { who: string; locale: Locale } | null {
  const kept = state ? openFor(`${service}-ask`, state) : null;
  if (!kept?.who || !(now.getTime() - Date.parse(kept.at ?? "") <= ASK_MS)) return null;
  return { who: kept.who, locale: kept.locale === "en" ? "en" : "ro" };
}
