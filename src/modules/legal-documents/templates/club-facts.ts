import clubLegal from "@club/legal.json";
import type { LegalDocumentBody, LegalDocumentSection } from "../domain/content-hash";
import { joinContactAddresses } from "@/modules/contact/domain/shown-address";
import type { Env } from "@/shared/config/env";
import { SAFETY_PROGRAMME } from "@/theme/brand";

/**
 * The club's own facts, filled into the platform's legal templates before the club reads them
 * (`DECISIONS.md` §132): what the deployment knows is written in; what it does not stays a
 * visible `<PLACEHOLDER>` for the Administrator to replace before approving.
 *
 * The facts come from the environment, never from this file: the repository is public (§98),
 * a registered seat is somebody's address, and the club's domain is kept out of `src/` for
 * the same reason (§8). `CLUB_LEGAL_NAME`, `CLUB_REGISTRATION_NUMBER` and
 * `CLUB_REGISTERED_ADDRESS` are on the Vercel projects; the contact address is
 * `EMAIL_REPLY_TO`, the mailbox every email already says to reply to. The seed's sample texts
 * keep every blank: a sample must not look approved.
 *
 * Since §442 the contact address is the one the club chose to show on `/admin/emails` («Adresa de
 * contact afișată»): the reply-to mailbox, the club's own sending account, or both — «a sau b» in the Romanian text,
 * "a or b" in the English one. An approved text keeps the address it was approved with; a change
 * of the setting reaches the legal texts through a new version started from the platform's text.
 */
export type ClubFacts = {
  legalName?: string | null;
  /** The contact address(es) as the Romanian text writes them. */
  contactEmail?: string | null;
  /** The same in the English text's words; absent, `contactEmail`. */
  contactEmailEn?: string | null;
  registeredAddress?: string | null;
  registrationNumber?: string | null;
};

export function clubFactsFromEnv(
  env: Pick<Env, "CLUB_LEGAL_NAME" | "CLUB_REGISTRATION_NUMBER" | "CLUB_REGISTERED_ADDRESS" | "EMAIL_REPLY_TO">,
  /** The addresses in force (`shownContactAddresses`); absent, `EMAIL_REPLY_TO` alone. */
  contactAddresses?: readonly string[],
): ClubFacts {
  const addresses = contactAddresses ?? (env.EMAIL_REPLY_TO ? [env.EMAIL_REPLY_TO] : []);
  return {
    legalName: env.CLUB_LEGAL_NAME ?? null,
    registrationNumber: env.CLUB_REGISTRATION_NUMBER ?? null,
    registeredAddress: env.CLUB_REGISTERED_ADDRESS ?? null,
    contactEmail: addresses.length > 0 ? joinContactAddresses(addresses, "ro") : null,
    contactEmailEn: addresses.length > 0 ? joinContactAddresses(addresses, "en") : null,
  };
}

/**
 * The registration number without a label of its own (§565): `CLUB_REGISTRATION_NUMBER` may be
 * written «CIF 12345678» — which is how the legal texts read it, after «sediul în …,» — while the
 * site's identity line and footer block write «CIF» / «C.I.F.» themselves. A leading «CIF», «C.I.F.»,
 * «CUI» or «C.U.I.», with or without a colon, is dropped; «RO…» and the digits stay as they are.
 */
export function bareRegistrationNumber(value: string): string {
  const bare = value.replace(/^\s*(?:C\.?\s?I\.?\s?F|C\.?\s?U\.?\s?I)\.?(?![A-Za-z])\s*:?\s*/i, "").trim();
  return bare || value.trim();
}

/** Every placeholder the templates use, in both languages, and the fact it stands for. */
const PLACEHOLDERS: ReadonlyArray<[keyof ClubFacts, readonly string[]]> = [
  ["legalName", ["<DENUMIREA JURIDICĂ COMPLETĂ A CLUBULUI>", "<THE CLUB'S FULL LEGAL NAME>"]],
  ["contactEmail", ["<EMAIL DE CONTACT>"]],
  ["contactEmailEn", ["<CONTACT EMAIL>"]],
  ["registeredAddress", ["<ADRESA SEDIULUI>", "<REGISTERED ADDRESS>"]],
  ["registrationNumber", ["<NUMĂR DE ÎNREGISTRARE / CUI>", "<REGISTRATION NUMBER>"]],
];

