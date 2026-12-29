import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eventTranslations, events } from "@/db/schema/events";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import { listReplacementChoices } from "@/modules/content/events/repository";
import { saveEventFields } from "@/modules/content/events/service";
import { findPublishedEventBySlug } from "@/modules/events/repository";
import { isDomainError } from "@/shared/errors/domain-error";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * «Înlocuit de» (§1094) — the owner, 2026-12-09, on a cancelled Wednesday of «Running Up That Hilly»: «ca așa știm că această
 * serie este de fapt înlocuită de alta». The editor names the event held in the date's place; the site says «Înlocuită de City
 * Lights», with its link, instead of only «Anulat». Kept only while the date is cancelled, and named on the site only while the
 * event it names is published in that language for everybody.
 */
describe("§1094 a cancelled date names the event held in its place", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  let admin: StaffUser;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
  });
  afterAll(async () => close());
  beforeEach(async () => {
    await resetTables(db);
    [admin] = await db.insert(staffUsers).values({ email: "admin@dev.test", displayName: "Admin", role: "ADMIN" }).returning();
  });

  const DAY = 24 * 60 * 60_000;
  /** Wednesday 16 December 2026, 18:30 in Brașov. */
  const WEDNESDAY = new Date("2026-12-16T16:30:00Z");

  async function seed(slug: string, values: Partial<typeof events.$inferInsert> = {}) {
    const [event] = await db
      .insert(events)
      .values({
        type: "GROUP_RUN",
        startsAt: WEDNESDAY,
        locationName: "Parcul Tractorul",
        editorialStatus: "PUBLISHED",
        publishedAt: new Date("2026-12-01T00:00:00Z"),
        ...values,
      })
      .returning();
    await db.insert(eventTranslations).values([
      { eventId: event.id, locale: "ro", slug, title: `${slug} (ro)` },
      { eventId: event.id, locale: "en", slug: `${slug}-en`, title: `${slug} (en)` },
    ]);
    return event;
  }

  /** The editor's row for the cancelled Wednesday, as the form posts it. */
  const FIELDS = {
    type: "GROUP_RUN",
    eventStatus: "CANCELLED",
    timezone: "Europe/Bucharest",
    startsAtWallTime: "2026-12-16T18:30",
    endsAtWallTime: "",
    raceStartsAtWallTime: "",
    locationName: "Parcul Tractorul",
    locationAddress: "",
    surface: null,
    difficulty: null,
    costType: null,
    mapUrl: "",
    routeUrl: "",
    distanceMeters: "",
    elevationGainMeters: "",
    featured: false,
    registrationMode: "NONE",
    participantListVisibility: "HIDDEN" as const,
    capacity: "",
    registrationOpensAtWallTime: "",
    registrationClosesAtWallTime: "",
    declarationDocumentId: "",
    externalProvider: "",
    externalRegistrationUrl: "",
  };

  async function save(eventId: string, fields: Record<string, unknown>) {
    const [current] = await db.select().from(events).where(eq(events.id, eventId));
    return saveEventFields(db, { actor: admin, eventId, expectedVersion: current.version, fields: { ...FIELDS, ...fields } as never });
  }

  async function stored(eventId: string) {
    const [row] = await db.select().from(events).where(eq(events.id, eventId));
    return row.replacedByEventId;
  }

  async function codeOf(operation: Promise<unknown>): Promise<string> {
    try {
      await operation;
      return "no error";
    } catch (error) {
      if (isDomainError(error)) return error.code;
      throw error;
    }
  }

  it("stores the choice and names it on the site in each language, with its own address", async () => {
    const hill = await seed("hill", { eventStatus: "CANCELLED" });
    const lights = await seed("lights", { startsAt: new Date(WEDNESDAY.getTime() + 60 * 60_000) });

    await save(hill.id, { replacedByEventId: lights.id });
    expect(await stored(hill.id)).toBe(lights.id);

    const ro = await findPublishedEventBySlug(db, "ro", "hill");
    expect([ro?.replacedByTitle, ro?.replacedBySlug]).toEqual(["lights (ro)", "lights"]);
    const en = await findPublishedEventBySlug(db, "en", "hill-en");
    expect([en?.replacedByTitle, en?.replacedBySlug]).toEqual(["lights (en)", "lights-en"]);

    // A save that does not post the select keeps the choice while the date stays cancelled.
    await save(hill.id, {});
    expect(await stored(hill.id)).toBe(lights.id);
    // «Niciunul» clears it.
    await save(hill.id, { replacedByEventId: "" });
    expect(await stored(hill.id)).toBeNull();
  });

  it("names nothing on the site while the event it names is a draft or for the members alone", async () => {
    const hill = await seed("hill", { eventStatus: "CANCELLED" });
    const lights = await seed("lights");
    await save(hill.id, { replacedByEventId: lights.id });

    await db.update(events).set({ editorialStatus: "DRAFT" }).where(eq(events.id, lights.id));
    expect((await findPublishedEventBySlug(db, "ro", "hill"))?.replacedByTitle).toBeNull();

    await db.update(events).set({ editorialStatus: "PUBLISHED", membersOnly: true }).where(eq(events.id, lights.id));
    expect((await findPublishedEventBySlug(db, "ro", "hill"))?.replacedBySlug).toBeNull();
  });

  it("forgets the stand-in when the date runs after all", async () => {
    const hill = await seed("hill", { eventStatus: "CANCELLED" });
    const lights = await seed("lights");
    await save(hill.id, { replacedByEventId: lights.id });

    // The select is hidden under «Programat» but still posts what it held: the service clears it.
    await save(hill.id, { eventStatus: "SCHEDULED", replacedByEventId: lights.id });
    expect(await stored(hill.id)).toBeNull();
    expect((await findPublishedEventBySlug(db, "ro", "hill"))?.replacedByTitle).toBeNull();
  });

  it("refuses the date itself and an event that does not exist, by the select's name", async () => {
    const hill = await seed("hill", { eventStatus: "CANCELLED" });
    expect(await codeOf(save(hill.id, { replacedByEventId: hill.id }))).toBe("VALIDATION_ERROR");
    expect(await codeOf(save(hill.id, { replacedByEventId: "00000000-0000-4000-8000-000000000000" }))).toBe("VALIDATION_ERROR");
    expect(await stored(hill.id)).toBeNull();
  });

  it("offers the events within a week, never the date's own series, a cancelled one or the members' — and keeps the one chosen", async () => {
    const hill = await seed("hill", { eventStatus: "CANCELLED", repeatRule: { cadence: "WEEKLY", until: "2026-12-30" } as never });
    await seed("hill-next", { repeatOf: hill.id, startsAt: new Date(WEDNESDAY.getTime() + 7 * DAY) });
    const lights = await seed("lights", { startsAt: new Date(WEDNESDAY.getTime() + 60 * 60_000) });
    const draft = await seed("draft", { startsAt: new Date(WEDNESDAY.getTime() - DAY), editorialStatus: "DRAFT", publishedAt: null });
    await seed("called-off", { startsAt: new Date(WEDNESDAY.getTime() + DAY), eventStatus: "CANCELLED" });
    await seed("members", { startsAt: new Date(WEDNESDAY.getTime() + DAY), membersOnly: true });
    const far = await seed("far", { startsAt: new Date(WEDNESDAY.getTime() + 10 * DAY) });

    const choices = await listReplacementChoices(db, { ...hill, replacedByEventId: null }, "en");
    expect(choices.map((choice) => choice.id)).toEqual([draft.id, lights.id]);
    expect(choices[1].title).toBe("lights (en)");

    // The event already chosen stays a choice, wherever it is now.
    const kept = await listReplacementChoices(db, { ...hill, replacedByEventId: far.id }, "ro");
    expect(kept.map((choice) => choice.id)).toEqual([draft.id, lights.id, far.id]);
  });
});
