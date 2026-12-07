"use client";

import { useCallback, useLayoutEffect, useSyncExternalStore } from "react";
import { earlyFoldScript, NOTICE_FOLDED_KEY } from "./site-notice-memory";

/** Every touch of the storage is wrapped: a private window or blocked site data throws, and a throw would take the page with it. */
function folded(): string | null {
  try {
    return window.localStorage.getItem(NOTICE_FOLDED_KEY);
  } catch {
    return null;
  }
}

/**
 * The island of «Anunț fixat»'s memory (§1080, `site-notice-memory.ts`), right after the notice's fold.
 *
 * In the server's HTML, and in the hydration that adopts it, it is the pre-paint script (`earlyFoldScript`). In nothing the
 * browser renders itself, as a resized table's script (`ColumnWidthsScript`, §652): on a page reached by a link inside the
 * site React would create the `<script>` on the client, where it never runs and React warns that it never will.
 *
 * There, its layout effect folds the notice this browser folded before that commit paints. Then it remembers each fold of
 * this notice, and forgets it when the notice is opened again. It finds the fold by its title's id: the fold is the server's,
 * drawn by `NoticeFold`.
 */
export default function SiteNoticeMemory({ titleId, mark }: { titleId: string; mark: string }) {
  const hydrated = useSyncExternalStore(
    useCallback(() => () => {}, []),
    () => true,
    () => false,
  );
  useLayoutEffect(() => {
    const fold = document.getElementById(titleId)?.closest("details");
    if (!fold) return;
    if (folded() === mark) fold.open = false;
    const remember = () => {
      try {
        if (!fold.open) window.localStorage.setItem(NOTICE_FOLDED_KEY, mark);
        else if (folded() === mark) window.localStorage.removeItem(NOTICE_FOLDED_KEY);
      } catch {
        /* Nothing remembered: the notice arrives as the club set it next time, which is the mild failure. */
      }
    };
    fold.addEventListener("toggle", remember);
    return () => fold.removeEventListener("toggle", remember);
  }, [titleId, mark]);
  if (hydrated) return null;
  return <script data-site-notice-script dangerouslySetInnerHTML={{ __html: earlyFoldScript(titleId, mark) }} />;
}
