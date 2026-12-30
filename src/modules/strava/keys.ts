import type { Locale } from "@/i18n/routing";
import { createStravaClient, type StravaClient, type StravaKeys } from "@/infrastructure/strava/strava-client";
import { openFormDraft, purposeSecret, sealFormDraft } from "@/modules/registrations/form-draft";
import { env } from "@/shared/config/env";

/** The site's application at Strava, or null while the club has not set its pair (`SETUP.md` §55). */
export function stravaClient(): StravaClient | null {
  const { STRAVA_CLIENT_ID: clientId, STRAVA_CLIENT_SECRET: clientSecret } = env;
  return clientId && clientSecret ? createStravaClient({ clientId, clientSecret }) : null;
}

/** Where Strava sends the person back: inside the callback domain its application names. */
export const stravaCallback = (): string => `${env.APP_BASE_URL}/api/strava/callback`;

/** Sealed for one purpose each with the deployment's secret (§142, §322): a key is never opened as an ask, nor the other way. */
function seal(values: Record<string, string>, purpose: string): string {
  const sealed = sealFormDraft(values, purposeSecret(purpose));
  if (!sealed) throw new Error(`too long to seal: ${purpose}`);
  return sealed;
}

export function sealKeys({ access, refresh, expiresAt }: StravaKeys): string {
  return seal({ access, refresh, expiresAt: String(expiresAt) }, "strava-keys");
}

/** Null for keys sealed before the deployment's secret was changed: that link can only be made again. */
export function openKeys(sealed: string): StravaKeys | null {
  const kept = openFormDraft(sealed, purposeSecret("strava-keys"));
  return kept?.access && kept.refresh ? { access: kept.access, refresh: kept.refresh, expiresAt: Number(kept.expiresAt) } : null;
}

const ASK_MS = 10 * 60_000;

/**
 * What goes to Strava as `state` and comes back with the person: whose link this is, in which language they asked, and when. It is
 * read again beside the session, so an answer made for one account can never be opened in another's (a forged link, a shared computer).
 */
export function sealAsk({ who, locale }: { who: string; locale: Locale }, now: Date): string {
  return seal({ who, locale, at: now.toISOString() }, "strava-ask");
}

export function openAsk(state: string | null, now: Date): { who: string; locale: Locale } | null {
  const kept = state ? openFormDraft(state, purposeSecret("strava-ask")) : null;
  if (!kept?.who || !(now.getTime() - Date.parse(kept.at ?? "") <= ASK_MS)) return null;
  return { who: kept.who, locale: kept.locale === "en" ? "en" : "ro" };
}
