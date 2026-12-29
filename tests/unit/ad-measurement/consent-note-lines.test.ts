import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

vi.mock("next/navigation", () => ({ usePathname: () => "/ro/evenimente" }));
// The server draws no note (§1111), and there is no browser here: the store answers as a visitor's does before any answer.
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}));

const { default: AdConsent } = await import("@/modules/ad-measurement/ui/AdConsent");

/**
 * The note comes after the page's scripts. As one paragraph it was the largest text on a phone's screen, so the page counted as
 * shown only then (`AGENTS.md` §20's 2.5 seconds; 3.8 to 4.6 measured on 2026-12-27, 0.8 to 0.9 with the lines apart).
 */
describe("§1147 the consent note never counts as the page's largest text", () => {
  it.each([
    ["ro", ro.AdConsent],
    ["en", en.AdConsent],
  ])("is drawn as short lines, each a block of its own (%s)", (_locale, words) => {
    const markup = renderToStaticMarkup(createElement(AdConsent, { tagId: "AW-1", privacyHref: "/ro/confidentialitate", words }));

    const blocks = [...markup.matchAll(/<p[^>]*>([^<]*)<\/p>/g)].map((match) => match[1]);
    expect(blocks).toEqual(words.text.split("\n"));
    expect(blocks).toHaveLength(3);
    // Three rows of a 360-pixel phone at most; the whole paragraph took five.
    for (const block of blocks) expect(block.length, block).toBeLessThanOrEqual(95);
    expect(markup).toContain(`href="/ro/confidentialitate"`);
  });
});
