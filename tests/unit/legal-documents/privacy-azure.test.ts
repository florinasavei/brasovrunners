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

/** §1155 — the live site's console is kept on its server for as long as the notice says, a day (`scripts/infra.test.ts` holds the file to it). */
describe("§1155 the notice says how long the hosting's log is kept", () => {
  it.each([
    ["ro", privacyNoticeRo, "jurnalul ei se păstrează cel mult o zi"],
    ["en", privacyNoticeEn, "its log is kept at most one day"],
  ] as const)("%s: a day at most", (_locale, body, kept) => {
    expect(text(body)).toContain(kept);
  });
});

/**
 * §1145 — «Poze private»: the notice says that the originals are kept, what a camera leaves in them, who sees them, where they are and when a
 * deleted one is gone — the week `infra/pictures.bicep` keeps it (`scripts/infra.test.ts` holds that one).
 */
describe("§1145 the notice describes the club's private archive of photographs", () => {
  it.each([
    ["ro", privacyNoticeRo, "într-o arhivă privată", "le văd doar administratorii clubului", "arhiva privată de fotografii a clubului, în Varșovia (secțiunea 4)", "una ștearsă din arhiva privată (secțiunea 4) mai poate fi readusă șapte zile"],
    ["en", privacyNoticeEn, "in a private archive", "only the club's administrators see them", "the club's private archive of photographs, in Warsaw (section 4)", "one deleted from the private archive (section 4) can be brought back for seven days"],
  ] as const)("%s: in sections 4, 6 and 7", (_locale, body, kept, seen, where, gone) => {
    const section = (number: number) => body.sections.find((s) => s.heading?.startsWith(`${number}. `))?.paragraphs.join("\n") ?? "";
    expect(section(4)).toContain(kept);
    expect(section(4)).toContain(seen);
    expect(section(6)).toContain(where);
    expect(section(7)).toContain(gone);
  });
});
