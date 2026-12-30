import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { memberTiers } from "@/db/schema/member-tiers";
import { computeContentHash } from "@/modules/legal-documents/domain/content-hash";
import { insertLegalDocumentVersion } from "@/modules/legal-documents/repository";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import { insertStaffUser } from "@/modules/staff-identity/repository";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-060-01, BR-REQ-053-01 — the page and presses of «Vreau să fiu membru», and the session behind them (§1165): the real gate,
 * the real session functions; only Auth.js's answer is the test's.
 */
const messages = { ro, en };
const state = vi.hoisted(() => ({ db: undefined as unknown, session: null as unknown, signedInWith: [] as string[] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers() }));
vi.mock("@/auth", () => ({ auth: async () => state.session, signIn: async (provider: string) => void state.signedInWith.push(provider), signOut: async () => {} }));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("@/app/[locale]/admin/actions", () => ({ signOutAction: async () => {} }));
vi.mock("@/shared/config/env", async (original) => {
  const real = await original<typeof import("@/shared/config/env")>();
  const entra: Record<string, string> = { STAFF_AUTH_MODE: "provider", AUTH_MICROSOFT_ENTRA_ID_ID: "id", AUTH_MICROSOFT_ENTRA_ID_SECRET: "test", AUTH_MICROSOFT_ENTRA_ID_ISSUER: "https://issuer.test" };
  return { ...real, env: new Proxy(real.env, { get: (target, key, receiver) => entra[key as string] ?? Reflect.get(target, key, receiver) }) };
});
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getLocale: async () => "ro",
  getMessages: async () => ro,
  getFormatter: async () => createFormatter({ locale: "ro", timeZone: "Europe/Bucharest" }),
  getTranslations: async (arg?: string | { locale?: "ro" | "en"; namespace: string }) =>
    createTranslator({ locale: "ro", messages: messages.ro as never, namespace: (typeof arg === "string" ? arg : arg?.namespace) as never }),
}));

const { default: JoinPage } = await import("@/app/[locale]/members-area/join/page");
const { sendRequestAction, startRequestAction, withdrawRequestAction } = await import("@/app/[locale]/members-area/join/actions");
const { getCurrentAccount, getCurrentApplicant, getCurrentStaffUser } = await import("@/modules/staff-identity/session");
const { listRequests } = await import("@/modules/membership/repository");

describe("BR-REQ-060-01 «Vreau să fiu membru» (§1165)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  const applicant = { door: "entra", applicant: { email: "ana@example.test", name: "Ana Pop" } };

  const notice = async (described: boolean) => {
    const of = (body: typeof privacyNoticeRo) => (described ? body : (JSON.parse(JSON.stringify(body).replaceAll("{{membershipRequests}}", "")) as typeof body));
    const translations = [
      { locale: "ro" as const, title: "Nota", body: of(privacyNoticeRo) },
      { locale: "en" as const, title: "Notice", body: of(privacyNoticeEn) },
    ];
    await insertLegalDocumentVersion(db, { key: "PRIVACY_NOTICE", version: 1, effectiveAt: new Date(Date.now() - 86_400_000), isApproved: true, contentSha256: computeContentHash(translations), translations, now: new Date() });
  };
  const html = async (query: { request?: string } = {}) => {
    const node: ReactNode = await JoinPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve(query) });
    const stream = await renderToReadableStream(createElement(NextIntlClientProvider, { locale: "ro", messages: ro } as unknown as ComponentProps<typeof NextIntlClientProvider>, node));
    await stream.allReady;
    return new Response(stream).text();
  };
  const form = (values: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries({ uiLocale: "ro", ...values })) data.set(name, value);
    return data;
  };
  const NOT_FOUND = { digest: expect.stringContaining("404") };
  const to = (address: string) => ({ digest: expect.stringContaining(address) });

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    state.db = db;
  });
  afterAll(async () => close());
  beforeEach(async () => {
    await resetTables(db);
    state.session = null;
    state.signedInWith = [];
  });

  it("is a 404, and takes no request, while the notice in force does not describe it", async () => {
    await notice(false);
    await expect(html()).rejects.toMatchObject(NOT_FOUND);
    await expect(startRequestAction(form({}))).rejects.toMatchObject(to("request=closed"));
    expect(state.signedInWith).toEqual([]);
    state.session = applicant;
    await expect(sendRequestAction(form({ displayName: "Ana" }))).rejects.toMatchObject(to("request=closed"));
    expect(await listRequests(db)).toEqual([]);
  });

  it("asks a visitor to sign in first, at the members' door", async () => {
    await notice(true);
    const page = await html();
    expect(page).toContain('data-testid="membership-start"');
    expect(page).not.toContain('data-testid="membership-form"');
    await startRequestAction(form({}));
    expect(state.signedInWith).toEqual(["microsoft-entra-id"]);
    // A press with no session writes nothing, whatever address the form names.
    await expect(sendRequestAction(form({ displayName: "Ana", email: "ana@example.test" }))).rejects.toMatchObject(to("/zona-membri/cerere"));
    expect(await listRequests(db)).toEqual([]);
  });

  it("takes the request of the address signed in, shows it waiting, and lets it go", async () => {
    await notice(true);
    await db.insert(memberTiers).values([
      { nameRo: "Aur", nameEn: "Gold", descriptionRo: "nota adminilor", descriptionEn: "note", position: 1 },
      { nameRo: "Vechi", nameEn: "Old", position: 2, hidden: true },
    ]);
    state.session = applicant;
    const empty = await html();
    expect(empty).toContain('value="Ana Pop"');
    expect(empty).toContain("Aur");
    // Neither a level no longer given nor the administrators' note about one (§817).
    expect(empty).not.toContain("Vechi");
    expect(empty).not.toContain("nota adminilor");

    await expect(sendRequestAction(form({ displayName: "Ana Pop", about: "Salut", email: "dan@example.test" }))).rejects.toMatchObject(to("request=sent"));
    expect(await listRequests(db)).toMatchObject([{ email: "ana@example.test" }]);
    expect(await html({ request: "sent" })).toContain('data-testid="membership-waiting"');
    await expect(withdrawRequestAction(form({}))).rejects.toMatchObject(to("request=withdrawn"));
    expect(await listRequests(db)).toEqual([]);
  });

  it("an applicant's session opens nothing until the row is there, then the zone and never the backoffice", async () => {
    await notice(true);
    state.session = applicant;
    expect(await getCurrentAccount()).toBeNull();
    expect(await getCurrentStaffUser()).toBeNull();
    expect(await getCurrentApplicant()).toEqual({ email: "ana@example.test", name: "Ana Pop" });

    const member = await insertStaffUser(db, { email: "ana@example.test", displayName: "Ana", role: "MEMBER" });
    expect((await getCurrentAccount())?.id).toBe(member.id);
    expect(await getCurrentApplicant()).toBeNull();
    expect(await getCurrentStaffUser()).toBeNull();
    await expect(html()).rejects.toMatchObject(to("/zona-membri"));
  });

  it("an address that is a colleague's gets no account from the members' door", async () => {
    await notice(true);
    await insertStaffUser(db, { email: "ana@example.test", displayName: "Ana", role: "ADMIN" });
    state.session = applicant;
    expect(await getCurrentAccount()).toBeNull();
    expect(await getCurrentStaffUser()).toBeNull();
    await expect(sendRequestAction(form({ displayName: "Ana" }))).rejects.toMatchObject(to("request=closed"));
  });
});
