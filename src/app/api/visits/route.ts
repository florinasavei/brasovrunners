import { after } from "next/server";
import { callerIp } from "@/modules/legal-documents/domain/signature-trace";
import { insightsOf, sendPlace, sendView } from "@/modules/site-visits/application-insights";
import { isProgram, minuteGate, parseView, VIEW_MAX_LENGTH } from "@/modules/site-visits/domain/received";
import { env } from "@/shared/config/env";

/**
 * A public page was opened (§1126): the message `ui/VisitCounter.tsx` sends, passed on to the club's Application Insights after
 * the answer has gone out.
 *
 * It passes on what the message says and nothing about who sent it: not the address, not the browser, no cookie read. Only a visit's
 * first page may ask for the town it came from as well (§1138): then the reader's address goes to Azure by itself, in a message that
 * says nothing else (`placeEnvelopeOf`), and is kept by nobody. It opens no database and reads no cache, so a page view wakes nothing
 * (`docs/PLATFORM.md`). Every answer is the same empty 204, whether the page was counted or not: there is nothing here for a stranger
 * to learn or to try again.
 *
 * Not asked here is whether the privacy notice describes the counting, or the looking up of a town: the page asks, and draws no counter,
 * or one that asks for no town, until it does (`site-visits/on-site.ts`), so no reader's page sends anything before then. A message a
 * stranger writes by hand can have only the stranger's own address looked up; and since a browser too old to say where it is asking from
 * could be on anybody's page, its visits are counted without a town.
 */
export const dynamic = "force-dynamic";

/**
 * The most pages one running copy of the server passes on in a minute, each with at most one town asked for beside it: eighteen
 * thousand an hour. Azure stops taking pages in at the day's cap, but not exactly: what arrives while it closes is taken in, and
 * billed past the free amount, all the same. So a flood somebody sends on purpose is held here, before it is sent
 * (`docs/AZURE.md`, Part 7).
 */
const VIEWS_A_MINUTE = 300;
const hasRoom = minuteGate(VIEWS_A_MINUTE);

/** Only a page of this site. A browser too old to say where it is asking from is believed. */
function fromThisSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin";
}

/** What was sent, or null once it is longer than a page's message can be, whatever length it was said to have: the rest is not read. */
async function messageOf(request: Request): Promise<string | null> {
  const decoder = new TextDecoder();
  let text = "";
  for await (const part of request.body ?? []) {
    text += decoder.decode(part, { stream: true });
    if (text.length > VIEW_MAX_LENGTH) return null;
  }
  return text;
}

export async function POST(request: Request): Promise<Response> {
  const done = new Response(null, { status: 204, headers: { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } });
  const insights = insightsOf(env.APPLICATIONINSIGHTS_CONNECTION_STRING);
  if (!insights || !fromThisSite(request) || isProgram(request.headers.get("user-agent"))) return done;
  const message = await messageOf(request).catch(() => "");
  // The rest of it still stands on the connection, where the next request would wait behind it for ever: the connection ends here.
  if (message === null) done.headers.set("connection", "close");
  const view = parseView(message ?? "");
  if (view && hasRoom(Date.now())) {
    const context = { at: new Date(), baseUrl: env.APP_BASE_URL, role: `site-${env.APP_ENV}` };
    const address = view.place && request.headers.has("sec-fetch-site") ? callerIp(request.headers) : null;
    after(() => Promise.all([sendView(view, insights, context), address && sendPlace(address, insights, context)]));
  }
  return done;
}
