import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eventTranslations, events } from "@/db/schema/events";
import { resolveLocaleSwitch } from "@/modules/events/locale-switch";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-040-01 criterion 5 — switching language lands on the corresponding localized page.
 *
 * This is the failure the criterion exists to prevent, and a language switcher in shared chrome
 * is the most likely place to reintroduce it: the slugs differ per locale, so swapping the
 * prefix produces a URL that does not resolve. The switcher therefore resolves through the
 * database, and these are the cases it has to get right.
 */
describe("BR-REQ-040-01 where a language switch lands", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
  });
  afterAll(async () => close());
  beforeEach(async () => resetTables(db));

  /**
   * Publication is one state per event now, so the case the switcher has to survive is a
   * language with no translation at all rather than one still in draft (`DECISIONS.md` §28).
   */
  async function seedEvent(options: { withEnglish: boolean }) {
    const [event] = await db
      .insert(events)
      .values({
        type: "GROUP_RUN", surface: "TRAIL",
        startsAt: new Date("2026-09-20T05:00:00Z"),
        editorialStatus: "PUBLISHED",
        publishedAt: new Date("2026-09-01T00:00:00Z"),
      })
      .returning();

    await db.insert(eventTranslations).values([
      {
        eventId: event.id,
        locale: "ro" as const,
        slug: "tura-pe-tampa",
        title: "Tură pe Tâmpa",
      },
      ...(options.withEnglish
        ? [
            {
              eventId: event.id,
              locale: "en" as const,
              slug: "tampa-trail",
              title: "Tâmpa trail run",
            },
          ]
        : []),
    ]);

    return event;
  }

  it("swaps to the other language's own slug, not the same slug under a new prefix", async () => {
    await seedEvent({ withEnglish: true });

    expect(await resolveLocaleSwitch(db, "/ro/evenimente/tura-pe-tampa", "en")).toBe(
      "/en/events/tampa-trail",
    );
    expect(await resolveLocaleSwitch(db, "/en/events/tampa-trail", "ro")).toBe(
      "/ro/evenimente/tura-pe-tampa",
    );
  });

  it("§768 keeps the volunteers' page and the guardian's link on their own address in the other language", async () => {
    await seedEvent({ withEnglish: true });

    // The volunteers' page is the event's own page in the other language: its slug is that language's, not this one's.
    expect(await resolveLocaleSwitch(db, "/ro/evenimente/tura-pe-tampa/voluntari", "en")).toBe("/en/events/tampa-trail/volunteers");
    expect(await resolveLocaleSwitch(db, "/en/events/tampa-trail/volunteers", "ro")).toBe("/ro/evenimente/tura-pe-tampa/voluntari");
    // No English translation: the listing, never a 404 (BR-REQ-040-02).
    await db.delete(eventTranslations).where(eq(eventTranslations.slug, "tampa-trail"));
    expect(await resolveLocaleSwitch(db, "/ro/evenimente/tura-pe-tampa/voluntari", "en")).toBe("/en/events");
    // The guardian's link is opaque and the same secret in either language: the switch changes the prefix, never the secret.
    const secret = "a".repeat(43);
    expect(await resolveLocaleSwitch(db, `/ro/voluntari/parinte/${secret}`, "en")).toBe(`/en/volunteers/guardian/${secret}`);
    expect(await resolveLocaleSwitch(db, `/en/volunteers/guardian/${secret}`, "ro")).toBe(`/ro/voluntari/parinte/${secret}`);
  });

  it("falls back to the listing when the event has no translation in the other language", async () => {
    await seedEvent({ withEnglish: false });

    // Linking to a locale with no translation would be a 404 (BR-REQ-040-02), which reads as a
    // broken site rather than as unfinished content.
    expect(await resolveLocaleSwitch(db, "/ro/evenimente/tura-pe-tampa", "en")).toBe("/en/events");
  });

  it("falls back to the listing for an event that does not exist", async () => {
    expect(await resolveLocaleSwitch(db, "/ro/evenimente/nu-exista", "en")).toBe("/en/events");
  });

  it("translates the listing and the locale root without touching the database", async () => {
    expect(await resolveLocaleSwitch(db, "/ro/evenimente", "en")).toBe("/en/events");
    expect(await resolveLocaleSwitch(db, "/en/events", "ro")).toBe("/ro/evenimente");
    expect(await resolveLocaleSwitch(db, "/ro", "en")).toBe("/en");
  });

  it("keeps a staff route on the same record in the other language", async () => {
    const id = "11111111-1111-1111-1111-111111111111";
    expect(await resolveLocaleSwitch(db, `/ro/admin/events/${id}`, "en")).toBe(
      `/en/admin/events/${id}`,
    );
    expect(await resolveLocaleSwitch(db, `/ro/previzualizare/evenimente/${id}`, "en")).toBe(
      `/en/preview/events/${id}`,
    );
    expect(await resolveLocaleSwitch(db, "/ro/autentificare", "en")).toBe("/en/sign-in");
  });

  /*
    §996 — the scanned page in the other language is the page already open, never a code scanned again: the switch, which knows the
    path alone, lands marked so (`from=language`), and the page records no scan for it (`race-day/scan-record.test.ts`).
  */
  it("keeps the desk code on its page in the other language, marked as the page already open", async () => {
    expect(await resolveLocaleSwitch(db, "/ro/admin/checkin/ABCDEFGHJK", "en")).toBe("/en/admin/checkin/ABCDEFGHJK?from=language");
    expect(await resolveLocaleSwitch(db, "/en/admin/checkin/ABCDEFGHJK", "ro")).toBe("/ro/admin/checkin/ABCDEFGHJK?from=language");
    // The organizers' log is a page of its own, not a code: it carries no mark — and nor do the race's declarations (§1018).
    expect(await resolveLocaleSwitch(db, "/ro/admin/checkin/jurnal", "en")).toBe("/en/admin/checkin/jurnal");
    expect(await resolveLocaleSwitch(db, "/ro/admin/checkin/declaratii", "en")).toBe("/en/admin/checkin/declaratii");
    // «Declarații semnate» (§1154) is a page of its own too, not a version of a text.
    expect(await resolveLocaleSwitch(db, "/ro/admin/legal/declaratii", "en")).toBe("/en/admin/legal/declaratii");
  });

  it("keeps a member's own page on the same address in the other language (§1176)", async () => {
    expect(await resolveLocaleSwitch(db, "/ro/alergatori/ana-exemplu-k3f9t", "en")).toBe("/en/runners/ana-exemplu-k3f9t");
    expect(await resolveLocaleSwitch(db, "/en/runners/ana-exemplu-k3f9t", "ro")).toBe("/ro/alergatori/ana-exemplu-k3f9t");
  });

  it("sends an unrecognised path to the listing rather than nowhere", async () => {
    for (const path of ["/", "/evenimente", "/de/veranstaltungen", "/ro/nu-exista-ruta"]) {
      expect(await resolveLocaleSwitch(db, path, "en"), path).toBe("/en/events");
    }
  });
});
