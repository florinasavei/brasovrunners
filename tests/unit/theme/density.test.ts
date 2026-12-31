import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { DENSITY } from "@/theme/density";

/**
 * `DECISIONS.md` §380 — one phone density scale, used everywhere the public pages set a
 * spacing value below `sm`, rather than a number chosen fresh in each component.
 *
 * Three checks, each a walk over the source in the spirit of `tests/unit/theme/surfaces.test.ts`:
 *
 * 1. **No stray literal.** Every spacing prop (`p`, `m` and their sides, the three gaps,
 *    `spacing`) written as `{ xs: <number>, … }` is refused unless its line is on the short,
 *    named allowlist below, each entry with the reason it stays a literal. The xs side must be
 *    the identifier `DENSITY.<name>`; matching the identifier rather than "a number equal to
 *    some step" is what makes a revert to the old literal (`xs: 2`, `xs: 1.5`, …) fail.
 * 2. **Every conversion on the record.** Every `{ xs: DENSITY.<name>, sm: <n> }` in the source
 *    is a row of `CONVERTED_SITES` — file, prop, step, the `sm` value the site had before this
 *    change (asserted: sm and up never move) and the xs value it had (the step must be smaller).
 *    A new conversion without a row, or a row whose site is gone, fails.
 * 3. The scale itself: eight positive steps (eight until §470 took the hero's, seven until §569 added the page head's), each smaller than
 *    what it replaced.
 */

const ROOT = join(__dirname, "..", "..", "..");

/**
 * The public pages and the event components they are built from, «Echipa»'s canvas (§701),
 * whose phone spacing left `page.tsx` for `content/team/ui`, and «Statistici»'s cards; the
 * backoffice is not public (the editor's rows in that folder set no phone spacing).
 */
const TARGET_DIRS = ["src/app/[locale]", "src/modules/events/ui", "src/modules/content/team/ui", "src/modules/content/about/ui", "src/modules/site-visits/ui"];
const EXCLUDED_DIRS = ["src/app/[locale]/admin", "src/app/[locale]/devs"];

const posix = (path: string) => relative(ROOT, path).split(sep).join("/");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (EXCLUDED_DIRS.includes(posix(full))) return [];
    if (statSync(full).isDirectory()) return walk(full);
    if (/\.(tsx|ts)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) return [full];
    return [];
  });
}

const FILES = TARGET_DIRS.flatMap((dir) => walk(join(ROOT, dir))).map((full) => ({ file: posix(full), text: readFileSync(full, "utf8") }));

const SPACING_PROPS = "p|m|py|px|pt|pb|pl|pr|mt|mb|ml|mr|my|mx|gap|rowGap|columnGap|spacing";
// `prop: { xs: 1` in an `sx`, or `spacing={{ xs: 1` / `spacing={cond ? a : { xs: 1` as a prop.
const PROP_THEN_XS = `\\b(${SPACING_PROPS})(?::\\s*|=\\{[^{}]*?)\\{\\s*xs:\\s*`;
const XS_NUMBER_LITERAL = new RegExp(`${PROP_THEN_XS}(-?[\\d.]+)`, "g");
const XS_DENSITY = new RegExp(`${PROP_THEN_XS}DENSITY\\.(\\w+),\\s*sm:\\s*(-?[\\d.]+)\\s*\\}`, "g");

/**
 * The `xs` literals that stay, each for a reason — none of them the "too much whitespace" the
 * scale answers. Matched by file and by the text of the line, so an allowed line in one file
 * never excuses a literal in another.
 */