/** Each `<PLACEHOLDER>` replaced by its value, every time it stands; one without a value left standing. */
function fillPlaceholders(text: string, pairs: ReadonlyArray<readonly [string, string | null | undefined]>): string {
  let out = text;
  for (const [token, value] of pairs) {
    if (!value) continue;
    out = out.split(token).join(value);
  }
  return out;
}

function fillText(text: string, facts: ClubFacts): string {
  return fillPlaceholders(
    text,
    PLACEHOLDERS.flatMap(([fact, tokens]) => {
      const value = fact === "contactEmailEn" ? (facts.contactEmailEn ?? facts.contactEmail) : facts[fact];
      return tokens.map((token) => [token, value] as const);
    }),
  );
}

/** The same body with every heading and paragraph passed through `fill`. */
function mapTexts(body: LegalDocumentBody, fill: (text: string) => string): LegalDocumentBody {
  const sections: LegalDocumentSection[] = body.sections.map((section) => ({
    ...section,
    ...(section.heading !== undefined ? { heading: fill(section.heading) } : {}),
    paragraphs: section.paragraphs.map(fill),
  }));
  return { sections };
}

/** The same body with the known facts written in; unknown ones untouched. */
export function fillClubFacts(body: LegalDocumentBody, facts: ClubFacts): LegalDocumentBody {
  return mapTexts(body, (text) => fillText(text, facts));
}

/**
 * The club's own choices in its legal texts (§884), beside its four facts: whether it has a data
 * protection officer, what its mailbox is and whose, where it publishes photographs, whether it pays
 * prize money, and its safety form's name. A choice, not a fact of the platform's: another club running
 * it answers each differently, so the platform's templates (`privacy-notice.ts`, `terms.ts`) carry a
 * `<PLACEHOLDER>` where the club's sentence goes, and the club's words are `club/legal.json` — the
 * safety form's name is `club/club.json`'s `safetyProgramme` (`SAFETY_PROGRAMME`), which the contact
 * page already prints.
 *
 * Written in when the template module is read (`withClubClauses`), so everything after it — "start from
 * the platform's text", the one press, «Regenerează», the seed and `filledHash`, by which the
 * maintenance job notices a new template (§639) — reads the club's own sentences exactly as before
 * they moved: `tests/unit/legal-documents/filled-hash-parity.test.ts` holds this club's filled text to
 * the hash recorded before the move, so no «Șablon nou» digest goes out for it. Never through a
 * `{{field}}`: a new field would change every template's hash and send that digest.
 *
 * A choice left out of the file — or written in one language only (both or neither) — stays its
 * visible `<PLACEHOLDER>`, which `remainingPlaceholders` names and `approveVersion` refuses to approve
 * (§884): a fork's empty `legal.json` gives drafts with holes, never this club's sentences
 * (`tests/fork/legal.test.ts`).
 */
type ClauseWords = { readonly ro?: string; readonly en?: string };

