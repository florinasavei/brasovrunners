import { z } from "zod";

/**
 * Strava's API, for one athlete's own activities (§1172, §1195). Read from Strava's own pages (developers.strava.com and strava.com/legal,
 * 2026-12-30 and 2027-01-02), not from memory:
 *
 * - The person agrees on `/oauth/authorize` and comes back with a `code`, changed once on `/oauth/token` for an access key that
 *   lives six hours and a refresh key. A new refresh key kills the old one at once.
 * - They may untick what we asked for, so the scope that came back is read (`allowsRuns`).
 * - `activity:read` is what they let their followers see, never one they keep to themselves.
 * - `activity:write` changes what they let us see (§1199): a description here, at its person's press, and nothing else.
 * - `/oauth/revoke`, with the application's own pair as Basic, ends the link; it answers 200 for a key it does not know too.
 *
 * Its agreement lets an activity be shown to that athlete and kept nowhere. So nothing here is stored or cached, and of all that Strava
 * sends of one only what the page says is read: never the route, the map or the pulse — and its description only on the way to adding to it.
 */
const SITE = "https://www.strava.com";
/** From 2027-01-04 Strava has another host for the same calls: `api-v3` in place of `www`, with no path before them. */
const API = `${SITE}/api/v3`;
const READS = "activity:read";
const WRITES = "activity:write";
const TIMEOUT_MS = 6_000;
/** Enough of a rider's week to find their runs in. */
const ACTIVITIES_ASKED = 60;

/** What they did, in the site's own few words (§1195; the owner: «aș vrea să iau din Strava orice activitate»). */
export const SPORTS = ["run", "trail", "gym", "yoga", "ride", "swim", "hike", "ski", "other"] as const;
export type Sport = (typeof SPORTS)[number];
/** Strava's names for them (its `SportType`, 2027-01-01). It has some sixty and adds to them: one that is not here is `other`. */
const NAMES: Readonly<Record<Exclude<Sport, "other">, readonly string[]>> = {
  run: ["Run", "VirtualRun"],
  trail: ["TrailRun"],
  gym: ["WeightTraining", "Workout", "Crossfit", "HighIntensityIntervalTraining", "HybridRacing", "Elliptical", "StairStepper"],
  yoga: ["Yoga", "Pilates", "PhysicalTherapy"],
  ride: ["Ride", "VirtualRide", "MountainBikeRide", "GravelRide", "EBikeRide", "EMountainBikeRide", "Velomobile", "Handcycle"],
  swim: ["Swim"],
  hike: ["Hike", "Walk", "Snowshoe"],
  ski: ["AlpineSki", "BackcountrySki", "NordicSki", "RollerSki", "Snowboard"],
};
const sportOf = (name: string): Sport => SPORTS.find((sport) => sport !== "other" && NAMES[sport].includes(name)) ?? "other";
/** On foot and running, on the road or off it: what a workout, a race and a watch's run are looked up among. */
export const isRun = ({ sport }: { sport: Sport }): boolean => sport === "run" || sport === "trail";

/** Where a person sees and ends what they linked: their own Strava account. */
export const STRAVA_APPS_URL = `${SITE}/settings/apps`;

/** `expiresAt` in seconds, as Strava writes it. */
export type StravaKeys = { access: string; refresh: string; expiresAt: number };
/** Who sees one there, in Strava's own words; `READS` brings none of the last. */
export const SEEN_BY = ["everyone", "followers_only", "only_me"] as const;
export type StravaActivity = { id: string; sport: Sport; name: string; day: string; metres: number | null; seconds: number | null; device: string | null; url: string; /** Null when Strava does not say. */ seenBy: (typeof SEEN_BY)[number] | null };

/** `ended`: the key is dead — the person took their word back. `busy`: Strava's limit. `refused`: our own pair or the code. */
export class StravaError extends Error {
  constructor(
    readonly kind: "ended" | "busy" | "refused" | "unavailable",
    message: string,
  ) {
    super(message);
    this.name = "StravaError";
  }
}

const keysAnswer = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1), expires_at: z.number().int().positive() });
const refusal = z.object({ errors: z.array(z.object({ resource: z.string() })) });
const activity = z.object({
  id: z.number(),
  /** Since 2026-11-13, for an id a JSON number cannot hold. */
  id_str: z.string().regex(/^\d+$/).optional(),
  name: z.string().catch(""),
  sport_type: z.string(),
  /** The athlete's own clock; the hour may be hidden (one second past midnight), so only the day is read. */
  start_date_local: z.string().regex(/^\d{4}-\d{2}-\d{2}T/),
  distance: z.number().catch(0),
  moving_time: z.number().catch(0),
  device_name: z.string().nullish().catch(null),
  /** In what Strava answers, though its reference names it only on what is written to it. */
  visibility: z.enum(SEEN_BY).nullish().catch(null),
});

