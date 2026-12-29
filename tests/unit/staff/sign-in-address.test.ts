import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * §1133 — the team signs in at the club's address and at the server's own. What Auth.js takes for the site's address is the request's,
 * and a server on Azure would hand it `https://0.0.0.0:8080`. A whole sign-in and sign-out, through a made-up issuer that refuses a way
 * back it was not told, was walked at both addresses with these lines and without them on 2026-12-24.
 */
const handled = vi.hoisted(() => ({ requests: [] as { by: string; request: NextRequest }[] }));

vi.mock("@/shared/config/env", () => ({ env: { APP_BASE_URL: "https://qa.club.example" } }));
vi.mock("@/auth", () => {
  const take = (by: string) => async (request: NextRequest) => {
    handled.requests.push({ by, request });
    return new Response(null, { status: 204 });
  };
  return { handlers: { GET: take("GET"), POST: take("POST") } };
});

const { GET, POST } = await import("@/app/api/auth/[...nextauth]/route");

const OWN = "app-club-qa.azurewebsites.net";
const BACK = "/api/auth/callback/zitadel?code=a%2Bb&state=c";
const asked = (headers: Record<string, string>, init: { method?: string; body?: string } = {}) => new NextRequest(`https://0.0.0.0:8080${BACK}`, { ...init, headers });
/** The address Auth.js was handed for a visitor whose request carries these headers. */
async function handedOver(headers: Record<string, string>): Promise<string> {
  await GET(asked(headers));
  return handled.requests.at(-1)!.request.url;
}

beforeEach(() => {
  handled.requests = [];
  vi.stubEnv("WEBSITE_HOSTNAME", OWN);
});
afterEach(() => vi.unstubAllEnvs());

describe("§1133 the address of a sign-in on Azure", () => {
  it("is the one the visitor asked at, the club's or the server's own, with everything Zitadel sent back", async () => {
    expect(await handedOver({ host: "qa.club.example" })).toBe(`https://qa.club.example${BACK}`);
    expect(await handedOver({ host: OWN })).toBe(`https://${OWN}${BACK}`);
    expect(await handedOver({ host: OWN.toUpperCase() })).toBe(`https://${OWN}${BACK}`);
    // Next writes the host down here itself where nobody did, and Auth.js reads this one first for the button.
    expect(await handedOver({ host: "169.254.130.3:8080", "x-forwarded-host": OWN })).toBe(`https://${OWN}${BACK}`);
  });

  it("is the club's for any other name: a header is anybody's to write", async () => {
    for (const name of ["evil.example", `${OWN}.evil.example`, `evil.example/${OWN}`, `${OWN}@evil.example`, ""]) {
      expect(await handedOver({ host: OWN, "x-forwarded-host": name }), name).toBe(`https://qa.club.example${BACK}`);
    }
    expect(await handedOver({})).toBe(`https://qa.club.example${BACK}`);
  });

  it("changes nothing else in the request: its method, its cookies and what the form sent", async () => {
    await POST(asked({ host: OWN, cookie: "__Host-authjs.csrf-token=x", "content-type": "application/x-www-form-urlencoded" }, { method: "POST", body: "csrfToken=x&callbackUrl=%2Fro%2Fadmin" }));
    const [{ by, request }] = handled.requests;
    expect([by, request.method, request.url]).toEqual(["POST", "POST", `https://${OWN}${BACK}`]);
    expect(request.cookies.get("__Host-authjs.csrf-token")?.value).toBe("x");
    expect(await request.text()).toBe("csrfToken=x&callbackUrl=%2Fro%2Fadmin");
  });

  it("is left as it came anywhere but on Azure: Vercel's and a local server's already say the right one", async () => {
    vi.stubEnv("WEBSITE_HOSTNAME", "");
    const request = asked({ host: OWN });
    await GET(request);
    expect(handled.requests[0].request).toBe(request);
  });
});
