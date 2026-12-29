import { createHash } from "node:crypto";
import { type ComponentProps, createElement, isValidElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { declarationAcceptances } from "@/db/schema/declaration-acceptances";
import { events, eventTranslations } from "@/db/schema/events";
import { groupRunDeclarations } from "@/db/schema/group-run-declarations";
import type { LegalDocumentKey } from "@/db/schema/legal-documents";
import { participants } from "@/db/schema/participants";
import { registrations } from "@/db/schema/registrations";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import { formatDay } from "@/i18n/dates";
import { seriesKey } from "@/modules/events/domain/series";
import { computeContentHash, type LegalDocumentTranslationInput } from "@/modules/legal-documents/domain/content-hash";
import { insertLegalDocumentVersion } from "@/modules/legal-documents/repository";
import { readSignedDeclarations } from "@/modules/signed-declarations/declarations";
import { activeAdminTabHref } from "@/modules/staff-identity/domain/admin-tab-match";
import { type StaffRole, STAFF_ROLES } from "@/modules/staff-identity/domain/roles";
import type { AdminTab } from "@/modules/staff-identity/ui/AdminTabs";
import { isDomainError } from "@/shared/errors/domain-error";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";
import { statementsOf } from "../../helpers/statements";

/**
 * §1154, §1157, BR-REQ-060-01, BR-REQ-053-01 — «Declarații» in the backoffice's menu, read from a real database through the page:
 *
 * - the Organizer, the Administrator and the Superadministrator open it and have it in the menu, right after «Înscrieri»; every other
 *   role meets a 404 and no tab, and the read refuses them;
 * - the races' declarations and the group runs' on one list, the newest first: a registration's newest acceptance, a weekly run's rows
 *   whatever the date, a cancelled runner's said so, a test registration left out;
 * - a row: the name, a minor's parent, the event and its day, the moment, the version linked to its text, «pe hârtie, înregistrată de …»,
 *   the fingerprint and the PDF by the route of its own kind;
 * - «Eveniment»: every run somebody signed for, once, with how many; chosen, its rows alone and its one PDF; the name search; the order
 *   and the pages through the address; two reads whatever the number;
 * - no identity document and no address anywhere, though every signature seeded holds them; both languages.
 *
 * The runs are in 2099; the made-up people, documents and accounts are nobody.
 */
const state = vi.hoisted(() => ({ db: undefined as unknown, actor: undefined as unknown, locale: "ro" as "ro" | "en" }));

vi.mock("next-intl/server", () => ({
  getTranslations: async (arg: string | { locale?: "ro" | "en"; namespace: string }) => {
    const namespace = typeof arg === "string" ? arg : arg.namespace;
    const locale = typeof arg === "string" ? state.locale : (arg.locale ?? state.locale);
    const catalogue = (locale === "ro" ? ro : en) as unknown as Record<string, Record<string, unknown>>;
    return createTranslator({ locale, messages: catalogue[namespace] as never });
  },
  getLocale: async () => state.locale,
  setRequestLocale: () => undefined,
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers() }));
vi.mock("next/cache", async () => (await import("../../helpers/next-cache")).fakeNextCache.module);
vi.mock("@/auth", () => ({ auth: async () => null, signIn: async () => {}, signOut: async () => {} }));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
// The house's typed routing, reduced to what the page asks of it: the locale's prefix and the params filled in.
vi.mock("@/i18n/navigation", () => {
  type Href = string | { pathname: string; params?: Record<string, string> };
  const hrefOf = (locale: string, href: Href) => {
    if (typeof href === "string") return `/${locale}${href}`;
    let address = href.pathname;
    for (const [key, value] of Object.entries(href.params ?? {})) address = address.replace(`[${key}]`, value);
    return `/${locale}${address}`;
  };
  return {
    getPathname: ({ locale, href }: { locale: string; href: Href }) => hrefOf(locale, href),
    Link: ({ href, children, prefetch, ...rest }: { href: Href; children?: ReactNode; prefetch?: boolean } & Record<string, unknown>) =>
      createElement("a", { href: hrefOf(state.locale, href), "data-prefetch": String(prefetch), ...rest }, children),
  };
});
vi.mock("@/modules/staff-identity/session", () => ({
  DEV_STAFF_COOKIE: "dev-staff",
  requireStaff: async () => state.actor,
  requireStaffCapability: async () => state.actor,
}));

const { default: SignedDeclarationsPage } = await import("@/app/[locale]/admin/legal/declaratii/page");
const { default: BackofficeShell } = await import("@/modules/staff-identity/ui/BackofficeShell");
const { default: AdminTabs } = await import("@/modules/staff-identity/ui/AdminTabs");

/** A tree as the server streams it, Suspense settled; Emotion's styles and React's separators out of the way. */
async function html(node: ReactNode): Promise<string> {
  const intl = { locale: state.locale, timeZone: "Europe/Bucharest", messages: state.locale === "ro" ? ro : en } as unknown as ComponentProps<typeof NextIntlClientProvider>;
  const stream = await renderToReadableStream(createElement(NextIntlClientProvider, intl, node), { onError: () => {} });
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<style[\s\S]*?<\/style>/g, "").replace(/<!-- -->/g, "");
}
const words = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

