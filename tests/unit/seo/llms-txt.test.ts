import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

/**
 * §1062 — `/llms.txt` says who the club is: the club's own paragraph, the official facts, how the club began with the
 * page that shows each step (§1063), the official channels and that nobody else speaks for the club, English first, then
 * Romanian. Every value here is made up.
 */
const state = vi.hoisted(() => ({
  env: {} as Record<string, string | undefined>,
  facts: true,
}));

vi.mock("@/shared/config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/config/env")>();
  const env = new Proxy(actual.env, {
    get: (target, key) => (typeof key === "string" && key in state.env ? state.env[key] : Reflect.get(target, key)),
  });
  return { ...actual, env };
});

vi.mock("next-intl/server", () => ({
  getTranslations: async ({ locale, namespace }: { locale: "ro" | "en"; namespace: string }) => {
    const catalogue = (locale === "ro" ? ro : en) as Record<string, object>;
    return createTranslator({ locale, messages: catalogue[namespace] as Record<string, string>, namespace: undefined });
  },
}));

vi.mock("@/modules/legal-documents/templates/club-facts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/legal-documents/templates/club-facts")>();
  return {
    ...actual,
    get CLUB_FOUNDED_ON() {
      return state.facts ? new Date("2025-07-23T12:00:00Z") : null;
    },
    get CLUB_FOUNDER_NAME() {
      return state.facts ? "Persoană Exemplu" : null;
    },
    get CLUB_PRESIDENT_NAME() {
      return state.facts ? "Persoană Exemplu" : null;
    },
    get CLUB_ORIGINS() {
      return state.facts
        ? actual.clubOrigins([
            { on: "2023-05-22", url: "https://example.org/primul-pas", ro: "Primul pas", en: "The first step", quote: { ro: "Am pornit.", en: "We set off." } },
            { on: "2022-11-15", ro: "Grupul", en: "The group" },
          ])
        : [];
    },
    clubAboutParagraph: (locale: "ro" | "en", known: { legalName: string | null; cif: string | null }) =>
      state.facts && known.legalName ? `${locale === "ro" ? "Paragraful clubului" : "The club's paragraph"}: ${known.legalName}, ${known.cif}` : null,
  };
});

const { GET } = await import("@/app/llms.txt/route");
const { CLUB_NAME, CLUB_SHORT_NAME } = await import("@/theme/brand");

const SET = {
  APP_BASE_URL: "https://club.example.test",
  CLUB_LEGAL_NAME: "Asociația Exemplu",
  CLUB_REGISTRATION_NUMBER: "CIF 00000000",
  CLUB_FACEBOOK_URL: "https://www.facebook.com/exemplu",
  CLUB_INSTAGRAM_URL: undefined,
  CLUB_STRAVA_URL: undefined,
  CLUB_YOUTUBE_URL: undefined,
};

async function text(): Promise<string> {
  const response = await GET();
  expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  return response.text();
}

describe("§1062 /llms.txt", () => {
  it("names the club, the association that owns it, its CIF, founding day, founder and president, how it began, and the channels", async () => {
    state.env = { ...SET };
    state.facts = true;
    const body = await text();
    expect(body.startsWith(`# ${CLUB_NAME} (${CLUB_SHORT_NAME})\n\n> The club's paragraph: Asociația Exemplu, 00000000\n`)).toBe(true);
    for (const line of [
      "## English",
      "- The club belongs to the association: Asociația Exemplu",
      "- The association's tax ID (CIF): 00000000",
      "- The association was founded: 23 July 2025",
      "- The club was founded by: Persoană Exemplu",
      "- President of the association: Persoană Exemplu",
      "### How it began",
      "- 15 November 2022: The group",
      "- 22 May 2023: The first step — https://example.org/primul-pas",
      "  > We set off.",
      "- Website: https://club.example.test/en/events",
      "- Facebook: https://www.facebook.com/exemplu",
      "## Română",
      "Paragraful clubului: Asociația Exemplu, 00000000",
      "- Clubul aparține asociației: Asociația Exemplu",
      "- Asociația a fost înființată: 23 iulie 2025",
      "- Clubul a fost fondat de: Persoană Exemplu",
      "- Președinte asociație: Persoană Exemplu",
      "### Cum a început",
      "- 15 noiembrie 2022: Grupul",
      "- 22 mai 2023: Primul pas — https://example.org/primul-pas",
      "  > Am pornit.",
      "- Site: https://club.example.test/ro/evenimente",
    ]) {
      expect(body.split("\n"), line).toContain(line);
    }
    // English before Romanian; an unset channel is no line.
    expect(body.indexOf("## English")).toBeLessThan(body.indexOf("## Română"));
    expect(body).not.toContain("Instagram:");
  });

  it("leaves out every fact that is unset, never a hole", async () => {
    state.env = { ...SET, CLUB_LEGAL_NAME: undefined, CLUB_REGISTRATION_NUMBER: undefined };
    state.facts = false;
    const body = await text();
    expect(body).not.toMatch(/belongs to the association|tax ID|was founded|President of|How it began|Cum a început|^> /m);
    expect(body).toContain(`- The club: ${CLUB_NAME} (${CLUB_SHORT_NAME})`);
    expect(body).not.toMatch(/undefined|null|\{\w+\}/);
  });
});
