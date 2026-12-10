import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * BR-REQ-070-04, `DECISIONS.md` §1099 (reversing §679) — the owner, 2026-12-10: «pune acest newsletter sus pe pagina
 * de contact». On `/contact` the newsletter's box is the page's first section, right under the intro; «Spune-ne ceva»
 * (when offered), the form and «Contact direct» follow, and the club's identity line (§565) stays the last line.
 * Source-level, like `density-pass-360.test.ts`: the order in the page's JSX is the order on the page, the sections
 * being siblings in one column.
 */
const page = readFileSync("src/app/[locale]/contact/page.tsx", "utf8").replace(/\r\n/g, "\n");
const box = readFileSync("src/modules/newsletter/ui/NewsletterSignup.tsx", "utf8").replace(/\r\n/g, "\n");
const body = page.slice(page.indexOf("export default async function ContactPage"));
const jsx = body.slice(body.indexOf("return ("));

describe("BR-REQ-070-04 the contact page's sections, in order (§1099)", () => {
  it("draws the newsletter, then «Spune-ne ceva» (when offered), then the form, then «Contact direct», then the identity line", () => {
    // «Spune-ne ceva» before the form when offered (§746, amending §721), «Contact direct» under the form (§721, amending §698).
    expect(page).toContain("id={FEEDBACK_SECTION_ID}");
    const h1 = jsx.indexOf('variant="h1"');
    const newsletter = jsx.indexOf("<NewsletterSignup");
    const feedback = jsx.indexOf("{feedbackSection}");
    const form = jsx.indexOf("<form action={submitContactAction}>");
    const ways = jsx.indexOf('data-testid="contact-ways"');
    const identity = jsx.indexOf('<ClubIdentity place="contact" />');
    for (const [name, at] of Object.entries({ h1, newsletter, feedback, form, ways, identity })) expect(at, name).toBeGreaterThan(-1);
    expect(h1).toBeLessThan(newsletter);
    expect(newsletter).toBeLessThan(feedback);
    expect(feedback).toBeLessThan(form);
    expect(form).toBeLessThan(ways);
    expect(ways).toBeLessThan(identity);
  });

  it("draws nothing but the title and its intro above the newsletter's box", () => {
    const above = jsx.slice(jsx.indexOf('variant="h1"'), jsx.indexOf("<NewsletterSignup"));
    expect(above).not.toMatch(/component="section"|<section\b|<form\b|<Button\b|\{feedbackSection\}/);
  });

  it("gives the first section no rule and every section under it the one rule", () => {
    const openingTag = (testId: string) => {
      const at = body.indexOf(`data-testid="${testId}"`);
      expect(at, testId).toBeGreaterThan(-1);
      // From the `<Box` that carries the id to the first `>` after it: the tag's own attributes.
      return body.slice(body.lastIndexOf("<Box", at), body.indexOf(">", at) + 1);
    };
    // The newsletter's box is the page's head: no rule above it, wherever it is drawn.
    const section = box.slice(box.indexOf('data-testid="newsletter-section"'), box.indexOf(">", box.indexOf('data-testid="newsletter-section"')));
    expect(section).not.toMatch(/borderTop|mt:|pt:/);
    // Under it, «Spune-ne ceva» and the form open with the rule; each is the head, with none, when nothing is above it.
    expect(openingTag("feedback-section")).toContain("sx={newsletterOffered ? SECTION_SX : undefined}");
    expect(openingTag("contact-form-section")).toContain("sx={newsletterOffered || feedbackOpen ? SECTION_SX : undefined}");
    expect(openingTag("contact-ways")).toContain("sx={SECTION_SX}");
  });
});
