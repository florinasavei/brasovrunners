import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import DayTile from "@/modules/member-races/ui/DayTile";
import { WORKOUT_KINDS } from "@/modules/training/fields";
import KindMark from "@/modules/training/ui/KindMark";
import Panel from "@/shared/ui/Panel";
import { PANEL_GLYPHS } from "@/shared/ui/panel-glyphs";
import { WITHOUT_GLYPH } from "./glyph-allowlist";

/**
 * §521 — the owner, 2026-09-27: a glyph on every button and every fold header, on the public
 * site and in the backoffice. §498 did the public buttons and holds them with a hand-kept list
 * of public files (`tests/unit/events/conditions-fold-and-public-glyphs.test.ts`); this walks
 * **every** `.tsx` under `src/`, so a new component anywhere joins the rule without anybody
 * remembering to add it.
 *
 * Source-level, like §370's `server-element-props.test.ts` and §498's walk: the rule is about
 * what is written, and the TypeScript compiler API reads JSX without rendering it.
 *
 * - **Buttons:** every `Button`, `ButtonLink`, `SubmitButton`, `GlyphButton`, `GlyphButtonLink`,
 *   `GlyphSubmitButton`, `ConfirmSubmitButton`, `ToggleButton`, bare `<button>`, and any element
 *   drawn as one (`component="button"`, `role="button"`) draws a glyph — by prop (`startIcon`,
 *   `runner`, `glyph`, `icon`) or as a child (an `…Icon` element, a `GLYPHS.…` lookup, a bare
 *   `<svg>`). A `{children}` counts only in a wrapper named in `PASSED_ON`, whose call sites are
 *   checked in its place. The exceptions, each with its reason, are `glyph-allowlist.ts`.
 * - **Fold headers:** every `<summary>` — the element, or `component="summary"` — draws one of the
 *   same among its descendants, after the fold's own arrow.
 * - **Cards:** `Panel`'s type requires `glyph` on every card (the `help` line's caret is its
 *   picture), and `Panel` draws it in the heading, folded or not.
 */
const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

function tsxUnder(directory: string): string[] {
  return readdirSync(path.join(ROOT, directory)).flatMap((entry) => {
    const relative = `${directory}/${entry}`;
    if (statSync(path.join(ROOT, relative)).isDirectory()) return tsxUnder(relative);
    return relative.endsWith(".tsx") ? [relative] : [];
  });
}

const FILES = tsxUnder("src");
const parse = (file: string) => ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/**
 * The button components. A wrapper that hands its caller's glyph on (see `PASSED_ON`) is listed
 * here too, so every place it is used is checked for the glyph it is handed.
 */
const BUTTONS = new Set([
  "Button",
  "ButtonLink",
  "SubmitButton",
  "GlyphButton",
  "GlyphButtonLink",
  "GlyphSubmitButton",
  "ConfirmSubmitButton",
  "ToggleButton",
  "InstagramShareButton",
  "button",
]);
const GLYPH_PROPS = new Set(["startIcon", "runner", "glyph", "icon"]);

/**
 * The wrappers whose button draws the glyph its caller hands it — `{children}` or `{icon}` — rather
 * than one of its own. Anywhere else, a bare `{children}` inside a button proves nothing and does
 * not count. Each wrapper's call sites are checked instead: a component through `BUTTONS`, the
 * share row's local `anchor(…)` helper by the test below.
 */
const PASSED_ON: ReadonlyArray<{ file: string; expression: string; wrapper: string }> = [
  { file: "src/shared/ui/ButtonLink.tsx", expression: "children", wrapper: "ButtonLink" },
  { file: "src/modules/events/ui/InstagramShareButton.tsx", expression: "children", wrapper: "InstagramShareButton" },
  { file: "src/modules/events/ui/ShareLinks.tsx", expression: "icon", wrapper: "anchor" },
];

/**
 * A fold's own arrow — or MUI's `ListItemIcon`, which is only the box a glyph sits in — ends in
 * `Icon` but says nothing about the subject (§521: "the arrow says the fold opens; the glyph says
 * what is inside"). A header that draws only one of these has no glyph. `ListItemIcon`'s children
 * are still read: the glyph inside it counts.
 */
const NOT_A_GLYPH = /^(?:ExpandMore\w*|ExpandLess\w*|Chevron\w*|ArrowDropDown\w*|ArrowDropUp\w*|KeyboardArrow\w*|ListItemIcon)$/;

