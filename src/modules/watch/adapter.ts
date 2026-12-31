import type { WorkoutItem } from "@/modules/training/domain/workout";

/**
 * What the site asks of a watch's maker, and what the maker tells it (§1175). The half that speaks to Garmin is **not in this
 * repository**, which is public: it is a repository of the club's own, put at `.private/garmin/` on the club's computer and, at a
 * release, by `.github/workflows/azure-site.yml`; `@watch/adapter` (`tsconfig.json`) reads it from there. Without it there is no
 * adapter and no card (`infrastructure/watch/adapter.ts`). How Garmin is spoken to is written there alone, never on this side.
 */

/** `expiresAt` in seconds since 1970. */
export type WatchKeys = { access: string; refresh: string; expiresAt: number };

/** What its person allows, ticked on the maker's own page: their runs given to the site, workouts taken from it. */
export type WatchGrants = { runs: boolean; workouts: boolean };

/** One run: the day by the runner's own clock, and what the page says of it. Never the pulse, the route or the place. */
export type WatchRun = { ref: string; day: string; name: string | null; metres: number | null; seconds: number | null; device: string | null };

/** One workout for one day of the watch's calendar, in the reader's language. */
export type WatchWorkout = { day: string; title: string; note: string | null; steps: readonly WorkoutItem[]; metres: number | null; seconds: number | null };
export type SentWorkout = { workoutRef: string; scheduleRef: string };

/** Something the maker says by itself, about one person, by its own name for them. */
export type WatchNews = { person: string } & ({ about: "run"; run: WatchRun } | { about: "grants"; grants: WatchGrants } | { about: "end" });

/**
 * `ended`: the maker no longer knows these keys. `denied`: it does, and the person does not allow this. `busy`: it asks us to wait.
 * `refused`: our own pair, or what we asked. `unavailable`: no answer, or not one we can read.
 */
export class WatchError extends Error {
  constructor(
    readonly kind: "ended" | "denied" | "busy" | "refused" | "unavailable",
    message: string,
  ) {
    super(message);
    this.name = "WatchError";
  }
}

export type WatchAdapter = {
  /** The maker's own page, where the person signs in and agrees; `state` comes back with them, unread. */
  authorizeUrl(asked: { state: string; verifier: string; callback: string }): string;
  exchange(answer: { code: string; verifier: string; callback: string }): Promise<WatchKeys>;
  renew(refresh: string): Promise<WatchKeys>;
  person(access: string): Promise<string>;
  grants(access: string): Promise<WatchGrants>;
  /** Ends the link on the maker's side too. */
  revoke(access: string): Promise<void>;
  send(access: string, workout: WatchWorkout): Promise<SentWorkout>;
  /** One already gone over there is taken back. */
  takeBack(access: string, sent: SentWorkout): Promise<void>;
  /** What a message says; null when the maker did not send it. */
  news(headers: Headers, body: unknown): WatchNews[] | null;
};

/** Tests hand a fake `fetchImpl`; the site uses the platform's own. */
export type CreateWatchAdapter = (pair: { clientId: string; clientSecret: string; fetchImpl?: typeof fetch }) => WatchAdapter | null;
