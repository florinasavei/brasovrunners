import { cachedAboutPage } from "@/modules/public-cache/reads";
import { readWithLastGood } from "@/modules/resilience/last-good";
import { aboutPageOnSite } from "./page-settings";

/**
 * Whether «Despre noi» is offered (§1063), for the header and the «Ordinea meniului» card: the page published — read from the
 * public cache, false on any failure: never an error page. «Unelte»'s rule (`tools/on-site.ts`).
 */
export async function aboutOnSite(): Promise<boolean> {
  try {
    return (await readWithLastGood("nav:about", async () => aboutPageOnSite(await cachedAboutPage()))).value;
  } catch {
    return false;
  }
}
