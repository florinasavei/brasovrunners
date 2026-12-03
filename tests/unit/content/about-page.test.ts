import { beforeEach, describe, expect, it, vi } from "vitest";
import clubLegal from "@club/legal.json";
import type { ClubIdentityShown } from "@/modules/contact/domain/club-identity";
import type { ClubLegalClauses } from "@/modules/legal-documents/templates/club-facts";
import { CLUB_NAME } from "@/theme/brand";

/**
 * §1063 «Despre noi»: the stored row read leniently (an unreadable value is a draft with nothing written, an address that is not
 * a custom page's is no redirect), a text never the other language's words (§352), and «Rădăcini»'s facts — the association's
 * records, each only while it is set, under the ticks of «Ce arată site-ul despre asociație» for the club's pages.
 *
 * The club's own facts are made up here, as the identity's own tests make them up: the environment's legal name and CIF, the
 * founding day, the founder, the president and how the club began — except where the club's own file is held to every step it
 * writes.
 */
vi.mock("@/shared/config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/config/env")>();
  return { ...actual, env: { ...actual.env, CLUB_LEGAL_NAME: "Asociația Exemplu", CLUB_REGISTRATION_NUMBER: "CIF 00000000", CLUB_STRAVA_URL: undefined } };
});
vi.mock("@/modules/legal-documents/templates/club-facts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/legal-documents/templates/club-facts")>();
  return {
    ...actual,
    CLUB_FOUNDED_ON: new Date("2020-01-02T00:00:00Z"),
    CLUB_FOUNDER_NAME: "Ana Exemplu",
    CLUB_PRESIDENT_NAME: "Ion Exemplu",
    CLUB_STRAVA_NOTE: { ro: "administrat de Ana Exemplu", en: "run by Ana Exemplu" },
    // Written out of order: the page lists them oldest first.
    CLUB_ORIGINS: actual.clubOrigins([
      { on: "2021-02-14", url: "https://www.example.test/grupul", ro: "Pagina grupului", en: "The group's page", quote: { ro: "Ne-am întâlnit.", en: "We met." } },
      { on: "2019-05-22", url: "https://example.org/prima-alergare", ro: "Prima alergare", en: "The first run" },
      // No public page shows it: the club's own word, without a link.
      { on: "2018-11-15", ro: "Grupul", en: "The group" },
    ]),
  };
});
let shown: ClubIdentityShown;
vi.mock("@/modules/public-cache/reads", () => ({ cachedClubIdentityShown: async () => shown }));

const { DEFAULT_CLUB_IDENTITY_SHOWN } = await import("@/modules/contact/domain/club-identity");
const { DEFAULT_ABOUT_PAGE, aboutTextFor, isMovedAboutAddress, parseAboutPageSettings } = await import("@/modules/content/about/page-settings");
const { aboutRoots, foundedDay } = await import("@/modules/content/about/roots");
const { clubOrigins, clubStravaNote } = await import("@/modules/legal-documents/templates/club-facts");
const { EMPTY_DOC } = await import("@/modules/content/rich-text/domain/schema");

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

