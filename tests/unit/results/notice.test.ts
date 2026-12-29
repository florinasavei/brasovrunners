import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import type { LegalDocumentBody } from "@/modules/legal-documents/domain/content-hash";
import {
  describesResults,
  describesResultsByNumber,
  MERGE_FIELDS,
  mergeFieldsIn,
  mergeText,
  RESULTS_BY_NUMBER_MERGE_FIELD,
  RESULTS_MERGE_FIELD,
} from "@/modules/legal-documents/domain/merge-fields";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import { termsEn, termsRo } from "@/modules/legal-documents/templates/terms";
import { DECLARATION_TOKENS } from "@/modules/legal-documents/templates/tokens";
import { resultsByNumberClause, resultsClause, resultsMergeValues } from "@/modules/results/notice-words";
import { ownerTasks } from "@/modules/diagnostics/owner-tasks";

/**
 * §808, BR-REQ-053-01 — the notice's gate for a race's published results: `{{results}}` replaces «Rezultate cu nume nu publicăm încă»
 * in section 4 of the platform's template, in both languages; it is a known merge field with a legend entry, filled with the public
 * section's own name; a notice that does not name it does not describe the results.
 */
const text = (body: LegalDocumentBody) => body.sections.flatMap((section) => section.paragraphs).join("\n");

describe("§808 the platform's notice describes the results", () => {
  it("names {{results}} in both languages, so the gate opens the day it is approved", () => {
    expect(describesResults(privacyNoticeRo)).toBe(true);
    expect(describesResults(privacyNoticeEn)).toBe(true);
    expect(mergeFieldsIn(privacyNoticeRo).has(RESULTS_MERGE_FIELD)).toBe(true);
  });

  it("no longer says that results with names are not published, in either text", () => {
    expect(text(privacyNoticeRo)).not.toContain("Rezultate cu nume nu publicăm încă");
    expect(text(privacyNoticeEn)).not.toContain("We do not publish results with names yet");
    expect(text(termsRo)).not.toContain("Rezultate cu nume nu publicăm încă");
    expect(text(termsEn)).not.toContain("We do not publish results with names yet");
  });

  it("says what is published: the place, the number, the time, the state, the category; the name only of those who ticked; the rest «Participant #»", () => {
    const ro1 = text(privacyNoticeRo);
    for (const word of ["locul", "numărul de concurs", "timpul", "categoria", "vreau să apar pe lista de participanți & rezultate", "„Participant #numărul de concurs”"]) expect(ro1, word).toContain(word);
    const en1 = text(privacyNoticeEn);
    for (const word of ["the place", "the race number", "the time", "the category", "I want to appear on the participants & results list", "“Participant #race number”"]) expect(en1, word).toContain(word);
  });

  it("says who is named among the runners entered by hand: only if they told the organizers (a minor's guardian does), recorded with who and when, withdrawable", () => {
    const ro1 = text(privacyNoticeRo);
    for (const phrase of ["al cărui timp l-au scris organizatorii de mână", "doar dacă le-a spus că vrea", "pentru un minor, le spune părintele sau tutorele", "cine l-a notat și când", "își poate retrage acordul oricând"]) expect(ro1, phrase).toContain(phrase);
    const en1 = text(privacyNoticeEn);
    for (const phrase of ["whose time the organizers entered by hand", "only if they told the organizers they want to", "for a minor, the parent or guardian tells them", "who recorded it and when", "can withdraw the agreement at any time"]) expect(en1, phrase).toContain(phrase);
  });

  it("scopes the terms' sentence to the registered, so it does not contradict the notice", () => {
    expect(text(termsRo)).toContain("cu numele, dintre cei înscriși, doar al celor care au bifat");
    expect(text(termsRo)).toContain("ceilalți înscriși apar fără nume");
    expect(text(termsEn)).toContain("with the name, among those registered, only of those who ticked");
    expect(text(termsEn)).toContain("the other registered runners appear without a name");
    // The gate keys on the quoted clause alone: rewording around it keeps the terms describing the results.
    expect(describesResults(termsRo)).toBe(true);
    expect(describesResults(termsEn)).toBe(true);
  });

  it("closes with the public list, in its period: the notice names the period once for the list and once for the retention, never a third number", () => {
    for (const body of [privacyNoticeRo, privacyNoticeEn]) {
      expect(text(body).split("{{publicListPeriod}}").length - 1).toBe(2);
    }
    expect(text(privacyNoticeRo)).toContain("odată cu lista publică, în același termen");
    expect(text(privacyNoticeEn)).toContain("with the public list, within the same period");
  });

  it("merges with no gap left: the field becomes the section's own name, quoted", () => {
    expect(mergeText("Clasament ({{results}})", resultsMergeValues("ro"))).toBe("Clasament („Clasament”)");
    expect(mergeText("Ranking ({{results}})", resultsMergeValues("en"))).toBe("Ranking (“Results”)");
    expect(resultsClause("ro")).toBe(`„${ro.Event.results.title}”`);
    expect(resultsClause("en")).toBe(`“${en.Event.results.title}”`);
  });
});

