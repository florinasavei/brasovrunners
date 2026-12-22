import { describe, expect, it } from "vitest";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";

/**
 * §1125 — the notice names Microsoft before the database and email move there (`docs/AZURE.md` § Gates), and keeps
 * today's providers, so one approval is true before and after. The backups' period is the longer host's.
 */
const text = (body: typeof privacyNoticeRo) => body.sections.flatMap((s) => s.paragraphs).join("\n");

describe("§1125 the notice covers the move to Azure", () => {
  it.each([
    ["ro", privacyNoticeRo, "încă cel mult 14 zile după o ștergere", "site-ul și baza de date (Varșovia, Polonia, sau Dublin, Irlanda)"],
    ["en", privacyNoticeEn, "at most 14 days more after a deletion", "the site and the database (Warsaw, Poland, or Dublin, Ireland)"],
  ] as const)("%s: names both hosts, both email services, every place and the backups' 14 days", (_locale, body, backups, atMicrosoft) => {
    const t = text(body);
    // The site moves too (§1127), and the database to the site's side: one approval covers whichever goes first.
    expect(t).toContain(atMicrosoft);
    for (const name of ["Microsoft Ireland Operations Limited", "Neon, Inc.", "Mailgun Technologies, Inc.", "Vercel Inc.", "Frankfurt", "Dublin"]) {
      expect(t).toContain(name);
    }
    expect(t).toContain(backups);
  });
});