/** The shape of `club/legal.json`: every entry optional, so a club that has not written one keeps its placeholder. */
export type ClubLegalClauses = {
  readonly dataProtectionOfficer?: ClauseWords;
  readonly mailbox?: {
    /** The sentence that says what account the club's mailbox is, and whose. */
    readonly account?: ClauseWords;
    /** The sentence that says whether the mailbox's provider also processes data under its own terms. */
    readonly providerTerms?: ClauseWords;
    /** The mailbox's bare name, as «prin … sau Mailgun» says it. */
    readonly name?: ClauseWords;
    /** «the club's …», as «prin … sau prin serviciul de e-mail al clubului» says it. */
    readonly theClubs?: ClauseWords;
    /** The club's mailbox with its company in brackets, as the fallback road says it. */
    readonly withCompany?: ClauseWords;
    /** The mailbox's company alone, in the list of companies that may access data from the US. */
    readonly company?: ClauseWords;
  };
  /** Where the club publishes photographs, the platforms named. */
  readonly photoChannels?: ClauseWords;
  /** The terms' sentence on prize money. */
  readonly prizeMoney?: ClauseWords;
  /** The association's president, as the terms name who represents it (§1060). */
  readonly president?: ClauseWords;
  /** The terms' sentence on the club's name, short name and identity signs (§1060). */
  readonly identity?: ClauseWords;
  /** The day the association was founded, `YYYY-MM-DD` (§1061). */
  readonly foundedOn?: string;
  /**
   * The club's first group run, the day the club was born (§1101; the owner, 2026-12-10: «vreau să fie mai vizibil că BVR e
   * înființat pe 22 mai 2023 când a avut loc prima alergare»): its day, `YYYY-MM-DD`, and the public page that shows it.
   */
  readonly firstRun?: { readonly on?: string; readonly url?: string };
  /** Who founded the club (§1062). */
  readonly founder?: string;
  /**
   * The club's own paragraph about itself, for search engines and assistants (`/llms.txt`, §1062): `{legalName}` and
   * `{cif}` are filled from the environment, so the file never carries them.
   */
  readonly about?: ClauseWords;
  /**
   * The club's own words after its club on Strava in «Despre noi» → «Rădăcini» (§1063; the owner, 2026-12-03: «scrie că grupul
   * de Strava este administrat de Amalia și Marius»): who runs it, in both languages or neither (`clubStravaNote`).
   */
  readonly strava?: ClauseWords;
  /**
   * How the club began (§1063; the owner, 2026-12-03: «trebuie să apară la secțiunea "rădăcini" cu link-uri»): each step a
   * day (`YYYY-MM-DD`), the public page that shows it (`https://`; none for a step no public page shows, such as a private
   * group's founding) and what it was, in both languages. No quote under a step since §1078 (the owner, 2026-12-06, choosing
   * «fără citate»). «Despre noi» → «Cronologie» lists them, oldest first (`clubOrigins`).
   */
  readonly origins?: ReadonlyArray<ClauseWords & { readonly on?: string; readonly landmark?: boolean; readonly url?: string; readonly title?: string }>;
  /**
   * The group's notable events (§1070; the owner, 2026-12-04, choosing «Trei secțiuni»: «Cronologie», «Evenimente importante»
   * pe categorii, «În presă»): each category its title, in both languages, over its steps, written as `origins`' are.
   */
  readonly events?: ReadonlyArray<ClauseWords & { readonly editions?: boolean; readonly steps?: ClubLegalClauses["origins"] }>;
  /**
   * The group in the press (§1069; the owner, 2026-12-04: «trebuie secțiune separată I guess, că or să tot fie»), by event since
   * §1075 (the owner, 2026-12-05: «as vrea sa trec mai degraba "eveniment" + surse pentru ca un eveniment poate avea mai multe
   * media coverages»): each event its title, in both languages, over its sources, each written as a step of `origins` is — its
   * day, its address and its words, the publication's name (§1078).
   */
  readonly press?: ClubLegalClauses["events"];
};

const CLUB_LEGAL: ClubLegalClauses = clubLegal;

/**
 * The association's president as `club/legal.json` names her (§1060): the terms' §1 and the identity
 * line's «Președinte asociație» when the card on «Pagini» → «Contact» has no name typed. Null for a club
 * whose file names nobody.
 */
export const CLUB_PRESIDENT_NAME: string | null = CLUB_LEGAL.president?.ro?.trim() || null;

/**
 * The day the association was founded as `club/legal.json` writes it (§1061; the owner, 2026-12-02: «scrie pe site și când a
 * fost înființată asociația»), noon UTC so no time zone moves the day; the identity line ends with it. Null when the
 * file names no day, or not a `YYYY-MM-DD` one.
 */
export const CLUB_FOUNDED_ON: Date | null = /^\d{4}-\d{2}-\d{2}$/.test(CLUB_LEGAL.foundedOn ?? "") ? new Date(`${CLUB_LEGAL.foundedOn}T12:00:00Z`) : null;

