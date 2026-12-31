import { createHmac } from "node:crypto";
import { createWatchAdapter } from "@watch/adapter";
import * as ask from "@/modules/member-connections/ask";
import { purposeSecret } from "@/modules/registrations/form-draft";
import { env } from "@/shared/config/env";
import type { WatchAdapter, WatchGrants, WatchKeys } from "./adapter";

/** The club's application at Garmin, or null: its pair is not set (`SETUP.md` §56), or its half of the code is not in this build. */
export function watchAdapter(): WatchAdapter | null {
  const { GARMIN_CLIENT_ID: clientId, GARMIN_CLIENT_SECRET: clientSecret } = env;
  return clientId && clientSecret ? createWatchAdapter({ clientId, clientSecret }) : null;
}

/** Where the maker sends the person back. */
export const watchCallback = (): string => `${env.APP_BASE_URL}/api/watch/callback`;

const digest = (secret: string, value: string) => createHmac("sha256", secret).update(value).digest("base64url");

/**
 * The last piece of the address the maker sends its news to (`api/watch/[door]`): nobody finds it, and nobody else is told it. Made of the
 * application's own secret, so there is nothing more to set, and `.private/azure/garmin-keys.mjs` can say it. Null with no secret.
 */
export function watchDoor(): string | null {
  const secret = env.GARMIN_CLIENT_SECRET;
  return secret ? digest(secret, "watch-door") : null;
}

/** The proof the maker asks back with its `code`, reckoned from the ask itself: only this site can, and nothing has to be kept meanwhile. */
export const verifierOf = (state: string): string => digest(purposeSecret("watch-verifier"), state);

/** Whose news this is, as `member_connections` knows them. */
export const personKey = (person: string): string => digest(purposeSecret("watch-person"), person);

export type KeptKeys = WatchKeys & { grants: WatchGrants };

export function sealKeys({ access, refresh, expiresAt, grants }: KeptKeys): string {
  return ask.sealFor("watch-keys", { access, refresh, expiresAt: String(expiresAt), runs: grants.runs ? "1" : "", workouts: grants.workouts ? "1" : "" });
}

/** Null for an empty seal — keys the maker refused — and for one from before the deployment's secret was changed. */
export function openKeys(sealed: string): KeptKeys | null {
  const kept = ask.openFor("watch-keys", sealed);
  if (!kept?.access || !kept.refresh) return null;
  return { access: kept.access, refresh: kept.refresh, expiresAt: Number(kept.expiresAt), grants: { runs: kept.runs === "1", workouts: kept.workouts === "1" } };
}
