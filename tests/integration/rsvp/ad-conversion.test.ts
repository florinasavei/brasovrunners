import { createTranslator } from "next-intl";
import type { ReactElement } from "react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { computeContentHash } from "@/modules/legal-documents/domain/content-hash";
import { insertLegalDocumentVersion } from "@/modules/legal-documents/repository";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";
import { fakeNextCache } from "../../helpers/next-cache";

/** BR-REQ-053-01, §1159: «Vin și eu!» hands the Google Ads conversion to the page only under a notice in force that says so. */
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("next/cache", async () => (await import("../../helpers/next-cache")).fakeNextCache.module);
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("@/modules/diagnostics/budget-level", () => ({ peekNeonBudgetLevel: () => "unknown", lastKnownBudget: () => null }));
vi.mock("@/shared/config/env", async (original) => {
  const actual = await original<typeof import("@/shared/config/env")>();
  return { ...actual, env: { ...actual.env, GOOGLE_ADS_TAG_ID: "AW-123456789", GOOGLE_ADS_CONVERSION_LABEL: "label_1" } };
});
vi.mock("next-intl/server", () => ({
  getLocale: async () => "ro",
  getTranslations: async (namespace: string) => createTranslator({ locale: "ro", messages: ro as never, namespace: namespace as never }),
}));

const { default: RsvpBox } = await import("@/modules/rsvp/ui/RsvpBox");
const { default: AdConversion } = await import("@/modules/ad-measurement/ui/AdConversion");
const { default: RsvpRemembered } = await import("@/modules/rsvp/ui/RsvpRemembered");

let db: TestDatabase;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  state.db = db;
});
afterAll(async () => close());
beforeEach(async () => {
  await resetTables(db);
  fakeNextCache.reset();
});

async function approve(silent: boolean) {
  const said = <T,>(body: T): T => (silent ? (JSON.parse(JSON.stringify(body).replaceAll("{{adRsvp}}", "x")) as T) : body);
  const translations = [
    { locale: "ro" as const, title: "C", body: said(privacyNoticeRo) },
    { locale: "en" as const, title: "P", body: said(privacyNoticeEn) },
  ];
  const now = new Date();
  await insertLegalDocumentVersion(db, { key: "PRIVACY_NOTICE", version: 1, effectiveAt: new Date(now.getTime() - 1000), isApproved: true, contentSha256: computeContentHash(translations), translations, now });
}

/** Every element of a type in the tree the Server Component returned. */
function find(node: unknown, type: unknown): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) return node.flatMap((each) => find(each, type));
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as ReactElement<Record<string, unknown>>;
  return [...(element.type === type ? [element] : []), ...find(element.props.children, type)];
}

const box = (outcome: "sent" | null) => RsvpBox({ locale: "ro", slug: "happy-monday", eventId: "e", renderedAt: new Date(), outcome, rsvps: null });

describe("§1159 «Vin și eu!» and the Google Ads conversion", () => {
  it("sends it on the screen after the form, and gives it to the one-tap island", async () => {
    await approve(false);
    expect(find(await box("sent"), AdConversion).map((each) => each.props)).toEqual([{ tagId: "AW-123456789", label: "label_1", screen: "rsvp:happy-monday" }]);
    const waiting = await box(null);
    expect(find(waiting, AdConversion)).toEqual([]);
    expect(find(waiting, RsvpRemembered)[0].props.ad).toEqual({ tagId: "AW-123456789", label: "label_1" });
  });

  it("sends nothing under a notice that does not name it", async () => {
    await approve(true);
    expect(find(await box("sent"), AdConversion)).toEqual([]);
    expect(find(await box(null), RsvpRemembered)[0].props.ad).toBeNull();
  });
});
