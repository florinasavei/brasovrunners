"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { mayCountNow } from "@/modules/rsvp/domain/auto-confirm";
import { refusesCounting, viewOf } from "../domain/view";

/** This tab's memory, gone when the page is: the address counted last, so one opening is one view, and whether any was. */
let counted: string | null = null;

/**
 * Tells the site that a public page was opened (§1126): once for each address, when the page is really shown — not while the
 * browser only prepares it, nor in a tab still in the background (`mayCountNow`, §812). What it says is `viewOf`'s, and most of
 * what a page knows never leaves it. Nothing is stored in the browser and nothing is read from its storage. Draws nothing, and
 * earns being an island because only the browser knows where the reader came from and that a cached page was opened at all.
 *
 * The layout draws it only while the counting is set up and the privacy notice in force describes it (`on-site.ts`); `places` is the
 * same notice's word on looking up a visit's town (§1138).
 */
export default function VisitCounter({ places }: { places: boolean }) {
  const pathname = usePathname();

  useEffect(() => {
    const count = () => {
      if (!mayCountNow({ prerendering: (document as Document & { prerendering?: boolean }).prerendering, visibilityState: document.visibilityState })) return;
      stop();
      // The browser's own address: on a rewritten page (`i18n/live-twin.ts`) the router's may be the page's inner one.
      const { hostname, pathname: address, search } = window.location;
      if (counted === address) return;
      const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
      const view = viewOf({
        pathname: address,
        search,
        referrer: document.referrer,
        hostname,
        navigation: entry?.type ?? "navigate",
        first: counted === null,
        refuses: refusesCounting(navigator),
        driven: navigator.webdriver,
        places,
      });
      if (!view) return;
      counted = address;
      // The message is all that is sent: left to itself the browser adds the site's cookies and the page's whole address, with
      // whatever stands after its «?». `keepalive`: a reader who leaves at once is still counted. A failure is nobody's problem here.
      void fetch("/api/visits", {
        method: "POST",
        keepalive: true,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(view),
      }).catch(() => {});
    };
    const stop = () => {
      document.removeEventListener("visibilitychange", count);
      document.removeEventListener("prerenderingchange", count);
    };
    document.addEventListener("visibilitychange", count);
    document.addEventListener("prerenderingchange", count);
    count();
    return stop;
  }, [pathname, places]);

  return null;
}
