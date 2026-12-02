import { describe, expect, it, vi } from "vitest";

/**
 * §1062 — the club's organization block names the association behind it, so a search engine or an assistant reads
 * exactly who the club is: the legal name and the CIF from the environment (§565), the day it was founded and its
 * president from `club/legal.json`. Every value here is made up.
 */
const state = vi.hoisted(() => ({
  env: {} as Record<string, string | undefined>,
  founded: null as Date | null,
  president: null as string | null,
  founder: null as string | null,
}));

vi.mock("@/shared/config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/config/env")>();
  const env = new Proxy(actual.env, {
    get: (target, key) => (typeof key === "string" && key in state.env ? state.env[key] : Reflect.get(target, key)),
  });
  return { ...actual, env };
});

vi.mock("@/modules/legal-documents/templates/club-facts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/legal-documents/templates/club-facts")>();
  return {
    ...actual,
    get CLUB_FOUNDED_ON() {
      return state.founded;
    },
    get CLUB_PRESIDENT_NAME() {
      return state.president;
    },
    get CLUB_FOUNDER_NAME() {
      return state.founder;
    },
  };
});

const { sportsOrganizationJsonLd } = await import("@/modules/events/structured-data");
const { CLUB_SHORT_NAME } = await import("@/theme/brand");

const LISTING = "https://club.example.test/ro/evenimente";
const UNSET = { CLUB_LEGAL_NAME: undefined, CLUB_REGISTRATION_NUMBER: undefined };

describe("§1062 the association behind the club, in its organization block", () => {
  it("names the legal name, the CIF, the founding day, the founder, the president and the short name", () => {
    state.env = { CLUB_LEGAL_NAME: "Asociația Exemplu", CLUB_REGISTRATION_NUMBER: "CIF 00000000" };
    state.founded = new Date("2025-07-23T12:00:00Z");
    state.president = "Persoană Exemplu";
    state.founder = "Persoană Exemplu";
    const block = JSON.parse(JSON.stringify(sportsOrganizationJsonLd("Clubul Exemplu", LISTING)));
    expect(block).toMatchObject({
      "@type": "SportsOrganization",
      name: "Clubul Exemplu",
      alternateName: CLUB_SHORT_NAME,
      legalName: "Asociația Exemplu",
      taxID: "00000000",
      foundingDate: "2025-07-23",
      founder: { "@type": "Person", name: "Persoană Exemplu" },
      member: { "@type": "OrganizationRole", roleName: "President", member: { "@type": "Person", name: "Persoană Exemplu" } },
    });
    // A founder who is also the president is one person.
    expect(block.founder["@id"]).toBe(block.member.member["@id"]);
  });

  it("claims none of them while they are unset", () => {
    state.env = { ...UNSET };
    state.founded = null;
    state.president = null;
    state.founder = null;
    const block = JSON.parse(JSON.stringify(sportsOrganizationJsonLd("Clubul Exemplu", LISTING)));
    for (const key of ["legalName", "taxID", "foundingDate", "founder", "member"]) expect(key in block, key).toBe(false);
  });
});
