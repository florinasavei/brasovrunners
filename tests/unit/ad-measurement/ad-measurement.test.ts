import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { adTagAllowedOn } from "@/modules/ad-measurement/domain/pages";
import { adGroupRunDeclarationClause, adMeasurementClause, adMeasurementMergeValues, adRsvpClause } from "@/modules/ad-measurement/notice-words";
import { describesAdGroupRunDeclaration, describesAdMeasurement, describesAdRsvp, isMergeField, mergeText } from "@/modules/legal-documents/domain/merge-fields";
import { privacyNoticeEn, privacyNoticeRo } from "@/modules/legal-documents/templates/privacy-notice";
import { DECLARATION_TOKENS } from "@/modules/legal-documents/templates/tokens";

/**
 * §1111 — the club's Google Ads measurement (Google Ad Grants): a consent banner, Google's tag only after «Accept», one
 * «Înscriere trimisă» per form sent, and none of it before the privacy notice in force names `{{adMeasurement}}`.
 */
const text = (paragraph: string) => ({ sections: [{ paragraphs: [paragraph] }] });
const paragraphs = (body: typeof privacyNoticeRo) => body.sections.flatMap((section) => section.paragraphs);

describe("§1111 the privacy notice's marker for the club's Google Ads measurement", () => {
  it("is a merge field the platform's notice carries in both languages, and the legend lists", () => {
    expect(isMergeField("adMeasurement")).toBe(true);
    expect(describesAdMeasurement(privacyNoticeRo)).toBe(true);
    expect(describesAdMeasurement(privacyNoticeEn)).toBe(true);
    const legend = DECLARATION_TOKENS.find((entry) => entry.token === "{{adMeasurement}}");
    expect(legend?.example).toEqual({ ro: adMeasurementClause("ro"), en: adMeasurementClause("en") });
    expect(ro.Admin.legal.tokens.adMeasurement).not.toBe("");
    expect(en.Admin.legal.tokens.adMeasurement).not.toBe("");
  });

  it("is off for a text that does not name it — the gate for the banner", () => {
    expect(describesAdMeasurement(text("Fără analiză de trafic, reclame sau urmărire."))).toBe(false);
    expect(describesAdMeasurement(text("{{gmailFallback}}"))).toBe(false);
    expect(describesAdMeasurement(text("{{adMeasurements}}"))).toBe(false);
    expect(describesAdMeasurement("not a body")).toBe(false);
    expect(describesAdMeasurement(text("Din {{ adMeasurement }}."))).toBe(true);
  });

  it("is filled with the footer link's own words, quoted, so the approved text names the link on the page", () => {
    expect(adMeasurementClause("ro")).toBe(`„${ro.AdConsent.label}”`);
    expect(adMeasurementClause("en")).toBe(`“${en.AdConsent.label}”`);
    for (const [locale, body] of [["ro", privacyNoticeRo], ["en", privacyNoticeEn]] as const) {
      const all = paragraphs(body).map((paragraph) => mergeText(paragraph, adMeasurementMergeValues(locale))).join(" ");
      expect(all).toContain(adMeasurementClause(locale));
      expect(all).not.toContain("{{adMeasurement}}");
    }
  });

  it("says in section 10 what Google receives after «Accept», what it never does, and where the tag never loads", () => {
    const [ro10] = paragraphs(privacyNoticeRo).filter((paragraph) => paragraph.includes("{{adMeasurement}}"));
    const [en10] = paragraphs(privacyNoticeEn).filter((paragraph) => paragraph.includes("{{adMeasurement}}"));
    expect(privacyNoticeRo.sections.find((section) => section.paragraphs.includes(ro10))?.heading).toBe("10. Cookie-uri și date tehnice");
    expect(privacyNoticeEn.sections.find((section) => section.paragraphs.includes(en10))?.heading).toBe("10. Cookies and technical data");
    for (const words of ["Google Ad Grants", "„Accept”", "„Refuz”", "Google Ireland Ltd.", "niciodată numele", "operator independent", "legăturile din e-mailuri", "art. 6(1)(a) GDPR"]) {
      expect(ro10).toContain(words);
    }
    for (const words of ["Google Ad Grants", "“Accept”", "“Refuse”", "Google Ireland Ltd.", "never the name", "independent controller", "the links in emails", "art. 6(1)(a) GDPR"]) {
      expect(en10).toContain(words);
    }
    // The section's opening no longer says «no advertising» outright, now that one is asked for.
    expect(paragraphs(privacyNoticeRo).join(" ")).not.toContain("Fără analiză de trafic, reclame sau urmărire.");
    expect(paragraphs(privacyNoticeEn).join(" ")).not.toContain("No traffic analytics, advertising or tracking.");
  });

  it("names on the banner the same two answers the notice names", () => {
    expect(ro.AdConsent.accept).toBe("Accept");
    expect(ro.AdConsent.refuse).toBe("Refuz");
    expect(en.AdConsent.accept).toBe("Accept");
    expect(en.AdConsent.refuse).toBe("Refuse");
  });
});