describe("§1063 the stored row, read leniently", () => {
  it("reads nothing, or anything that is not an object, as a draft with nothing written", () => {
    for (const value of [undefined, null, "PUBLISHED", 7, [], {}]) expect(parseAboutPageSettings(value)).toEqual(DEFAULT_ABOUT_PAGE);
  });

  it("is published only when it says so, at a whole version from 1, every other value the default's", () => {
    expect(parseAboutPageSettings({ status: "ARCHIVED", version: 4 })).toMatchObject({ status: "DRAFT", version: 4 });
    for (const version of [0, -2, 1.5, "3", null]) expect(parseAboutPageSettings({ status: "PUBLISHED", version }).version).toBe(1);
    expect(parseAboutPageSettings({ status: "PUBLISHED", version: 9 }).status).toBe("PUBLISHED");
  });

  it("keeps an old address only as a custom page's address can be written: lowercase words and hyphens", () => {
    const settings = parseAboutPageSettings({ status: "PUBLISHED", movedFrom: { ro: "despre-noi", en: "About Us", pageId: "x" } });
    expect(settings.movedFrom).toEqual({ ro: "despre-noi", en: null });
    expect(isMovedAboutAddress(settings, "ro", "despre-noi")).toBe(true);
    expect(isMovedAboutAddress(settings, "en", "About Us")).toBe(false);
    for (const slug of ["../admin", "despre noi", "a".repeat(121), ""]) {
      expect(parseAboutPageSettings({ movedFrom: { ro: slug } }).movedFrom.ro).toBeNull();
    }
    // No address moved: nothing redirects, whatever is asked.
    expect(isMovedAboutAddress(DEFAULT_ABOUT_PAGE, "ro", "despre-noi")).toBe(false);
  });

  it("reads a text that is not a document as empty, and never answers one language with the other's words (§352)", () => {
    const settings = parseAboutPageSettings({ body: { ro: doc("Suntem clubul."), en: "not a document" }, roots: { ro: 3 } });
    expect(settings.body.en).toEqual(EMPTY_DOC);
    expect(settings.roots).toEqual({ ro: EMPTY_DOC, en: EMPTY_DOC });
    expect(aboutTextFor(settings, "body", "ro")).toEqual(doc("Suntem clubul."));
    expect(aboutTextFor(settings, "body", "en")).toBeNull();
    expect(aboutTextFor(settings, "roots", "ro")).toBeNull();
  });
});

describe("§1063 «Rădăcini»: what the page states by itself", () => {
  beforeEach(() => {
    shown = { ...DEFAULT_CLUB_IDENTITY_SHOWN };
  });

  const keys = async () => (await aboutRoots("ro")).facts.map((fact) => fact.key);
  const valueOf = async (key: string, locale: "ro" | "en" = "ro") => (await aboutRoots(locale)).facts.find((fact) => fact.key === key)?.value;

  it("states every fact it knows, in order, the CIF bare and the day in the page's language; the seat untyped nowhere", async () => {
    expect(await keys()).toEqual(["club", "association", "cif", "founded", "founder", "president"]);
    expect(await valueOf("association")).toBe("Asociația Exemplu");
    expect(await valueOf("cif")).toBe("00000000");
    expect(await valueOf("founded", "ro")).toBe("2 ianuarie 2020");
    expect(await valueOf("founded", "en")).toBe("2 January 2020");
    expect(await valueOf("founder")).toBe("Ana Exemplu");
    expect(await valueOf("president")).toBe("Ion Exemplu");
    expect(foundedDay("ro", new Date("2025-07-23T00:00:00Z"))).toBe("23 iulie 2025");
  });

  it("names the president the club typed before the file's, and none where the club unticked it for its pages", async () => {
    shown = { ...shown, presidentName: "Maria Exemplu" };
    expect(await valueOf("president")).toBe("Maria Exemplu");
    shown = { ...shown, president: ["home", "contact", "footer"] };
    expect(await keys()).not.toContain("president");
  });

  it("states the association, its CIF and the club's paragraph only while the name is ticked for the club's pages", async () => {
    expect((await aboutRoots("ro")).statement).toContain("Asociația Exemplu");
    shown = { ...shown, name: ["home", "footer"] };
    const unticked = await aboutRoots("ro");
    expect(unticked.statement).toBeNull();
    expect(unticked.facts.map((fact) => fact.key)).toEqual(["club", "founded", "founder", "president"]);
  });

  it("states the seat the club typed only where it ticked «Sediul» for the club's pages — a seat is often a person's home", async () => {
    shown = { ...shown, seatAddress: "Strada Exemplu 1", seat: ["contact"] };
    expect(await keys()).not.toContain("seat");
    shown = { ...shown, seat: ["contact", "pages"] };
    expect(await valueOf("seat")).toBe("Strada Exemplu 1");
  });

  it("ends with the club on Strava, linked to the footer's own address, only while that is set (§565: the one list)", async () => {
    const { env } = await import("@/shared/config/env");
    expect(await keys()).not.toContain("strava");
    env.CLUB_STRAVA_URL = "https://www.strava.com/clubs/exemplu";
    try {
      expect((await aboutRoots("en")).facts.at(-1)).toEqual({ key: "strava", value: CLUB_NAME, href: "https://www.strava.com/clubs/exemplu", note: "run by Ana Exemplu" });
      expect((await aboutRoots("ro")).facts.at(-1)?.note).toBe("administrat de Ana Exemplu");
    } finally {
      env.CLUB_STRAVA_URL = undefined;
    }
  });

  it("says who runs the club on Strava only in both languages — never one language's words for the other (§352)", () => {
    expect(clubStravaNote({ ro: " administrat de Ana ", en: " run by Ana " })).toEqual({ ro: "administrat de Ana", en: "run by Ana" });
    for (const words of [{ ro: "administrat de Ana" }, { en: "run by Ana" }, { ro: "administrat de Ana", en: "  " }, {}]) expect(clubStravaNote(words)).toBeNull();
  });
});

