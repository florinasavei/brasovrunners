/**
 * The height Strava's route card reports about itself (§742; amends §738).
 *
 * Strava's `embed.js` builds the iframe, puts a namespace in its address fragment (`#ns=<uuid>`) and
 * listens for `[ns, "BROADCAST_IFRAME_HEIGHT", <pixels>]` posted by the frame to the page, which it
 * writes as the frame's `style.height`; the frame sends it on its own, with no handshake from the
 * page (read from the script on 2026-10-12). The page never loads that script (§61, §718): the
 * address is built on the server with a namespace of our own (`stravaEmbedSrc`), and this reads the
 * same message — nothing else.
 *
 * Since §1141 the frame is asked for only once the reader is within a screen of it (`whenNear`, at the
 * end). The observer is handed in, so this module still reads no browser global.
 */

/** The only origin whose height message is believed. */
export const STRAVA_EMBED_ORIGIN = "https://strava-embeds.com";
/** The message's name, as the script's listener names it. */
export const STRAVA_HEIGHT_MESSAGE = "BROADCAST_IFRAME_HEIGHT";
/** A sane range: a card shorter or taller than this is not one, whatever the frame says. */
export const STRAVA_HEIGHT_MIN = 240;
export const STRAVA_HEIGHT_MAX = 1400;

/** The part of a `MessageEvent` this reads, so a test needs no browser. */
export type StravaHeightMessage = { origin: string; data: unknown; source?: unknown };

/**
 * The frame's height in pixels, whole and clamped, or null when the message is not Strava's height
 * for this frame: another origin (the page's own included), another namespace, another name, a
 * payload that is not a finite number, or — when `frame` is given — a sender that is not that frame.
 */
export function stravaFrameHeight(event: StravaHeightMessage, namespace: string, frame?: unknown): number | null {
  if (event.origin !== STRAVA_EMBED_ORIGIN) return null;
  if (frame !== undefined && event.source !== frame) return null;
  const data = event.data;
  if (!Array.isArray(data) || data.length < 3) return null;
  if (data[0] !== namespace || data[1] !== STRAVA_HEIGHT_MESSAGE) return null;
  const height = data[2];
  if (typeof height !== "number" || !Number.isFinite(height)) return null;
  return Math.round(Math.min(STRAVA_HEIGHT_MAX, Math.max(STRAVA_HEIGHT_MIN, height)));
}

/**
 * How near the reader must be before Strava is asked for the map (§1141): one screen above or below
 * the one on show, nothing sideways. An `IntersectionObserver` margin takes pixels or percent only, and
 * its top and bottom percent are of the viewport's height (Chromium measured at three window sizes;
 * WebKit's and Gecko's sources resolve top and bottom against the height too, though the specification's
 * text says width): 100% is one screen on whatever device, about what one swipe or one Page Down moves
 * the page. More lead is this one constant.
 */
const STRAVA_NEAR_MARGIN = "100% 0px";

/** The part of `IntersectionObserver` this uses: the browser's satisfies it, and so does a fake in a test. */
type NearObserver<T> = new (
  callback: (entries: readonly { isIntersecting: boolean }[]) => void,
  options: { rootMargin: string },
) => { observe(target: T): void; disconnect(): void };

/**
 * Runs `load` once, when `target` first comes within a screen of the viewport (§1141) — at once where
 * the browser has no `IntersectionObserver`, which is what the page did before. A target that is not
 * drawn (a hidden tab's) is never near; it is when its tab is shown. Returns the stop.
 */
export function whenNear<T>(target: T, load: () => void, Observer: NearObserver<T> | undefined): () => void {
  if (!Observer) {
    load();
    return () => {};
  }
  const observer = new Observer(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      load();
    },
    { rootMargin: STRAVA_NEAR_MARGIN },
  );
  observer.observe(target);
  return () => observer.disconnect();
}
