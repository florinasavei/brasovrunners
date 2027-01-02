import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { changedKeys, roadOf, whyLong } from "../../../scripts/screens-only.mjs";

/**
 * §1197 — which road a change takes to production. A change of what a person sees is published before its browser tests, which
 * then run on `main`; the owner's yes is for words, colours and layout, and never for what touches registrations, emails,
 * the database or the legal texts (BR-REQ-090-02). So every file nobody named a screen has to come out `long`.
 */
const sides = (before: string | null, after: string | null) => (side: "before" | "after") => (side === "before" ? before : after);
/** A file changed by one line that means nothing to the rule. */
const touched = (file: string, text = "export const a = 1;\n") => whyLong(file, sides(text, `${text}// another line\n`));

describe("§1197 what is a screen", () => {
  it.each([
    "src/theme/brand.ts",
    "src/theme/density.ts",
    "src/shared/ui/SectionFold.tsx",
    "src/shared/ui/SiteHeader.tsx",
    "src/modules/training/ui/DayLine.tsx",
    "src/modules/content/gallery/ui/GallerySubNav.tsx",
    "src/modules/events/ui/calendar-tone-sx.ts",
    "src/app/[locale]/gallery/page.tsx",
    "src/app/[locale]/members-area/races/page.tsx",
    "public/brand/logo.svg",
    "tests/e2e/gallery.spec.ts",
    "docs/WHERE-THINGS-LIVE.md",
    "CHANGELOG.md",
    ".release/feat-x.json",
  ])("%s is one", (file) => {
    expect(touched(file)).toBeNull();
  });

  it.each([
    "src/db/schema/staff-users.ts",
    "src/db/migrations/0001_x.sql",
    "src/theme/pdf/fonts.ts",
    "src/modules/training/repository.ts",
    "src/modules/training/workout-words.ts",
    "src/modules/registrations/ui/RegistrationForm.tsx",
    "src/modules/notifications/ui/EmailJournal.tsx",
    "src/modules/legal-documents/templates/privacy-notice.ts",
    "src/modules/a-new-one/ui/Anything.tsx",
    "src/app/[locale]/layout.tsx",
    "src/app/[locale]/members-area/races/actions.ts",
    "src/app/[locale]/legal/privacy/page.tsx",
    "src/app/[locale]/admin/legal/new/page.tsx",
    "src/app/[locale]/sign-in/page.tsx",
    "src/app/api/health/route.ts",
    "src/i18n/routing.ts",
    "scripts/ship.mjs",
    ".github/workflows/docs-check.yml",
    "package.json",
    "next.config.ts",
    "club/club.json",
    "public/sw.js",
  ])("%s is not", (file) => {
    expect(touched(file)).not.toBeNull();
  });

  it("keeps a shared piece that runs in the browser: every form is made of them, the registration's too", () => {
    expect(touched("src/shared/ui/SubmitButton.tsx", '"use client";\nexport default 1;\n')).toBe("a shared piece that runs in the browser");
    // A module's own island is its own screen's.
    expect(touched("src/modules/training/ui/DayFieldIsland.tsx", '"use client";\nexport default 1;\n')).toBeNull();
  });

  it("keeps a screen that draws from the registrations or the emails, whichever side of the change does", () => {
    const draws = 'import { a } from "@/modules/registrations/domain/race-number";\n';
    const plain = "export default 1;\n";
    for (const [before, after] of [
      [draws, `${draws}// x\n`],
      [draws, plain],
      [plain, draws],
    ]) {
      expect(whyLong("src/modules/events/ui/StartList.tsx", sides(before, after))).toBe("draws from registrations");
    }
  });

  it("keeps a page whose door, way out or press changed, and lets its looks change", () => {
    const page = 'import { saveAction } from "./actions";\nconst who = await requireStaff(["ADMINISTRATOR"]);\nif (!who) notFound();\nreturn <p>one</p>;\n';
    const file = "src/app/[locale]/admin/gallery/new/page.tsx";
    expect(whyLong(file, sides(page, page.replace("one", "two")))).toBeNull();
    for (const changed of [page.replace('["ADMINISTRATOR"]', '["ADMINISTRATOR", "VOLUNTEER"]'), page.replace("if (!who) notFound();\n", ""), page.replace("{ saveAction }", "{ saveAction, eraseAction }")]) {
      expect(whyLong(file, sides(page, changed))).toBe("who may open it, where it sends, or what a press calls");
    }
    // A new page has a door of its own, and a page taken away loses one.
    expect(whyLong(file, sides(null, page))).not.toBeNull();
    expect(whyLong(file, sides(page, null))).not.toBeNull();
  });
});

