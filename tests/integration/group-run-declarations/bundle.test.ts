import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auditLogs } from "@/db/schema/audit-logs";
import { events, eventTranslations } from "@/db/schema/events";
import { groupRunDeclarations } from "@/db/schema/group-run-declarations";
import type { LegalDocumentKey } from "@/db/schema/legal-documents";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import { renderGroupRunDeclarationPdf } from "@/modules/group-run-declarations/pdf";
import { findSignedGroupRunDeclaration, listSignedGroupRunDeclarations } from "@/modules/group-run-declarations/repository";
import { signGroupRunDeclaration } from "@/modules/group-run-declarations/service";
import { computeContentHash, type LegalDocumentTranslationInput } from "@/modules/legal-documents/domain/content-hash";
import { findCurrentApprovedDocument, insertLegalDocumentVersion } from "@/modules/legal-documents/repository";
import { LEGAL_TEMPLATES } from "@/modules/legal-documents/templates/catalogue";
import type { DeclarationPdfInput } from "@/modules/registrations/declaration-pdf";
import { type StaffRole, STAFF_ROLES } from "@/modules/staff-identity/domain/roles";
import { DomainError } from "@/shared/errors/domain-error";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";
import { statementsOf } from "../../helpers/statements";

/**
 * §1154, BR-REQ-060-01, BR-REQ-053-01 — every declaration of a group run in one PDF, through the route «Declarații semnate» links:
 *
 * - the run's, whichever of its dates the address names (§523), oldest first, each exactly as its own PDF draws it and in the language
 *   it was signed in; another run's is not in it;
 * - for whoever reads the registrations; anybody else is refused, and a run nobody signed for has no file;
 * - every file leaves a row in the trail: who, when, the run and how many — never a name; a refusal leaves none.
 */
const watched = vi.hoisted(() => ({ pdfInputs: [] as unknown[] }));
const state = vi.hoisted(() => ({ db: undefined as unknown, actor: undefined as unknown }));
vi.mock("@/modules/registrations/declaration-pdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/registrations/declaration-pdf")>();
  return {
    ...actual,
    renderDeclarationPdf: async (input: Parameters<typeof actual.renderDeclarationPdf>[0]) => {
      watched.pdfInputs.push(input);
      return actual.renderDeclarationPdf(input);
    },
  };
});
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("@/modules/staff-identity/session", () => ({
  requireStaff: async () => {
    if (!state.actor) throw new DomainError("UNAUTHENTICATED", "nobody signed in");
    return state.actor;
  },
}));

const { GET } = await import("@/app/api/admin/events/[id]/group-run-declarations/route");

const NOW = new Date("2026-10-01T08:00:00.000Z");

let db: TestDatabase;
let close: () => Promise<void>;
let serial = 0;
const staff: Partial<Record<StaffRole, StaffUser>> = {};

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  state.db = db;
});
afterAll(async () => close());
beforeEach(async () => {
  await resetTables(db);
  for (const role of STAFF_ROLES) {
    [staff[role]] = await db.insert(staffUsers).values({ email: `${role.toLowerCase()}@dev.test`, displayName: role, role }).returning();
  }
  state.actor = staff.MODERATOR;
  await approve("GROUP_RUN_DECLARATION_TRAIL");
  await approve("PRIVACY_NOTICE");
  watched.pdfInputs.length = 0;
});

async function approve(key: LegalDocumentKey) {
  const translations: LegalDocumentTranslationInput[] = (["ro", "en"] as const).map((locale) => ({ locale, ...LEGAL_TEMPLATES[key][locale] }));
  await insertLegalDocumentVersion(db, {
    key,
    version: 1,
    effectiveAt: new Date("2026-01-01T00:00:00Z"),
    isApproved: true,
    contentSha256: computeContentHash(translations),
    translations,
    now: NOW,
  });
}

/** One date of a run; the same title is the same run (§113). */
async function date(startsAt: string, title = { ro: "Tura pe munte", en: "The mountain loop" }): Promise<string> {
  const [event] = await db
    .insert(events)
    .values({
      type: "GROUP_RUN",
      surface: "TRAIL",
      offersGroupRunDeclaration: true,
      editorialStatus: "PUBLISHED",
      publishedAt: NOW,
      startsAt: new Date(startsAt),
      registrationMode: "NONE",
      locationName: "Stația de telecabină",
    })
    .returning({ id: events.id });
  await db.insert(eventTranslations).values([
    { eventId: event.id, locale: "ro", title: title.ro, slug: `tura-${event.id.slice(0, 8)}` },
    { eventId: event.id, locale: "en", title: title.en, slug: `loop-${event.id.slice(0, 8)}` },
  ]);
  return event.id;
}

/** One signature, each from an address of its own: the signing press throttles one that comes back. */
async function sign(eventId: string, typedName: string, minutes: number, locale: "ro" | "en" = "ro"): Promise<string> {
  serial += 1;
  const now = new Date(NOW.getTime() + minutes * 60_000);
  const document = await findCurrentApprovedDocument(db, "GROUP_RUN_DECLARATION_TRAIL", locale, now);
  const outcome = await signGroupRunDeclaration(
    db,
    {
      eventId,
      documentId: document!.id,
      contentSha256: document!.contentSha256,
      accepted: true,
      typedName,
      birthDate: "1990-05-17",
      email: `signer-${serial}@example.ro`,
      locale,
    },
    now,
  );
  if (outcome.outcome !== "signed") throw new Error("not signed");
  return outcome.id;
}