const TIME_ZONE = "Europe/Bucharest";
const RACE_DAY = new Date("2099-11-21T07:00:00.000Z");
const MONDAY = new Date("2099-12-07T16:30:00.000Z");
const NEXT_MONDAY = new Date("2099-12-14T16:30:00.000Z");
const at = (day: string, hour = "16:00") => new Date(`2099-${day}T${hour}:00.000Z`);

/** Typed at signing (§95), with the address the copy went to: every signature seeded holds them, none is on the page. */
const PRIVATE = { ana: "BV 123456", parent: "MZ 777888", minor: "KX 654321", eva: "XT 246810", dan: "XR 135791", address: "semnatar@example.test" } as const;
const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

let db: TestDatabase;
let close: () => Promise<void>;
let serial = 0;
const staff: Partial<Record<StaffRole, StaffUser>> = {};
let desk: StaffUser;
const documents = {} as Record<"race" | "run", string>;
const runs = { race: "", otherRace: "", monday: "", nextMonday: "", mountain: "" };
const people = { ana: "", stefan: "", radu: "", eva: "", dan: "", ioana: "", bogdan: "" };

async function approve(key: LegalDocumentKey, version: number): Promise<string> {
  const translations: LegalDocumentTranslationInput[] = [
    { locale: "ro", title: "Declarație", body: { sections: [{ paragraphs: ["Particip pe proprie răspundere."] }] } },
    { locale: "en", title: "Declaration", body: { sections: [{ paragraphs: ["I take part at my own risk."] }] } },
  ];
  const effectiveAt = new Date("2099-01-01T00:00:00.000Z");
  return insertLegalDocumentVersion(db, { key, version, effectiveAt, isApproved: true, contentSha256: computeContentHash(translations), translations, now: effectiveAt });
}

async function event(type: "RACE" | "GROUP_RUN", startsAt: Date, title: { ro: string; en: string }): Promise<string> {
  serial += 1;
  const [row] = await db
    .insert(events)
    .values({ type, startsAt, timezone: TIME_ZONE, registrationMode: type === "RACE" ? "INTERNAL" : "NONE", editorialStatus: "PUBLISHED", publishedAt: RACE_DAY, locationName: "Start" })
    .returning({ id: events.id });
  await db.insert(eventTranslations).values((["ro", "en"] as const).map((locale) => ({ eventId: row.id, locale, slug: `alergare-${serial}-${locale}`, title: title[locale] })));
  return row.id;
}

async function runner(eventId: string, name: string, more: Partial<typeof registrations.$inferInsert> = {}): Promise<string> {
  serial += 1;
  const email = `runner-${serial}@example.test`;
  const [participant] = await db
    .insert(participants)
    .values({ deliveryEmail: email, normalizedEmail: email, canonicalEmail: email, canonicalizationVersion: 2, defaultName: name, preferredLocale: "ro" })
    .returning({ id: participants.id });
  const [row] = await db
    .insert(registrations)
    .values({
      eventId,
      participantId: participant.id,
      kind: "REAL",
      locale: "ro",
      registeredName: name,
      displayName: name,
      privacyNoticeVersion: 1,
      privacyAcknowledgedAt: RACE_DAY,
      resultsNameConsent: false,
      resultsConsentVersion: 1,
      status: "CONFIRMED",
      confirmedAt: RACE_DAY,
      ...more,
    })
    .returning({ id: registrations.id });
  return row.id;
}