describe("§1063 «Rădăcini»: how the club began, each step with the public page that shows it", () => {
  beforeEach(() => {
    shown = { ...DEFAULT_CLUB_IDENTITY_SHOWN };
  });

  it("lists the steps oldest first, each day in the page's language, its address, the site it is on and its quote", async () => {
    expect((await aboutRoots("ro")).origins).toEqual([
      { on: "2018-11-15", day: "15 noiembrie 2018", url: null, source: null, text: "Grupul", quote: null },
      { on: "2019-05-22", day: "22 mai 2019", url: "https://example.org/prima-alergare", source: "example.org", text: "Prima alergare", quote: null },
      {
        on: "2021-02-14",
        day: "14 februarie 2021",
        url: "https://www.example.test/grupul",
        source: "example.test",
        text: "Pagina grupului",
        quote: "Ne-am întâlnit.",
      },
    ]);
    const english = (await aboutRoots("en")).origins;
    expect(english.map((step) => [step.day, step.text, step.quote])).toEqual([
      ["15 November 2018", "The group", null],
      ["22 May 2019", "The first run", null],
      ["14 February 2021", "The group's page", "We met."],
    ]);
    // Not under a tick: the name unticked for the club's pages takes the association's records away, never the steps.
    shown = { ...shown, name: ["home"] };
    expect((await aboutRoots("ro")).origins).toHaveLength(3);
  });

  it("keeps a step only whole: a day that exists, an https address with no credentials or none, its words in both languages", () => {
    const whole = { on: "2023-05-22", url: "https://example.org/a", ro: "Primul", en: "The first" };
    expect(clubOrigins([whole])).toEqual([
      { on: "2023-05-22", day: new Date("2023-05-22T12:00:00Z"), url: "https://example.org/a", words: { ro: "Primul", en: "The first" }, quote: null },
    ]);
    // A quote is the step's own, in both languages or neither: one language only is a hole, and the step is left out.
    expect(clubOrigins([{ ...whole, quote: { ro: "Am pornit.", en: "We set off." } }])[0].quote).toEqual({ ro: "Am pornit.", en: "We set off." });
    expect(clubOrigins([{ ...whole, quote: {} }])[0].quote).toBeNull();
    for (const quote of [{ ro: "Am pornit." }, { en: "We set off." }, { ro: "Am pornit.", en: " " }]) expect(clubOrigins([{ ...whole, quote }])).toEqual([]);
    for (const on of ["2023-02-30", "2023-5-22", "22.05.2023", "", undefined]) expect(clubOrigins([{ ...whole, on }]), String(on)).toEqual([]);
    // No address is a step of the club's own word; an address that is not a safe https one is a hole.
    expect(clubOrigins([{ ...whole, url: undefined }])[0].url).toBeNull();
    const refused = ["http://example.org/a", "javascript:alert(1)", "https://user:secret@example.org/a", "https://localhost/a", "example.org/a", ""];
    for (const url of refused) expect(clubOrigins([{ ...whole, url }]), String(url)).toEqual([]);
    for (const words of [{ en: undefined }, { ro: "  " }, { ro: undefined, en: undefined }]) expect(clubOrigins([{ ...whole, ...words }])).toEqual([]);
    expect(clubOrigins([{}])).toEqual([]);
    expect(clubOrigins([])).toEqual([]);
  });

  it("holds the club's own file to every step it writes — a typo never hides a step in silence", () => {
    const written = (clubLegal as ClubLegalClauses).origins ?? [];
    expect(clubOrigins()).toHaveLength(written.length);
  });
});