/** Whether a JSX subtree draws a glyph; `passedOn` names the expressions a wrapper hands on. */
function drawsGlyph(node: ts.Node, passedOn: ReadonlySet<string>): boolean {
  if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
    const tag = node.tagName.getText();
    if (NOT_A_GLYPH.test(tag)) return false;
    if (/Icon$/.test(tag) || tag === "Glyph" || tag === "svg" || /^GLYPHS\./.test(tag)) return true;
  }
  if (ts.isJsxExpression(node) && node.expression && ts.isIdentifier(node.expression) && passedOn.has(node.expression.text)) return true;
  return ts.forEachChild(node, (child) => (drawsGlyph(child, passedOn) ? true : undefined)) ?? false;
}

const passedOnIn = (file: string) => new Set(PASSED_ON.filter((entry) => entry.file === file).map((entry) => entry.expression));

function attribute(opening: ts.JsxOpeningElement | ts.JsxSelfClosingElement, name: string): string | undefined {
  const found = opening.attributes.properties.find((property) => ts.isJsxAttribute(property) && property.name.getText() === name);
  return found && ts.isJsxAttribute(found) ? found.initializer?.getText() : undefined;
}

/** A button by its tag, or any element drawn as one: `component="button"` or `role="button"`. */
function isButton(opening: ts.JsxOpeningElement | ts.JsxSelfClosingElement): boolean {
  return BUTTONS.has(opening.tagName.getText()) || attribute(opening, "component") === '"button"' || attribute(opening, "role") === '"button"';
}

function exempt(file: string, node: ts.Node): boolean {
  const text = node.getText();
  // A button with no children at all: an invisible overlay over a control that draws its own picture.
  if (ts.isJsxSelfClosingElement(node) && (node.tagName.getText() === "button" || attribute(node, "component") === '"button"')) return true;
  return WITHOUT_GLYPH.some((allowed) => allowed.file === file && text.includes(allowed.words));
}

