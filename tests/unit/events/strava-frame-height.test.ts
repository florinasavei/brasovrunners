import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { stravaEmbedSrc, stravaFrameNamespace, type StravaRouteMap } from "@/modules/events/domain/route-maps";
import { STRAVA_EMBED_ORIGIN, STRAVA_HEIGHT_MAX, STRAVA_HEIGHT_MIN, stravaFrameHeight, whenNear } from "@/modules/events/domain/strava-frame-height";
import RouteMapPanel from "@/modules/events/ui/RouteMapPanel";

/**
 * BR-REQ-011-01 (§742) — Strava's frame is as tall as its card: the height message is believed only
 * from Strava's origin, for this frame's namespace, under its name, as a number kept in a sane range.
 */
const MAP: StravaRouteMap = { provider: "strava", id: "1111222233334444555" };
const NS = stravaFrameNamespace(MAP);
const NAME = "BROADCAST_IFRAME_HEIGHT";
const ORIGIN = "https://example.test";

describe("BR-REQ-011-01 stravaFrameHeight (§742)", () => {
  it("reads the height from Strava's origin, our namespace and the message's name", () => {
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: [NS, NAME, 512] }, NS)).toBe(512);
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: [NS, NAME, 511.6] }, NS)).toBe(512);
  });

  it("clamps the number to a sane range", () => {
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: [NS, NAME, 5] }, NS)).toBe(STRAVA_HEIGHT_MIN);
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: [NS, NAME, 99999] }, NS)).toBe(STRAVA_HEIGHT_MAX);
  });

  it("ignores every other message, the page's own included", () => {
    const good = [NS, NAME, 500];
    expect(stravaFrameHeight({ origin: ORIGIN, data: good }, NS)).toBeNull();
    expect(stravaFrameHeight({ origin: "https://strava-embeds.com.evil.test", data: good }, NS)).toBeNull();
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: ["another", NAME, 500] }, NS)).toBeNull();
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: [NS, "BROADCAST_SETTINGS_CHANGE", 500] }, NS)).toBeNull();
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: [NS, NAME, "500"] }, NS)).toBeNull();
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: [NS, NAME, Number.NaN] }, NS)).toBeNull();
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: [NS, NAME] }, NS)).toBeNull();
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: { 0: NS } }, NS)).toBeNull();
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: null }, NS)).toBeNull();
  });

  it("ignores a message that did not come from this frame", () => {
    const frame = {};
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: [NS, NAME, 500], source: {} }, NS, frame)).toBeNull();
    expect(stravaFrameHeight({ origin: STRAVA_EMBED_ORIGIN, data: [NS, NAME, 500], source: frame }, NS, frame)).toBe(500);
  });
});

describe("BR-REQ-011-01 the Strava frame carries its namespace (§742)", () => {
  const words = { tab: "Strava", show: "Arată harta pe Strava", notice: "Harta vine de la Strava; Strava vede adresa ta IP.", open: "Deschide în Strava", frame: "Harta" };

  it("puts the namespace in the address and beside the frame, with a fallback that is not 760", () => {
    const url = new URL(stravaEmbedSrc(MAP, ORIGIN));
    expect(new URLSearchParams(url.hash.slice(1)).get("ns")).toBe(NS);
    const html = renderToStaticMarkup(createElement(RouteMapPanel, { map: MAP, words, origin: ORIGIN }));
    expect(html).toContain(`data-strava-ns="${NS}"`);
    expect(html).toContain(encodeURIComponent(NS));
    // The listener goes on before the frame has an address: the frame has `data-src` only, the
    // `<noscript>` copy carries the real `src`, and the island's marker sits beside the frame.
    expect(html).toMatch(/<iframe[^>]*data-src="https:\/\/strava-embeds\.com\/route\//);
    expect(html.match(/<iframe[^>]*data-strava-ns[^>]*>/)?.[0]).not.toMatch(/ src=/);
    expect(html).toMatch(/<noscript>[^]*<iframe[^>]* src="https:\/\/strava-embeds\.com\/route\//);
    expect(html).toContain("<span hidden");
    expect(html).not.toContain("760px");
    expect(html).toContain(words.notice);
  });

  it("draws no namespace on Garmin's frame", () => {
    const html = renderToStaticMarkup(createElement(RouteMapPanel, { map: { provider: "garmin", id: "987654321" }, words, origin: ORIGIN }));
    expect(html).not.toContain("data-strava-ns");
  });
});

/** What an `IntersectionObserver` reports about one target, as far as `whenNear` reads it. */
type NearEntry = { isIntersecting: boolean };

/** The browser's observer, driven by hand: the suite has no browser, so a case calls `callback` as the browser would. */
class FakeObserver {
  static made: FakeObserver[] = [];
  observed: unknown[] = [];
  disconnects = 0;
  callback: (entries: readonly NearEntry[]) => void;
  options: { rootMargin: string };

  constructor(callback: (entries: readonly NearEntry[]) => void, options: { rootMargin: string }) {
    this.callback = callback;
    this.options = options;
    FakeObserver.made.push(this);
  }

  observe(target: unknown) {
    this.observed.push(target);
  }

  disconnect() {
    this.disconnects += 1;
  }
}

describe("BR-REQ-011-01 Strava is asked for its map only when the reader is near (§1141)", () => {
  beforeEach(() => {
    FakeObserver.made = [];
  });

  it("asks at once where the browser has no IntersectionObserver, as before", () => {
    const load = vi.fn();
    const stop = whenNear({}, load, undefined);
    expect(load).toHaveBeenCalledTimes(1);
    stop();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("waits until the frame is within a screen of the one on show, then asks once and stops watching", () => {
    const load = vi.fn();
    const frame = {};
    whenNear(frame, load, FakeObserver);
    expect(FakeObserver.made).toHaveLength(1);
    const [observer] = FakeObserver.made;
    // One screen above and below the one on show, nothing sideways.
    expect(observer.options).toEqual({ rootMargin: "100% 0px" });
    expect(observer.observed).toHaveLength(1);
    expect(observer.observed[0]).toBe(frame);
    expect(load).not.toHaveBeenCalled();
    // What every observer says first about a frame that is far, or in a hidden tab: not near.
    observer.callback([{ isIntersecting: false }]);
    expect(load).not.toHaveBeenCalled();
    expect(observer.disconnects).toBe(0);
    observer.callback([{ isIntersecting: false }, { isIntersecting: true }]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(observer.disconnects).toBe(1);
  });

  it("stops watching when the island goes away before the reader came near", () => {
    const load = vi.fn();
    const stop = whenNear({}, load, FakeObserver);
    stop();
    expect(FakeObserver.made[0].disconnects).toBe(1);
    expect(load).not.toHaveBeenCalled();
  });

  it("the island listens for the height first, and gives the frame its address only from the wait", () => {
    const island = readFileSync(path.join(process.cwd(), "src/modules/events/ui/StravaFrameHeight.tsx"), "utf8");
    const listens = island.indexOf('window.addEventListener("message", onMessage)');
    const waits = island.indexOf("whenNear(");
    const addresses = island.indexOf('frame.setAttribute("src"');
    expect(listens).toBeGreaterThan(-1);
    expect(waits).toBeGreaterThan(listens);
    expect(addresses).toBeGreaterThan(waits);
    // The one place the frame gets its address: inside the function handed to the wait, which is written before the
    // wait's last argument (the browser's observer, where it has one). An island that gave it on mount fails here.
    expect(island.match(/setAttribute\("src"/g)).toHaveLength(1);
    expect(addresses).toBeLessThan(island.indexOf("typeof IntersectionObserver ==="));
  });
});
