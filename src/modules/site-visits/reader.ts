import type { Env } from "@/shared/config/env";
import { insightsOf } from "./application-insights";
import { type AnswerTable, visitsQuery, type VisitsReport, visitsReport } from "./domain/report";

/**
 * Reads the visits back for «Vizitatori» (§1126), read-only, from the club's own Application Insights.
 *
 * **No password anywhere.** The site's host signs a short statement of who this deployment is (Vercel's OIDC token, on every request
 * in `x-vercel-oidc-token`); Microsoft trusts it for one identity of the club's (`AZURE_VISITS_READER_CLIENT_ID`), whose only right
 * is to read this one resource, and gives a token for it. On Azure App Service the site carries that identity itself and asks for the
 * token at an address only it can reach (§1127). Neither is written down, logged or kept.
 *
 * Asked once each time the page is opened and never kept: «now» is worth something only while it is true, the questions are free
 * and the readers are a handful. Never throws: a missing variable or a refusal is an answer with its reason.
 */
export type VisitsAnswer = { ok: true; value: VisitsReport } | { ok: false; reason: "unconfigured" | "no-identity" | "not-allowed" | (string & {}) };

type Reader = Pick<Env, "APPLICATIONINSIGHTS_CONNECTION_STRING" | "AZURE_TENANT_ID" | "AZURE_VISITS_READER_CLIENT_ID">;

const API = "https://api.applicationinsights.io";
/** Azure answers this question in about a second; a page that waits longer says so instead. */
const PATIENCE_MS = 12_000;

/** Microsoft's own number for a refusal, `AADSTS700213`: enough to look it up, and nothing of the message around it. */
function refusalCode(body: { error?: string; error_description?: string }, status: number): string {
  return /AADSTS\d+/.exec(body.error_description ?? "")?.[0] ?? body.error ?? String(status);
}

/** How the site proves who it is: App Service's address for tokens and the key to it, or the statement Vercel signed. */
type Proof = { statement: string } | { endpoint: string; key: string };

function proofOf(hostToken: string | null): Proof | null {
  // First, because only Vercel writes that header itself: on Azure whoever asks for the page may send one.
  const { IDENTITY_ENDPOINT: endpoint, IDENTITY_HEADER: key } = process.env;
  if (endpoint && key) return { endpoint, key };
  return hostToken ? { statement: hostToken } : null;
}

function askForToken(tenant: string, clientId: string, proof: Proof, signal: AbortSignal, fetchImpl: typeof fetch): Promise<Response> {
  if ("endpoint" in proof) {
    const question = new URLSearchParams({ resource: API, "api-version": "2019-08-01", client_id: clientId });
    return fetchImpl(`${proof.endpoint}?${question}`, { headers: { "x-identity-header": proof.key }, cache: "no-store", signal });
  }
  return fetchImpl(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_assertion: proof.statement,
      client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
      grant_type: "client_credentials",
      scope: `${API}/.default`,
    }),
    cache: "no-store",
    signal,
  });
}

export async function readVisits(env: Reader, days: number, hostToken: string | null, fetchImpl: typeof fetch = fetch): Promise<VisitsAnswer> {
  const appId = insightsOf(env.APPLICATIONINSIGHTS_CONNECTION_STRING)?.appId;
  if (!appId || !env.AZURE_TENANT_ID || !env.AZURE_VISITS_READER_CLIENT_ID) return { ok: false, reason: "unconfigured" };
  const proof = proofOf(hostToken);
  if (!proof) return { ok: false, reason: "no-identity" };
  const signal = AbortSignal.timeout(PATIENCE_MS);
  try {
    const signIn = await askForToken(env.AZURE_TENANT_ID, env.AZURE_VISITS_READER_CLIENT_ID, proof, signal, fetchImpl);
    const signedIn = (await signIn.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
    if (!signIn.ok || !signedIn.access_token) return { ok: false, reason: refusalCode(signedIn, signIn.status) };

    const answer = await fetchImpl(`${API}/v1/apps/${appId}/query`, {
      method: "POST",
      headers: { authorization: `Bearer ${signedIn.access_token}`, "content-type": "application/json" },
      body: JSON.stringify({ query: visitsQuery(days) }),
      cache: "no-store",
      signal,
    });
    // The right to read takes a few minutes to reach Azure after it is given.
    if (answer.status === 401 || answer.status === 403) return { ok: false, reason: "not-allowed" };
    const body = (await answer.json().catch(() => ({}))) as { tables?: AnswerTable[]; error?: { code?: string } };
    // A question answered only in part comes back as a 200 with the reason beside the rows: what is missing is not a zero.
    if (!answer.ok || body.error) return { ok: false, reason: `Azure ${answer.status}${body.error?.code ? `, ${body.error.code}` : ""}` };
    const report = body.tables?.[0] ? visitsReport(body.tables[0], days) : null;
    return report ? { ok: true, value: report } : { ok: false, reason: "unexpected answer" };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.name : "no answer" };
  }
}