const get = (eventId: string, query = "?locale=ro") => GET(new Request(`https://example.test/api/admin/events/${eventId}/group-run-declarations${query}`), { params: Promise.resolve({ id: eventId }) });
const drawn = () => watched.pdfInputs.at(-1) as DeclarationPdfInput;
const trail = () => db.select().from(auditLogs).where(eq(auditLogs.action, "event.declarations_downloaded"));

describe("§1154 a group run's declarations in one PDF", () => {
  it("holds the run's, whichever of its dates the address names, oldest first, each as its own PDF draws it; another run's is not in it", async () => {
    const first = await date("2026-10-07T16:00:00.000Z");
    const second = await date("2026-10-14T16:00:00.000Z");
    const other = await date("2026-10-08T16:00:00.000Z", { ro: "Alergarea de joi", en: "The Thursday run" });
    const dan = await sign(second, "Dan Ene", 20, "en");
    const ana = await sign(first, "Ana Popescu", 10);
    await sign(other, "Zoe Manea", 5);

    const alone: DeclarationPdfInput["entries"][number][] = [];
    for (const id of [ana, dan]) {
      await renderGroupRunDeclarationPdf(db, (await findSignedGroupRunDeclaration(db, id))!, "participant", NOW);
      alone.push(drawn().entries[0]);
    }
    for (const eventId of [first, second]) {
      const response = await get(eventId);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/pdf");
      expect(response.headers.get("content-disposition")).toContain(`attachment; filename="declaratii-${eventId.slice(0, 8)}.pdf"`);
      expect(Buffer.from(await response.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
      expect(drawn().entries).toEqual(alone);
      expect(drawn().entries.map((entry) => [entry.signature?.typedName, entry.eventTitle])).toEqual([
        ["Ana Popescu", "Tura pe munte"],
        ["Dan Ene", "The mountain loop"],
      ]);
    }
    // The labels follow the reader; the texts stay as they were signed.
    expect(drawn().locale).toBe("ro");
    await get(first, "?locale=en");
    expect(drawn().locale).toBe("en");
    expect(drawn().entries).toEqual(alone);
  });

  it("records every file with who, the run and how many, and no name", async () => {
    const run = await date("2026-10-07T16:00:00.000Z");
    await sign(run, "Ana Popescu", 1);
    await sign(run, "Dan Ene", 2);
    expect((await get(run)).status).toBe(200);
    expect((await trail()).map((row) => [row.actorStaffUserId, row.entityType, row.entityId, row.metadataJson])).toEqual([[staff.MODERATOR!.id, "event", run, { format: "pdf", rowCount: 2 }]]);
    expect(JSON.stringify(await trail())).not.toMatch(/Ana|Popescu|Dan|Ene|example\.ro/);
  });

  it("is refused to whoever may not read the registrations and to nobody signed in, with nothing drawn or recorded", async () => {
    const run = await date("2026-10-07T16:00:00.000Z");
    await sign(run, "Ana Popescu", 1);
    watched.pdfInputs.length = 0;
    for (const role of ["MEMBER", "CONTRIBUTOR", "COPYWRITER", "DEV"] as const) {
      state.actor = staff[role];
      const response = await get(run);
      expect(response.status, role).toBe(403);
      expect(await response.json(), role).toEqual({ error: "FORBIDDEN" });
    }
    state.actor = undefined;
    expect((await get(run)).status).toBe(401);
    expect(watched.pdfInputs).toEqual([]);
    expect(await trail()).toEqual([]);
    for (const role of ["MODERATOR", "ADMIN", "SUPERADMIN"] as const) {
      state.actor = staff[role];
      expect((await get(run)).status, role).toBe(200);
    }
  });

  it("has no file for a run nobody signed for, an event nobody has, or a language the site has not", async () => {
    const run = await date("2026-10-07T16:00:00.000Z");
    expect((await get(run)).status).toBe(404);
    expect((await get("00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await get("tura")).status).toBe(404);
    await sign(run, "Ana Popescu", 1);
    expect((await get(run, "?locale=de")).status).toBe(400);
    expect(await trail()).toEqual([]);
    // No language named: the site's own.
    expect((await get(run, "")).status).toBe(200);
    expect(drawn().locale).toBe("ro");
  });

  it("reads each date once, whatever the number of signatures", async () => {
    const run = await date("2026-10-07T16:00:00.000Z");
    for (let index = 0; index < 3; index += 1) await sign(run, `Alergător Unu${index}`, index);
    const few = (await statementsOf(db, () => get(run))).length;
    for (let index = 0; index < 12; index += 1) await sign(run, `Alergător Doi${index}`, 10 + index);
    expect(await listSignedGroupRunDeclarations(db, run)).toHaveLength(15);
    expect((await statementsOf(db, () => get(run))).length).toBe(few);
    expect(drawn().entries).toHaveLength(15);
    // Nothing of the rows changed for being downloaded.
    expect(await db.select({ id: groupRunDeclarations.id }).from(groupRunDeclarations)).toHaveLength(15);
  });
});