/** One acceptance of a registration, signed online unless `more` says otherwise. */
async function accepted(registrationId: string, typedName: string, acceptedAt: Date, more: Partial<typeof declarationAcceptances.$inferInsert> = {}) {
  await db.insert(declarationAcceptances).values({
    registrationId,
    legalDocumentId: documents.race,
    declarationVersion: 3,
    contentSha256: "a".repeat(64),
    locale: "ro",
    typedName,
    idDocument: PRIVATE.ana,
    acceptedAt,
    textHash: hashOf(typedName),
    ...more,
  });
}

/** One group run's declaration, for its series unless `more` says otherwise. */
async function signedOnRun(eventId: string, typedName: string, acceptedAt: Date, more: Partial<typeof groupRunDeclarations.$inferInsert> = {}): Promise<string> {
  const [row] = await db
    .insert(groupRunDeclarations)
    .values({
      eventId,
      legalDocumentId: documents.run,
      declarationVersion: 5,
      contentSha256: "b".repeat(64),
      locale: "ro",
      typedName,
      email: PRIVATE.address,
      acceptedAt,
      seriesKey: seriesKey({ type: "GROUP_RUN", title: "Alergarea de luni" }),
      textHash: hashOf(typedName),
      ...more,
    })
    .returning({ id: groupRunDeclarations.id });
  return row.id;
}

/** Two races, a weekly run signed for on two of its dates and a one-off run: ten signatures kept, seven of them on the page. */
async function signatures() {
  people.ana = await runner(runs.race, "Ana Pop");
  // Signed twice — a restart re-signs (§12.7): the newer is the one listed, its version and its moment.
  await accepted(people.ana, "Ana Pop", at("11-10"), { declarationVersion: 2 });
  await accepted(people.ana, "Ana Pop", at("11-14"));
  people.stefan = await runner(runs.race, "Ștefan Tănase");
  // On paper at the desk (BR-REQ-037-07), a restarted registration's newest again: never the online one from before.
  await accepted(people.stefan, "Ștefan Tănase", at("11-12"));
  await accepted(people.stefan, "Ștefan Tănase", at("11-21", "06:10"), { method: "PAPER", attestedByStaffUserId: desk.id, idDocument: null });
  people.radu = await runner(runs.race, "Radu Dinu", { guardianName: "Maria Dinu" });
  await accepted(people.radu, "Maria Dinu", at("11-15"), { minorTypedName: "Radu Dinu", idDocument: PRIVATE.parent, minorIdDocument: PRIVATE.minor, textHash: null });
  // The other race's, cancelled after signing: the declaration is kept (§95), and the row says so.
  people.eva = await runner(runs.otherRace, "Eva Stan", { status: "CANCELLED", cancelledAt: at("11-18"), cancellationSource: "PARTICIPANT" });
  await accepted(people.eva, "Eva Stan", at("11-16"), { idDocument: PRIVATE.eva });
  // A test registration proves nothing (§30), and somebody who has not signed yet has nothing to show.
  await accepted(await runner(runs.race, "Test Pop", { kind: "TEST" }), "Test Pop", at("11-17"));
  await runner(runs.race, "Ion Fără", { status: "PENDING_DECLARATION", confirmedAt: null });
  // The weekly run, on two of its dates: once for the series each, one of them a minor beside a parent (§769).
  people.dan = await signedOnRun(runs.monday, "Dan Ene", at("12-07", "15:00"), { idDocument: PRIVATE.dan });
  people.ioana = await signedOnRun(runs.nextMonday, "Mihai Rusu", at("12-14", "15:00"), { minorTypedName: "Ioana Rusu" });
  people.bogdan = await signedOnRun(runs.mountain, "Bogdan Ilie", at("11-02"), { seriesKey: null });
}

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  state.db = db;
});
afterAll(async () => close());
beforeEach(async () => {
  await resetTables(db);
  state.locale = "ro";
  for (const role of STAFF_ROLES) {
    [staff[role]] = await db.insert(staffUsers).values({ email: `${role.toLowerCase()}@example.test`, displayName: `Coleg ${role}`, role }).returning();
  }
  [desk] = await db.insert(staffUsers).values({ email: "masa@example.test", displayName: "Masa 1", role: "MODERATOR" }).returning();
  state.actor = staff.MODERATOR;
  documents.race = await approve("EVENT_DECLARATION", 3);
  documents.run = await approve("GROUP_RUN_DECLARATION_ASPHALT", 5);
  runs.race = await event("RACE", RACE_DAY, { ro: "Crosul de toamnă", en: "The autumn cross" });
  runs.otherRace = await event("RACE", new Date("2099-05-09T06:00:00.000Z"), { ro: "Crosul de primăvară", en: "The spring cross" });
  runs.monday = await event("GROUP_RUN", MONDAY, { ro: "Alergarea de luni", en: "The Monday run" });
  runs.nextMonday = await event("GROUP_RUN", NEXT_MONDAY, { ro: "Alergarea de luni", en: "The Monday run" });
  runs.mountain = await event("GROUP_RUN", new Date("2099-11-03T08:00:00.000Z"), { ro: "Tura pe munte", en: "The mountain loop" });
});

