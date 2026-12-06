import { intlLocale } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import type { RichTextDoc } from "@/modules/content/rich-text/domain/schema";
import {
  bareRegistrationNumber,
  CLUB_EVENTS,
  CLUB_ORIGINS,
  CLUB_PRESS,
  type ClubEventGroup,
  type ClubNamedFacts,
  type ClubOrigin,
  clubFactsFromEnv,
  withClubFacts,
} from "@/modules/legal-documents/templates/club-facts";
import { env } from "@/shared/config/env";

/**
 * How the club began, as the first text of the section «Cronologie» («Cum a început» until §1068; §1063, made a section the club
 * writes by §1065; the owner, 2026-12-04: «nu ar trebui să afișez neapărat grupul de WhatsApp, să pot edita eu ce am făcut
 * aici»): `club/legal.json`'s `origins`, written once as a document of the site's rich-text editor, in each language. Short lines
 * under each year's heading since §1078 (the owner, 2026-12-06: «trebuie un format mai drăguț și mai clean», choosing «Pe ani,
 * rânduri scurte»): each step its day, then its words, the link on the page's own title; no site's name after it and no quote
 * under it. A landmark, the association's founding, bold from its day to its end (§1069). Only the seed of a page saved before it
 * had sections (`page-settings.ts`): from the first save on, the words are the club's, kept in the page's row, and this file is
 * no longer read for them.
 */

/** A day as the identity line writes it (§1061): «23 iulie 2025», "23 July 2025". */
export function foundedDay(locale: Locale, day: Date): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(day);
}

/** A day under its year's heading (§1078): «1 martie», "1 March". */
function dayInYear(locale: Locale, day: Date): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", timeZone: "UTC" }).format(day);
}

type Mark = { type: "bold" } | { type: "link"; attrs: { href: string } };
type Text = { type: "text"; text: string; marks?: Mark[] };

const plain = (text: string): Text => ({ type: "text", text });
const link = (text: string, href: string): Text => ({ type: "text", text, marks: [{ type: "link", attrs: { href } }] });
const bold = (node: Text): Text => ({ ...node, marks: [{ type: "bold" }, ...(node.marks ?? [])] });

/** The nodes as the editor keeps them: no empty text, and neighbours with the same marks one node. */
function joined(nodes: readonly Text[]): Text[] {
  const out: Text[] = [];
  for (const node of nodes) {
    if (node.text === "") continue;
    const last = out[out.length - 1];
    if (last && JSON.stringify(last.marks ?? []) === JSON.stringify(node.marks ?? [])) out[out.length - 1] = { ...last, text: last.text + node.text };
    else out.push(node);
  }
  return out;
}

/** The page's words quoted in the language's own marks: „…” in Romanian, “…” in English. */
function quoted(locale: Locale, words: string): string {
  return locale === "ro" ? `„${words}”` : `“${words}”`;
}

/**
 * A step's words and its link (§1070, §1078): the link on the page's own title, quoted — where the words already name it so, in
 * place; else after them — and on the words themselves for a step that gives no title; no link for a step with no page.
 */
function stepWords(locale: Locale, step: ClubOrigin): Text[] {
  const words = step.words[locale];
  if (!step.url) return [plain(words)];
  if (!step.title) return [link(words, step.url)];
  const title = quoted(locale, step.title);
  const at = words.indexOf(title);
  if (at === -1) return [plain(`${words}: `), link(title, step.url)];
  return [plain(words.slice(0, at)), link(title, step.url), plain(words.slice(at + title.length))];
}

/**
 * A step's line: its day in bold, then its words (`stepWords`). A landmark is bold from its day to its end, so it stands out
 * among the steps (§1069; the owner, 2026-12-04, of the association's founding: «trebuie marcat diferit, ca și landmark»).
 */
function stepLine(locale: Locale, step: ClubOrigin, day: string): Text[] {
  const line = [plain(": "), ...stepWords(locale, step)];
  return joined([bold(plain(day)), ...(step.landmark ? line.map(bold) : line)]);
}

/**
 * The association's name and CIF as the environment sets them (§1062): what a step's words may name, as `{legalName}` and
 * `{cif}` (§1068; the owner, 2026-12-04: «aici la „23 iulie 2025: Se înființează asociația sportivă a clubului, fără scop
 * patrimonial” zi și CIF-ul»).
 */
