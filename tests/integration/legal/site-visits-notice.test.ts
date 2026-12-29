import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { computeContentHash, type LegalDocumentTranslationInput } from "@/modules/legal-documents/domain/content-hash";
import { insertLegalDocumentVersion, noticeDescribesSiteStatistics, noticeDescribesSiteVisits, noticeDescribesVisitPlaces } from "@/modules/legal-documents/repository";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-053-01 §1126 — no visit is counted until the privacy notice in force describes the counting in every language. The two
 * readings of it over real PostgreSQL: the public pages' (`cachedSiteVisitsDescribed`; outside a Next server the public cache reads
 * straight through, §333) and the one `/admin/tasks` and «Vizitatori» ask. And §1134 — «Statistici», which shows anybody some of the
 * totals, waits for a notice that says so, in every language, beside the counting itself; §1138 — so does the looking up of a visit's
 * town, for which a reader's address leaves the site.
 */
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));

const { cachedSiteStatisticsDescribed, cachedSiteVisitsDescribed, cachedVisitPlacesDescribed } = await import("@/modules/public-cache/reads");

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

  const NEITHER = { ro: false, en: false };
  async function notice(names: { ro: boolean; en: boolean }, { version = 1, isApproved = true, shown = NEITHER, places = NEITHER } = {}) {
    const paragraph = (named: boolean, toAnyone: boolean, towns: boolean) => [named && "{{siteVisits}}", toAnyone && "{{siteStatistics}}", towns && "{{visitPlaces}}"].filter(Boolean).join(", ") || "—";
    const translations: LegalDocumentTranslationInput[] = [
      { locale: "ro", title: "Confidențialitate", body: { sections: [{ paragraphs: [`Numărarea vizitelor: ${paragraph(names.ro, shown.ro, places.ro)}.`] }] } },
      { locale: "en", title: "Privacy", body: { sections: [{ paragraphs: [`Counting visits: ${paragraph(names.en, shown.en, places.en)}.`] }] } },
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

  const shownToAnyone = async () => [await noticeDescribesSiteStatistics(db, NOW), await cachedSiteStatisticsDescribed(NOW)];

  it("§1134 keeps the totals from the public while the notice in force speaks of the counting alone, or says it in one language", async () => {
    expect(await shownToAnyone()).toEqual([false, false]);
    await notice({ ro: true, en: true });
    expect(await both()).toEqual([true, true]);
    expect(await shownToAnyone()).toEqual([false, false]);
    await notice({ ro: true, en: true }, { version: 2, shown: { ro: true, en: false } });
    expect(await shownToAnyone()).toEqual([false, false]);
    await notice({ ro: true, en: true }, { version: 3, shown: { ro: true, en: true }, isApproved: false });
    expect(await shownToAnyone()).toEqual([false, false]);
  });

  it("§1134 lets them be shown under one that says both in every language, and no longer under a newer one that does not", async () => {
    await notice({ ro: true, en: true }, { shown: { ro: true, en: true } });
    expect(await shownToAnyone()).toEqual([true, true]);
    await notice({ ro: true, en: true }, { version: 2 });
    expect(await shownToAnyone()).toEqual([false, false]);
    expect(await both()).toEqual([true, true]);
  });

  const lookedUp = async () => [await noticeDescribesVisitPlaces(db, NOW), await cachedVisitPlacesDescribed(NOW)];

  it("§1138 looks no town up under a notice that is silent about it, says it in one language, is only a draft, or does not say the visits are counted", async () => {
    expect(await lookedUp()).toEqual([false, false]);
    await notice({ ro: true, en: true }, { shown: { ro: true, en: true } });
    expect(await lookedUp()).toEqual([false, false]);
    await notice({ ro: true, en: true }, { version: 2, places: { ro: true, en: false } });
    expect(await lookedUp()).toEqual([false, false]);
    await notice({ ro: true, en: true }, { version: 3, places: { ro: true, en: true }, isApproved: false });
    expect(await lookedUp()).toEqual([false, false]);
    await notice(NEITHER, { version: 4, places: { ro: true, en: true } });
    expect(await lookedUp()).toEqual([false, false]);
  });

  it("§1138 looks them up under one that says it in every language, and no longer under a newer one that does not", async () => {
    await notice({ ro: true, en: true }, { places: { ro: true, en: true } });
    expect(await lookedUp()).toEqual([true, true]);
    expect(await shownToAnyone()).toEqual([false, false]);
    await notice({ ro: true, en: true }, { version: 2 });
    expect(await lookedUp()).toEqual([false, false]);
    expect(await both()).toEqual([true, true]);
  });
});