const page = async (query: Record<string, string> = {}) =>
  html(await SignedDeclarationsPage({ params: Promise.resolve({ locale: state.locale }), searchParams: Promise.resolve(query) }));

type Row = { markup: string; words: string; name: string };
/** The table's rows, top to bottom — the wide table's: a phone's blocks are the same rows drawn once more. */
const rowsOf = (markup: string): Row[] =>
  [...(/<tbody[^>]*>([\s\S]*?)<\/tbody>/.exec(markup)?.[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((match) => ({
    markup: match[1],
    words: words(match[1]),
    // The first cell's own first words: the link or the plain name.
    name: words(/<(?:a|span)\b[^>]*>([^<]+)<\/(?:a|span)>/.exec(match[1])?.[1] ?? ""),
  }));
const namesOf = (markup: string) => rowsOf(markup).map((row) => row.name);
const rowOf = (markup: string, name: string) => rowsOf(markup).find((row) => row.name === name)!;
const countOf = (markup: string) => words(/data-testid="signed-declarations-count"[^>]*>([\s\S]*?)<\/p>/.exec(markup)?.[1] ?? "");
const optionsOf = (markup: string) =>
  [...markup.matchAll(/<option value="([^"]*)"([^>]*)>([^<]*)<\/option>/g)].map((match) => ({ value: match[1], selected: match[2].includes("selected"), label: words(match[3]) }));
const bundlesOf = (markup: string) => [...markup.matchAll(/<a\b[^>]*data-testid="signed-declarations-bundle"[^>]*>/g)].map((match) => (/href="([^"]*)"/.exec(match[0])?.[1] ?? "").replace(/&amp;/g, "&"));
const tabsOf = (markup: string) =>
  [...(/<nav\b[^>]*>([\s\S]*?)<\/nav>/.exec(markup)?.[1] ?? "").matchAll(/<a ([^>]*)>([\s\S]*?)<\/a>/g)].map((match) => ({
    label: words(match[2]),
    current: match[1].includes('aria-current="page"'),
    href: /href="([^"]*)"/.exec(match[1])?.[1] ?? "",
  }));
const when = (instant: Date, locale: "ro" | "en" = "ro") => formatDay(instant, { locale, timeZone: TIME_ZONE, style: "short", withTime: true });
const day = (instant: Date, locale: "ro" | "en" = "ro") => formatDay(instant, { locale, timeZone: TIME_ZONE, style: "short" });
const REFUSED = ["MEMBER", "CONTRIBUTOR", "COPYWRITER", "DEV"] as const;

describe("§1154 «Declarații semnate» — who may read it", () => {
  it("opens for the Organizer, the Administrator and the Superadministrator, is a 404 for every other role, and the read refuses them", async () => {
    await signatures();
    for (const role of ["MODERATOR", "ADMIN", "SUPERADMIN"] as const) {
      state.actor = staff[role];
      expect(countOf(await page()), role).toBe("7 declarații semnate");
    }
    for (const role of REFUSED) {
      state.actor = staff[role];
      await expect(page(), role).rejects.toThrow("NOT_FOUND");
      await expect(readSignedDeclarations(db, staff[role]!, "ro"), role).rejects.toSatisfy((error: unknown) => isDomainError(error) && error.code === "FORBIDDEN");
    }
  });

  it("is a section of the menu right after «Înscrieri» for those three and for nobody else, lit on its own address (§1157)", async () => {
    type Menu = readonly Pick<AdminTab, "section" | "label" | "href">[];
    const menuOf = async (role: StaffRole, locale: "ro" | "en" = "ro"): Promise<Menu> => {
      state.locale = locale;
      const drawn: Menu[] = [];
      const walk = (node: ReactNode): void => {
        if (Array.isArray(node)) return node.forEach(walk);
        if (!isValidElement<{ children?: ReactNode; items?: Menu }>(node)) return;
        if (node.type === AdminTabs) drawn.push(node.props.items ?? []);
        walk(node.props.children);
      };
      walk(await BackofficeShell({ locale, staffUser: staff[role]!, signOut: async () => {}, children: null }));
      expect(drawn, role).toHaveLength(1);
      return drawn[0];
    };
    for (const role of ["MODERATOR", "ADMIN", "SUPERADMIN"] as const) {
      const menu = await menuOf(role);
      expect(menu.slice(0, 3).map((tab) => [tab.label, tab.href]), role).toEqual([["Alergări", "/ro/admin"], ["Înscrieri", "/ro/admin/registrations"], ["Declarații", "/ro/admin/legal/declaratii"]]);
      // Under the legal texts' address, and lit by its own: the longer one wins. A version's page still lights «Documente legale».
      expect(activeAdminTabHref(menu, "/ro/admin/legal/declaratii"), role).toBe("/ro/admin/legal/declaratii");
      for (const address of ["/ro/admin/legal", "/ro/admin/legal/new"]) expect(activeAdminTabHref(menu, address), address).toBe("/ro/admin/legal");
    }
    for (const role of REFUSED) expect((await menuOf(role)).map((tab) => tab.section), role).not.toContain("declarations");
    expect((await menuOf("ADMIN", "en"))[2]).toMatchObject({ label: "Declarations", href: "/en/admin/legal/declaratii" });
    // One way in: the page draws no row of tabs of its own.
    state.locale = "ro";
    state.actor = staff.ADMIN;
    expect(tabsOf(await page())).toEqual([]);
  });
});

describe("§1154 «Declarații semnate» — the list", () => {
  it("holds the races' declarations and the group runs' together, the newest first: one a person, a test registration left out", async () => {
    await signatures();
    const markup = await page();
    expect(namesOf(markup)).toEqual(["Ioana Rusu", "Dan Ene", "Ștefan Tănase", "Eva Stan", "Radu Dinu", "Ana Pop", "Bogdan Ilie"]);
    expect(countOf(markup)).toBe("7 declarații semnate");
    expect(words(markup)).not.toMatch(/Test Pop|Ion Fără/);
    // With every run on the list there is no one PDF of them all.
    expect(bundlesOf(markup)).toEqual([]);
  });

  it("says of a runner the race, its day, the moment, the version — a link to its very text —, the fingerprint and the registration's own PDF", async () => {
    await signatures();
    const ana = rowOf(await page(), "Ana Pop");
    expect(ana.words).toBe(`Ana Pop Crosul de toamnă ${day(RACE_DAY)} ${when(at("11-14"))} versiunea 3 Amprenta: ${hashOf("Ana Pop").slice(0, 12)}… Declarația (PDF)`);
    // Never prefetched: a page of rows would each wake a page nobody opened.
    expect(ana.markup).toContain(`<a href="/ro/admin/registrations/${people.ana}" data-prefetch="false">Ana Pop</a>`);
    expect(ana.markup).toMatch(new RegExp(`<a href="/ro/admin/legal/${documents.race}" data-prefetch="false" aria-label="versiunea 3 — Declarație pe propria răspundere — eveniment montan"`));
    expect(ana.markup).toMatch(new RegExp(`<a[^>]*href="/api/admin/registrations/${people.ana}/declaration"[^>]*target="_blank"[^>]*data-testid="signed-declaration-pdf"`));
    expect(ana.markup).toContain(`aria-label="Amprenta: ${hashOf("Ana Pop")}"`);
    expect(ana.markup).not.toMatch(/signed-declaration-(status|guardian|paper|series)/);
  });

  it("names who recorded a paper one, a minor's parent, and a runner who no longer runs", async () => {
    await signatures();
    const markup = await page();
    expect(rowOf(markup, "Ștefan Tănase").words).toContain(`${when(at("11-21", "06:10"))} versiunea 3 pe hârtie, înregistrată de Masa 1 Amprenta:`);
    const radu = rowOf(markup, "Radu Dinu");
    expect(radu.words).toContain("Radu Dinu minor · părinte: Maria Dinu Crosul de toamnă");
    // A signature from before the fingerprint shows none, never a made-up one (§556).
    expect(radu.words).not.toContain("Amprenta");
    expect(rowOf(markup, "Eva Stan").words).toContain("Eva Stan Anulată Crosul de primăvară");
    // A minor's from before two signatures were asked: the parent's alone, and still a minor's (§108).
    await accepted(await runner(runs.race, "Lia Dinu", { guardianName: "Maria Dinu" }), "Maria Dinu", at("11-09"));
    expect(rowOf(await page(), "Lia Dinu").words).toContain("Lia Dinu minor · părinte: Maria Dinu");
  });

  it("says of a group run's signer the date signed on and «serie», with no page of a registration, and opens the run's own PDF", async () => {
    await signatures();
    const markup = await page();
    const dan = rowOf(markup, "Dan Ene");
    expect(dan.words).toBe(`Dan Ene Alergarea de luni ${day(MONDAY)} serie ${when(at("12-07", "15:00"))} versiunea 5 Amprenta: ${hashOf("Dan Ene").slice(0, 12)}… Declarația (PDF)`);
    expect(dan.markup).not.toContain("/admin/registrations/");
    expect(dan.markup).toContain(`href="/api/admin/events/${runs.monday}/group-run-declarations/${people.dan}"`);
    // A minor's is listed under the minor's own name, the parent beside it (§769).
    expect(rowOf(markup, "Ioana Rusu").words).toContain("Ioana Rusu minor · părinte: Mihai Rusu Alergarea de luni");
    // A one-off's covers its own date.
    expect(rowOf(markup, "Bogdan Ilie").markup).not.toContain('data-testid="signed-declaration-series"');
  });

  it("carries no identity document and no address, though every signature holds them", async () => {
    await signatures();
    for (const query of [{}, { q: "dinu" }, { eventId: runs.monday }] as Record<string, string>[]) {
      const markup = await page(query);
      for (const secret of Object.values(PRIVATE)) expect(markup, `${secret} ${JSON.stringify(query)}`).not.toContain(secret);
      expect(markup).not.toContain("@example.test");
    }
  });

  it("says when nobody signed yet, with nothing to choose or search", async () => {
    const markup = await page();
    expect(words(markup)).toContain("Nicio declarație semnată încă.");
    expect(markup).not.toContain('data-testid="signed-declarations-filters"');
    expect(countOf(markup)).toBe("");
  });
});

describe("§1154 «Declarații semnate» — one run, one name, one page", () => {
  it("offers every run somebody signed for, once each, the one signed last first, with how many", async () => {
    await signatures();
    expect(optionsOf(await page())).toEqual([
      { value: "", selected: true, label: "Toate evenimentele" },
      { value: runs.nextMonday, selected: false, label: "Alergarea de luni · serie (2)" },
      { value: runs.race, selected: false, label: `Crosul de toamnă · ${day(RACE_DAY)} (3)` },
      { value: runs.otherRace, selected: false, label: `Crosul de primăvară · ${day(new Date("2099-05-09T06:00:00.000Z"))} (1)` },
      { value: runs.mountain, selected: false, label: `Tura pe munte · ${day(new Date("2099-11-03T08:00:00.000Z"))} (1)` },
    ]);
  });

  it("chosen, shows its rows alone and offers them all in one PDF — a race's by the race's route, a run's by the run's", async () => {
    await signatures();
    const race = await page({ eventId: runs.race });
    expect(namesOf(race)).toEqual(["Ștefan Tănase", "Radu Dinu", "Ana Pop"]);
    expect(countOf(race)).toBe("3 declarații semnate");
    expect(bundlesOf(race)).toEqual([`/api/admin/events/${runs.race}/declarations?locale=ro`]);
    expect(words(race)).toContain("Toate declarațiile (PDF)");
    expect(optionsOf(race).find((option) => option.selected)?.value).toBe(runs.race);
    // Any date of a weekly run is the run: an address kept from an older date opens all of it.
    for (const eventId of [runs.monday, runs.nextMonday]) {
      const run = await page({ eventId });
      expect(namesOf(run), eventId).toEqual(["Ioana Rusu", "Dan Ene"]);
      expect(bundlesOf(run), eventId).toEqual([`/api/admin/events/${runs.nextMonday}/group-run-declarations?locale=ro`]);
      expect(optionsOf(run).find((option) => option.selected)?.value, eventId).toBe(runs.nextMonday);
    }
    // An event nobody signed for, or an address typed by hand, is no filter.
    for (const eventId of ["00000000-0000-4000-8000-000000000000", "crosul"]) expect(namesOf(await page({ eventId })), eventId).toHaveLength(7);
  });

  it("finds a name in every run, the parent's too, blind to case and diacritics, and says when nobody matches", async () => {
    await signatures();
    expect(namesOf(await page({ q: "TANASE" }))).toEqual(["Ștefan Tănase"]);
    expect(namesOf(await page({ q: "rusu" }))).toEqual(["Ioana Rusu"]);
    expect(namesOf(await page({ q: "maria" }))).toEqual(["Radu Dinu"]);
    // With a run chosen, its PDF is still the whole run's.
    const both = await page({ q: "pop", eventId: runs.race });
    expect(namesOf(both)).toEqual(["Ana Pop"]);
    expect(countOf(both)).toBe("1 declarație semnată");
    expect(bundlesOf(both)).toHaveLength(1);
    const nobody = await page({ q: "nimeni" });
    expect(rowsOf(nobody)).toEqual([]);
    expect(words(nobody)).toContain("Nimeni nu se potrivește.");
    // What was typed stays in the box, and one press clears it.
    expect(nobody).toMatch(/<input[^>]*value="nimeni"/);
    expect(nobody).toMatch(/<a[^>]*href="\/ro\/admin\/legal\/declaratii"[^>]*>[\s\S]*?Șterge filtrele/);
  });

  it("sorts and pages through the address, keeping what is chosen", async () => {
    await signatures();
    expect(namesOf(await page({ sort: "name", dir: "asc" }))).toEqual(["Ana Pop", "Bogdan Ilie", "Dan Ene", "Eva Stan", "Ioana Rusu", "Radu Dinu", "Ștefan Tănase"]);
    const second = await page({ sort: "name", dir: "asc", perPage: "3", page: "2" });
    expect(namesOf(second)).toEqual(["Eva Stan", "Ioana Rusu", "Radu Dinu"]);
    expect(words(second)).toContain("Pagina 2 din 3");
    const race = await page({ eventId: runs.race, q: "a" });
    expect(race.replace(/&amp;/g, "&")).toContain(`/ro/admin/legal/declaratii?eventId=${runs.race}&q=a&sort=name&dir=asc`);
  });

  it("sends the same statements for seven signatures as for eighty: two reads, never one per row", async () => {
    await signatures();
    const statements = async () => (await statementsOf(db, () => page())).filter((text) => !text.includes('from "platform_settings"'));
    const few = await statements();
    expect(few).toHaveLength(2);
    for (let index = 0; index < 36; index += 1) {
      await accepted(await runner(runs.race, `Alergătoare ${index}`), `Alergătoare ${index}`, at("11-19"));
      await signedOnRun(runs.monday, `Alergător ${index}`, at("12-08"));
    }
    expect(await statements()).toHaveLength(2);
    expect(countOf(await page())).toBe("79 de declarații semnate");
  });
});

describe("§1154 «Declarații semnate» — in English", () => {
  it("speaks English on the English page, the runs under their English titles", async () => {
    await signatures();
    state.locale = "en";
    const markup = await page();
    expect(countOf(markup)).toBe("7 signed declarations");
    expect(optionsOf(markup)[1].label).toBe("The Monday run · series (2)");
    expect(rowOf(markup, "Ștefan Tănase").words).toContain(`The autumn cross ${day(RACE_DAY, "en")} ${when(at("11-21", "06:10"), "en")} version 3 on paper, recorded by Masa 1`);
    expect(bundlesOf(await page({ eventId: runs.monday }))).toEqual([`/api/admin/events/${runs.nextMonday}/group-run-declarations?locale=en`]);
  });
});
