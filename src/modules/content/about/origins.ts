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
 * under it. A landmark, the association's founding, bold from its day to its end (§1069). The group's notable events (§1070) on the
 * same line since §1083, each step at its day, named by its event in italic, so the page can filter by it. Only the seed of a page
 * saved before it had sections (`page-settings.ts`): from the first save on, the words are the club's, kept in the page's row, and
 * this file is no longer read for them.
 */

/** A day as the identity line writes it (§1061): «23 iulie 2025», "23 July 2025". */
export function foundedDay(locale: Locale, day: Date): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(day);
}

/** A day under its year's heading (§1078): «1 martie», "1 March". */
function dayInYear(locale: Locale, day: Date): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", timeZone: "UTC" }).format(day);
}

type Mark = { type: "bold" } | { type: "italic" } | { type: "link"; attrs: { href: string } };
type Text = { type: "text"; text: string; marks?: Mark[] };

const plain = (text: string): Text => ({ type: "text", text });
const link = (text: string, href: string): Text => ({ type: "text", text, marks: [{ type: "link", attrs: { href } }] });
const bold = (node: Text): Text => ({ ...node, marks: [{ type: "bold" }, ...(node.marks ?? [])] });
const italic = (node: Text): Text => ({ ...node, marks: [{ type: "italic" }, ...(node.marks ?? [])] });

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
 * A step's words and its link (§1070, §1078, §1079): the link on the page's own title — in place where the words name it, quoted
 * in the language's own marks or else bare, as «(WHOIS)»; else after them, quoted — and on the words themselves for a step that
 * gives no title; no link for a step with no page.
 */
function stepWords(locale: Locale, step: ClubOrigin): Text[] {
  const words = step.words[locale];
  if (!step.url) return [plain(words)];
  if (!step.title) return [link(words, step.url)];
  const quotedTitle = quoted(locale, step.title);
  const title = words.includes(quotedTitle) ? quotedTitle : step.title;
  const at = words.indexOf(title);
  if (at === -1) return [plain(`${words}: `), link(quotedTitle, step.url)];
  return [plain(words.slice(0, at)), link(title, step.url), plain(words.slice(at + title.length))];
}

/**
 * A step's line: its day in bold, then an event's step its event's name in italic and « – » (§1083), then its words (`stepWords`). A
 * landmark is bold from its day to its end, so it stands out among the steps (§1069; the owner, 2026-12-04, of the association's
 * founding: «trebuie marcat diferit, ca și landmark»).
 */
function stepLine(locale: Locale, step: ClubOrigin, day: string, event: string | null): Text[] {
  const line = [plain(": "), ...(event ? [italic(plain(event)), plain(" – ")] : []), ...stepWords(locale, step)];
  return joined([bold(plain(day)), ...(step.landmark ? line.map(bold) : line)]);
}

/**
 * The club's site's domain (§1079): the host of its real site — `PRODUCTION_SITE_URL` where that is set (QA's), else
 * `APP_BASE_URL` (production's) — without its `www.`; none where that is no domain, as a developer's `localhost`.
 */
export function siteDomain(address: string | undefined): string | null {
  let host: string;
  try {
    host = new URL(address ?? "").hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
  return host.includes(".") && !/^[\d.]+$/.test(host) ? host : null;
}

/**
 * The association's name and CIF as the environment sets them (§1062): what a step's words may name, as `{legalName}` and
 * `{cif}` (§1068; the owner, 2026-12-04: «aici la „23 iulie 2025: Se înființează asociația sportivă a clubului, fără scop
 * patrimonial” zi și CIF-ul»); and the site's `{domain}`, in its words and its address (§1079; the owner, 2026-12-06, of the
 * domain's step: «scrie și asociația și whois»).
 */
function namedFacts(): ClubNamedFacts {
  const facts = clubFactsFromEnv(env);
  return {
    legalName: facts.legalName ?? null,
    cif: facts.registrationNumber ? bareRegistrationNumber(facts.registrationNumber) : null,
    domain: siteDomain(env.PRODUCTION_SITE_URL ?? env.APP_BASE_URL),
  };
}

/**
 * The steps whose words and address say all they name, the facts filled: a step naming a fact that is unset — in either language
 * or in its address (§1079), so both lists stay alike — is left out, never a sentence with a hole or a link to nowhere.
 */
function told(steps: readonly ClubOrigin[], facts: ClubNamedFacts): ClubOrigin[] {
  return steps.flatMap((step): ClubOrigin[] => {
    const ro = withClubFacts(step.words.ro, facts);
    const en = withClubFacts(step.words.en, facts);
    const url = step.url === null ? null : withClubFacts(step.url, facts);
    return ro === null || en === null || (step.url !== null && url === null) ? [] : [{ ...step, url, words: { ro, en } }];
  });
}

const heading = (text: string) => ({ type: "heading" as const, attrs: { level: 3 as const }, content: [plain(text)] });

/** A step on the line, and the event it is of — null for one of the club's own. */
type LineStep = { step: ClubOrigin; event: string | null };

/** An edition's word after its event's name (§1085): «Crosul aniversar (ediția 2)», "The anniversary run (edition 2)". */
const EDITION: Record<Locale, string> = { ro: "ediția", en: "edition" };

/** An event's steps on the line, each named by its event, an edition numbered in the order of its group's steps (§1085). */
function eventSteps(locale: Locale, group: ClubEventGroup, facts: ClubNamedFacts): LineStep[] {
  return group.steps.flatMap((step, index) =>
    told([step], facts).map((filled) => ({
      step: filled,
      event: group.editions ? `${group.title[locale]} (${EDITION[locale]} ${index + 1})` : group.title[locale],
    })),
  );
}

/**
 * The steps as one document in `locale` (§1078): each year a heading over its steps' list, oldest first, the day written without
 * the year its heading says; the events' steps (§1070) among them since §1083, each at its day, named by its event, a step of the
 * club's own first on a day both have; the empty document for a club whose file tells none.
 */
export function originsDoc(
  locale: Locale,
  steps: readonly ClubOrigin[] = CLUB_ORIGINS,
  facts: ClubNamedFacts = namedFacts(),
  events: readonly ClubEventGroup[] = [],
): RichTextDoc {
  const list: LineStep[] = [
    ...told(steps, facts).map((step) => ({ step, event: null })),
    ...events.flatMap((group) => eventSteps(locale, group, facts)),
  ].sort((a, b) => a.step.on.localeCompare(b.step.on));
  const years = [...new Set(list.map(({ step }) => step.on.slice(0, 4)))];
  return {
    type: "doc",
    content: years.flatMap((year) => [
      heading(year),
      {
        type: "bulletList" as const,
        content: list
          .filter(({ step }) => step.on.startsWith(`${year}-`))
          .map(({ step, event }) => ({
            type: "listItem" as const,
            content: [{ type: "paragraph" as const, content: stepLine(locale, step, dayInYear(locale, step.day), event) }],
          })),
      },
    ]),
  };
}

/** «Cronologie» as the page seeds it (§1083): the club's own steps and its events' on one line. */
export const seededTimeline = (locale: Locale): RichTextDoc => originsDoc(locale, CLUB_ORIGINS, namedFacts(), CLUB_EVENTS);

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
