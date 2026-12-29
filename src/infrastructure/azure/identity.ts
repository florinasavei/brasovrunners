/**
 * How the site proves who it is to Microsoft, with no password anywhere (§1126, §1127, §1136): a token for one of the club's own
 * identities — it may read the figures and, since §1142, write pictures in one container — good for an hour and for one address of Azure's (`resource`).
 *
 * On Azure App Service the site carries the identity itself and asks for the token at an address only it can reach. On Vercel the
 * host signs a short statement of who this deployment is (its OIDC token, on every request in `x-vercel-oidc-token`), and Microsoft,
 * which trusts it for that identity, trades it for a token. Neither is written down, logged or kept.
 *
 * No request here names a `cache` mode: one of its readers is in a static page, where one that forbids keeping is refused (§1134).
 */
export type AzureProof = { statement: string } | { endpoint: string; key: string };

/** App Service's address for tokens and the key to it, or the statement Vercel signed; null where the host offers neither. */
export function azureProof(hostToken: string | null): AzureProof | null {
  // First, because only Vercel writes that header itself: on Azure whoever asks for the page may send one.
  const { IDENTITY_ENDPOINT: endpoint, IDENTITY_HEADER: key } = process.env;
  if (endpoint && key) return { endpoint, key };
  return hostToken ? { statement: hostToken } : null;
}

export type AzureTokenQuestion = {
  /** The club's directory (`AZURE_TENANT_ID`). */
  tenant: string;
  /** The identity to ask as (its `clientId`). */
  clientId: string;
  /** What the token is for, as Azure names it. */
  resource: string;
  proof: AzureProof;
  signal: AbortSignal;
  fetchImpl: typeof fetch;
};

/** Microsoft's own number for a refusal, `AADSTS700213`: enough to look it up, and nothing of the message around it. */
function refusalCode(body: { error?: string; error_description?: string }, status: number): string {
  return /AADSTS\d+/.exec(body.error_description ?? "")?.[0] ?? body.error ?? String(status);
}

function ask({ tenant, clientId, resource, proof, signal, fetchImpl }: AzureTokenQuestion): Promise<Response> {
  if ("endpoint" in proof) {
    const question = new URLSearchParams({ resource, "api-version": "2019-08-01", client_id: clientId });
    return fetchImpl(`${proof.endpoint}?${question}`, { headers: { "x-identity-header": proof.key }, signal });
  }
  return fetchImpl(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_assertion: proof.statement,
      client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
      grant_type: "client_credentials",
      scope: `${resource}/.default`,
    }),
    signal,
  });
}

/** The token, or why Microsoft refused it. Throws only what `fetch` throws: a host that does not answer, or not in time. */
export async function azureToken(question: AzureTokenQuestion): Promise<{ ok: true; token: string } | { ok: false; reason: string }> {
  const answer = await ask(question);
  const body = (await answer.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
  if (!answer.ok || !body.access_token) return { ok: false, reason: refusalCode(body, answer.status) };
  return { ok: true, token: body.access_token };
}
