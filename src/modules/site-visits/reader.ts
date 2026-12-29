import { azureProof, azureToken } from "@/infrastructure/azure/identity";
import type { Env } from "@/shared/config/env";
import { insightsOf } from "./application-insights";
import { type AnswerTable, type VisitDays, visitsQuery, type VisitsReport, visitsReport } from "./domain/report";

/**
 * Reads the visits back for «Vizitatori» (§1126) and for the site's own page «Statistici» (§1134), read-only, from the club's own
 * Application Insights.
 *
 * **No password anywhere**: the site proves who it is by its host's own word (`infrastructure/azure/identity.ts`) and asks as an
 * identity of the club's (`AZURE_VISITS_READER_CLIENT_ID`) that may read and change nothing.
 *
 * «Vizitatori» keeps an answer for two minutes (`readVisitsKept`): «now» is worth something only while it is true, the questions are
 * free and its readers are a handful. «Statistici», which anybody may open, asks once an hour at most and keeps the answer
 * (`cachedSiteVisits`). So no request here names a `cache` mode, as the weather's does not (§549): nothing keeps them either way,
 * and one that forbade it could not be in a static page. Never throws: a missing variable or a refusal is an answer with its reason.
 */
export type VisitsAnswer = { ok: true; value: VisitsReport } | { ok: false; reason: "unconfigured" | "no-identity" | "not-allowed" | (string & {}) };

type Reader = Pick<Env, "APPLICATIONINSIGHTS_CONNECTION_STRING" | "AZURE_TENANT_ID" | "AZURE_VISITS_READER_CLIENT_ID">;

const API = "https://api.applicationinsights.io";
/**
 * Azure answers this question in a second or two. The first one on a server that had only just started had no answer after twelve
 * (2026-12-25, §1138), as the credit's had none after eight (§1137); a page that waits longer than this says so instead.
 */
const PATIENCE_MS = 20_000;

/** The resource to ask and the identity to ask it as, or null while any of the three variables is missing. */
function askedOf(env: Reader): { appId: string; tenant: string; clientId: string } | null {
  const appId = insightsOf(env.APPLICATIONINSIGHTS_CONNECTION_STRING)?.appId;
  const { AZURE_TENANT_ID: tenant, AZURE_VISITS_READER_CLIENT_ID: clientId } = env;
  return appId && tenant && clientId ? { appId, tenant, clientId } : null;
}

/** Whether this host can ask by itself, with nothing from a request: a page that is the same for everybody has no request to read. */
export function readsVisitsByItself(env: Reader): boolean {
  return askedOf(env) !== null && azureProof(null) !== null;
}

export async function readVisits(
  env: Reader,
  days: VisitDays,
  hostToken: string | null,
  fetchImpl: typeof fetch = fetch,
  patienceMs: number = PATIENCE_MS,
): Promise<VisitsAnswer> {
  const asked = askedOf(env);
  if (!asked) return { ok: false, reason: "unconfigured" };
  const proof = azureProof(hostToken);
  if (!proof) return { ok: false, reason: "no-identity" };
  const signal = AbortSignal.timeout(patienceMs);
  try {
    const signedIn = await azureToken({ tenant: asked.tenant, clientId: asked.clientId, resource: API, proof, signal, fetchImpl });
    if (!signedIn.ok) return signedIn;

    const answer = await fetchImpl(`${API}/v1/apps/${asked.appId}/query`, {
      method: "POST",
      headers: { authorization: `Bearer ${signedIn.token}`, "content-type": "application/json" },
      body: JSON.stringify({ query: visitsQuery(days) }),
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

/** A page opened reaches Azure's figures some minutes later whatever the site does, so two more hide nothing. */
const KEPT_MS = 2 * 60_000;
const kept = new Map<VisitDays, { answer: Promise<VisitsAnswer>; until: number }>();

/**
 * «Vizitatori»'s own reading (§1151): one question for all who ask within two minutes, one still on its way among them. The «Google» tab
 * asks it behind itself, so a press on the second tab finds the answer or joins the question instead of starting another.
 *
 * In this server's memory and never older: after the two minutes it is asked again and waited for. A refusal is not kept.
 */
export function readVisitsKept(env: Reader, days: VisitDays, hostToken: string | null, fetchImpl: typeof fetch = fetch): Promise<VisitsAnswer> {
  const had = kept.get(days);
  if (had && Date.now() < had.until) return had.answer;
  const answer = readVisits(env, days, hostToken, fetchImpl);
  kept.set(days, { answer, until: Date.now() + KEPT_MS });
  void answer.then(({ ok }) => {
    if (!ok && kept.get(days)?.answer === answer) kept.delete(days);
  });
  return answer;
}
