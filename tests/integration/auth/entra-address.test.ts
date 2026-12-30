import { Auth, type AuthConfig, skipCSRFCheck } from "@auth/core";
import MicrosoftEntraID from "@auth/core/providers/microsoft-entra-id";
import { afterEach, describe, expect, it, vi } from "vitest";
import { membersEntraOptions } from "@/modules/staff-identity/members-sign-in";

/**
 * BR-REQ-060-01 — the members' directory answers at two hosts, its name's and its id's, and signs as the id's at both (§1169).
 * Auth.js itself is driven here, with Microsoft's answers written by hand: the browser goes to the name's host, the only one
 * Google comes back to, and the token signed as the id's is accepted.
 */
const ID = "11111111-2222-3333-4444-555555555555";
const NAMED = `https://clubmembers.ciamlogin.com/${ID}/v2.0`;
const NUMBERED = `https://${ID}.ciamlogin.com/${ID}/v2.0`;
const SITE = "https://club.test";

const config = (configured: string): AuthConfig => ({
  basePath: "/api/auth",
  providers: [MicrosoftEntraID({ ...membersEntraOptions(configured), clientId: "app", clientSecret: "secret" })],
  secret: "a secret of this test",
  trustHost: true,
  skipCSRFCheck,
  logger: { error: () => {}, warn: () => {}, debug: () => {} },
});

const cookiesOf = (answer: Response) => answer.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");

/** What the tenant gives for a code: its keys' metadata, then an ID token issued by the id's host. */
function microsoft(asked: string[]) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const token = [part({ alg: "RS256", typ: "JWT" }), part({ iss: NUMBERED, aud: "app", sub: "member", email: "maria@example.test", name: "Maria", iat: now, exp: now + 600 }), "c2ln"].join(".");
  return async (input: RequestInfo | URL) => {
    const at = new URL(input instanceof Request ? input.url : input);
    asked.push(at.host + at.pathname);
    if (at.pathname.endsWith("/openid-configuration")) {
      return Response.json({ issuer: NUMBERED, authorization_endpoint: `https://${ID}.ciamlogin.com/${ID}/oauth2/v2.0/authorize`, token_endpoint: `https://${ID}.ciamlogin.com/${ID}/oauth2/v2.0/token`, userinfo_endpoint: "https://graph.microsoft.com/oidc/userinfo" });
    }
    if (at.pathname.endsWith("/token")) return Response.json({ token_type: "Bearer", access_token: "access", expires_in: 600, id_token: token });
    return new Response(null, { status: 404 });
  };
}

describe("BR-REQ-060-01 the address of the members' directory (§1169)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads the issuer from the id and the door from the host that is written", () => {
    expect(membersEntraOptions(NAMED)).toEqual({ issuer: NUMBERED, authorization: { url: `https://clubmembers.ciamlogin.com/${ID}/oauth2/v2.0/authorize` } });
    expect(membersEntraOptions(`${NAMED.toUpperCase().replace("HTTPS", "https")}/`).issuer).toBe(NUMBERED);
    // The id in the host, as the settings had it first: the same door as before.
    expect(membersEntraOptions(NUMBERED)).toEqual({ issuer: NUMBERED, authorization: { url: `https://${ID}.ciamlogin.com/${ID}/oauth2/v2.0/authorize` } });
    // Not an external directory's address: passed on as it is, and Auth.js asks its metadata.
    expect(membersEntraOptions(`https://login.microsoftonline.com/${ID}/v2.0`)).toEqual({ issuer: `https://login.microsoftonline.com/${ID}/v2.0` });
    expect(membersEntraOptions(undefined)).toEqual({ issuer: undefined });
  });

  it("sends the member to the name's host and accepts the token the id's host signs", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", microsoft(asked));

    const start = await Auth(new Request(`${SITE}/api/auth/signin/microsoft-entra-id`, { method: "POST", body: new URLSearchParams({ callbackUrl: SITE }) }), config(NAMED));
    const door = new URL(start.headers.get("location") ?? "");
    expect(door.origin + door.pathname).toBe(`https://clubmembers.ciamlogin.com/${ID}/oauth2/v2.0/authorize`);
    expect(Object.fromEntries(door.searchParams)).toMatchObject({
      client_id: "app",
      response_type: "code",
      scope: "openid profile email User.Read",
      redirect_uri: `${SITE}/api/auth/callback/microsoft-entra-id`,
      code_challenge_method: "S256",
    });

    const back = await Auth(new Request(`${SITE}/api/auth/callback/microsoft-entra-id?code=given`, { headers: { cookie: cookiesOf(start) } }), config(NAMED));
    expect(back.headers.get("location")).toBe(SITE);
    expect(cookiesOf(back)).toContain("authjs.session-token=");
    expect(asked.slice(0, 2)).toEqual([`${ID}.ciamlogin.com/${ID}/v2.0/.well-known/openid-configuration`, `${ID}.ciamlogin.com/${ID}/oauth2/v2.0/token`]);
  });
});