function namedFacts(): ClubNamedFacts {
  const facts = clubFactsFromEnv(env);
  return { legalName: facts.legalName ?? null, cif: facts.registrationNumber ? bareRegistrationNumber(facts.registrationNumber) : null };
}

/**
 * The steps whose words say all they name, the facts filled: a step whose words name a fact that is unset — in either language,
 * so both lists stay alike — is left out, never a sentence with a hole.
 */
function told(steps: readonly ClubOrigin[], facts: ClubNamedFacts): ClubOrigin[] {
  return steps.flatMap((step): ClubOrigin[] => {
    const ro = withClubFacts(step.words.ro, facts);
    const en = withClubFacts(step.words.en, facts);
    return ro === null || en === null ? [] : [{ ...step, words: { ro, en } }];
  });
}

const heading = (text: string) => ({ type: "heading" as const, attrs: { level: 3 as const }, content: [plain(text)] });

/** The steps as a list in `locale`, each its line, its day as `dayOf` writes it. */
function stepList(locale: Locale, steps: readonly ClubOrigin[], dayOf: (step: ClubOrigin) => string) {
  return {
    type: "bulletList" as const,
    content: steps.map((step) => ({ type: "listItem" as const, content: [{ type: "paragraph" as const, content: stepLine(locale, step, dayOf(step)) }] })),
  };
}

/**
 * The steps as one document in `locale` (§1078): each year a heading over its steps' list, oldest first, the day written without
 * the year its heading says; the empty document for a club whose file tells none.
 */
export function originsDoc(locale: Locale, steps: readonly ClubOrigin[] = CLUB_ORIGINS, facts: ClubNamedFacts = namedFacts()): RichTextDoc {
  const list = [...told(steps, facts)].sort((a, b) => a.on.localeCompare(b.on));
  const years = [...new Set(list.map((step) => step.on.slice(0, 4)))];
  return {
    type: "doc",
    content: years.flatMap((year) => [
      heading(year),
      stepList(
        locale,
        list.filter((step) => step.on.startsWith(`${year}-`)),
        (step) => dayInYear(locale, step.day),
      ),
    ]),
  };
}

/**
 * The group's notable events as one document in `locale` (§1070): each category a heading over its steps' list, in the file's
 * order, each step written as the timeline's are (§1078) with its whole day; a category none of whose steps is told left out,
 * heading and all; the empty document for a club whose file has none.
 */
export function eventsDoc(locale: Locale, groups: readonly ClubEventGroup[] = CLUB_EVENTS, facts: ClubNamedFacts = namedFacts()): RichTextDoc {
  return {
    type: "doc",
    content: groups.flatMap((group) => {
      const list = told(group.steps, facts);
      if (list.length === 0) return [];
      return [heading(group.title[locale]), stepList(locale, list, (step) => foundedDay(locale, step.day))];
    }),
  };
}

/**
 * The group in the press as one document in `locale` (§1069, by event since §1075), compact since §1078 (the owner, 2026-12-06,
 * choosing «Pe ani, rânduri scurte»): one list, each event its title in bold over one line of its sources — each the
 * publication's name, linked to the article where it has one, and its day — « · » between them; an event none of whose sources
 * is told left out; the empty document for a club whose file has none.
 */
export function pressDoc(locale: Locale, groups: readonly ClubEventGroup[] = CLUB_PRESS, facts: ClubNamedFacts = namedFacts()): RichTextDoc {
  const items = groups.flatMap((group) => {
    const sources = told(group.steps, facts);
    if (sources.length === 0) return [];
    const line = sources.flatMap((source, index) => [
      ...(index > 0 ? [plain(" · ")] : []),
      source.url ? link(source.words[locale], source.url) : plain(source.words[locale]),
      plain(`, ${foundedDay(locale, source.day)}`),
    ]);
    return [
      {
        type: "listItem" as const,
        content: [
          { type: "paragraph" as const, content: [bold(plain(group.title[locale]))] },
          { type: "paragraph" as const, content: joined(line) },
        ],
      },
    ];
  });
  return { type: "doc", content: items.length === 0 ? [] : [{ type: "bulletList" as const, content: items }] };
}