/**
 * The club's first group run as `club/legal.json` writes it (§1101): its day at noon UTC, as `CLUB_FOUNDED_ON`'s, and its page where
 * that is an `https://` address. Null when the file names no `YYYY-MM-DD` day: «Rădăcini» then says nothing of it.
 */
export const CLUB_FIRST_RUN: { day: Date; url: string | null } | null = /^\d{4}-\d{2}-\d{2}$/.test(CLUB_LEGAL.firstRun?.on ?? "")
  ? { day: new Date(`${CLUB_LEGAL.firstRun?.on}T12:00:00Z`), url: CLUB_LEGAL.firstRun?.url?.startsWith("https://") ? CLUB_LEGAL.firstRun.url : null }
  : null;

/** Who founded the club, as `club/legal.json` names them (§1062); null for a club whose file names nobody. */
export const CLUB_FOUNDER_NAME: string | null = CLUB_LEGAL.founder?.trim() || null;

/**
 * The association's legal name and its CIF written bare, as the environment sets them; null where it does not (§1062). And the
 * club's site's domain, for a step of `origins` that names it (§1079); unsaid, none.
 */
export type ClubNamedFacts = { legalName: string | null; cif: string | null; domain?: string | null };

/**
 * The club's words with the association's `{legalName}` and `{cif}` filled, so the club's file never carries them (§1062): the
 * `about` paragraph's, and a step's of `origins` (§1068) — its address too, and the site's `{domain}` (§1079), which no file
 * but `SETUP.md` §26 writes (`AGENTS.md` §8). Null when a fact they name is unset — never a sentence with a hole.
 */
export function withClubFacts(words: string, facts: ClubNamedFacts): string | null {
  let filled = words;
  for (const [name, value] of Object.entries({ legalName: facts.legalName, cif: facts.cif, domain: facts.domain ?? null })) {
    if (!filled.includes(`{${name}}`)) continue;
    if (!value) return null;
    filled = filled.split(`{${name}}`).join(value);
  }
  return filled;
}

/**
 * The club's own paragraph about itself in one language (§1062), its `{legalName}` and `{cif}` filled; null when the file
 * has none in both languages, or when a fact it names is unset — never a sentence with a hole.
 */
export function clubAboutParagraph(locale: ClauseLocale, facts: ClubNamedFacts): string | null {
  const words = clauseValue(CLUB_LEGAL.about, locale);
  return words ? withClubFacts(words, facts) : null;
}

type ClauseLocale = "ro" | "en";

/** A step of how the club began (§1063): its day, the public page that shows it and what it was. */
export type ClubOrigin = {
  readonly on: string;
  readonly day: Date;
  /** A milestone among the steps — the association's founding — written bold from its day to its end (§1069). */
  readonly landmark: boolean;
  /**
   * The linked page's own title, verbatim: the link is on it alone — where the step's words name it, there, quoted (§1078) or
   * else bare, as «(WHOIS)» (§1079); else after them, quoted (§1070); null, the words are the link.
   */
  readonly title: string | null;
  readonly url: string | null;
  readonly words: Readonly<Record<ClauseLocale, string>>;
};

/**
 * The steps `origins` writes, oldest first — each only whole: a day that exists (`2023-02-30` is none), an `https:` address
 * with no credentials in it where it gives one (a step without one is the club's own word, shown without a link) and its words
 * in both languages (one language is a hole, never the other language's words, §352); `landmark`, where it says one, `true` or
 * `false`. A step with a hole is left out, never shown half; the club's own file is held to every step it writes by `tests/unit/content/about-page.test.ts`. The day is noon UTC,
 * as the founding day's, so no time zone moves it.
 */