const ALLOWED: Array<{ file: string; line: string; reason: string }> = [
  // «Puncte pe traseu» (§757): at 320 pixels the table is a stack of bordered blocks and is a table from `sm` up —
  // a layout that exists only on a phone (its `sm` side is zero or the table's own cell padding), not a phone
  // override of a desktop spacing, so there is no wider value for a density step to tighten.
  { file: "src/modules/events/ui/EventCheckpoints.tsx", line: "mb: { xs: 1, sm: 0 },", reason: "the gap between two stacked rows, which a table row does not have" },
  { file: "src/modules/events/ui/EventCheckpoints.tsx", line: "p: { xs: 1, sm: 0 },", reason: "a stacked row's own padding inside its border, which a table row does not have" },
  { file: "src/modules/events/ui/EventCheckpoints.tsx", line: "gap: { xs: 1, sm: 0 },", reason: "between a stacked cell's column word and its value, which a table cell does not have" },
  { file: "src/modules/events/ui/EventCheckpoints.tsx", line: "py: { xs: 0.5, sm: 1 },", reason: "a stacked cell is a line of its block, tighter than a table cell on purpose" },
  // The facelift's phase 4: under «Tema v2» the chips row takes 44 pixels on a phone, and this zero gives it back so the first week stays above the fold (§569).
  {
    file: "src/modules/events/ui/CalendarSection.tsx",
    line: "[UNDER_LOOK]: { mt: { xs: 0, sm: 2 } }",
    reason: "zero on a phone: the section's gap under the new look, which collapses with the slot's",
  },
  {
    file: "src/modules/events/ui/CalendarEventChip.tsx",
    line: "mr: { xs: 0, sm: 0.5 }",
    reason: "zero on a phone already",
  },
  {
    file: "src/modules/events/ui/CalendarSection.tsx",
    line: "px: { xs: 1.5, sm: 1.25 },",
    reason: "a chip's tap padding, larger on a phone than on a desktop on purpose",
  },
  {
    file: "src/modules/events/ui/CalendarHeader.tsx",
    line: "rowGap: { xs: 0, sm: 1 }",
    reason: "zero on a phone: the period row and the chip row are each 44 pixels of tap target already (§487)",
  },
  {
    file: "src/modules/events/ui/CalendarHeader.tsx",
    line: "gap: { xs: 0.5, sm: 1 }",
    reason: "four pixels on a phone, under the scale's smallest step, so the selects, ‹ Azi › and › fit one row at 320px (§487); from sm the eight pixels the head always had (§490)",
  },
  {
    file: "src/modules/events/ui/CalendarHeader.tsx",
    line: "spacing={{ xs: 0, sm: 0.5 }}",
    reason: "zero on a phone: ‹, «Azi» and › are adjacent 44-pixel targets, so the row fits beside the selects at 320px (§487)",
  },
  {
    file: "src/modules/events/ui/CalendarPicker.tsx",
    line: 'pl: { xs: 1, sm: "14px" }',
    reason: "a select's text inset, not whitespace between elements — narrower so the month fits beside ‹ Azi › (§487)",
  },
  {
    file: "src/modules/events/ui/EventCalendar.tsx",
    line: "p: { xs: 0.25, sm: 0.5 },",
    reason: "a month-grid day cell's two pixels — already the tight end",
  },
  {
    file: "src/modules/events/ui/EventFacts.tsx",
    line: "rowGap: { xs: 0.5, sm: 1.5 },",
    reason: "four pixels between a question and its answer on the stacked facts — already the tight end (§380)",
  },
  {
    file: "src/modules/events/ui/EventFacts.tsx",
    line: "pl: { xs: 3.5, sm: 0 }",
    reason: "the answer's indent to the label's first letter (20px glyph + 8px gap, §356) — alignment, not whitespace",
  },
  {
    file: "src/app/[locale]/gallery/[slug]/page.tsx",
    line: "gap: { xs: 1, sm: 1.5 },",
    reason: "eight pixels between two photos, the listing grid's own phone step until §480 took the cards to six",
  },
  {
    file: "src/app/[locale]/error.tsx",
    line: "py: { xs: 4, sm: 8 } }}>",
    reason: "one sentence centred on an otherwise empty page; the room is the layout",
  },
  {
    file: "src/app/[locale]/not-found.tsx",
    line: "py: { xs: 4, sm: 8 } }}>",
    reason: "one sentence centred on an otherwise empty page; the room is the layout",
  },
  {
    file: "src/modules/content/team/ui/TeamCanvas.tsx",
    line: "mx: { xs: -2, sm: 0 },",
    reason: "the container's own 16-pixel gutter taken back, so the canvas runs edge to edge on a phone (§701) — alignment, not whitespace",
  },
];

