import { Auth, type AuthConfig, setEnvDefaults, skipCSRFCheck } from "@auth/core";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { Children, type ComponentProps, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { computeContentHash } from "@/modules/legal-documents/domain/content-hash";
import { insertLegalDocumentVersion } from "@/modules/legal-documents/repository";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import { insertStaffUser } from "@/modules/staff-identity/repository";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";
import { cookiesOf, DIRECTORY_ADDRESS, directoryAnswers } from "../../helpers/entra";

/**
 * BR-REQ-060-01 — a sign-in that stops comes back to the club's own page (§1170). The site's real Auth.js configuration
 * (`src/auth.ts`), driven by Auth.js itself with Microsoft's answers written by hand; then the page the person reads.
 */
const messages = { ro, en };
const state = vi.hoisted(() => ({ db: undefined as unknown, config: undefined as unknown, cookies: {} as Record<string, string>, locale: "ro" as "ro" | "en", signedInWith: [] as unknown[] }));
/** What Auth.js infers from the environment, for both doors. */
const PROVIDERS = { AUTH_MICROSOFT_ENTRA_ID_ID: "app", AUTH_MICROSOFT_ENTRA_ID_SECRET: "test", AUTH_ZITADEL_ID: "team", AUTH_ZITADEL_SECRET: "test", AUTH_ZITADEL_ISSUER: "https://zitadel.test" };

vi.mock("next-auth", () => ({
  default: (config: unknown) => {
    state.config = config;
    return { handlers: {}, auth: async () => null, signIn: async (provider: string, options: { redirectTo: string }) => void state.signedInWith.push([provider, options.redirectTo]), signOut: async () => {} };
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (state.cookies[name] ? { value: state.cookies[name] } : undefined), set: () => {}, delete: () => {} }),
  headers: async () => new Headers(),
}));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("@/app/[locale]/admin/actions", () => ({ signInAsDevIdentityAction: async () => {} }));
vi.mock("@/shared/config/env", async (original) => {
  const real = await original<typeof import("@/shared/config/env")>();
  const entra: Record<string, string> = {
    STAFF_AUTH_MODE: "provider",
    AUTH_MICROSOFT_ENTRA_ID_ID: "app",
    AUTH_MICROSOFT_ENTRA_ID_SECRET: "test",
    AUTH_MICROSOFT_ENTRA_ID_ISSUER: "https://clubmembers.ciamlogin.com/11111111-2222-3333-4444-555555555555/v2.0",
  };
  return { ...real, env: new Proxy(real.env, { get: (target, key, receiver) => entra[key as string] ?? Reflect.get(target, key, receiver) }) };
});
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getTranslations: async (namespace: string) => createTranslator({ locale: state.locale, messages: messages[state.locale] as never, namespace: namespace as never }),
}));

await import("@/auth");
const { default: SignInPage } = await import("@/app/[locale]/sign-in/page");

const SITE = "https://club.test";

