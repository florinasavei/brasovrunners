import { describe, expect, it } from "vitest";
import { earlyFoldScript, NOTICE_FOLDED_KEY, noticeMark } from "@/shared/ui/site-notice-memory";

/**
 * §1080 — «Anunț fixat» stays folded in the browser that folded it: the notice's mark, which a changed notice does not share,
 * and the script that folds it where the parser meets it, before the first paint, only for the very notice this browser folded.
 */
const BODY = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Textul anunțului." }] }] };

/** The script run against a fold that arrived open, with what this browser's storage holds — or a storage that throws. */
function foldOpenAfter(script: string, stored: string | null | Error): boolean {
  const fold = { open: true };
  const title = { closest: (selector: string) => (selector === "details" ? fold : null) };
  const document = { getElementById: (id: string) => (id === "site-notice-title" ? title : null) };
  const localStorage = {
    getItem: (key: string) => {
      if (stored instanceof Error) throw stored;
      return key === NOTICE_FOLDED_KEY ? stored : null;
    },
  };
  new Function("document", "localStorage", script)(document, localStorage);
  return fold.open;
}

describe("§1080 «Anunț fixat» folded stays folded", () => {
  it("marks a notice by its title and its text: the same notice the same mark, a changed one another", () => {
    const mark = noticeMark("Titlu", BODY);
    expect(noticeMark("Titlu", structuredClone(BODY))).toBe(mark);
    expect(noticeMark("Alt titlu", BODY)).not.toBe(mark);
    expect(noticeMark("Titlu", { ...BODY, content: [] })).not.toBe(mark);
    expect(mark).toMatch(/^[0-9a-z]+$/);
  });

  it("folds the notice before the first paint only where this browser folded this very notice", () => {
    const mark = noticeMark("Titlu", BODY);
    const script = earlyFoldScript("site-notice-title", mark);
    expect(foldOpenAfter(script, mark)).toBe(false);
    // Another notice folded, or none: it arrives as the club set it.
    expect(foldOpenAfter(script, noticeMark("Alt titlu", BODY))).toBe(true);
    expect(foldOpenAfter(script, null)).toBe(true);
    // A storage the browser refuses (a private window, blocked site data) changes nothing and breaks nothing.
    expect(foldOpenAfter(script, new Error("SecurityError"))).toBe(true);
  });

  it("writes nothing into the page but the title's id and the mark, as JSON strings", () => {
    const script = earlyFoldScript("site-notice-title", "abc123");
    expect(script).toContain('getElementById("site-notice-title")');
    expect(script).toContain('==="abc123"');
    expect(script).not.toMatch(/<\/script/i);
  });
});