type DensityStep = keyof typeof DENSITY;

/**
 * Every site on the scale: the step it uses on a phone, the `sm` value (unchanged by this work —
 * the value the site had before), the `xs` value it had before (flat sites: the same number),
 * and how many times the file carries it.
 */
const CONVERTED_SITES: Array<{ file: string; prop: string; step: DensityStep; sm: number; xsBefore: number; count?: number }> = [
  // Page containers — every public page, 16px → 12px on a phone.
  { file: "src/app/[locale]/events/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/events/[slug]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/events/[slug]/register/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  // «Echipa» (§459): born on the scale, the gallery's container.
  { file: "src/app/[locale]/team/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  // Its grid: two cards to a row from 320px, so the gap and the card's own padding are the tight steps.
  // §691: a card's padding is also a box's under the grid.
  { file: "src/app/[locale]/team/page.tsx", prop: "gap", step: "cardGridGap", sm: 2, xsBefore: 2 },
  // §701: the canvas (`content/team/ui/TeamCanvas.tsx`), born on the scale — its padding and the
  // gap between its rows, a section's step on a phone, the page's 24 pixels from `sm`.
  { file: "src/modules/content/team/ui/TeamCanvas.tsx", prop: "px", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/modules/content/team/ui/TeamCanvas.tsx", prop: "py", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/modules/content/team/ui/TeamCanvas.tsx", prop: "gap", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/team/page.tsx", prop: "p", step: "cardPadTop", sm: 2, xsBefore: 2, count: 2 },
  { file: "src/app/[locale]/team/page.tsx", prop: "pb", step: "cardPadTop", sm: 3, xsBefore: 3, count: 2 },
  // The grid under the canvas (§701), born on the scale: a section's room from the canvas above it.
  { file: "src/app/[locale]/team/page.tsx", prop: "mt", step: "sectionGap", sm: 3, xsBefore: 3 },
  // A group run's self-declaration (§393): born on the scale, the declare page's three containers.
  { file: "src/app/[locale]/events/[slug]/declaration/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2, count: 3 },
  { file: "src/app/[locale]/calendar/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/pages/[slug]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/contact/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  // The 360-px density pass (§480): the flat values the first pass left on the contact page, the
  // gallery, «Echipa» and the two legal texts, each onto the step its neighbours already use.
  { file: "src/app/[locale]/contact/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  // The asterisk legend's `mb` (gapSm) went with the legend (§546): every box on the form is required.
  // Not the address line's `mt: 3`: it stays 24 at every width, room for its link's reach (§480).
  { file: "src/app/[locale]/gallery/page.tsx", prop: "mb", step: "sectionGap", sm: 4, xsBefore: 4 },
  // The gallery's sections, one per event (§1144): born on the scale.
  { file: "src/app/[locale]/gallery/AlbumsByEvent.tsx", prop: "gap", step: "sectionGapLg", sm: 5, xsBefore: 5 },
  { file: "src/app/[locale]/gallery/AlbumsByEvent.tsx", prop: "mb", step: "gapSm", sm: 1.5, xsBefore: 1.5 },
  { file: "src/app/[locale]/gallery/[slug]/page.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2 },
  { file: "src/app/[locale]/gallery/[slug]/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  // The Google Photos button and «Vrei să te scoatem din album?» beside it: born on the scale.
  { file: "src/app/[locale]/gallery/[slug]/page.tsx", prop: "gap", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/team/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3, count: 2 }, // the lead, or the club's introduction in its place (§474)
  { file: "src/app/[locale]/team/page.tsx", prop: "mt", step: "sectionGapLg", sm: 4, xsBefore: 4, count: 2 }, // the boxes under the chart (§691), and the contact line
  // «Întrebări frecvente» (§525): born on the scale, «Echipa»'s container, lead and closing line,
  // and each answer's indent and the room under it inside its fold.
  { file: "src/app/[locale]/faq/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/faq/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/faq/page.tsx", prop: "mt", step: "sectionGapLg", sm: 4, xsBefore: 4 },
  { file: "src/app/[locale]/faq/page.tsx", prop: "pl", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/faq/page.tsx", prop: "pb", step: "gapSm", sm: 2, xsBefore: 2 },
  // «Unelte», born on the scale: «Întrebări frecvente»'s container and lead, and the tool's card.
  { file: "src/app/[locale]/tools/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/tools/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/tools/page.tsx", prop: "p", step: "sectionGap", sm: 3, xsBefore: 3 },
  // «Statistici» (§1134), born on the scale: «Unelte»'s container and lead. New, so xsBefore is sm.
  { file: "src/app/[locale]/statistics/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/statistics/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/modules/site-visits/ui/SiteStatistics.tsx", prop: "p", step: "sectionGap", sm: 3, xsBefore: 3 },
  // «Despre noi» (§1063), born on the scale: «Unelte»'s container, each section after the first as the FAQ's closing break
  // (§1065: the club's sections, «Rădăcini» one of them), and the facts' card as the members' sign-in card. New, so xsBefore is sm.
  { file: "src/app/[locale]/about/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 3 },
  { file: "src/modules/content/about/ui/AboutUseful.tsx", prop: "mt", step: "sectionGapLg", sm: 4, xsBefore: 4 }, // every section's gap but the first (§1078)
  { file: "src/app/[locale]/about/page.tsx", prop: "p", step: "cardPadTop", sm: 2, xsBefore: 2 },
  // The members' pages (§524), born on the scale — «Echipa»'s spacing: the page, the lead or the
  // club's words, the sign-in card; the zone's greeting, its words or the sentence in their place.
  { file: "src/app/[locale]/members/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/members/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3, count: 2 },
  { file: "src/app/[locale]/members/page.tsx", prop: "p", step: "cardPadTop", sm: 2, xsBefore: 2 },
  // «Vreau să fiu membru» (§1165): the members' page's own measures.
  { file: "src/app/[locale]/members-area/join/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/members-area/join/page.tsx", prop: "p", step: "cardPadTop", sm: 2, xsBefore: 2 },
  { file: "src/app/[locale]/members-area/zone.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2, count: 2 },
  { file: "src/app/[locale]/members-area/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3, count: 2 },
  { file: "src/app/[locale]/members-area/zone.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3, count: 2 },
  // The zone's head, one row since §1177: who it is, their level and their page.
  { file: "src/app/[locale]/members-area/zone.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2 },
  // The members' shop and «Comenzile mele» (§683): the zone's own section gap.
  { file: "src/app/[locale]/members-area/MembersShop.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3, count: 2 },
  // The training plans (§1162), the member's and the coach's: the zone's own section gap.
  { file: "src/app/[locale]/members-area/training/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/members-area/training/page.tsx", prop: "gap", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/members-area/training/[planId]/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/members-area/coach/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/members-area/coach/[planId]/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/members-area/races/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  // A member's own page (§1176), born on the scale: the zone's container and section gap, the cards a section's step apart, and
  // the short answer to a visitor signed out. New, so xsBefore is sm.
  { file: "src/app/[locale]/runners/[address]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/runners/[address]/page.tsx", prop: "py", step: "pagePadY", sm: 6, xsBefore: 6 },
  { file: "src/app/[locale]/runners/[address]/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/runners/[address]/page.tsx", prop: "mb", step: "sectionGap", sm: 4, xsBefore: 4 },
  { file: "src/app/[locale]/runners/[address]/page.tsx", prop: "gap", step: "sectionGap", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/legal/privacy/page.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2 },
  { file: "src/app/[locale]/legal/terms/page.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2 },
  { file: "src/app/[locale]/gallery/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/gallery/[slug]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/legal/privacy/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/legal/terms/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  // The volunteer agreement in force (§758): born on the terms' scale — the version line and the blanks' line, the page.
  { file: "src/app/[locale]/legal/volunteer-agreement/page.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2, count: 2 },
  { file: "src/app/[locale]/legal/volunteer-agreement/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  // The volunteer agreement's link (§758): born on the scale, like every link page.
  { file: "src/app/[locale]/volunteers/agreement/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  // The volunteers' own page (§768) and the guardian's link page, form pages like the registration's.
  { file: "src/app/[locale]/events/[slug]/volunteers/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/volunteers/guardian/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  // The raffle's own page (§984), a form page like the volunteers': born on the scale. New, so xsBefore is sm.
  { file: "src/app/[locale]/events/[slug]/tombola/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/preview/events/[id]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  // The editor's preview frame (§579): the listing's and the event page's own container. New, so xsBefore is sm.
  { file: "src/app/[locale]/preview/draft/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 3 },
  { file: "src/app/[locale]/registrations/confirm/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2, count: 4 },
  { file: "src/app/[locale]/registrations/declare/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2, count: 3 },
  // Another person confirmed from the inbox (§446): born on the scale, its three containers.
  // Two more since §519: the family sitting's list and its outcome, the same page padding.
  { file: "src/app/[locale]/registrations/family/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2, count: 7 },
  // An invitation's link (§647): born on the scale — the ended or accepted answer, and the form.
  { file: "src/app/[locale]/registrations/invitation/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2, count: 2 },
  { file: "src/app/[locale]/registrations/list/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/registrations/manage/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2, count: 2 },
  { file: "src/app/[locale]/registrations/mine/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/registrations/mine/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2, count: 2 },
  { file: "src/app/[locale]/registrations/resend/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  // The newsletter's two link pages (§445), born on the scale: the confirmation, and the
  // subscriber's own page (its "unsubscribed" state is a container of its own).
  { file: "src/app/[locale]/newsletter/confirm/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/newsletter/manage/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2, count: 2 },
  // The «Vin!» message's link page (§811), born on the scale: the confirm/withdraw page, and the sentence after «Nu mai vin».
  { file: "src/app/[locale]/vin/[token]/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2, count: 3 },
  { file: "src/app/[locale]/sign-in/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  // The listing.
  { file: "src/app/[locale]/events/page.tsx", prop: "mb", step: "gapXs", sm: 2.5, xsBefore: 2.5 }, // §480: gapSm → gapXs, the filter row's six
  // Filter row: `mt` above it (unchanged), plus three more below it (§401 — the owner:
  // "filters still need to be a bit above the grid"), one on each of `ListingBody`'s three
  // return shapes so the grid, the empty notice and the "Alte evenimente" fold each keep the
  // same gap under the row whichever one follows it — the filter row carried no `mb` and the
  // grid no `mt` before, so this is a genuinely new gap rather than a literal being converted.
  // The filter panel's wrapper (§458, tightening §401): less space between it and the cards.
  { file: "src/app/[locale]/events/page.tsx", prop: "mt", step: "gapXs", sm: 1.5, xsBefore: 3 }, // §480: gapSm → gapXs
  { file: "src/app/[locale]/events/page.tsx", prop: "mb", step: "gapXs", sm: 1.5, xsBefore: 3 }, // §480: gapSm → gapXs
  { file: "src/app/[locale]/events/page.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 },
  // The past fold, in a module of its own since §602.
  { file: "src/modules/events/ui/PastEvents.tsx", prop: "mt", step: "sectionGapLg", sm: 4, xsBefore: 4 },
  // Its own «Filtre» (§611), under the fold's heading: the top panel's own gap to the cards. A new site.
  { file: "src/modules/events/ui/PastEvents.tsx", prop: "mb", step: "gapXs", sm: 1.5, xsBefore: 1.5 },
  // «Data se anunță» (§533): a section of its own under the cards, spaced as the past fold is, its
  // heading a group's gap above its grid. New sites, so each xsBefore is its sm.
  { file: "src/app/[locale]/events/page.tsx", prop: "mt", step: "sectionGapLg", sm: 4, xsBefore: 4 },
  { file: "src/app/[locale]/events/page.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2 },
  // One grid for the upcoming cards and the past fold since §470 (`CARD_GRID_SX`) — it was three
  // copies, one per shape `ListingBody` returned and one in the fold.
  // Beside the card's shape since §579, where the editor's preview draws the card in it too.
  { file: "src/modules/events/ui/card-layout.ts", prop: "gap", step: "cardGridGap", sm: 1.5, xsBefore: 1.5 },
  { file: "src/modules/events/ui/card-layout.ts", prop: "pt", step: "cardPadTop", sm: 2, xsBefore: 2 },
  // The featured hero's own padding (`heroPad`) and foot (`sectionGapLg`) went with it (§470): the
  // lead event is a card, with a card's padding, in the grid's gap.
  // The featured facts' rows, and since §480 (the 360-px density pass) a card's facts' rows too.
  { file: "src/modules/events/ui/EventFacts.tsx", prop: "rowGap", step: "gapXs", sm: 1, xsBefore: 1, count: 2 },
  // §480: the card's facts a group's gap under the title or the summary — eight on a phone, the
  // title's reach below its words exactly (§366) — on both cards; the route pills and the share
  // row's buttons six apart.
  { file: "src/modules/events/ui/EventCard.tsx", prop: "mt", step: "gapSm", sm: 1.5, xsBefore: 1.5 },
  { file: "src/modules/events/ui/SeriesCard.tsx", prop: "mt", step: "gapSm", sm: 1.5, xsBefore: 1.5 },
  { file: "src/modules/events/ui/RoutePills.tsx", prop: "gap", step: "gapXs", sm: 1, xsBefore: 1 },
  // The calendar.
  { file: "src/app/[locale]/calendar/page.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2 },
  { file: "src/modules/events/ui/CalendarSection.tsx", prop: "mt", step: "gapSm", sm: 2, xsBefore: 2 },
  // The calendar's compact phone head (§487): the controls' foot, and the gap between the two selects.
  { file: "src/modules/events/ui/CalendarHeader.tsx", prop: "mb", step: "gapSm", sm: 1.5, xsBefore: 1.5 },
  { file: "src/modules/events/ui/CalendarPicker.tsx", prop: "spacing", step: "gapXs", sm: 1, xsBefore: 1 },
  { file: "src/modules/events/ui/CalendarSection.tsx", prop: "mb", step: "sectionGapLg", sm: 4, xsBefore: 4 },
  { file: "src/modules/events/ui/EventCalendar.tsx", prop: "spacing", step: "gapSm", sm: 1.5, xsBefore: 1.5 },
  // The year's month boxes stand in columns since «Pe scurt» / «Toate datele»: the grid's one gap is the columns' gap and each box's bottom margin.
  { file: "src/modules/events/ui/EventCalendar.tsx", prop: "columnGap", step: "gapSm", sm: 2, xsBefore: 2 },
  { file: "src/modules/events/ui/EventCalendar.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2 },
  // The event page.
  { file: "src/modules/events/ui/EventPageView.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2 },
  { file: "src/modules/events/ui/EventPageView.tsx", prop: "mb", step: "gapSm", sm: 3, xsBefore: 3, count: 2 }, // §480: one step tighter on a phone, the event page
  { file: "src/modules/events/ui/EventPageView.tsx", prop: "my", step: "gapSm", sm: 3, xsBefore: 3 }, // §480: one step tighter on a phone, the event page
  { file: "src/modules/events/ui/EventPageView.tsx", prop: "mt", step: "gapSm", sm: 2, xsBefore: 2, count: 2 },
  // The event page's tabs (§NNN): the gap above a panel and under its row of tabs, the page's own one step.
  { file: "src/modules/events/ui/EventTabs.tsx", prop: "mt", step: "gapSm", sm: 2, xsBefore: 2 },
  { file: "src/modules/events/ui/EventTabs.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2 },
  { file: "src/modules/events/ui/JoinButtons.tsx", prop: "mt", step: "gapSm", sm: 2, xsBefore: 2 }, // §1094: «Vin!» and «Semnează declarația» under a run's facts
  { file: "src/modules/events/ui/NextRunCallout.tsx", prop: "mb", step: "sectionGap", sm: 3, xsBefore: 3 }, // §1140: «Următoarea alergare» over a passed event's title
  { file: "src/modules/events/ui/EventPageView.tsx", prop: "mt", step: "sectionGap", sm: 4, xsBefore: 4 }, // §480: one step tighter on a phone, the event page
  { file: "src/modules/events/ui/EventFacts.tsx", prop: "mb", step: "gapXs", sm: 0, xsBefore: 1 },
  { file: "src/modules/events/ui/EventFacts.tsx", prop: "rowGap", step: "gapXs", sm: 1.5, xsBefore: 1.5 }, // §480: one step tighter on a phone, the event page
  // The partners section (§401 — "this should be block, and collapsible"): its own gap under
  // the `<dl>`, new rather than converted — a section that did not exist before this change.
  { file: "src/modules/events/ui/EventFacts.tsx", prop: "mt", step: "gapSm", sm: 3, xsBefore: 3 }, // §480: one step tighter on a phone, the event page
  // The description over the divider (§480): its last paragraph's margin collapsed into the
  // divider's, so the divider alone could not bring the facts up.
  { file: "src/modules/events/ui/EventExcerpt.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2 },
  { file: "src/modules/events/ui/EventDescription.tsx", prop: "mb", step: "gapSm", sm: 2, xsBefore: 2 },
  { file: "src/modules/events/ui/EventLinks.tsx", prop: "mt", step: "sectionGap", sm: 4, xsBefore: 4 }, // §480: one step tighter on a phone, the event page
  // The photographs notice (§323, the photographs amendment's item 6), born on the scale.
  { file: "src/modules/events/ui/EventPhotosNotice.tsx", prop: "mt", step: "gapSm", sm: 2, xsBefore: 2 }, // §498: the step moved above it, inside «Condiții de participare» after the rules
  { file: "src/modules/events/ui/EventProgramme.tsx", prop: "mt", step: "sectionGap", sm: 4, xsBefore: 4 }, // §480: one step tighter on a phone, the event page
  // The route section (§387), born on the scale, spaced like "Linkuri și fișiere" beside it.
  { file: "src/modules/events/ui/EventRoute.tsx", prop: "mt", step: "sectionGap", sm: 4, xsBefore: 4 }, // §480: one step tighter on a phone, the event page
  { file: "src/modules/events/ui/EventCheckpoints.tsx", prop: "mt", step: "sectionGap", sm: 4, xsBefore: 4 }, // §757: written on the scale from the start, as the route section above it
  { file: "src/modules/events/ui/RegistrationCta.tsx", prop: "mt", step: "gapSm", sm: 3, xsBefore: 3, count: 8 }, // §480: one step tighter on a phone, the event page; the eighth is the shut door's sentence (§906)
  { file: "src/modules/events/ui/StartList.tsx", prop: "mt", step: "sectionGap", sm: 4, xsBefore: 4 }, // §480: one step tighter on a phone, the event page
  // The filter panel (§424, a fix round on §413/§424's small-chip button — the owner: "Butonul
  // de filtre e mult prea mare"): the open form's own padding and grid gap, tighter on a phone.
  { file: "src/modules/events/ui/ListingFilterPanel.tsx", prop: "p", step: "gapXs", sm: 1, xsBefore: 1.5 }, // §458: was gapSm (8px) / sm 1.5 (12px), now 6px / 8px
  { file: "src/modules/events/ui/ListingFilterPanel.tsx", prop: "gap", step: "gapXs", sm: 0.5, xsBefore: 1 }, // §458: sm 1 (8px) → 0.5 (4px); xs stays on the lowest step
  // The compact page head (§569): the room above the H1 halved on a phone, where the wordmark is no longer drawn.
  { file: "src/app/[locale]/events/page.tsx", prop: "mt", step: "headGap", sm: 1, xsBefore: 1 },
  { file: "src/app/[locale]/calendar/page.tsx", prop: "mt", step: "headGap", sm: 1, xsBefore: 1 },
  { file: "src/app/[locale]/contact/page.tsx", prop: "mt", step: "headGap", sm: 1, xsBefore: 1 },
  // «Spune-ne ceva» (§676), born on the scale: the wizard's container, and its door above the newsletter on /contact (§679).
  { file: "src/app/[locale]/contact/feedback/page.tsx", prop: "py", step: "pagePadY", sm: 3, xsBefore: 2 },
  { file: "src/app/[locale]/contact/page.tsx", prop: "mt", step: "sectionGapLg", sm: 4, xsBefore: 4 },
  { file: "src/app/[locale]/contact/page.tsx", prop: "pt", step: "sectionGap", sm: 3, xsBefore: 3 },
];

const siteKey = (site: { file: string; prop: string; step: string; sm: number }) => `${site.file} ${site.prop}: { xs: DENSITY.${site.step}, sm: ${site.sm} }`;

describe("DECISIONS.md §380 the public pages share one phone density scale", () => {
  it("defines eight positive steps, each tighter than every value it replaced", () => {
    // Seven until §569 added `headGap`, the room above a page's H1 on a phone.
    expect(Object.keys(DENSITY)).toHaveLength(8);
    for (const [name, value] of Object.entries(DENSITY) as Array<[string, number]>) {
      expect(value, `${name} must be a positive number`).toBeGreaterThan(0);
    }
    for (const site of CONVERTED_SITES) {
      expect(DENSITY[site.step], `${siteKey(site)} must be tighter than its old xs ${site.xsBefore}`).toBeLessThan(site.xsBefore);
    }
  });

  it("leaves no bare-number xs spacing value outside the named allowlist", () => {
    const offenders: string[] = [];
    for (const { file, text } of FILES) {
      for (const match of text.matchAll(XS_NUMBER_LITERAL)) {
        const lineStart = text.lastIndexOf("\n", match.index) + 1;
        const lineEnd = text.indexOf("\n", match.index);
        const line = text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd);
        if (ALLOWED.some((allowed) => allowed.file === file && line.includes(allowed.line))) continue;
        offenders.push(`${file}: ${line.trim()}`);
      }
    }
    expect(offenders, "a phone-only spacing value written as a number rather than DENSITY.<name>, outside the allowlist — a revert to the old literal must fail here").toEqual([]);
  });

  it("names every allowlisted line where it still stands", () => {
    for (const allowed of ALLOWED) {
      const source = FILES.find((f) => f.file === allowed.file);
      expect(source?.text, `${allowed.file} (${allowed.reason})`).toContain(allowed.line);
    }
  });

  it("records every DENSITY site with its unchanged sm value, and nothing else", () => {
    const found = new Map<string, number>();
    let usages = 0;
    for (const { file, text } of FILES) {
      usages += text.match(/xs:\s*DENSITY\./g)?.length ?? 0;
      for (const match of text.matchAll(XS_DENSITY)) {
        const key = siteKey({ file, prop: match[1], step: match[2], sm: Number(match[3]) });
        found.set(key, (found.get(key) ?? 0) + 1);
      }
    }
    const expected = new Map<string, number>();
    for (const site of CONVERTED_SITES) expected.set(siteKey(site), (expected.get(siteKey(site)) ?? 0) + (site.count ?? 1));
    // Every `xs: DENSITY.x` carries its `sm` beside it in the one shape the table can check.
    expect([...found.values()].reduce((a, b) => a + b, 0), "an xs: DENSITY.<name> without `, sm: <n> }` beside it").toBe(usages);
    expect(Object.fromEntries([...found].sort())).toEqual(Object.fromEntries([...expected].sort()));
  });

  it("leaves the listing card's horizontal padding unconditional", () => {
    // The card's horizontal padding — the width budget `EventFacts.tsx` was measured against
    // (§366, §375) — stays the plain, unconditional 16px it always was.
    const cardLayout = FILES.find((f) => f.file === "src/modules/events/ui/card-layout.ts");
    expect(cardLayout?.text).toContain("px: 2,");
  });
});