function where(source: ts.SourceFile, node: ts.Node) {
  return `${source.fileName}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
}

function buttonsWithoutGlyph(file: string): string[] {
  const source = parse(file);
  const passedOn = passedOnIn(file);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const opening = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
    if (opening && isButton(opening)) {
      const byProp = opening.attributes.properties.some((attribute) => ts.isJsxAttribute(attribute) && GLYPH_PROPS.has(attribute.name.getText()));
      const byChild = ts.isJsxElement(node) && node.children.some((child) => drawsGlyph(child, passedOn));
      if (!byProp && !byChild && !exempt(file, node)) found.push(where(source, opening));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/**
 * `Panel`'s own card summary draws `{heading}`, which holds the glyph — asserted below, where the
 * heading is built, rather than recognised here by a name. A workout's line in a whole plan (§1190) wears its
 * kind's own picture, `KindMark`, and a race's line (§1193) its day as a leaf of the calendar, `DayTile`; both asserted below too.
 */
const SUMMARY_DRAWN_ELSEWHERE = new Set(["src/shared/ui/Panel.tsx:{heading}", "src/modules/training/ui/PlanTree.tsx:<KindMark kind={workout.kind}", "src/modules/member-races/ui/RaceRow.tsx:<DayTile day={day}"]);

const NOTHING_PASSED_ON: ReadonlySet<string> = new Set();

function foldsWithoutGlyph(file: string): string[] {
  const source = parse(file);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node)) {
      const opening = node.openingElement;
      const component = opening.attributes.properties.find((attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText() === "component");
      const isSummary = opening.tagName.getText() === "summary" || (component !== undefined && /"summary"/.test(component.getText()));
      if (isSummary) {
        const drawn = node.children.some((child) => drawsGlyph(child, NOTHING_PASSED_ON));
        const elsewhere = [...SUMMARY_DRAWN_ELSEWHERE].some((entry) => {
          const cut = entry.indexOf(".tsx:") + ".tsx".length;
          return entry.slice(0, cut) === file && node.getText().includes(entry.slice(cut + 1));
        });
        if (!drawn && !elsewhere) found.push(where(source, opening));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("§521 a glyph on every button", () => {
  it("walks the whole tree, the public pages and the backoffice alike", () => {
    expect(FILES).toContain("src/app/[locale]/events/[slug]/page.tsx");
    expect(FILES).toContain("src/app/[locale]/admin/registrations/(list)/page.tsx");
    expect(FILES).toContain("src/modules/content/rich-text/ui/RichTextEditor.tsx");
    expect(FILES).toContain("src/shared/feedback/ConfirmDialog.tsx");
  });

  it("finds no button without a glyph, anywhere under src/", () => {
    expect(FILES.flatMap(buttonsWithoutGlyph)).toEqual([]);
  });

  it("the exceptions are still there and still what they say", () => {
    for (const allowed of WITHOUT_GLYPH) {
      expect(allowed.reason, allowed.file).toMatch(/\S/);
      expect(read(allowed.file), `${allowed.file}: ${allowed.words}`).toContain(allowed.words);
    }
    // The move buttons are no exception any more (§710): a glyph, words and a tooltip, and still the row's name as the accessible name.
    for (const file of ["src/app/[locale]/admin/pages/team/page.tsx", "src/modules/club-todo/ui/ClubTodoPanel.tsx"]) {
      const text = read(file);
      expect(text, file).toMatch(/icon="moveUp"[^>]*ariaLabel=/);
    }
    const menu = read("src/modules/content/menu/ui/MenuOrderList.tsx");
    expect(menu).toMatch(/startIcon=\{<ArrowUpwardIcon[\s\S]*?aria-label=\{entry\.upLabel\}/);
    expect(menu).toMatch(/startIcon=\{<ArrowDownwardIcon[\s\S]*?aria-label=\{entry\.downLabel\}/);
    // The FAQ cards' moves are the page's one save, with a glyph, words and a tooltip, named too.
    const faq = read("src/app/[locale]/admin/pages/faq/page.tsx");
    expect(faq).toMatch(/value=\{`\$\{index\}:up`\}[^>]*ariaLabel=\{t\("faq\.moveUpNamed"/);
    expect(faq).toMatch(/value=\{`\$\{index\}:down`\}[^>]*ariaLabel=\{t\("faq\.moveDownNamed"/);
  });

  it("a wrapper that hands its caller's glyph on is itself checked where it is used", () => {
    for (const entry of PASSED_ON) {
      expect(read(entry.file), entry.file).toContain(`{${entry.expression}}`);
      if (entry.wrapper !== "anchor") expect(BUTTONS.has(entry.wrapper), entry.wrapper).toBe(true);
    }
    // The share row's local helper: every call hands it an icon element — or, for the five calendar
    // doors drawn in one loop, the shared mark (`calendar-targets.tsx`, §767) of the door.
    const share = read("src/modules/events/ui/ShareLinks.tsx");
    const calls = [...share.matchAll(/\banchor\(([\s\S]*?)\)\}/g)];
    expect(calls.length).toBe(3);
    for (const call of calls) expect(call[1]).toMatch(/<\w+Icon\b|\bcalendarTargetMark\(/);
  });

  it("does not count a bare {children} inside a button that is not a listed wrapper", () => {
    const source = ts.createSourceFile("x.tsx", "const x = <Button>{children}{label}</Button>;", ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    expect(drawsGlyph(source, new Set())).toBe(false);
    expect(drawsGlyph(source, new Set(["children"]))).toBe(true);
  });

  it("makes the confirming button's glyph required: a verb with several questions still wears its picture", () => {
    expect(read("src/shared/ui/ConfirmSubmitButton.tsx")).toMatch(/\n {2}icon: ActionIconName;/);
  });

  it("gives the confirmation dialog's three answers a glyph each", () => {
    const dialog = read("src/shared/feedback/ConfirmDialog.tsx");
    expect(dialog).toContain('startIcon={<CloseIcon fontSize="small" />}');
    // A resend's two answers (§540) wear the scheduled-send and the send glyph; every other question
    // its fork and its tick.
    expect(dialog).toContain('startIcon={spec.choice ? <ScheduleSendIcon fontSize="small" /> : <AltRouteIcon fontSize="small" />}');
    expect(dialog).toContain('startIcon={spec.choice ? <SendIcon fontSize="small" /> : <CheckIcon fontSize="small" />}');
  });
});

describe("§521 a glyph on every fold header", () => {
  it("finds no <summary> without a glyph, anywhere under src/", () => {
    expect(FILES.flatMap(foldsWithoutGlyph)).toEqual([]);
  });

  it("does not count the fold's own arrow, or an empty ListItemIcon, as its glyph", () => {
    const summary = (inner: string) =>
      ts.createSourceFile("x.tsx", `const x = <summary>${inner}</summary>;`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    for (const arrow of ["<ExpandMoreIcon />", "<ChevronRightIcon fontSize=\"small\" />", "<ArrowDropDownIcon />", "<KeyboardArrowDownIcon />", "<ListItemIcon />"]) {
      expect(drawsGlyph(summary(`${arrow}Detalii`), NOTHING_PASSED_ON), arrow).toBe(false);
    }
    // The arrow and a subject glyph: the subject counts.
    expect(drawsGlyph(summary("<ExpandMoreIcon /><RouteIcon aria-hidden />Traseul"), NOTHING_PASSED_ON)).toBe(true);
    // A glyph inside ListItemIcon still counts: the box is not the picture, what it holds is.
    expect(drawsGlyph(summary("<ListItemIcon><EventIcon /></ListItemIcon>Evenimente"), NOTHING_PASSED_ON)).toBe(true);
  });

  it("requires a glyph on every Panel card, by the type, and draws it inside the heading", () => {
    const panel = read("src/shared/ui/Panel.tsx");
    expect(panel).toMatch(/variant\?: "card";[\s\S]*?glyph: PanelGlyphName;/);
    expect(panel).toMatch(/variant: "help";\s*glyph\?: undefined;/);
    expect(panel).toMatch(/const heading = \(\s*<>\s*\{Glyph && <Glyph aria-hidden sx=\{FOLD_GLYPH_INLINE_SX\} \/>\}\s*\{title\}/);
  });

  it("draws a picture of its own for every kind of workout (§1190)", () => {
    const drawn = [...WORKOUT_KINDS].map((kind) => renderToStaticMarkup(createElement(KindMark, { kind })).match(/data-testid="(\w+Icon)"/)?.[1]);
    expect(drawn).not.toContain(undefined);
    expect(new Set(drawn).size).toBe(WORKOUT_KINDS.length);
  });

  it("draws a race's day as a leaf of the calendar, and says it whole to a screen reader (§1193)", () => {
    const leaf = renderToStaticMarkup(createElement(DayTile, { day: "2027-01-17", look: "mine", under: "month", locale: "ro" }));
    expect(leaf).toContain('<b aria-hidden="true">17</b>');
    expect(leaf).toContain("17 ian. 2027");
  });

  it("draws the glyph, aria-hidden, before the words of a folded card and of a static one", () => {
    const folded = renderToStaticMarkup(createElement(Panel, { glyph: "course", collapsible: true, title: "Traseul" }, "x"));
    expect(folded).toMatch(/<summary[^>]*>[\s\S]*?<svg[^>]*aria-hidden="true"[^>]*data-testid="RouteIcon"[\s\S]*?Traseul/);
    const fixed = renderToStaticMarkup(createElement(Panel, { glyph: "costs", title: "Costuri" }, "x"));
    expect(fixed).toMatch(/<h2[^>]*>[\s\S]*?data-testid="PaidIcon"[\s\S]*?Costuri<\/h2>/);
  });

  it("keeps the help line's caret as its picture, with no second glyph", () => {
    const help = renderToStaticMarkup(createElement(Panel, { variant: "help", collapsible: true, title: "Ce înseamnă?" }, "x"));
    expect(help).toContain('data-testid="ExpandMoreIcon"');
    expect(help.match(/<svg/g)?.length).toBe(1);
  });
});

describe("§521 the cards' glyph table", () => {
  const table = read("src/shared/ui/panel-glyphs.ts");
  const names = Object.keys(PANEL_GLYPHS);
  const sources = FILES.map((file) => read(file)).join("\n");

  it("names no glyph nobody draws", () => {
    for (const name of names) {
      expect(sources, name).toMatch(new RegExp(`glyph(?:="|: ")${name}"`));
    }
  });

  it("imports one file per glyph, never the barrel", () => {
    expect(table).not.toMatch(/from "@mui\/icons-material"/);
    // Material's, one file each — and the house's own drawings beside the table (`./IncognitoIcon`), one file each too.
    const imports = [...table.matchAll(/^import \w+ from "(?:@mui\/icons-material\/\w+|\.\/\w+Icon)";/gm)];
    expect(imports.length).toBe(new Set(Object.values(PANEL_GLYPHS)).size);
  });

  it("is looked up on the server only: no client file imports Panel or the table", () => {
    for (const file of FILES) {
      const text = read(file);
      if (!/^\s*"use client";/.test(text)) continue;
      expect(text, file).not.toMatch(/from "[^"]*(?:shared\/ui\/Panel|\.\/Panel|panel-glyphs)"/);
    }
  });
});
