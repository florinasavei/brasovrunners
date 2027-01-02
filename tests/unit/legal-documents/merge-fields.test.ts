import { describe, expect, it } from "vitest";
import {
  asksForIdDocument,
  asksForMinorSignature,
  BLANK,
  isMergeField,
  MERGE_FIELDS,
  mergeFieldsIn,
  mergeLegalBody,
  mergeTextSegments,
  mergeText,
} from "@/modules/legal-documents/domain/merge-fields";
import { declarationTrailEn, declarationTrailRo } from "@/modules/legal-documents/templates/declaration";
import { LEGAL_TEMPLATES } from "@/modules/legal-documents/templates/catalogue";

/** `DECISIONS.md` §95 — the blanks of the club's declaration are named fields in one fixed text. */
describe("the declaration's merge fields", () => {
  it("fills every named field, and leaves a dotted blank where there is no value yet", () => {
    const text = "Subsemnatul/a {{participant}}, posesor al {{ idDocument }}, la {{event}} din {{eventDate}}.";
    expect(mergeText(text, { participant: "Ana Popescu", event: "Crosul", eventDate: "11 octombrie 2026" })).toBe(
      `Subsemnatul/a Ana Popescu, posesor al ${BLANK}, la Crosul din 11 octombrie 2026.`,
    );
    // An empty or whitespace value is no value.
    expect(mergeText("{{idDocument}}", { idDocument: "  " })).toBe(BLANK);
  });

  it("leaves an unknown name as written, so a typo shows rather than vanishes", () => {
    expect(mergeText("{{organizer}} and {{participant}}", { participant: "Ana" })).toBe("{{organizer}} and Ana");
  });

  it("merges a whole body, headings included, without touching the template", () => {
    const body = { sections: [{ heading: "For {{event}}", paragraphs: ["I, {{participant}}.", "No fields here."] }] };
    const merged = mergeLegalBody(body, { event: "Crosul", participant: "Ana" });
    expect(merged).toEqual({ sections: [{ heading: "For Crosul", paragraphs: ["I, Ana.", "No fields here."] }] });
    expect(body.sections[0].paragraphs[0]).toBe("I, {{participant}}.");
    // An unreadable body merges to nothing, as the renderer shows nothing.
    expect(mergeLegalBody("not a body", {})).toEqual({ sections: [] });
  });

  it("says which fields a text asks for — the form asks for an identity document only then", () => {
    expect([...mergeFieldsIn({ sections: [{ paragraphs: ["{{participant}} {{idDocument}}"] }] })]).toEqual(["participant", "idDocument"]);
    expect(mergeFieldsIn({ sections: [{ paragraphs: ["nothing"] }] }).size).toBe(0);
  });

  it("is used by the club's declaration in both languages, with the same fields", () => {
    const ro = mergeFieldsIn(declarationTrailRo);
    const en = mergeFieldsIn(declarationTrailEn);
    expect([...ro].sort()).toEqual([...en].sort());
    /*
      Since §330 the platform's text opens with the participant and their own document, and names
      the parent or guardian with theirs in a sentence of its own — a minor's declaration is signed
      by both. `{{declarant}}` and `{{idDocument}}` (§108, §95) stay fields every approved text may
      use; this template no longer needs them.
    */
    for (const field of ["participant", "participantIdDocument", "guardian", "guardianIdDocument", "event", "eventDate", "eventLocation"]) {
      expect(ro.has(field as (typeof MERGE_FIELDS)[number]), field).toBe(true);
    }
    expect(asksForIdDocument(declarationTrailRo)).toBe(true);
  });

  /** §330 — each signer's document is a field of its own, and naming any document asks for them. */
  it("knows the two newer document fields, and asks for documents when a text names any of the three", () => {
    for (const field of ["idDocument", "participantIdDocument", "guardianIdDocument"]) {
      expect(isMergeField(field), field).toBe(true);
      expect(asksForIdDocument({ sections: [{ paragraphs: [`CI {{${field}}}`] }] }), field).toBe(true);
    }
    expect(asksForIdDocument({ sections: [{ paragraphs: ["{{participant}} at {{event}}"] }] })).toBe(false);
    expect(asksForIdDocument("not a body")).toBe(false);
    // A value fills each; none is a blank, as every other field.
    expect(mergeText("{{participantIdDocument}} / {{guardianIdDocument}}", { participantIdDocument: "MP 654321", guardianIdDocument: "—" })).toBe("MP 654321 / —");
    expect(mergeText("{{guardianIdDocument}}", {})).toBe(BLANK);
  });

  /**
   * §330 — the production gate. A minor signs beside the parent, with the minor's own document,
   * only under a text that names `{{participantIdDocument}}`: the platform's template, in both
   * languages. A text the club approved before it — the parent declares with the parent's
   * document — does not, and a minor's declaration under it is signed by the parent alone.
   */
  describe("asksForMinorSignature", () => {
    const text = (paragraph: string) => ({ sections: [{ paragraphs: [paragraph] }] });

    it("is on when the text names the participant's own document, in either language", () => {
      expect(asksForMinorSignature(declarationTrailRo)).toBe(true);
      expect(asksForMinorSignature(declarationTrailEn)).toBe(true);
      expect(asksForMinorSignature(text("I, {{participant}}, holder of {{participantIdDocument}}."))).toBe(true);
      // Spaced inside the braces, as the merge reads it too.
      expect(asksForMinorSignature(text("CI {{ participantIdDocument }}"))).toBe(true);
      // In a heading as well as a paragraph: wherever the merge would fill it.
      expect(asksForMinorSignature({ sections: [{ heading: "Participant: {{participantIdDocument}}", paragraphs: ["No fields."] }] })).toBe(true);
    });

    it("is off for a text approved before two signatures, in either language", () => {
      // The pre-§330 template's shape: the declarant and the declarant's document.
      expect(asksForMinorSignature(text("Subsemnatul/a {{declarant}}, posesor/posesoare al actului de identitate {{idDocument}}, declar că particip la {{event}}."))).toBe(false);
      expect(asksForMinorSignature(text("I, {{declarant}}, holder of identity document {{idDocument}}, take part in {{event}}."))).toBe(false);
      // The parent's document alone is the declarant's anyway: it asks nothing of the minor.
      expect(asksForMinorSignature(text("{{guardian}}, {{guardianIdDocument}}"))).toBe(false);
      // Still asks for a document — the parent's — as it always did.
      expect(asksForIdDocument(text("{{declarant}} {{idDocument}}"))).toBe(true);
    });

    it("is off for a text with no fields at all, and for a body nobody can read", () => {
      expect(asksForMinorSignature(text("No blanks in this declaration."))).toBe(false);
      expect(asksForMinorSignature({ sections: [] })).toBe(false);
      expect(asksForMinorSignature("not a body")).toBe(false);
      expect(asksForMinorSignature(null)).toBe(false);
      // A misspelt field is not the field: it stays in the text as written, and asks nothing.
      expect(asksForMinorSignature(text("{{participantIdDoc}}"))).toBe(false);
    });
  });

  it("keeps only the club's four facts as placeholders in every template", () => {
    const allowed = new Set([
      "<DENUMIREA JURIDICĂ COMPLETĂ A CLUBULUI>",
      "<ADRESA SEDIULUI>",
      "<NUMĂR DE ÎNREGISTRARE / CUI>",
      "<EMAIL DE CONTACT>",
      "<THE CLUB'S FULL LEGAL NAME>",
      "<REGISTERED ADDRESS>",
      "<REGISTRATION NUMBER>",
      "<CONTACT EMAIL>",
    ]);
    for (const [key, locales] of Object.entries(LEGAL_TEMPLATES)) {
      for (const [locale, translation] of Object.entries(locales)) {
        const text = translation.body.sections.flatMap((section) => [section.heading ?? "", ...section.paragraphs]).join(" ");
        for (const placeholder of text.match(/<[A-ZĂÂÎȘȚ'][^>]*>/g) ?? []) {
          expect(allowed.has(placeholder), `${key} ${locale}: ${placeholder}`).toBe(true);
        }
        // Complete, and short (the owner: "the terms and the GDPR notice should be short"):
        // a real document, not an outline, and not a treatise either. The privacy notice has
        // its own ceiling since the GDPR transparency pass (§323; the owner: "we need to inform
        // people properly on how their data is used"): every item now carries its purpose, its
        // basis, who sees it and how long it stays, which is what art. 13 asks, and that is
        // about half as long again as the text it replaced. The declaration has its own since the
        // runner took ownership of the risks (§357; the owner: "wild animals, proper equipment
        // (shoes, headlamp for night running), falling, etc"): seven bullets and a sentence, about
        // two thousand characters, raised on purpose and no further. The notice's ceiling moved once
        // more, by a paragraph, when a group run's optional self-declaration had to be described (§393),
        // and once more for the counsel review (§418): where another person's data comes from (art.
        // 14), the fitness statement as health data, the processors' real locations, the incident
        // hold, restriction and the art. 12(3) extension. The declaration's moved with it: the
        // liability paragraph now says what it does not exclude, and the signature paragraph covers
        // both the link and the paper. The notice's moved once more, by a paragraph each, for the
        // newsletter (§445) and the team page's names and photographs (§459), by two sentences for
        // a group run's declaration signed once per series, the older version kept as evidence (§523),
        // and once more for the club members' accounts and their zone (§524), and by the second
        // review's retention sentence for a group run's declaration (§556).
        // The race declaration grew by the second review's dispute sentence (§556). The notice grew by a
        // paragraph for the offers and benefits, and a clause each in sections 6 and 7 (§562). The race
        // declaration grew once more, by seven sentences, when the inherent risks came to name death and the
        // claims for them were waived within the law's limits, the heirs and the minor's guardian included (§568). And once more by the list for partners (§570): a paragraph in section 5, the exception in 6, the retention in 7.
        // The terms have their own since §3 says when the club may refuse or cancel a registration (§618): one paragraph.
        // The notice grew once more when its history paragraph came to describe both modes of the waiting list (§646),
        // and by a paragraph in section 2 for the invitations by email (§647), and by one in section 5 for
        // «Spune-ne ceva», the anonymous forms and their confidential safety branch (§676).
        // And by one more in section 5 for the members' shop: what an order keeps, why, how long, payment off the site (§683).
        // And by one more in section 5 for the event volunteers, and a line in section 7 (§754).
        // And by the volunteers' minors in that paragraph: fourteen to seventeen, the guardian's boxes, why and how (§768).
        // And by two sentences in section 5 for the minor who signs a group run's declaration beside a parent (§769).
        // And the race declaration by five clauses and the typed name's sentence, the notice by the signature's trace in four paragraphs (§771).
        // And the notice by two paragraphs in section 4 for a race's published results: what they show, whose name, how long, and where the typed names go (§808).
        // And by two sentences in the same paragraph for a runner entered by hand, named only on the staff's record that they agreed (§810).
        // And the notice by one paragraph's sentences for the volunteers' public list: what the page shows, whose name, the basis, the withdrawal (§821).
        // And the volunteers' paragraph by one sentence for the club's invitation by email and a member's account filling the form (§820).
        // And the notice by four paragraphs for the answer «Vin!»: what the page publishes, what is kept and mailed, how long, and the remembered browser's two cookies (§811).
        // And the notice by the earlier answerers' sentences in the «Vin!» paragraph and the refusal's line in section 7 (§823).
        // And the notice by one sentence in that paragraph for a member answering from the members' zone with one press (§822).
        // And the notice by the member mark's four sentences in the same paragraph and a clause in section 5: «BVR» beside a shown name, the count, the claim, the withdrawal (§831).
        // And the notice by one paragraph in section 5 and a line in section 7 for the raffle's own sign-up: what a sign-up keeps, why, who sees it, how long, the withdrawal (§984).
        // And the notice by one sentence in section 4's public-list paragraph: the wish to appear by name told at the race-number desk, recorded, the person emailed the way back (§1017).
        // And the terms by the president who represents the association in section 1 and the club's name and signs in section 7 (§1060).
        // And the notice by one paragraph in section 10 for the club's Google Ads measurement, asked by a banner (§1111).
        // And the notice by section 6's clauses naming Microsoft Azure beside today's providers, each one's role before and after the move (§1125).
        // And the notice by one paragraph in section 10 on the counting of the site's visits, without cookies, and its words in sections 6, 7 and 8 (§1126).
        // And the notice by section 6's clause on the site's own move to Microsoft, with Warsaw beside Dublin (§1127).
        // And the notice by one sentence in section 10's paragraph on the visits: the page of the site that shows anybody some of the totals (§1134).
        // And the notice by one paragraph after that one: the town a visit comes from, found by Azure from the reader's address, which it then deletes, and the address beside Microsoft in section 6 (§1138).
        // And the notice by one paragraph in section 4 for the club's private archive of photographs, a clause in section 6 and one in section 7 (§1145).
        // And the notice by section 4's sentence on the ranking that stays by race number, and its words in sections 7 and 8 (§1153).
        // And the notice by one paragraph in section 5 and a line in section 7 for the members' training plans: what the coach reads, how long (§1162).
        // And the notice by one paragraph in section 5 and a line in section 7 for the members' races: theirs alone until they tick (§1162).
        // And the notice by one paragraph in section 12 for a request to become a member: what it keeps, who reads it, how long (§1165).
        // And the notice by a clause in three paragraphs of section 5: who takes a member's words out for a copy of their data, who else sees the shop's orders (§1167).
        // And the notice by one paragraph in section 5 and a line in section 7 for a member's own workouts: what they put in, that only they see it, how long (§1171).
        // And the notice by one paragraph in section 5 and a line in section 7 for a member's own Strava account: what is read of it, that only the link is kept, how long (§1172).
        // And the notice by one paragraph in section 5 and a line in section 7 for a member's own watch: what comes from it and is kept, what goes to it, whose it is then, how long (§1175).
        // And the notice by one paragraph in section 5 and a line in section 7 for a member's own page: what is on it, who may open it, the pictures, how long (§1176).
        // And the notice by section 6's two clauses on the site's photographs: at Microsoft, and what Cloudflare still has of them (§1186).
        // And the notice by sentences in two paragraphs of section 5: every sport of a member's Strava account, and their own workouts seen by a coach once ticked (§1195).
        // And the notice by two sentences in section 5's paragraph on a member's own page: the workouts on it once ticked, and a picture beside their name (§1196).
        // And the notice by four sentences in section 5's paragraph on a member's Strava account: what their own press puts under a run there (§1199).
        const ceiling = key === "EVENT_DECLARATION" || key === "EVENT_DECLARATION_ROAD" ? 11700 : key === "PRIVACY_NOTICE" ? 39500 + 1500 + 1000 + 1000 + 3500 + 500 + 600 + 1500 + 300 + 1200 + 1200 + 300 + 1600 + 600 + 1700 + 100 + 300 + 1000 + 500 + 400 + 1100 + 900 + 400 + 300 + 800 + 900 + 1800 + 1500 + 300 + 600 + 400 + 500 : key === "TERMS" ? 12000 + 600 : 11000;
        expect(text.length, `${key} ${locale}`).toBeGreaterThan(key === "EVENT_DECLARATION" ? 1500 : 2500);
        expect(text.length, `${key} ${locale}`).toBeLessThan(ceiling);
      }
    }
  });

  /**
   * §225 — the fill-ins are bold, so the merge has to say which span was one.
   *
   * The signer checks exactly the filled-in parts: their own name, their identity document,
   * the race and its date. Everything around them was approved once and reads the same for
   * everybody, which is why setting the two apart is worth a shape rather than a flat string.
   */
  it("says which spans came out of a field, and which are the approved words", () => {
    const segments = mergeTextSegments("Subsemnatul/a {{participant}} declar la {{event}}.", {
      participant: "Ana Popescu",
      event: "Crosul Tâmpei",
    });
    expect(segments).toEqual([
      { text: "Subsemnatul/a ", filled: false },
      { text: "Ana Popescu", filled: true },
      { text: " declar la ", filled: false },
      { text: "Crosul Tâmpei", filled: true },
      { text: ".", filled: false },
    ]);
  });

  it("marks an unfilled blank as filled too, because it is still the place somebody writes", () => {
    // On the blank form the desk prints, the emphasised parts are the gaps to write in.
    expect(mergeTextSegments("CI {{idDocument}}", {})).toEqual([
      { text: "CI ", filled: false },
      { text: BLANK, filled: true },
    ]);
  });

  it("leaves an unknown name written, and plain", () => {
    // Not a field, so not a blank anybody filled — it is the text's own words.
    expect(mergeTextSegments("see {{nonsense}} here", {})).toEqual([
      { text: "see {{nonsense}} here", filled: false },
    ]);
  });

  it("joins back to exactly what mergeText produces", () => {
    // The two cannot disagree about what a merge is: one is defined as the other, joined.
    const text = "{{participant}} at {{event}} on {{eventDate}}, {{nonsense}}.";
    const values = { participant: "Ana", event: "Cros" };
    expect(mergeTextSegments(text, values).map((s) => s.text).join("")).toBe(mergeText(text, values));
  });
});