describe("§1153 the names leave with the list; the ranking stays, by race number", () => {
  const sectionOf = (body: LegalDocumentBody, number: string) => body.sections.find((section) => section.heading?.startsWith(`${number}.`))!.paragraphs.join("\n");

  it("names {{resultsByNumber}} beside {{results}} in both languages, once, so approving the platform's notice is what keeps the ranking on the page", () => {
    for (const body of [privacyNoticeRo, privacyNoticeEn]) {
      expect(describesResultsByNumber(body)).toBe(true);
      expect(text(body).split("{{resultsByNumber}}")).toHaveLength(2);
      expect(sectionOf(body, "4")).toContain("{{resultsByNumber}}");
    }
    // The terms send the reader to the notice: they never carry the second marker.
    for (const body of [termsRo, termsEn]) expect(mergeFieldsIn(body).has(RESULTS_BY_NUMBER_MERGE_FIELD)).toBe(false);
  });

  it("needs both markers: a notice naming one alone closes the whole ranking with the list, as every notice approved before did", () => {
    for (const marker of ["{{results}}", "{{resultsByNumber}}"]) {
      expect(describesResultsByNumber(JSON.parse(JSON.stringify(privacyNoticeRo).split(marker).join(""))), marker).toBe(false);
    }
    // Taking the new one out leaves the older gate as it was: the results are still described.
    expect(describesResults(JSON.parse(JSON.stringify(privacyNoticeRo).split("{{resultsByNumber}}").join("")))).toBe(true);
    expect(describesResultsByNumber(null)).toBe(false);
  });

  it("says that no name stays, on which ground, for how long, and that the person may object — in both languages", () => {
    expect(sectionOf(privacyNoticeRo, "4")).toContain("Numele dispar singure din clasament odată cu lista publică, în același termen.");
    expect(sectionOf(privacyNoticeRo, "4")).toContain("fără niciun nume: fiecare alergător apare doar ca {{resultsByNumber}}, cu loc, timp și categorie (interes legitim, art. 6(1)(f) GDPR");
    expect(sectionOf(privacyNoticeRo, "7")).toContain("clasamentul fără nume rămâne acolo până la aceeași ștergere");
    expect(sectionOf(privacyNoticeRo, "8")).toContain("clasamentul fără nume");
    expect(sectionOf(privacyNoticeEn, "4")).toContain("The names leave the results by themselves with the public list, within the same period.");
    expect(sectionOf(privacyNoticeEn, "4")).toContain("with no name at all: every runner appears only as {{resultsByNumber}}, with place, time and category (legitimate interest, art. 6(1)(f) GDPR");
    expect(sectionOf(privacyNoticeEn, "7")).toContain("the results without names stay there until the same deletion");
    expect(sectionOf(privacyNoticeEn, "8")).toContain("results without names");
  });

  it("fills the field with what the page prints in a name's place, and explains it in the legal editor's legend", () => {
    expect(resultsByNumberClause("ro")).toBe("„Participant #numărul de concurs”");
    expect(resultsByNumberClause("en")).toBe("“Participant #race number”");
    expect(mergeText("ca {{resultsByNumber}}", resultsMergeValues("ro"))).toBe("ca „Participant #numărul de concurs”");
    expect(MERGE_FIELDS).toContain(RESULTS_BY_NUMBER_MERGE_FIELD);
    const entry = DECLARATION_TOKENS.find((token) => token.token === "{{resultsByNumber}}");
    expect(entry?.example).toEqual({ ro: resultsByNumberClause("ro"), en: resultsByNumberClause("en") });
    for (const catalogue of [ro, en]) expect(catalogue.Admin.legal.tokens.resultsByNumber.length).toBeGreaterThan(20);
  });
});

