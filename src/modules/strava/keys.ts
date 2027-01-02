import type { Locale } from "@/i18n/routing";
import { createStravaClient, type StravaClient, type StravaKeys } from "@/infrastructure/strava/strava-client";
import * as ask from "@/modules/member-connections/ask";
import { env } from "@/shared/config/env";

/** The site's application at Strava, or null while the club has not set its pair (`SETUP.md` §55). */
export function stravaClient(): StravaClient | null {
  const { STRAVA_CLIENT_ID: clientId, STRAVA_CLIENT_SECRET: clientSecret } = env;
  return clientId && clientSecret ? createStravaClient({ clientId, clientSecret }) : null;
}

/** Where Strava sends the person back: inside the callback domain its application names. */
export const stravaCallback = (): string => `${env.APP_BASE_URL}/api/strava/callback`;

/** Somebody's keys, and whether they let the site write there too (§1199): Strava says it once, when they agree, and never with a new key. */
export type LinkKeys = StravaKeys & { writes: boolean };

export function sealKeys({ access, refresh, expiresAt, writes }: LinkKeys): string {
  return ask.sealFor("strava-keys", { access, refresh, expiresAt: String(expiresAt), ...(writes ? { writes: "yes" } : {}) });
}

/** Null for keys sealed before the deployment's secret was changed: that link can only be made again. */
export function openKeys(sealed: string): LinkKeys | null {
  const kept = ask.openFor("strava-keys", sealed);
  return kept?.access && kept.refresh ? { access: kept.access, refresh: kept.refresh, expiresAt: Number(kept.expiresAt), writes: kept.writes === "yes" } : null;
}

export const sealAsk = (asked: { who: string; locale: Locale }, now: Date): string => ask.sealAsk("strava", asked, now);
export const openAsk = (state: string | null, now: Date) => ask.openAsk("strava", state, now);
