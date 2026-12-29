import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `DECISIONS.md` §1099 (2026-12-10, reversing §292) — the owner: «Si scrisul ala Facon nu mai are rost... practic avem
 * acel scris custom noi». The logo «V2» carries the club's own lettering, so the kit-face wordmark that headed the
 * listing, the calendar and the contact page since 2026-09-22 is drawn nowhere.
 *
 * Source-level, like `events/card-excerpt.test.ts`: the pages need a database to render, and the rule is about
 * which files carry one line. What it pins:
 *   - the component is gone and no `.tsx` under `src/` draws the wordmark — bringing it back is a decision;
 *   - the three pages it headed keep exactly one `<h1>` each.
 * The face itself stays loaded: the calendar picture draws with it (`calendar-image-fonts.ts`).
 */

const SRC = path.join(process.cwd(), "src");

/** The pages the wordmark headed, as directories under `src/app/[locale]`. */
const FORMER_PAGES = ["events", "calendar", "contact"];

/** Every `.tsx` under `src/`, as `src`-relative POSIX paths, on Windows and Linux alike. */
function sourceFiles(): string[] {
  return readdirSync(SRC, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith(".tsx"))
    .map((file) => file.split(path.sep).join("/"));
}

function read(relative: string): string {
  return readFileSync(path.join(SRC, relative), "utf8");
}

describe("§1099 no page draws the kit-face wordmark (2026-12-10)", () => {
  it("has no component, and nothing under src/ draws it", () => {
    expect(existsSync(path.join(SRC, "shared/ui/Wordmark.tsx"))).toBe(false);
    const drawing = sourceFiles().filter((file) => /<Wordmark\b|data-testid="wordmark"|\bWORDMARK\b/.test(read(file)));
    expect(drawing).toEqual([]);
  });

  it.each(FORMER_PAGES)("%s: keeps its one <h1>", (dir) => {
    const source = read(`app/[locale]/${dir}/page.tsx`);
    expect(source.match(/variant="h1"/g)).toHaveLength(1);
    expect(source).not.toMatch(/component="h1"/);
  });
});
