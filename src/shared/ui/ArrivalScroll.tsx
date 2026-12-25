"use client";

import { useEffect, useRef } from "react";
import { GLIDE_MS, GLIDE_WAIT_MS, glideProgress, glidesOn, PHONE_QUERY } from "./arrival-scroll";

/** The address Back or Forward last led to, until the reader's next press: a link pressed after it is an arrival again. */
let poppedTo: string | null = null;
/** Whether this browser document has already shown a page with this island: its own load is then no longer the arrival. */
let shownBefore = false;
/** The page last left, by which copy of the island, and when. */
let left: { target: string; copy: object; at: number } | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => (poppedTo = window.location.href));
  window.addEventListener("click", () => (poppedTo = null), { capture: true });
}

/** The browser document itself was opened on this page by a reload, Back or Forward. */
function loadedAgain(): boolean {
  if (shownBefore) return false;
  const load = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return load !== undefined && load.type !== "navigate" && new URL(load.name).pathname === window.location.pathname;
}

/**
 * Glides a phone's page down to `target` (§1139, `arrival-scroll.ts`), slowly, once, on an arrival — the first page opened or one
 * reached from the menu. `on` is false where the address asks for something (a filter, another month): the island is still
 * drawn, so it knows the reader never left the page. The reader's first touch, wheel, press or key stops it for good, before
 * it starts or on the way. Someone who asked their device for less motion gets the same place at once. Focus never moves.
 */
export default function ArrivalScroll({ target, on }: { target: string; on: boolean }) {
  const copy = useRef({});
  useEffect(() => {
    const own = copy.current;
    const leave = () => {
      left = { target, copy: own, at: performance.now() };
    };
    const arrival = {
      phone: window.matchMedia(PHONE_QUERY).matches,
      hash: window.location.hash,
      returned: loadedAgain(),
      samePage: left !== null && left.target === target && left.copy !== own && performance.now() - left.at < 1000,
    };
    shownBefore = true;
    if (!on || !glidesOn(arrival)) return leave;

    let frame = 0;
    const move = () => {
      // Asked only now: on Back the router draws the page before this file's own `popstate` listener has run.
      if (poppedTo === window.location.href) return;
      const root = document.documentElement;
      const clear = Number.parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
      const from = window.scrollY;
      const box = document.getElementById(target)?.getBoundingClientRect();
      if (!box) return;
      const to = Math.min(from + box.top - clear, root.scrollHeight - window.innerHeight);
      if (to <= from) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        window.scrollTo({ top: to, behavior: "instant" });
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const elapsed = now - start;
        window.scrollTo({ top: from + (to - from) * glideProgress(elapsed), behavior: "instant" });
        if (elapsed < GLIDE_MS) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    const wait = window.setTimeout(move, GLIDE_WAIT_MS);
    const stop = () => {
      window.clearTimeout(wait);
      cancelAnimationFrame(frame);
    };
    const reader = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    reader.forEach((type) => window.addEventListener(type, stop, { once: true, passive: true }));
    return () => {
      stop();
      reader.forEach((type) => window.removeEventListener(type, stop));
      leave();
    };
  }, [target, on]);
  return null;
}
