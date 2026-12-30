/**
 * A members' directory that answers as Entra External ID does, for tests that drive Auth.js itself (§1169): its metadata, then
 * an ID token for the code it is given, signed as its id's host whatever host the person came in at.
 */
export const DIRECTORY_ID = "11111111-2222-3333-4444-555555555555";
export const DIRECTORY_ISSUER = `https://${DIRECTORY_ID}.ciamlogin.com/${DIRECTORY_ID}/v2.0`;
export const DIRECTORY_ADDRESS = `https://clubmembers.ciamlogin.com/${DIRECTORY_ID}/v2.0`;

export function directoryAnswers(email: string, asked: string[] = []) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const token = [part({ alg: "RS256", typ: "JWT" }), part({ iss: DIRECTORY_ISSUER, aud: "app", sub: "member", email, name: "Maria", iat: now, exp: now + 600 }), "c2ln"].join(".");
  const at = `https://${DIRECTORY_ID}.ciamlogin.com/${DIRECTORY_ID}/oauth2/v2.0`;
  return async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input);
    asked.push(url.host + url.pathname);
    if (url.pathname.endsWith("/openid-configuration")) {
      return Response.json({ issuer: DIRECTORY_ISSUER, authorization_endpoint: `${at}/authorize`, token_endpoint: `${at}/token`, userinfo_endpoint: "https://graph.microsoft.com/oidc/userinfo" });
    }
    if (url.pathname.endsWith("/token")) return Response.json({ token_type: "Bearer", access_token: "access", expires_in: 600, id_token: token });
    return new Response(null, { status: 404 });
  };
}

/** What the browser sends back of the cookies an answer set. */
export const cookiesOf = (answer: Response) => answer.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");