describe("§1111 where the Google Ads tag may load", () => {
  it("may load on the club's public pages, an event's page and its register form", () => {
    for (const path of ["/ro/evenimente", "/en/events", "/ro/evenimente/cros-2027", "/ro/evenimente/cros-2027/inscriere", "/en/events/cross-2027/register", "/ro/despre-noi", "/ro", "/en"]) {
      expect(adTagAllowedOn(path), path).toBe(true);
    }
  });

  it("never loads on a page an email's link opens, nor on what follows from one (AGENTS.md §12.8)", () => {
    for (const path of [
      "/ro/inregistrari/confirmare/abc123",
      "/en/registrations/confirm/abc123",
      "/en/registrations/manage/abc123",
      "/ro/inscrieri/ale-mele",
      "/ro/inscrieri/ale-mele/abc123",
      "/en/registrations/mine/abc123",
      "/ro/vin/abc123",
      "/en/coming/abc123",
      "/ro/noutati/abonament/abc123",
      "/en/newsletter/confirm/abc123",
    ]) {
      expect(adTagAllowedOn(path), path).toBe(false);
    }
  });

  it("never loads in the backoffice, the members' zone or the sign-in", () => {
    for (const path of ["/ro/admin", "/ro/admin/registrations", "/en/admin/seo", "/ro/zona-membri", "/en/members-area", "/ro/autentificare"]) {
      expect(adTagAllowedOn(path), path).toBe(false);
    }
  });
});

describe("§1117 a group run's signed declaration as the Google Ads conversion", () => {
  it("is a merge field the platform's notice carries beside {{adMeasurement}} in both languages, and the legend lists", () => {
    expect(isMergeField("adGroupRunDeclaration")).toBe(true);
    expect(describesAdGroupRunDeclaration(privacyNoticeRo)).toBe(true);
    expect(describesAdGroupRunDeclaration(privacyNoticeEn)).toBe(true);
    for (const body of [privacyNoticeRo, privacyNoticeEn]) {
      const [paragraph] = paragraphs(body).filter((each) => each.includes("{{adGroupRunDeclaration}}"));
      expect(paragraph).toContain("{{adMeasurement}}");
    }
    const legend = DECLARATION_TOKENS.find((entry) => entry.token === "{{adGroupRunDeclaration}}");
    expect(legend?.example).toEqual({ ro: adGroupRunDeclarationClause("ro"), en: adGroupRunDeclarationClause("en") });
    expect(ro.Admin.legal.tokens.adGroupRunDeclaration).not.toBe("");
    expect(en.Admin.legal.tokens.adGroupRunDeclaration).not.toBe("");
  });

  it("is off for a notice approved before it existed, and for one naming it without the measurement", () => {
    expect(describesAdGroupRunDeclaration(text("{{adMeasurement}}"))).toBe(false);
    expect(describesAdGroupRunDeclaration(text("{{adGroupRunDeclaration}}"))).toBe(false);
    expect(describesAdGroupRunDeclaration(text("{{adMeasurement}} {{adGroupRunDeclaration}}"))).toBe(true);
  });

  it("is filled with the signing button's own words, quoted, and says Google learns only that one was signed", () => {
    expect(adGroupRunDeclarationClause("ro")).toBe(`„${ro.Event.groupRunDeclaration.button}”`);
    expect(adGroupRunDeclarationClause("en")).toBe(`“${en.Event.groupRunDeclaration.button}”`);
    for (const [locale, body, words] of [["ro", privacyNoticeRo, "doar faptul că s-a trimis o înscriere, o declarație sau un răspuns"], ["en", privacyNoticeEn, "only the fact that a registration, a declaration or an answer was sent"]] as const) {
      const all = paragraphs(body).map((paragraph) => mergeText(paragraph, adMeasurementMergeValues(locale))).join(" ");
      expect(all).toContain(adGroupRunDeclarationClause(locale));
      expect(all).toContain(words);
      expect(all).not.toContain("{{adGroupRunDeclaration}}");
    }
  });

  it("may load the tag on a group run's signing page, where the «done» screen sends it", () => {
    for (const path of ["/ro/evenimente/happy-monday-2027-01-04/declaratie", "/en/events/happy-monday-2027-01-04/declaration"]) {
      expect(adTagAllowedOn(path), path).toBe(true);
    }
  });
});

describe("§1159 «Vin și eu!» as the Google Ads conversion", () => {
  it("is on only under a notice naming it beside the measurement and the declaration, as the platform's does", () => {
    expect(isMergeField("adRsvp")).toBe(true);
    expect(describesAdRsvp(privacyNoticeRo)).toBe(true);
    expect(describesAdRsvp(privacyNoticeEn)).toBe(true);
    expect(describesAdRsvp(text("{{adMeasurement}} {{adGroupRunDeclaration}}"))).toBe(false);
    expect(describesAdRsvp(text("{{adRsvp}}"))).toBe(false);
  });

  it("is filled with the button's own words, quoted", () => {
    expect(adRsvpClause("ro")).toBe(`„${ro.Event.rsvp.submit}”`);
    expect(adRsvpClause("en")).toBe(`“${en.Event.rsvp.submit}”`);
  });
});
