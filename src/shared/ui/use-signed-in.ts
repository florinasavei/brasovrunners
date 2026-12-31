import { useSyncExternalStore } from "react";
import { sessionHeard } from "@/shared/http/session-told";

/** What the server said last, or null until somebody asks. */
let signedIn: boolean | null = null;

function signedInNow(): boolean {
  if (signedIn === null) {
    const [visit] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    signedIn = sessionHeard(visit?.serverTiming) ?? false;
  }
  return signedIn;
}

/** Signing in and out can keep the page and change only what is on it, so the page listens to the answers that follow its own. */
function subscribe(changed: () => void): () => void {
  const answers = new PerformanceObserver((list) => {
    for (const answer of list.getEntries() as PerformanceResourceTiming[]) {
      const heard = sessionHeard(answer.serverTiming);
      if (heard === null || heard === signedIn) continue;
      signedIn = heard;
      changed();
    }
  });
  answers.observe({ type: "resource" });
  return () => answers.disconnect();
}

/** Whether the reader has a session, as the proxy told this page (`session-told.ts`); never on the server, whose copy of the page is everybody's. */
export const useSignedIn = (): boolean => useSyncExternalStore(subscribe, signedInNow, () => false);
