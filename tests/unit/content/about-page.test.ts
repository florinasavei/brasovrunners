import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClubIdentityShown } from "@/modules/contact/domain/club-identity";

/**
 * §NNN «Despre noi»: the stored row read leniently (an unreadable value is a draft with nothing written, an address that is not
 * a custom page's is no redirect), a text never the other language's words (§352), and «Rădăcini»'s facts — the association's
 * records, each only while it is set, under the ticks of «Ce arată site-ul despre asociație» for the club's pages.
 *
 * The club's own facts are made up here, as the identity's own tests make them up: the environment's legal name and CIF, the
 * founding day, the founder and the president.
 */
vi.mock("@/shared/config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/config/env")>();
  return { ...actual, env: { ...actual.env, CLUB_LEGAL_NAME: "Asociația Exemplu", CLUB_REGISTRATION_NUMBER: "CIF 00000000" } };
});
vi.mock("@/modules/legal-documents/templates/club-facts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/legal-documents/templates/club-facts")>();
  return { ...actual, CLUB_FOUNDED_ON: new Date("2020-01-02T00:00:00Z"), CLUB_FOUNDER_NAME: "Ana Exemplu", CLUB_PRESIDENT_NAME: "Ion Exemplu" };
});
let shown: ClubIdentityShown;
vi.mock("@/modules/public-cache/reads", () => ({ cachedClubIdentityShown: async () => shown }));

const { DEFAULT_CLUB_IDENTITY_SHOWN } = await import("@/modules/contact/domain/club-identity");
const { DEFAULT_ABOUT_PAGE, aboutTextFor, isMovedAboutAddress, parseAboutPageSettings } = await import("@/modules/content/about/page-settings");
const { aboutRoots, foundedDay } = await import("@/modules/content/about/roots");
const { EMPTY_DOC } = await import("@/modules/content/rich-text/domain/schema");

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

describe("§NNN the stored row, read leniently", () => {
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

describe("§NNN «Rădăcini»: what the page states by itself", () => {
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
});