describe("§808 the terms and the retention say the same", () => {
  it("names {{results}} in the terms in both languages, and no longer promises to ask separately: the terms gate the publishing too", () => {
    expect(describesResults(termsRo)).toBe(true);
    expect(describesResults(termsEn)).toBe(true);
    expect(text(termsRo)).not.toContain("te vom întreba separat");
    expect(text(termsEn)).not.toContain("we will ask you separately");
    // The notice and the terms are two texts: one naming it does not open the other.
    expect(describesResults(JSON.parse(JSON.stringify(termsRo).replace("{{results}}", "")))).toBe(false);
  });

  it("has a line in section 7 for how long the results stay — with the race's registrations, three years — in both languages, and says registrants of an older notice appear by number", () => {
    const section7 = (body: LegalDocumentBody) => (body.sections.find((section) => section.heading?.startsWith("7.")) as { paragraphs: string[] }).paragraphs.join("\n");
    expect(section7(privacyNoticeRo)).toContain("Clasamentul unei curse");
    expect(section7(privacyNoticeRo)).toContain("trei ani de la cursă");
    expect(section7(privacyNoticeEn)).toContain("A race's results");
    expect(section7(privacyNoticeEn)).toContain("three years from the race");
    expect(text(privacyNoticeRo)).toContain("sub o versiune mai veche a acestei note, care nu descria clasamentul, apari în el doar cu numărul");
    expect(text(privacyNoticeEn)).toContain("older version of this notice, which did not describe the results, you appear in them only by number");
  });
});

describe("§808 a notice that does not name it", () => {
  it("does not describe the results: an older notice, a text with the marker taken out, anything that is not a body", () => {
    expect(describesResults({ sections: [{ heading: "4. Lista publică", paragraphs: ["Rezultate cu nume nu publicăm încă."] }] })).toBe(false);
    expect(describesResults(JSON.parse(JSON.stringify(privacyNoticeRo).replace("{{results}}", "")))).toBe(false);
    expect(describesResults("not a body")).toBe(false);
    expect(describesResults(null)).toBe(false);
  });
});

describe("§808 the field is known and explained", () => {
  it("is in the merge fields and in the legal editor's legend, with a sentence in both languages", () => {
    expect(MERGE_FIELDS).toContain(RESULTS_MERGE_FIELD);
    const entry = DECLARATION_TOKENS.find((token) => token.token === "{{results}}");
    expect(entry?.messageKey).toBe("results");
    expect(entry?.example.ro).toBe(resultsClause("ro"));
    expect(entry?.example.en).toBe(resultsClause("en"));
    expect(ro.Admin.legal.tokens.results.length).toBeGreaterThan(20);
    expect(en.Admin.legal.tokens.results.length).toBeGreaterThan(20);
  });

  it("is a row on /admin/tasks with steps in both languages", () => {
    expect(ownerTasks).toBeTypeOf("function");
    for (const catalogue of [ro, en]) {
      const item = catalogue.Admin.tasks.items.resultsNotice;
      expect(item.title && item.todo && item.done).toBeTruthy();
      expect(item.how.join("\n")).toContain("/admin/legal");
    }
  });

  it("has a second row for the terms, with steps in both languages", () => {
    for (const catalogue of [ro, en]) {
      const item = catalogue.Admin.tasks.items.resultsTerms;
      expect(item.title && item.todo && item.done && item.how.length > 0).toBeTruthy();
      expect(item.how.join("\n")).toContain("/admin/legal");
    }
  });
});
