import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { declarationAcceptances } from "@/db/schema/declaration-acceptances";
import { events, eventTranslations } from "@/db/schema/events";
import { groupRunDeclarations } from "@/db/schema/group-run-declarations";
import { participants } from "@/db/schema/participants";
import { registrations } from "@/db/schema/registrations";
import { computeContentHash } from "@/modules/legal-documents/domain/content-hash";
import { insertLegalDocumentVersion } from "@/modules/legal-documents/repository";
import { listAllSignedDeclarations } from "@/modules/registrations/all-signed-declarations";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/** BR-REQ-053-01, BR-REQ-060-01 (§NNN) — «Declarații semnate»: the races' and the group runs' signatures in one list, with when. */
const at = (day: number, hour = 8) => new Date(Date.UTC(2026, 9, day, hour));
const HASH = "a".repeat(64);
const PAGE = { locale: "ro", limit: 50, offset: 0 } as const;
const ORGANIZER = { role: "MODERATOR" } as const;

let db: TestDatabase;
let close: () => Promise<void>;
let documentId: string;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
});
afterAll(async () => close());
beforeEach(async () => {
  await resetTables(db);
  const translations = (["ro", "en"] as const).map((locale) => ({ locale, title: "Declarație", body: { sections: [{ heading: "1", paragraphs: ["Text."] }] } }));
  documentId = await insertLegalDocumentVersion(db, { key: "GROUP_RUN_DECLARATION_TRAIL", version: 1, effectiveAt: at(1), isApproved: true, contentSha256: computeContentHash(translations), translations, now: at(1) });
});

async function event(type: "RACE" | "GROUP_RUN", title: string) {
  const [row] = await db.insert(events).values({ type, startsAt: at(20), registrationMode: "NONE", editorialStatus: "PUBLISHED", publishedAt: at(1) }).returning();
  await db.insert(eventTranslations).values({ eventId: row.id, locale: "ro", title, slug: row.id });
  return row.id;
}

async function registration(eventId: string, name: string, kind: "REAL" | "TEST" = "REAL") {
  const email = `${name.length}-${Math.random()}@example.test`;
  const [person] = await db.insert(participants).values({ deliveryEmail: email, normalizedEmail: email, canonicalEmail: email, canonicalizationVersion: 1, defaultName: name, preferredLocale: "ro" }).returning();
  const [row] = await db
    .insert(registrations)
    .values({ eventId, participantId: person.id, status: "CONFIRMED", kind, locale: "ro", registeredName: name, displayName: name, privacyNoticeVersion: 1, privacyAcknowledgedAt: at(1), resultsNameConsent: false, resultsConsentVersion: 1, confirmedAt: at(1) })
    .returning();
  return row.id;
}

const accept = (registrationId: string, typedName: string, acceptedAt: Date, minorTypedName: string | null = null) =>
  db.insert(declarationAcceptances).values({ registrationId, legalDocumentId: documentId, declarationVersion: 1, contentSha256: HASH, locale: "ro", typedName, minorTypedName, acceptedAt });

const signRun = (eventId: string, typedName: string, acceptedAt: Date) =>
  db.insert(groupRunDeclarations).values({ eventId, legalDocumentId: documentId, declarationVersion: 1, contentSha256: HASH, locale: "ro", typedName, email: `${typedName.length}@example.test`, acceptedAt });

async function seed() {
  const race = await event("RACE", "Crosul");
  const run = await event("GROUP_RUN", "Alergarea de joi");
  const ana = await registration(race, "Ana Pop");
  // Signed twice after a restart: the later signature is the registration's.
  await accept(ana, "Ana Pop", at(2));
  await accept(ana, "Ana Pop", at(5));
  await accept(await registration(race, "Maria Pop"), "Ion Pop", at(3), "Maria Pop");
  await accept(await registration(race, "Proba", "TEST"), "Proba", at(6));
  await signRun(run, "Ștefan Țăranu", at(4));
}

describe("every signed declaration in one list", () => {
  it("lists races and group runs together, newest first, with the event and the moment, never a test registration's", async () => {
    await seed();
    const { rows, total } = await listAllSignedDeclarations(db, ORGANIZER, PAGE);
    expect(total).toBe(3);
    expect(rows.map((row) => [row.kind, row.name, row.parentName, row.eventTitle, row.acceptedAt, row.version])).toEqual([
      ["registration", "Ana Pop", null, "Crosul", at(5), 1],
      ["groupRun", "Ștefan Țăranu", null, "Alergarea de joi", at(4), 1],
      ["registration", "Maria Pop", "Ion Pop", "Crosul", at(3), 1],
    ]);
  });

  it("pages, and searches by name without regard to case or diacritics, a parent's name too", async () => {
    await seed();
    const second = await listAllSignedDeclarations(db, ORGANIZER, { ...PAGE, limit: 1, offset: 1 });
    expect([second.total, second.rows.map((row) => row.name)]).toEqual([3, ["Ștefan Țăranu"]]);
    const found = async (name: string) => (await listAllSignedDeclarations(db, ORGANIZER, { ...PAGE, name })).rows.map((row) => row.name);
    expect(await found("STEFAN tar")).toEqual(["Ștefan Țăranu"]);
    expect(await found("ion pop")).toEqual(["Maria Pop"]);
    expect(await found("%")).toEqual([]);
  });

  it("is refused to a role that does not read the registrations", async () => {
    for (const role of ["MEMBER", "CONTRIBUTOR", "COPYWRITER", "DEV"] as const) {
      await expect(listAllSignedDeclarations(db, { role }, PAGE)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });
});