export function clubOrigins(steps: ClubLegalClauses["origins"] = CLUB_LEGAL.origins): ClubOrigin[] {
  const whole: ClubOrigin[] = [];
  for (const step of steps ?? []) {
    const on = step.on?.trim() ?? "";
    const day = /^\d{4}-\d{2}-\d{2}$/.test(on) ? new Date(`${on}T12:00:00Z`) : null;
    if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== on) continue;
    if (step.landmark !== undefined && typeof step.landmark !== "boolean") continue;
    // A title is the linked page's own: a blank one, or one with no page to link, is a hole.
    const title = typeof step.title === "string" ? step.title.trim() : null;
    if (step.title !== undefined && (!title || step.url === undefined)) continue;
    const url = step.url === undefined ? null : httpsAddress(step.url);
    if (step.url !== undefined && !url) continue;
    const ro = clauseValue(step, "ro");
    const en = clauseValue(step, "en");
    if (!ro || !en) continue;
    whole.push({ on, day, landmark: step.landmark === true, url, title, words: { ro, en } });
  }
  return whole.sort((a, b) => a.on.localeCompare(b.on));
}

/**
 * An `https:` address on a named host, without a user or a password in it; anything else, null. A fact it names stays `{domain}`:
 * in a path the parser writes `%7Bdomain%7D`, which `withClubFacts` would never fill (§1130).
 */
function httpsAddress(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    const named = url.protocol === "https:" && url.hostname.includes(".") && !url.username && !url.password;
    return named ? url.href.replace(/%7B(\w+)%7D/g, "{$1}") : null;
  } catch {
    return null;
  }
}

/** How the club began, as `club/legal.json` writes it (§1063); empty for a club whose file says nothing. */
export const CLUB_ORIGINS: readonly ClubOrigin[] = clubOrigins();

/**
 * A category of the group's notable events (§1070): its title in both languages, over its whole steps, oldest first; `editions`
 * where each step is an edition of one event, numbered on «Cronologie» in that order (§1085).
 */
export type ClubEventGroup = { readonly title: Readonly<Record<ClauseLocale, string>>; readonly editions?: boolean; readonly steps: readonly ClubOrigin[] };

/**
 * The categories `events` writes, in the file's order — each only with its title in both languages (one language is a hole,
 * §352) and at least one whole step; a step with a hole is left out of its category, as of `origins`.
 */
export function clubEventGroups(groups: ClubLegalClauses["events"] = CLUB_LEGAL.events): ClubEventGroup[] {
  const whole: ClubEventGroup[] = [];
  for (const group of groups ?? []) {
    const ro = clauseValue(group, "ro");
    const en = clauseValue(group, "en");
    const steps = clubOrigins(group.steps ?? []);
    if (ro && en && steps.length > 0) whole.push({ title: { ro, en }, ...(group.editions === true ? { editions: true } : {}), steps });
  }
  return whole;
}

/** The group's notable events by category, as `club/legal.json` writes them (§1070); empty for a club whose file has none. */
export const CLUB_EVENTS: readonly ClubEventGroup[] = clubEventGroups();

/**
 * The group in the press by event, as `club/legal.json` writes it (§1069, §1075): each event a heading over its sources, read as
 * the events' categories are; empty for a club whose file says nothing — never the steps.
 */
export const CLUB_PRESS: readonly ClubEventGroup[] = clubEventGroups(CLUB_LEGAL.press ?? []);

/**
 * The club's words after its club on Strava (§1063), in each language — only when written in both: a hole is never filled with
 * the other language's words (§352), so a note in one language is no note.
 */
export function clubStravaNote(words: ClauseWords | undefined = CLUB_LEGAL.strava): Readonly<Record<ClauseLocale, string>> | null {
  const ro = clauseValue(words, "ro");
  const en = clauseValue(words, "en");
  return ro && en ? { ro, en } : null;
}

/** Who runs the club on Strava, as `club/legal.json` says (§1063); null for a club whose file says nothing. */
export const CLUB_STRAVA_NOTE: Readonly<Record<ClauseLocale, string>> | null = clubStravaNote();

