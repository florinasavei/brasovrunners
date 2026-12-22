import { describe, expect, it } from "vitest";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";

/**
 * §1125 — the notice names Microsoft before the database and email move there (`docs/AZURE.md` § Gates), and keeps
 * today's providers, so one approval is true before and after. The backups' period is the longer host's.
 */
const text = (body: typeof privacyNoticeRo) => body.sections.flatMap((s) => s.paragraphs).join("\n");

describe("§1125 the notice covers the move to Azure", () => {
  it.each([
    ["ro", privacyNoticeRo, "încă cel mult 14 zile după o ștergere"],
    ["en", privacyNoticeEn, "at most 14 days more after a deletion"],
  ] as const)("%s: names both hosts, both email services, both places and the backups' 14 days", (_locale, body, backups) => {
    const t = text(body);
    for (const name of ["Microsoft Ireland Operations Limited", "Neon, Inc.", "Mailgun Technologies, Inc.", "Vercel Inc.", "Frankfurt", "Dublin"]) {
      expect(t).toContain(name);
    }
    expect(t).toContain(backups);
  });
});