const allows = (scope: string | null, one: string): boolean => (scope ?? "").split(/[ ,]+/).includes(one);
export const allowsRuns = (scope: string | null): boolean => allows(scope, READS);
export const allowsWriting = (scope: string | null): boolean => allows(scope, WRITES);

const described = z.object({ description: z.string().nullish() });

/** Tests hand a fake `fetchImpl`; the site uses the platform's own. */
export function createStravaClient({ clientId, clientSecret, fetchImpl = fetch }: { clientId: string; clientSecret: string; fetchImpl?: typeof fetch }) {
  async function ask(url: string, init: RequestInit): Promise<Response> {
    let answer: Response;
    try {
      answer = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    } catch (error) {
      throw new StravaError("unavailable", `Strava could not be reached: ${error instanceof Error ? error.name : "error"}`);
    }
    if (answer.status === 429) throw new StravaError("busy", "Strava's limit of requests is spent (429)");
    return answer;
  }

  async function read<Out>(answer: Response, shape: z.ZodType<Out>): Promise<Out> {
    const parsed = shape.safeParse(await answer.json().catch(() => null));
    if (!parsed.success) throw new StravaError("unavailable", "Strava answered something else than its reference says");
    return parsed.data;
  }

  async function keysFor(grant: Record<string, string>): Promise<StravaKeys> {
    const answer = await ask(`${SITE}/oauth/token`, { method: "POST", body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...grant }) });
    if (answer.status >= 500) throw new StravaError("unavailable", `Strava answered ${answer.status}`);
    if (!answer.ok) {
      // Only the refresh key itself refused means the person ended the link: our own pair wrong must never delete anybody's.
      const why = refusal.safeParse(await answer.json().catch(() => null));
      const ended = why.success && why.data.errors.some(({ resource }) => resource === "RefreshToken");
      throw new StravaError(ended ? "ended" : "refused", `Strava gave no keys (${answer.status})`);
    }
    const { access_token, refresh_token, expires_at } = await read(answer, keysAnswer);
    return { access: access_token, refresh: refresh_token, expiresAt: expires_at };
  }

  /** One of the athlete's own activities, asked for or changed with their key. */
  async function withKey(access: string, path: string, init: RequestInit = {}): Promise<Response> {
    const answer = await ask(`${API}${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${access}` } });
    if (answer.status === 401) throw new StravaError("ended", "Strava does not know the access key (401)");
    if (!answer.ok) throw new StravaError("unavailable", `Strava answered ${answer.status}`);
    return answer;
  }

  return {
    /** Strava's own page, where the person signs in and agrees; `state` comes back with them, unread. `writing` asks for the second permission too. */
    authorizeUrl({ state, callback, writing = false }: { state: string; callback: string; writing?: boolean }): string {
      return `${SITE}/oauth/authorize?${new URLSearchParams({ client_id: clientId, redirect_uri: callback, response_type: "code", approval_prompt: "auto", scope: writing ? `${READS},${WRITES}` : READS, state })}`;
    },
    exchange: (code: string) => keysFor({ grant_type: "authorization_code", code }),
    renew: (refresh: string) => keysFor({ grant_type: "refresh_token", refresh_token: refresh }),
    async revoke(refresh: string): Promise<void> {
      const answer = await ask(`${SITE}/oauth/revoke`, {
        method: "POST",
        headers: { authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}` },
        body: new URLSearchParams({ token: refresh, token_type_hint: "refresh_token" }),
      });
      if (!answer.ok) throw new StravaError("unavailable", `Strava did not end the link (${answer.status})`);
    },
    /** The athlete's latest activities, of any sport, the newest first. */
    async activities(access: string): Promise<StravaActivity[]> {
      return (await read(await withKey(access, `/athlete/activities?per_page=${ACTIVITIES_ASKED}`), z.array(z.unknown())))
        .flatMap((one) => {
          const parsed = activity.safeParse(one);
          return parsed.success ? [{ ...parsed.data, id: parsed.data.id_str ?? String(parsed.data.id) }] : [];
        })
        .map((done) => ({
          id: done.id,
          sport: sportOf(done.sport_type),
          name: done.name,
          day: done.start_date_local.slice(0, 10),
          metres: done.distance > 0 ? Math.round(done.distance) : null,
          seconds: done.moving_time > 0 ? Math.round(done.moving_time) : null,
          device: done.device_name?.trim() || null,
          url: `${SITE}/activities/${done.id}`,
          seenBy: done.visibility ?? null,
        }));
    },
    /** What its person wrote under one of theirs (§1199); "" for nothing. */
    description: async (access: string, id: string): Promise<string> => (await read(await withKey(access, `/activities/${id}`), described)).description ?? "",
    async describe(access: string, id: string, description: string): Promise<void> {
      await withKey(access, `/activities/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ description }) });
    },
  };
}

export type StravaClient = ReturnType<typeof createStravaClient>;
