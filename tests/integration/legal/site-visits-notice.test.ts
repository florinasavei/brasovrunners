import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { computeContentHash, type LegalDocumentTranslationInput } from "@/modules/legal-documents/domain/content-hash";
import { insertLegalDocumentVersion, noticeDescribesSiteVisits } from "@/modules/legal-documents/repository";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-053-01 §1126 — no visit is counted until the privacy notice in force describes the counting in every language. The two
 * readings of it over real PostgreSQL: the public pages' (`cachedSiteVisitsDescribed`; outside a Next server the public cache reads
 * straight through, §333) and the one `/admin/tasks` and «Vizitatori» ask.
 */
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));

const { cachedSiteVisitsDescribed } = await import("@/modules/public-cache/reads");

const NOW = new Date("2026-12-22T15:00:00.000Z");

describe("§1126 the notice in force switches the counting of visits on", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    state.db = db;
  });
  afterAll(async () => close());
  beforeEach(async () => {
    await resetTables(db);
  });

  async function notice(names: { ro: boolean; en: boolean }, { version = 1, isApproved = true } = {}) {
    const paragraph = (named: boolean) => (named ? "{{siteVisits}}" : "—");
    const translations: LegalDocumentTranslationInput[] = [
      { locale: "ro", title: "Confidențialitate", body: { sections: [{ paragraphs: [`Numărarea vizitelor: ${paragraph(names.ro)}.`] }] } },
      { locale: "en", title: "Privacy", body: { sections: [{ paragraphs: [`Counting visits: ${paragraph(names.en)}.`] }] } },
    ];
    await insertLegalDocumentVersion(db, {
      key: "PRIVACY_NOTICE",
      version,
      effectiveAt: new Date(Date.UTC(2026, 10, version)),
      isApproved,
      contentSha256: computeContentHash(translations),
      translations,
      now: NOW,
    });
  }

  const both = async () => [await noticeDescribesSiteVisits(db, NOW), await cachedSiteVisitsDescribed(NOW)];

  it("is off with no notice at all, and with one that says it in one language only", async () => {
    expect(await both()).toEqual([false, false]);
    await notice({ ro: true, en: false });
    expect(await both()).toEqual([false, false]);
    await notice({ ro: false, en: true }, { version: 2 });
    expect(await both()).toEqual([false, false]);
  });

  it("is on with one that says it in both, and off again under a newer one that does not", async () => {
    await notice({ ro: true, en: true });
    expect(await both()).toEqual([true, true]);
    await notice({ ro: false, en: false }, { version: 2 });
    expect(await both()).toEqual([false, false]);
  });

  it("is off while the text that says it is only a draft", async () => {
    await notice({ ro: true, en: true }, { isApproved: false });
    expect(await both()).toEqual([false, false]);
  });
});