/** Every choice's placeholder in each language, and where its words are. */
export const CLUB_CLAUSES: ReadonlyArray<{
  placeholder: Record<ClauseLocale, string>;
  words: (clauses: ClubLegalClauses, safetyProgramme: ClauseWords) => ClauseWords | undefined;
}> = [
  { placeholder: { ro: "<RESPONSABILUL CU PROTECȚIA DATELOR>", en: "<DATA PROTECTION OFFICER>" }, words: (c) => c.dataProtectionOfficer },
  { placeholder: { ro: "<CĂSUȚA DE E-MAIL A CLUBULUI: CE CONT ESTE>", en: "<THE CLUB'S MAILBOX: WHAT ACCOUNT IT IS>" }, words: (c) => c.mailbox?.account },
  {
    placeholder: { ro: "<CĂSUȚA DE E-MAIL A CLUBULUI: REGULILE FURNIZORULUI>", en: "<THE CLUB'S MAILBOX: ITS PROVIDER'S OWN TERMS>" },
    words: (c) => c.mailbox?.providerTerms,
  },
  { placeholder: { ro: "<NUMELE CĂSUȚEI CLUBULUI>", en: "<THE CLUB'S MAILBOX NAME>" }, words: (c) => c.mailbox?.name },
  { placeholder: { ro: "<CĂSUȚA CLUBULUI>", en: "<THE CLUB'S MAILBOX>" }, words: (c) => c.mailbox?.theClubs },
  { placeholder: { ro: "<CĂSUȚA CLUBULUI ȘI FIRMA EI>", en: "<THE CLUB'S MAILBOX AND ITS COMPANY>" }, words: (c) => c.mailbox?.withCompany },
  { placeholder: { ro: "<FIRMA CĂSUȚEI CLUBULUI>", en: "<THE CLUB'S MAILBOX COMPANY>" }, words: (c) => c.mailbox?.company },
  { placeholder: { ro: "<UNDE PUBLICĂ CLUBUL FOTOGRAFII>", en: "<WHERE THE CLUB PUBLISHES PHOTOGRAPHS>" }, words: (c) => c.photoChannels },
  { placeholder: { ro: "<PREMIILE ÎN BANI>", en: "<PRIZE MONEY>" }, words: (c) => c.prizeMoney },
  { placeholder: { ro: "<PREȘEDINTELE ASOCIAȚIEI>", en: "<THE ASSOCIATION'S PRESIDENT>" }, words: (c) => c.president },
  { placeholder: { ro: "<IDENTITATEA CLUBULUI>", en: "<THE CLUB'S IDENTITY>" }, words: (c) => c.identity },
  { placeholder: { ro: "<NUMELE FORMULARULUI DE SIGURANȚĂ>", en: "<THE SAFETY FORM'S NAME>" }, words: (_, safetyProgramme) => safetyProgramme },
];

/** A choice's words in one language — only when the club wrote it in both (both or neither). */
function clauseValue(words: ClauseWords | undefined, locale: ClauseLocale): string | undefined {
  const ro = words?.ro?.trim();
  const en = words?.en?.trim();
  if (!ro || !en) return undefined;
  return locale === "ro" ? ro : en;
}

/**
 * The platform's template with the club's choices written in (§884): what `privacy-notice.ts` and
 * `terms.ts` export. `clauses` and `safetyProgramme` are the club's files; a test passes others.
 */
export function withClubClauses(
  locale: ClauseLocale,
  body: LegalDocumentBody,
  clauses: ClubLegalClauses = CLUB_LEGAL,
  safetyProgramme: ClauseWords = SAFETY_PROGRAMME,
): LegalDocumentBody {
  const pairs = CLUB_CLAUSES.map(({ placeholder, words }) => [placeholder[locale], clauseValue(words(clauses, safetyProgramme), locale)] as const);
  return mapTexts(body, (text) => fillPlaceholders(text, pairs));
}

/** The placeholders still standing in a body — what the Administrator has left to type. */
export function remainingPlaceholders(body: LegalDocumentBody): string[] {
  const found = new Set<string>();
  for (const section of body.sections) {
    for (const text of [section.heading ?? "", ...section.paragraphs]) {
      for (const match of text.matchAll(/<[A-ZĂÂÎȘȚ'’][^<>]{3,}>/g)) found.add(match[0]);
    }
  }
  return [...found];
}
