import { and, eq, gt, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emailOutbox } from "@/db/schema/email-outbox";
import { events, eventTranslations } from "@/db/schema/events";
import { newsletterSends, newsletterSubscribers } from "@/db/schema/newsletter";
import { platformSettings } from "@/db/schema/platform-settings";
import { EVENT_ALERT_WINDOW_DAYS } from "@/modules/newsletter/domain/alerts";
import { NEWSLETTER_ALERT_LOCK_KEY, queueNewEventAlerts } from "@/modules/newsletter/service";

/**
 * §493 — the newsletter announces one new event a day, and two maintenance runs that overlap keep to it.
 *
 * Both read «nothing announced today» before they queue, and they need not begin with the same event: a minute apart, an event
 * first published a week ago is still news to the first run and no longer to the second. So the one send per event does not stop
 * the second announcement; the row of `platform_settings` the runs take in turn does. One in-process connection proves only that
 * a run asks again (`tests/integration/newsletter/newsletter.test.ts`); who waits for whom takes two.
 */
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("tests/concurrency needs a real PostgreSQL: set DATABASE_URL and migrate first.");

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Far from every other row in the database: only this test's events are news then. */
const NOW = new Date("2031-03-05T10:00:00.000Z");
const ADDRESS = "alert-race@example.org";

describe("§493 two runs that overlap, on two connections, send one announcement a day", () => {
  const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 4 });
  const db = drizzle(pool);
  const made: string[] = [];

  async function gearTest(publishedAt: Date): Promise<string> {
    const [event] = await db
      .insert(events)
      .values({ type: "GEAR_TEST", startsAt: new Date(NOW.getTime() + 30 * DAY), editorialStatus: "PUBLISHED", publishedAt, locationName: "Parcul Tractorul" })
      .returning({ id: events.id });
    made.push(event.id);
    await db.insert(eventTranslations).values([
      { eventId: event.id, locale: "ro", slug: `test-de-pantofi-${event.id}`, title: "Test de pantofi" },
      { eventId: event.id, locale: "en", slug: `shoe-test-${event.id}`, title: "Shoe test" },
    ]);
    return event.id;
  }

  /** This test's rows alone, and the lock's own, so that the first two runs also race to make it. */
  async function clear(): Promise<void> {
    await db.delete(emailOutbox).where(eq(emailOutbox.messageType, "NEW_EVENT_ALERT"));
    if (made.length > 0) await db.delete(newsletterSends).where(inArray(newsletterSends.eventId, made));
    if (made.length > 0) await db.delete(events).where(inArray(events.id, made));
    made.length = 0;
    await db.delete(platformSettings).where(eq(platformSettings.key, NEWSLETTER_ALERT_LOCK_KEY));
  }

  beforeAll(async () => {
    await db.delete(newsletterSubscribers).where(eq(newsletterSubscribers.canonicalEmail, ADDRESS));
    await db.insert(newsletterSubscribers).values({
      deliveryEmail: ADDRESS,
      canonicalEmail: ADDRESS,
      canonicalizationVersion: 1,
      locale: "ro",
      topics: ["GEAR_TESTING"],
      privacyNoticeVersion: 1,
      confirmedAt: new Date(NOW.getTime() - 30 * DAY),
    });
  });
  afterAll(async () => {
    await clear();
    await db.delete(newsletterSubscribers).where(eq(newsletterSubscribers.canonicalEmail, ADDRESS));
    await pool.end();
  });

  it("announces one event, whichever run is first, though each begins with another one", async () => {
    for (let round = 0; round < 10; round += 1) {
      await clear();
      // News to the run at NOW, and a week old, to the second, for the run a minute later.
      const lastMoment = await gearTest(new Date(NOW.getTime() - EVENT_ALERT_WINDOW_DAYS * DAY + MINUTE / 2));
      const fresh = await gearTest(new Date(NOW.getTime() - 60 * MINUTE));

      await Promise.all([queueNewEventAlerts(db, NOW), queueNewEventAlerts(db, new Date(NOW.getTime() + MINUTE))]);

      const announced = await db
        .select({ eventId: newsletterSends.eventId })
        .from(newsletterSends)
        .where(and(inArray(newsletterSends.eventId, [lastMoment, fresh]), gt(newsletterSends.recipients, 0)));
      expect(announced, `round ${round}`).toHaveLength(1);
      const alerts = await db
        .select({ payload: emailOutbox.payloadJson })
        .from(emailOutbox)
        .where(and(eq(emailOutbox.messageType, "NEW_EVENT_ALERT"), eq(emailOutbox.recipientEmail, ADDRESS)));
      expect(alerts.map((row) => (row.payload as { eventId: string }).eventId), `round ${round}`).toEqual([announced[0].eventId]);
    }
  });
});
