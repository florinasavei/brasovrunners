import { randomUUID } from "node:crypto";
import type { PageView } from "./domain/view";

/**
 * Where the counted pages are kept: the club's own Azure Application Insights, in the EU (§1126; the owner, 2026-12-22: «acolo
 * avem azure analytics»). One small HTTP message a page, in the shape Microsoft's own libraries send, with no library: theirs
 * for the browser writes a cookie and gives each visitor a number, and theirs for the server wraps every request.
 *
 * The connection string is the resource's own (`APPLICATIONINSIGHTS_CONNECTION_STRING`): where to send, and the resource's id
 * for the reader (`reader.ts`). What the messages may cost is held in two places: in Azure, where the workspace stops at so much a
 * day and a whole month of such days is under the five gigabytes that are free; and in `/api/visits`, which passes on so many a
 * minute and no more, because Azure's stop is not exact (`docs/AZURE.md`, Part 7).
 */
export type Insights = { key: string; track: string; appId: string | null };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The connection string taken apart, or null when it is missing or is not one. */
export function insightsOf(connectionString: string | undefined): Insights | null {
  const parts = new Map(
    (connectionString ?? "").split(";").map((part) => {
      const at = part.indexOf("=");
      return [part.slice(0, at).trim().toLowerCase(), part.slice(at + 1).trim()] as const;
    }),
  );
  const key = parts.get("instrumentationkey") ?? "";
  const endpoint = parts.get("ingestionendpoint") ?? "";
  const appId = parts.get("applicationid") ?? "";
  if (!UUID.test(key) || !URL.canParse(endpoint) || new URL(endpoint).protocol !== "https:") return null;
  return { key, track: new URL("v2/track", endpoint.endsWith("/") ? endpoint : `${endpoint}/`).href, appId: UUID.test(appId) ? appId : null };
}

/** The address Azure is told the reader has. Left out, it would write down the place of whoever sent the message: this server. */
const NO_ADDRESS = "0.0.0.0";

/**
 * One page view as Application Insights takes it. `baseUrl` is the site's own, `role` the environment's name.
 *
 * The one that begins a visit carries a number of its own, which is what Azure's «Sessions» counts (§1133; it said «1 sessions» while
 * none had any). It is the message's, not the reader's: drawn here as the message is sent, never used again, kept nowhere else and never
 * told to the browser, so two visits of one person have two numbers with nothing between them. A page opened inside a visit has none,
 * because nothing here knows which visit that is.
 */
export function envelopeOf(view: PageView, insights: Pick<Insights, "key">, { at, baseUrl, role }: { at: Date; baseUrl: string; role: string }) {
  return {
    name: "Microsoft.ApplicationInsights.PageView",
    time: at.toISOString(),
    iKey: insights.key,
    tags: { "ai.cloud.role": role, "ai.location.ip": NO_ADDRESS, ...(view.start ? { "ai.session.id": randomUUID() } : {}) },
    data: {
      baseType: "PageViewData",
      baseData: {
        ver: 2,
        name: view.page,
        url: new URL(view.page, baseUrl).href,
        // Read back by `reader.ts`. A page with a source is one a visit began on.
        properties: { page: view.page, ...(view.start ? { source: view.start.source, ...(view.start.site ? { site: view.start.site } : {}) } : {}) },
      },
    },
  };
}

/** The last refusal written down, so a bad day at Azure is one line and not one a page. */
let said = "";

function say(reason: string): void {
  if (reason === said) return;
  said = reason;
  console.warn(`visits: Application Insights did not take a page view (${reason})`);
}

/** Sends one page view. Never throws: a page that could not be counted is a page all the same. */
export async function sendView(view: PageView, insights: Insights, context: { at: Date; baseUrl: string; role: string }, fetchImpl: typeof fetch = fetch): Promise<void> {
  try {
    const answer = await fetchImpl(insights.track, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify([envelopeOf(view, insights, context)]),
      signal: AbortSignal.timeout(5000),
    });
    if (!answer.ok) return say(String(answer.status));
    const { itemsAccepted } = (await answer.json().catch(() => ({}))) as { itemsAccepted?: number };
    if (itemsAccepted === 0) say("refused");
  } catch (error) {
    say(error instanceof Error ? error.name : "no answer");
  }
}
