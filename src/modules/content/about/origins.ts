import { intlLocale } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import type { RichTextDoc } from "@/modules/content/rich-text/domain/schema";
import {
  bareRegistrationNumber,
  CLUB_EVENTS,
  CLUB_ORIGINS,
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
 * aici»): `club/legal.json`'s `origins`, written once as a document of the site's rich-text editor, in each language — a list,
 * oldest first, each step its day, then its words, linked to the public page that shows it with that site's name after it, and
 * the page's own words where the club quotes them; a landmark, the association's founding, bold from its day to its end (§1069). Only the seed of a page saved before it had sections (`page-settings.ts`):
 * from the first save on, the words are the club's, kept in the page's row, and this file is no longer read for them.
 */

/** A day as the identity line writes it (§1061): «23 iulie 2025», "23 July 2025". */
export function foundedDay(locale: Locale, day: Date): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(day);
}

/** The site a step's page is on, as a reader recognises it: `www.facebook.com` → «facebook.com». */
function siteOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

type Mark = { type: "bold" } | { type: "link"; attrs: { href: string } };
type Text = { type: "text"; text: string; marks?: Mark[] };

/**
 * A step's line: its day in bold, then its words and the public page that shows it, that site's name after the link — the link
 * on the page's own title, quoted, where the step gives one (§1070; the owner, choosing «linkul doar pe titlul evenimentului»),
 * else on its words. A landmark is bold from its day to its end, so it stands out among the steps (§1069; the owner, 2026-12-04,
 * of the association's founding: «trebuie marcat diferit, ca și landmark»).
 */
function stepLine(locale: Locale, step: ClubOrigin): Text[] {
  const day: Text = { type: "text", text: foundedDay(locale, step.day), marks: [{ type: "bold" }] };
  const link = (text: string, href: string): Text => ({ type: "text", text, marks: [{ type: "link", attrs: { href } }] });
  const words: Text[] = !step.url
    ? [{ type: "text", text: `: ${step.words[locale]}` }]
    : step.title
      ? [{ type: "text", text: `: ${step.words[locale]}: ` }, link(quoted(locale, step.title), step.url), { type: "text", text: ` (${siteOf(step.url)})` }]
      : [{ type: "text", text: ": " }, link(step.words[locale], step.url), { type: "text", text: ` (${siteOf(step.url)})` }];
  return [day, ...(step.landmark ? words.map((node): Text => ({ ...node, marks: [{ type: "bold" }, ...(node.marks ?? [])] })) : words)];
}

/** The page's words quoted in the language's own marks: „…” in Romanian, “…” in English. */
function quoted(locale: Locale, words: string): string {
  return locale === "ro" ? `„${words}”` : `“${words}”`;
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

/** The steps as a list in `locale`, each its line and, under it, the page's words it quotes. */
function stepList(locale: Locale, steps: readonly ClubOrigin[]) {
  return {
    type: "bulletList" as const,
    content: steps.map((step) => ({
      type: "listItem" as const,
      content: [
        { type: "paragraph" as const, content: stepLine(locale, step) },
        ...(step.quote
          ? [{ type: "paragraph" as const, content: [{ type: "text" as const, text: quoted(locale, step.quote[locale]), marks: [{ type: "italic" as const }] }] }]
          : []),
      ],
    })),
  };
}

/** The steps as one document in `locale`; the empty document for a club whose file tells none. */
export function originsDoc(locale: Locale, steps: readonly ClubOrigin[] = CLUB_ORIGINS, facts: ClubNamedFacts = namedFacts()): RichTextDoc {
  const list = told(steps, facts);
  return list.length === 0 ? { type: "doc", content: [] } : { type: "doc", content: [stepList(locale, list)] };
}

/**
 * The group's notable events as one document in `locale` (§1070): each category a heading over its steps' list, in the file's
 * order; a category none of whose steps is told left out, heading and all; the empty document for a club whose file has none.
 */
export function eventsDoc(locale: Locale, groups: readonly ClubEventGroup[] = CLUB_EVENTS, facts: ClubNamedFacts = namedFacts()): RichTextDoc {
  return {
    type: "doc",
    content: groups.flatMap((group) => {
      const list = told(group.steps, facts);
      if (list.length === 0) return [];
      return [{ type: "heading" as const, attrs: { level: 3 as const }, content: [{ type: "text" as const, text: group.title[locale] }] }, stepList(locale, list)];
    }),
  };
}