describe("BR-REQ-060-01 a sign-in that stops comes back to the club's page (§1170)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;

  const opened = async (locale: "ro" | "en", query: Record<string, string>): Promise<ReactElement> => {
    state.locale = locale;
    return SignInPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(query) });
  };
  const drawn = async (node: ReactNode) => {
    const stream = await renderToReadableStream(createElement(NextIntlClientProvider, { locale: state.locale, messages: messages[state.locale] } as unknown as ComponentProps<typeof NextIntlClientProvider>, node));
    await stream.allReady;
    return new Response(stream).text();
  };
  /** The page's forms, in order, so a test can press them. */
  const formsOf = (node: ReactNode): (() => Promise<void>)[] =>
    Children.toArray(node).flatMap((child) => {
      if (!isValidElement<{ children?: ReactNode; action?: () => Promise<void> }>(child)) return [];
      return [...(child.type === "form" && child.props.action ? [child.props.action] : []), ...formsOf(child.props.children)];
    });

  /** The site's configuration as Auth.js runs it: from the press at the members' door to where the browser is sent back. */
  const config = (): AuthConfig => {
    const real: AuthConfig = { ...(state.config as AuthConfig), secret: "a secret of this test", trustHost: true, basePath: "/api/auth", skipCSRFCheck, logger: { error: () => {}, warn: () => {}, debug: () => {} } };
    setEnvDefaults(PROVIDERS, real);
    return real;
  };
  const start = (landing: string) =>
    Auth(new Request(`${SITE}/api/auth/signin/microsoft-entra-id`, { method: "POST", body: new URLSearchParams({ callbackUrl: `${SITE}${landing}` }) }), config());
  const back = async (query: string, cookie: string) =>
    (await Auth(new Request(`${SITE}/api/auth/callback/microsoft-entra-id?${query}`, { headers: { cookie } }), config())).headers.get("location");

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    state.db = db;
  });
  afterAll(async () => close());
  beforeEach(async () => {
    await resetTables(db);
    Object.assign(state, { cookies: {}, locale: "ro", signedInWith: [] });
    const translations = [
      { locale: "ro" as const, title: "Nota", body: privacyNoticeRo },
      { locale: "en" as const, title: "Notice", body: privacyNoticeEn },
    ];
    await insertLegalDocumentVersion(db, { key: "PRIVACY_NOTICE", version: 1, effectiveAt: new Date(Date.now() - 86_400_000), isApproved: true, contentSha256: computeContentHash(translations), translations, now: new Date() });
    await insertStaffUser(db, { email: "ana@example.test", displayName: "Ana", role: "ADMIN" });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("Auth.js brings a colleague at the members' door, somebody who gave up and a code that came late to the one address", async () => {
    vi.stubGlobal("fetch", directoryAnswers("ana@example.test"));
    const pressed = await start("/en/members-area/join");
    expect(pressed.headers.get("location")).toContain(new URL(DIRECTORY_ADDRESS).host);
    const cookie = cookiesOf(pressed);
    // Where the sign-in was to land stays in a cookie: the page reads the language and the door from it.
    expect(decodeURIComponent(cookie)).toContain(`__Secure-authjs.callback-url=${SITE}/en/members-area/join`);

    expect(await back("code=given", cookie)).toBe(`${SITE}/sign-in?error=team`);
    expect(await back("error=access_denied", cookie)).toMatch(new RegExp(`^${SITE}/sign-in\\?error=\\w+$`));
    expect(await back("code=given", "")).toMatch(new RegExp(`^${SITE}/sign-in\\?error=\\w+$`));

    // Somebody no row names goes where they were going: they came to ask for membership.
    vi.stubGlobal("fetch", directoryAnswers("nou@example.test"));
    expect(await back("code=given", cookiesOf(await start("/en/members-area/join")))).toBe(`${SITE}/en/members-area/join`);
  });

  it("the page goes on to the language and the door the sign-in started from, once", async () => {
    state.cookies = { "__Secure-authjs.callback-url": `${SITE}/en/members-area/join` };
    await expect(opened("ro", { error: "team" })).rejects.toMatchObject({ digest: expect.stringContaining("/en/sign-in?to=members&error=team") });
    state.cookies = { "authjs.callback-url": `${SITE}/ro/admin` };
    await expect(opened("ro", { error: "AccessDenied" })).rejects.toMatchObject({ digest: expect.stringContaining("/ro/autentificare?to=admin&error=AccessDenied") });
    expect(await drawn(await opened("ro", { to: "admin", error: "AccessDenied" }))).toContain(ro.Admin.signIn.stopped);
    // No cookie, or one that says nothing: the page as it was asked for.
    state.cookies = { "authjs.callback-url": "https://elsewhere.test/x" };
    expect(await drawn(await opened("ro", { error: "AccessDenied" }))).toContain(ro.Admin.signIn.stopped);
  });

  it.each(["ro", "en"] as const)("tells a colleague so, and the one button is the team's, landing in the zone (%s)", async (locale) => {
    const words = messages[locale].Admin.signIn;
    const page = await opened(locale, { to: "members", error: "team" });
    const html = (await drawn(page)).replaceAll("&#x27;", "'");
    expect(html).toContain(words.teamHere);
    expect(html).toContain(words.teamAction);
    for (const absent of [words.membersCodeLead, words.stopped, words.noAccountYet]) expect(html).not.toContain(absent);

    const forms = formsOf(page);
    expect(forms).toHaveLength(1);
    await forms[0]();
    expect(state.signedInWith).toEqual([["zitadel", locale === "ro" ? "/ro/zona-membri" : "/en/members-area"]]);
  });

  it("says one sentence for every other stop, whatever the code, and never a code", async () => {
    for (const error of ["AccessDenied", "Configuration", "OAuthCallbackError", "<b>x</b>"]) {
      for (const to of ["members", "admin"]) {
        const html = await drawn(await opened("ro", { to, error }));
        expect(html, error).toContain(ro.Admin.signIn.stopped);
        expect(html, error).not.toContain(ro.Admin.signIn.teamHere);
        expect(html, error).not.toContain(error);
      }
    }
    // «team» is the members' door's word: at the team's own it is a stop like any other.
    expect(await drawn(await opened("ro", { to: "admin", error: "team" }))).toContain(ro.Admin.signIn.stopped);
  });

  it("the members' page offers the team's sign-in under its own, keeping the volunteers' way back", async () => {
    const page = await opened("ro", { to: "members", back: "volunteers", slug: "crosul-de-toamna" });
    const html = await drawn(page);
    expect(html).toContain(ro.Admin.signIn.membersCodeLead);
    expect(html).toContain('data-testid="sign-in-team"');
    expect(html).not.toContain('data-testid="sign-in-stopped"');
    for (const press of formsOf(page)) await press();
    expect(state.signedInWith).toEqual([
      ["microsoft-entra-id", "/ro/evenimente/crosul-de-toamna/voluntari"],
      ["zitadel", "/ro/evenimente/crosul-de-toamna/voluntari"],
    ]);
    // The team's own page has one button, and points members to theirs.
    expect(formsOf(await opened("ro", {}))).toHaveLength(1);
    expect(await drawn(await opened("ro", {}))).toContain(ro.Admin.signIn.membersElsewhere);
  });
});
