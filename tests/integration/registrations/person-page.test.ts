import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { emailOutbox } from "@/db/schema/email-outbox";
import { memberRaces } from "@/db/schema/member-races";
import { memberConnections } from "@/db/schema/member-connections";
import { memberWatchRuns } from "@/db/schema/member-watch";
import { memberWorkouts } from "@/db/schema/member-workouts";
import { membershipRequests } from "@/db/schema/membership-requests";
import { staffUsers } from "@/db/schema/staff-users";
import { trainingEnrolments, trainingLogs, trainingPlans, trainingWorkouts } from "@/db/schema/training";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * BR-REQ-070-01 (§1167, §1167) — «Toate datele unei persoane» as the Administrator reads it, for somebody the site knows without any
 * registration: an account and the members' zone, or only an email it once sent. What a member wrote at a workout or as a goal is
 * counted on the page and never drawn; the file has it (`person-data.test.ts`).
 */
const state = vi.hoisted(() => ({ db: undefined as unknown, actor: undefined as unknown }));
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers() }));
vi.mock("@/auth", () => ({ auth: async () => null, signIn: async () => {}, signOut: async () => {} }));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("@/modules/staff-identity/session", () => ({ requireStaff: async () => state.actor }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getLocale: async () => "ro",
  getMessages: async () => ro,
  getFormatter: async () => createFormatter({ locale: "ro", timeZone: "Europe/Bucharest" }),
  getTranslations: async (arg?: string | { namespace: string }) => createTranslator({ locale: "ro", messages: ro as never, namespace: (typeof arg === "string" ? arg : arg?.namespace) as never }),
}));

const { default: PersonDataPage } = await import("@/app/[locale]/admin/registrations/person/page");
const { canonicalLookupOf, sealPersonLookup } = await import("@/modules/registrations/person-data");

describe("BR-REQ-070-01 the page of everything held about a person (§1167)", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  const now = new Date();

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    state.db = db;
  });
  afterAll(async () => close());
  beforeEach(async () => {
    await resetTables(db);
    [state.actor] = await db.insert(staffUsers).values({ email: "admin@example.test", displayName: "Admin", role: "ADMIN" }).returning();
  });

  async function page(address: string): Promise<string> {
    const node = await PersonDataPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve({ q: sealPersonLookup(canonicalLookupOf(address), now) ?? "" }) });
    const stream = await renderToReadableStream(createElement(NextIntlClientProvider, { locale: "ro", messages: ro } as unknown as ComponentProps<typeof NextIntlClientProvider>, node));
    await stream.allReady;
    return (await new Response(stream).text()).replace(/<!--.*?-->/g, "");
  }
  const sent = (recipientEmail: string, messageType: "MEMBER_INVITATION" | "MEMBERSHIP_DECLINED") =>
    db.insert(emailOutbox).values({ messageType, locale: "ro", recipientEmail, payloadJson: {}, idempotencyKey: `${messageType}-${recipientEmail}`, status: "SENT", sentAt: now });

  it("an account with no registration: who they are, what waits, how much the zone keeps — never a word they wrote there", async () => {
    const [ana] = await db.insert(staffUsers).values({ email: "ana.pop+alergare@gmail.com", displayName: "Ana Pop", role: "MEMBER" }).returning();
    const [plan] = await db.insert(trainingPlans).values({ titleRo: "Primul semimaraton", titleEn: "First half", startsOn: "2026-08-31", weeks: 4 }).returning();
    const [workout] = await db.insert(trainingWorkouts).values({ planId: plan.id, day: 2, kind: "easy", titleRo: "Ușor", titleEn: "Easy" }).returning();
    await db.insert(trainingEnrolments).values({ planId: plan.id, staffUserId: ana.id, consentedAt: now, joinedAt: now });
    await db.insert(trainingLogs).values({ workoutId: workout.id, staffUserId: ana.id, outcome: "partly", note: "M-a durut genunchiul." });
    await db.insert(memberRaces).values({ staffUserId: ana.id, name: "Crosul Exemplu", raceOn: "2026-10-11", goalSeconds: 6900 });
    await db.insert(memberWorkouts).values({ staffUserId: ana.id, day: "2026-09-03", kind: "easy", note: "Doar pentru mine." });
    await db.insert(memberConnections).values({ staffUserId: ana.id, provider: "strava", sealedKeys: "cheile ei" });
    const [watch] = await db.insert(memberConnections).values({ staffUserId: ana.id, provider: "garmin", sealedKeys: "cheile ei", providerPerson: "cheile ei" }).returning();
    for (const providerRef of ["1", "2", "3"]) await db.insert(memberWatchRuns).values({ connectionId: watch.id, providerRef, day: "2026-09-04", name: "Tura cu ceasul", metres: 5100 });
    await db.insert(membershipRequests).values({ email: "ana.pop+nou@gmail.com", displayName: "Ana Pop", about: "Alerg de doi ani.", createdAt: now });
    await sent("Ana.Pop+alergare@gmail.com", "MEMBER_INVITATION");
    await sent("dan@example.test", "MEMBER_INVITATION");

    const read = await page("ana.pop@gmail.com");
    expect(read).toContain('data-testid="person-account"');
    expect(read).toContain("ana.pop+alergare@gmail.com");
    expect(read).toContain('data-testid="person-membership-request"');
    expect(read).toContain("Alerg de doi ani.");
    expect(read).toContain('data-testid="person-members-kept"');
    expect(read).toContain("antrenamente puse singur (1)");
    expect(read).toContain("conturi legate (2)");
    expect(read).toContain("alergări de la ceas (3)");
    expect(read).not.toMatch(/genunchiul|Doar pentru mine|Crosul Exemplu|Primul semimaraton|Tura cu ceasul|cheile ei/);
    // The invitation sent to them, whatever the spelling, and nobody else's.
    expect(read).toContain("Mesaje (1)");
    expect(read).toContain("MEMBER_INVITATION");
  });

  it("an address known only from an email the site sent it: that is what the page says, never «niciun mesaj»", async () => {
    await sent("dan@example.test", "MEMBERSHIP_DECLINED");
    const read = await page("dan@example.test");
    expect(read).toContain("MEMBERSHIP_DECLINED");
    expect(read).not.toContain(ro.Admin.person.notFound);
    expect(read).not.toContain('data-testid="person-members-kept"');
    expect(await page("nimeni@example.test")).toContain(ro.Admin.person.notFound);
  });
});