describe("§1197 the words", () => {
  const ro = { Training: { title: "Antrenamente", days: ["luni", "marți"] }, Registration: { title: "Înscriere" }, Admin: { emails: { title: "Emailuri" }, legal: { tokens: { a: "x" } } } };
  const changed = (change: (words: typeof ro) => void) => {
    const words = structuredClone(ro);
    change(words);
    return whyLong("messages/ro.json", sides(JSON.stringify(ro), JSON.stringify(words)));
  };

  it("names the keys that changed, a list as one", () => {
    const words = structuredClone(ro);
    words.Training.days[1] = "marti";
    words.Admin.emails.title = "Mesaje";
    expect(changedKeys(ro, words)).toEqual(["Training.days", "Admin.emails.title"]);
  });

  it("lets a screen's words change, and keeps those of a registration, an email or a legal text", () => {
    expect(changed((w) => void (w.Training.title = "Alergări"))).toBeNull();
    expect(changed((w) => void (w.Registration.title = "Participare"))).toContain("Registration.title");
    expect(changed((w) => void (w.Admin.emails.title = "Mesaje"))).toContain("Admin.emails.title");
    expect(changed((w) => void (w.Admin.legal.tokens.a = "y"))).toContain("Admin.legal.tokens.a");
  });
});

describe("§1197 the road of a whole change", () => {
  const read = (side: "before" | "after", file: string) => (side === "before" ? `old ${file}` : `new ${file}`);

  it("is for screens only when every file is one, and names those that are not", () => {
    expect(roadOf(["src/theme/brand.ts", "tests/unit/a.test.ts"], read)).toEqual({ road: "screens", reasons: [] });
    expect(roadOf(["src/theme/brand.ts", "src/proxy.ts"], read)).toEqual({ road: "long", reasons: ["src/proxy.ts: not a screen"] });
    expect(roadOf([], read).road).toBe("long");
  });

  it("runs the tests first when they are all that changed, and lets the documents alone be published", () => {
    expect(roadOf(["tests/e2e/gallery.spec.ts", "docs/DEVELOPMENT.md"], read)).toEqual({ road: "long", reasons: ["only tests changed, so they run first"] });
    expect(roadOf(["docs/DEVELOPMENT.md", "README.md"], read).road).toBe("screens");
    // A landing writes the new baseline into a test too, and that is no change of it.
    const landed = (side: "before" | "after", file: string) => (file.startsWith("tests/") ? `"BR-V9.${side === "before" ? 1 : 2}-2031-01-02"` : read(side, file));
    expect(roadOf(["docs/DEVELOPMENT.md", "tests/unit/events/event-json.test.ts"], landed).road).toBe("screens");
  });

  it("does not take a landing's new baseline for a change", () => {
    const at = (version: string) => `// yarn ship 163 BR-V${version}-2031-01-02\nrun();\n`;
    expect(whyLong("scripts/ship.mjs", sides(at("9.1"), at("9.2")))).toBeNull();
    expect(whyLong("scripts/ship.mjs", sides(at("9.1"), at("9.2").replace("run()", "stop()")))).toBe("not a screen");
  });
});

describe("§1197 docs-check.yml: the road for screens", () => {
  const workflow = readFileSync(".github/workflows/docs-check.yml", "utf8").replace(/\r\n/g, "\n");
  const gate = workflow.slice(workflow.indexOf("\n  tested-tree:\n"), workflow.indexOf("\n  checks:\n"));

  it("asks the copy of the branch the change goes into, about a merge alone, and takes no answer for the long road", () => {
    expect(gate).toContain('git show "HEAD^1:scripts/screens-only.mjs" > "$RUNNER_TEMP/screens-only.mjs" 2>/dev/null && git rev-parse -q --verify "HEAD^2"');
    expect(gate).toContain('node "$RUNNER_TEMP/screens-only.mjs" "HEAD^1" HEAD > "$RUNNER_TEMP/road.txt" || echo long > "$RUNNER_TEMP/road.txt"');
    expect(gate).not.toContain("node scripts/screens-only.mjs");
    expect(gate).toContain("fetch-depth: 2");
  });

  it("is closed while main's newest finished run is not green", () => {
    expect(gate).toContain("actions/workflows/docs-check.yml/runs?branch=main&event=push&status=completed&per_page=1");
    expect(gate).toContain('elif [ "$published" != "success" ]; then');
  });

  it("leaves the browser tests out everywhere but on main, and never out of a run asked for by hand", () => {
    const later = gate.slice(gate.indexOf('if [ "$road" != "screens" ]; then'));
    expect(later).toMatch(/elif \[ "\$GITHUB_EVENT_NAME" = "push" \] && \[ "\$GITHUB_REF" = "refs\/heads\/main" \]; then\n\s+echo [^\n]+\n\s+else\n\s+echo "later=true"/);
    expect(gate.match(/later=true/g)).toHaveLength(1);
    expect(gate.indexOf('if [ "$FULL" = "true" ]')).toBeLessThan(gate.indexOf("later=true"));
  });

  it("runs the static half whole on both roads: the two parts are `yarn check:static`, word for word", () => {
    const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;
    const part = (name: string) => new RegExp(`- run: (yarn [^\\n]+)\\n {8}if: matrix\\.part == '${name}'\\n`).exec(workflow)?.[1];
    expect(part("all")).toBe("yarn check:static");
    expect(`${part("types")} && ${part("lint")}`).toBe(scripts["check:static"]);
  });
});
