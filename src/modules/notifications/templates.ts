import type { EmailLocale, OutgoingEmail } from "@/infrastructure/email/adapter";
import { RSVP_CONFIRM_HOURS } from "@/modules/rsvp/domain/link-life";
import { rsvpMemberClause } from "@/modules/rsvp/notice-words";
import type { EmailMessageType } from "@/db/schema/email-outbox";
import type { RegistrationCancelReasonKind } from "@/db/schema/registrations";
import { CARD_COLUMN_PX, emailBodyParts, newsletterBodyParts, readEmailBody, type EmailBodyPart } from "./domain/email-rich-text";
import type { RichTextDoc } from "@/modules/content/rich-text/domain/schema";
import { copyFor, onlyMissingFacts, type EmailCopy, fillPlaceholders } from "./domain/email-copy";
import { organizerParagraphs } from "./domain/organizer-message";
import { audienceOf } from "./domain/email-audience";
import { tagsOfMessageType, tagSubject } from "./domain/subject-tags";
import { isRelayMessage, type RelayMessageType } from "./domain/relay";
import { type EmailEventFacts, type EventFactsBlock, eventFactsBlock, eventProgrammeBlock } from "./domain/event-facts";
import { DEFAULT_TOKEN_HOURS } from "./domain/token-lifetime";
import type { EventChangeKind } from "@/modules/events/domain/event-changes";
import { CLUB_NAME, COLOR, EMAIL_EMPHASIS, EMAIL_ORGANIZER_WORDS } from "@/theme/brand";
import { capitalizeFirst, formatBirthDate, ZONE_WORDS } from "@/i18n/dates";
import { DEFAULT_DEADLINES } from "@/modules/deadlines/domain/deadlines";
import { daysPhrase, durationPhrase, hoursPhrase, leadPhrase, minutesPhrase } from "@/modules/deadlines/domain/duration-words";
import { RETENTION_PERIODS } from "@/modules/jobs/domain/retention-periods";
import { getPathname } from "@/i18n/navigation";
import { countForm } from "@/i18n/count-form";
// The limit per address in the words every page states it with (§389, §576).
import { peoplePhrase } from "@/modules/registrations/domain/address-cap";
import { NO_RACE_NUMBER } from "@/modules/registrations/domain/qr-identity";
import { env } from "@/shared/config/env";
import { CLUB_LOCALITY } from "@/modules/events/domain/place";
import { type EventForecast, forecastPlaceName } from "@/modules/weather/domain/forecast";
import { weatherLabel, weatherSpanWords } from "@/modules/weather/words";
import { CANNOT_COME_GLYPH_PATH, CANNOT_COME_MESSAGES, RECONFIRM_GLYPH_PATH } from "./domain/cannot-come";
import type { HoldLapsedNext } from "./domain/hold-lapsed";
import { legalTemplateNames, legalTemplatesWords } from "./legal-templates-words";
import { type ShopOrderFacts, shopOrderLine, shopOrderLines, shopOrderTitle } from "./shop-order-words";
import {
  notRevivedLinks,
  type UnreachableWindowFacts,
  windowClosedBody,
  windowClosedFactsLine,
  windowOpenedBody,
  windowOpenedFactsLine,
} from "./outage-grace-words";
import { LEGAL_DOCUMENT_KEYS } from "@/modules/legal-documents/domain/keys";
import { LEGAL_TEMPLATES_DIGEST_CLOCK } from "@/modules/legal-documents/domain/templates-notice";
import { contactParts } from "@/modules/volunteers/domain/volunteer";
import { formatCoordinates, mapUrlOf } from "@/modules/event-checkpoints/domain/coordinates";
import { type SignInSteps, ZITADEL_LOGIN_LABELS, zitadelInviteButton, zitadelInviteSubject } from "@/modules/staff-identity/domain/zitadel-invite";

/**
 * The twelve message types of AGENTS.md §16.3 (BR-REQ-080-01), in Romanian and English.
 *
 * Ordinary transactional copy, not legal text — the restraint AGENTS.md §1.2 and
 * DECISIONS.md §27 apply to the privacy notice, terms and declaration does not extend to "your
 * registration is confirmed", which every application sends and which the club has not asked
 * to review line by line. Kept short and factual regardless: a club running local races is not
 * the voice for marketing copy.
 *
 * One shared layout (`renderContent`) produces the HTML and the plain-text body from the same
 * content, so the two can never drift into saying different things.
 */

export type TemplateContent = {
  subject: string;
  greeting: string;
  /**
   * The body, in order. A plain string is the platform's own sentence, escaped and rendered
   * here; an `EmailBodyPart` is a block the club wrote in the editor (§270), already rendered
   * into email-safe HTML and its own plain-text lines. The two mix, because the platform adds
   * sentences around the club's words.
   */
  paragraphs: (string | EmailBodyPart)[];
  /**
   * The facts a participant keeps (`DECISIONS.md` §81): one bold line — date, time, meeting
   * point — and the links that go with it (the map, the Strava event). On the confirmation
   * and the reminder; text-first, so the plain-text body reads the same.
   */
  facts?: { line: string; links: { label: string; url: string }[] };
  /** Present only when the message carries an action link. */
  action?: { label: string; url: string };
  /**
   * A second, quieter button under the action (§468): an outlined one in the club's blue, for the
   * choice that is not the message's point — «Nu înscriu această persoană» under the family link's
   * «Confirm că înscriu altă persoană». Only beside an action, never on its own. `note` is one quiet line under the button — «Vin!»'s
   * «Nu vin» says its page is also where the person shows or hides their name (§827).
   */
  secondaryAction?: { label: string; url: string; note?: string };
  /**
   * The way out of a recurring question, as a plain link right under the buttons (§1123; the owner, 2026-12-21: «I need to be able to
   * unsubscribe from these email more easily») — «Vii?»'s «Nu mai vreau emailurile „Vii?”». Only beside an action.
   */
  stopLink?: { label: string; url: string };
  /**
   * «Nu mai pot ajunge» (§558): the registration's own cancel, a full-width outlined button with the
   * cancel glyph under the action — or the one button when the message has no other — and one plain
   * sentence under it. Only on a message about a live registration (`CANNOT_COME_MESSAGES`), never on
   * a club copy (§320).
   */
  cannotCome?: { label: string; url: string; note: string };
  /**
   * «Vin» / "I'm coming" (the decision «Cere reconfirmarea»): on an organizer's message whose send ticked «Cere
   * reconfirmarea», a full-width filled button in the club's blue just above «Nu mai pot ajunge», to the same manage
   * page's `#reconfirm`, and one plain sentence under it saying what the answer is for. Never on a club copy (§320).
   */
  reconfirm?: { label: string; url: string; note: string };
  /**
   * «Semnează declarația» / "Sign the declaration" (§947): on an organizer's message whose send ticked «Trimite și linkul
   * pentru semnarea declarației», for a registration that owes its declaration — a full-width filled button in the club's
   * blue above «Vin» and «Nu mai pot ajunge», to the person's own declaration page, and one plain sentence under it
   * saying why it is there. Never on a club copy (§320).
   */
  signDeclaration?: { label: string; url: string; note: string };
  /** Further links after the action — the signed declaration as a PDF (§95). */
  links?: { label: string; url: string }[];
  /** Present on the confirmation: the QR the participant shows to pick up their number. */
  image?: { url: string; alt: string; caption: string };
  /**
   * The event's facts as one block (§392, `domain/event-facts.ts`): when, where, the programme, the
   * route, the cost and the page's sections — under the words and the QR, above the button. On the
   * confirmation, the reminder and the declaration request; the platform's, like the QR, so the
   * club's words never carry it. On an organizers' message whose send ticked «Include programul
   * evenimentului» (§958) the same box holds the «Program» row alone (`eventProgrammeBlock`).
   */
  eventFacts?: EventFactsBlock;
  closing: string;
  /** "Reply to this email with questions" — on every message when the club has a reply address. */
  footer?: string;
  /**
   * Who sends this and where the privacy notice is (§323) — the last line of every participant
   * message: the sentence, then the notice's address in the message's language as a link.
   */
  privacy?: { text: string; url: string };
  /*
    The emphasis (§580, amending §68 and §392; the owner, 2026-09-30: «I need more bold and highlight
    in the emails sent to participants»). A message names, by their words, the paragraphs it is
    about; the renderer draws them. Matched by their words rather than by position, so a text the
    club saved unchanged from the editor (§359) is emphasised as the platform's own is, and one the
    club rewrote is left as the club wrote it.
  */
  /** The one fact the message is about, on the band (`EMAIL_EMPHASIS`): consecutive ones share it. */
  highlight?: readonly string[];
  /**
   * The same band as a line of its own, right under the greeting, for a fact no paragraph says: the
   * reminder's start and place. When it is the §81 facts line, that line is drawn on the band, its
   * links with it, instead of a second time.
   */
  highlightLine?: string;
  /** The sentences a reader may skip — "ignore this if it was not you", where the data came from: smaller, muted. */
  quiet?: readonly string[];
  /**
   * A message that asks one thing puts its button right under this paragraph — the highlighted one,
   * or the line that says what the button does — rather than at the end (§580). Absent or not
   * found, the button stays where it always was.
   */
  actionAfter?: string;
};

/**
 * A paragraph's words without the platform's markers and with its spaces folded (§580): what the
 * emphasis matches by, so `**774**` and `774`, a sentence and the same sentence typed in the
 * editor, are one paragraph.
 */
export function emphasisKey(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** The plain-text half's mark before a highlighted line (§580), a blank line above and under it. */
export const HIGHLIGHT_TEXT_MARK = "▶ ";

/*
  The club's everyday name is the platform's one constant (`CLUB_NAME`, §215), never a literal
  in a message (§357; the owner: "I do not [want] hardcoded stuff in the document and emails
  anymore!"): the sign-off, the banner's words, the invitation and the "my registrations" subject
  all read it, so the name is written once, and a message says nothing a constant could not.
*/
const SIGN_OFF: Record<EmailLocale, string> = {
  ro: `Echipa ${CLUB_NAME}`,
  en: `The ${CLUB_NAME} team`,
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * What the family link's facts box states (§446, §468): the event, who the address holds, the person
 * the form named, what the button does, how long the link lives and the club's limit per address.
 */
type FamilyFactsInput = {
  event?: string;
  when?: string;
  registered: readonly string[];
  name: string;
  /** `YYYY-MM-DD`, written in words per language. */
  birthDate: string;
  /** The link's life in words ("48 de ore"), from «Termene». */
  hours: string;
  /** The club's limit of registrations per address, from «Termene»; absent, no line. */
  cap?: number;
};
/**
 * One person a family sitting's message names (§519): the name, the birth date ("YYYY-MM-DD"), and
 * since §543 their place — `reserved` (the form reserved it; the button confirms it) or `waitlist`
 * (no place was free: the button puts them on the waiting list). Absent reads as neither.
 */
export type FamilySittingPerson = { name: string; birthDate: string; place?: "reserved" | "waitlist" };
/** A registration the address held before the sitting (§543), by the state the message names. */
export type FamilyEarlierState = "confirmed" | "declaration" | "waitlist" | "email";
/** A family sitting's facts (§519): the event, everybody joining now, who the address held before, the link's life, the limit. */
type FamilySittingFactsInput = {
  event?: string;
  when?: string;
  people: ReadonlyArray<FamilySittingPerson>;
  registered: readonly string[];
  /** Who the address held before, with their state (§543); preferred over `registered` when set. */
  registeredStates?: ReadonlyArray<{ name: string; state: FamilyEarlierState }>;
  /** Until when the reserved places are held, in this half's language (§543). */
  reservedUntil?: string;
  hours: string;
  cap?: number;
};
/** A fact's value as parts, the important ones bold — each on its own, never the joining words. */
type FamilyFact = { label: string; value: ReadonlyArray<{ text: string; bold?: boolean }> };

/**
 * The family link's facts as one outlined box (§468, the §392 box's look): each label on its own
 * line, its value under it in bold — the event, who the address holds, the person the button is
 * for. The plain-text half reads "Label: value", one fact per line.
 */
function familyFactsPart(facts: readonly FamilyFact[]): EmailBodyPart {
  const body = facts
    .map((fact, index) => {
      const margin = index === facts.length - 1 ? "0" : "0 0 10px";
      const value = fact.value
        .map((part) => (part.bold ? `<strong style="font-size:16px">${escapeHtml(part.text)}</strong>` : escapeHtml(part.text)))
        .join("");
      return `<p style="margin:${margin};font-size:15px;line-height:1.5">${escapeHtml(fact.label)}<br>${value}</p>`;
    })
    .join("");
  return {
    html: `<div data-email-part="family-facts" style="margin:0 0 18px;padding:14px 16px;border:1px solid ${COLOR.line};border-radius:10px">${body}</div>`,
    text: [...facts.map((fact) => `${fact.label}: ${fact.value.map((part) => part.text).join("")}`), ""],
  };
}

/** A family confirmation's words for its blocks (§519), one language's. */
type FamilyConfirmedWords = { number: string; noNumber: string; code: string; qr: string };

/**
 * Names as one phrase in the email's language (§519, the owner's answer of 2026-09-27): commas, and
 * «și» / "and" before the last — «Ana, Ion și Maria», "Ana, Ion and Maria" (no serial comma, as in
 * Romanian; written out rather than `Intl.ListFormat`, whose English adds one). One name is itself.
 */
export function joinNames(locale: EmailLocale, names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} ${locale === "ro" ? "și" : "and"} ${names.at(-1)}`;
}

/**
 * Whose QR this is (§547; the owner, 2026-09-28: a family's codes looked the same): the person's name
 * and their race number, «—» while none is given — the number this message carries, which the
 * renderer decided through `raceNumberOf` (§173, §548). Beside the QR in the confirmation, the
 * reminder and the number's own message; alone, in the QR's place, on the club's copy, which carries
 * no QR (§320).
 */
export function qrIdentityLine(locale: EmailLocale, d: Pick<TemplateData, "participantName" | "bibNumber">): string {
  const number = d.bibNumber !== undefined ? String(d.bibNumber) : NO_RACE_NUMBER;
  const name = d.participantName.trim();
  const words = locale === "ro" ? `Număr de concurs: ${number}` : `Race number: ${number}`;
  return name ? `${name} · ${words}` : words;
}

/** The QR picture with its name, number and code (§547), or nothing when the message carries no code. */
function qrImage(locale: EmailLocale, d: TemplateData): TemplateContent["image"] {
  if (!d.checkinQrUrl) return undefined;
  const code = d.checkinCode ?? "";
  const name = d.participantName.trim();
  return locale === "ro"
    ? { url: d.checkinQrUrl, alt: `Cod QR ${code}${name ? ` — ${name}` : ""}`, caption: `${qrIdentityLine("ro", d)} · Codul tău: ${code}` }
    : { url: d.checkinQrUrl, alt: `QR code ${code}${name ? ` — ${name}` : ""}`, caption: `${qrIdentityLine("en", d)} · Your code: ${code}` };
}

/**
 * The messages that draw the QR (§547): the club's copy of these says whose it was, without it (§320). The organizers'
 * message is not one of them: it draws the QR only where its send asked (`organizerQrLines`, §943), and the club's one
 * copy of a send names nobody (§419).
 */
const QR_MESSAGES: ReadonlySet<EmailMessageType> = new Set(["REGISTRATION_CONFIRMED", "EVENT_REMINDER", "BIB_ASSIGNED"]);

/** A name's first word, for the family marker's list (§543): «Ana, Mihai și Ioana». */
function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

/** Who the address held before a sitting, by state (§543): the words the family's message says beside each name. */
const EARLIER_STATE_WORDS: Record<EmailLocale, Record<FamilyEarlierState, string>> = {
  ro: { confirmed: "confirmat", declaration: "semnează declarația", waitlist: "pe lista de așteptare", email: "așteaptă confirmarea adresei" },
  en: { confirmed: "confirmed", declaration: "signing the declaration", waitlist: "on the waiting list", email: "waiting for the address to be confirmed" },
};

/** The participant's reason for cancelling (§558), as the cancel form offered it, for the club's copy. */
const CANCEL_REASON_WORDS: Record<EmailLocale, Record<RegistrationCancelReasonKind, string>> = {
  ro: { INJURY_OR_ILLNESS: "Accidentare sau boală", OTHER_PLANS: "Alt program", OTHER: "Alt motiv" },
  en: { INJURY_OR_ILLNESS: "Injury or illness", OTHER_PLANS: "Other plans", OTHER: "Another reason" },
};

/** The family's greeting (§519): every confirmed person's first name, in the order the forms were sent. */
function familyFirstNames(people: NonNullable<TemplateData["familyConfirmed"]>): string[] {
  return people.map((person) => person.firstName?.trim() || person.name.trim().split(/\s+/)[0] || person.name);
}

/**
 * A family's one confirmation (§519): one outlined block per person, headed by the name in bold —
 * the race number, bold (§189: the number is what a runner reads at the desk), the desk code, and
 * the QR the desk scans. The second half of the bilingual message repeats the words, not the pictures
 * (`renderBilingual`), as for one person's QR. The plain-text half reads one line per fact.
 */
function familyConfirmedPart(people: NonNullable<TemplateData["familyConfirmed"]>, words: FamilyConfirmedWords, plainLook = false): EmailBodyPart {
  const numberText = (person: (typeof people)[number]) => (person.raceNumber === null ? words.noNumber : String(person.raceNumber));
  const blocks = people.map((person) => {
    const number = person.raceNumber === null ? escapeHtml(words.noNumber) : `<strong style="font-size:20px">${person.raceNumber}</strong>`;
    return [
      `<div data-email-part="family-person" style="margin:0 0 14px;padding:14px 16px;border:1px solid ${COLOR.line};border-radius:10px">`,
      `<p style="margin:0 0 8px;font-size:17px;line-height:1.4"><strong>${escapeHtml(person.name)}</strong></p>`,
      // The number and the desk code on the band (§580), as one runner's confirmation draws them —
      // the club's copy keeps the plain lines it always had.
      ...(plainLook
        ? [
            `<p style="margin:0 0 6px;font-size:15px;line-height:1.5">${escapeHtml(words.number)}: ${number}</p>`,
            ...(person.checkinCode
              ? [`<p style="margin:0 0 8px;font-size:15px;line-height:1.5">${escapeHtml(words.code)}: <strong>${escapeHtml(person.checkinCode)}</strong></p>`]
              : []),
          ]
        : [
            highlightBand(
              [
                bandLine(`${escapeHtml(words.number)}: ${number}`),
                ...(person.checkinCode ? [bandLine(`${escapeHtml(words.code)}: <strong>${escapeHtml(person.checkinCode)}</strong>`)] : []),
              ].join(""),
            ),
          ]),
      ...(person.qrUrl
        ? [
            `<p style="margin:0"><img src="${person.qrUrl}" alt="${escapeHtml(`${words.qr} ${person.checkinCode ?? ""}`)}" width="160" height="160" style="display:block;width:160px;height:160px"></p>`,
          ]
        : []),
      "</div>",
    ].join("");
  });
  return {
    html: `<div data-email-part="family-confirmed">${blocks.join("")}</div>`,
    text: people.flatMap((person) => [
      person.name,
      `${plainLook ? "" : HIGHLIGHT_TEXT_MARK}${words.number}: ${numberText(person)}`,
      ...(person.checkinCode ? [`${plainLook ? "" : HIGHLIGHT_TEXT_MARK}${words.code}: ${person.checkinCode}`] : []),
      ...(person.qrUrl ? [`${words.qr}: ${person.qrUrl}`] : []),
      "",
    ]),
  };
}

/** One paragraph of the body as the emphasis sees it (§580): its words, how it is drawn, both halves. */
type BodyItem = { kind: "plain" | "highlight" | "quiet"; key: string; html: string; text: string[]; inner?: string };

/**
 * The band a message's one fact sits on (§580): the club's blue at about 8 % behind the body's ink,
 * the ink blue as its left edge — the same in every message. Inline, like every style here, and a
 * background colour Gmail keeps; a client that darkens the message inverts band and words together.
 */
function highlightBand(inner: string): string {
  return `<div data-email-part="highlight" style="margin:0 0 16px;padding:12px 16px 6px;background-color:${EMAIL_EMPHASIS.band};border-left:4px solid ${EMAIL_EMPHASIS.edge};border-radius:8px;color:${EMAIL_EMPHASIS.ink}">${inner}</div>`;
}

/** A paragraph of the club's words with nothing but its text (`email-rich-text.ts`, `P_STYLE`): its inner HTML. */
const PLAIN_PARAGRAPH = /^<p style="margin:0 0 14px;font-size:16px;line-height:1\.5">((?:(?!<\/?p[ >])[^])*)<\/p>$/;

/**
 * One line on the band: a size above the body's, so the eye lands on it first. Every line alike —
 * the band's padding closes the last — so a paragraph drawn as two lines differs by the break alone.
 */
function bandLine(inner: string): string {
  return `<p style="margin:0 0 6px;font-size:17px;line-height:1.5;color:${EMAIL_EMPHASIS.ink}">${inner}</p>`;
}

/**
 * Whether a paragraph is one the message highlights (§580): the same words, or whole sentences of
 * them — the starting text the club saves unchanged (§359, `ownParagraphsOf`) breaks a paragraph
 * before a sentence a fact may be missing from, and drops that sentence when the fact is.
 */
function isHighlighted(key: string, highlighted: ReadonlySet<string>): boolean {
  if (key === "") return false;
  if (highlighted.has(key)) return true;
  if (!/[.!?:]$/.test(key)) return false;
  for (const whole of highlighted) {
    if (whole.startsWith(`${key} `) || whole.endsWith(` ${key}`) || whole.includes(` ${key} `)) return true;
  }
  return false;
}

export function renderContent(
  content: TemplateContent,
  locale: EmailLocale,
): { html: string; text: string; htmlParts: string[]; textLines: string[] } {
  /**
   * `**like this**` becomes bold, applied **after** escaping so the marker can only ever wrap
   * text this codebase wrote (§189). The owner, of a confirmation: "in mail, numarul de concurs
   * trebuie facut bold, e super important!" — and it is: it is the one thing a runner reads on
   * a phone at the desk. The plain-text part strips the markers rather than printing them.
   */
  /*
    And `__like this__` is underlined (§309), the same way and for the same reason: the owner, of
    the message re-sent to somebody who filled in the form again, "this needs to be underlined!"
    — "Ești deja înscris" is the one sentence that person is hunting for. Inline style as well as
    the element, because a few clients reset `<u>`.
  */
  const emphasise = (escaped: string) =>
    escaped
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_]+)__/g, '<u style="text-decoration:underline">$1</u>');
  // The plain-text half drops the bold and underline markers rather than printing them (§189, §309).
  const plain = (text: string) => text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1");
  const paragraph = (inner: string) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5">${inner}</p>`;
  // The quieter sentences (§580): a step smaller and muted, so the eye passes over them to what matters.
  const quietParagraph = (inner: string) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:${EMAIL_EMPHASIS.quiet}">${inner}</p>`;
  const marked = (lines: readonly string[]) => lines.map((line) => (line === "" ? line : `${HIGHLIGHT_TEXT_MARK}${line}`));

  const highlighted = new Set((content.highlight ?? []).map(emphasisKey));
  const quieted = new Set((content.quiet ?? []).map(emphasisKey));
  const items: BodyItem[] = content.paragraphs.map((part) => {
    const key = emphasisKey(typeof part === "string" ? part : part.text.filter((line) => line !== "").join(" "));
    const kind = isHighlighted(key, highlighted) ? "highlight" : key !== "" && quieted.has(key) ? "quiet" : "plain";
    if (typeof part === "string") {
      const inner = emphasise(escapeHtml(part));
      return { kind, key, html: kind === "quiet" ? quietParagraph(inner) : paragraph(inner), text: [plain(part)], inner };
    }
    /*
      A block the club wrote (§270) carries its own lines, already stripped of formatting. A plain
      paragraph of it is drawn exactly as the platform's sentence would be — on the band, or quieter —
      so the starting text saved unchanged sends the platform's message byte for byte (§359); any
      other block keeps its own markup, muted by its colour when it is a quieter one.
    */
    const plainBlock = PLAIN_PARAGRAPH.exec(part.html)?.[1];
    if (plainBlock !== undefined) {
      return { kind, key, html: kind === "quiet" ? quietParagraph(plainBlock) : part.html, text: part.text, inner: plainBlock };
    }
    return { kind, key, html: kind === "quiet" ? `<div style="color:${EMAIL_EMPHASIS.quiet}">${part.html}</div>` : part.html, text: part.text };
  });

  // The button under the paragraph the message names (§580) — after the whole band when that paragraph is on it.
  const anchor = content.action && content.actionAfter ? emphasisKey(content.actionAfter) : undefined;
  // Its last sentence, when the club's saved text broke it into paragraphs (`isHighlighted`).
  let actionAt = anchor === undefined ? -1 : items.findLastIndex((item) => isHighlighted(item.key, new Set([anchor])));
  while (actionAt >= 0 && items[actionAt].kind === "highlight" && items[actionAt + 1]?.kind === "highlight") actionAt += 1;
  const actionEarly = actionAt >= 0;

  // The one action as a button (§96): a link a thumb finds, in the club's blue.
  const actionHtml = content.action
    ? [
        `<p style="margin:20px 0"><a href="${content.action.url}" style="display:inline-block;background:${COLOR.blueInk};color:${COLOR.surface};text-decoration:none;font-weight:700;font-size:16px;padding:14px 22px;border-radius:10px">${escapeHtml(content.action.label)}</a></p>`,
        // The second choice (§468): outlined, so the eye takes the first button for the message's point.
        ...(content.secondaryAction
          ? [
              `<p style="margin:-8px 0 ${content.secondaryAction.note ? "8px" : "20px"}"><a href="${content.secondaryAction.url}" style="display:inline-block;background:${COLOR.surface};color:${COLOR.blueInk};text-decoration:none;font-weight:700;font-size:15px;padding:12px 20px;border:2px solid ${COLOR.blueInk};border-radius:10px">${escapeHtml(content.secondaryAction.label)}</a></p>`,
              ...(content.secondaryAction.note
                ? [`<p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:${EMAIL_EMPHASIS.quiet}">${escapeHtml(content.secondaryAction.note)}</p>`]
                : []),
            ]
          : []),
        ...(content.stopLink
          ? [`<p style="margin:0 0 20px;font-size:14px;line-height:1.5"><a href="${content.stopLink.url}" style="color:${COLOR.blueInk}">${escapeHtml(content.stopLink.label)}</a></p>`]
          : []),
      ]
    : [];
  const actionText = content.action
    ? [
        `${content.action.label}: ${content.action.url}`,
        ...(content.secondaryAction ? [`${content.secondaryAction.label}: ${content.secondaryAction.url}`] : []),
        ...(content.secondaryAction?.note ? [content.secondaryAction.note] : []),
        ...(content.stopLink ? [`${content.stopLink.label}: ${content.stopLink.url}`] : []),
      ]
    : [];

  /*
    The body, both halves at once. A highlighted run shares one band, and in the plain-text half each
    of its lines carries the mark, a blank line above and under the run; the early button is set apart
    the same way. Nothing else in the text half moves: a paragraph still follows a paragraph on the
    next line, as it always did.
  */
  const bodyHtml: string[] = [];
  const bodyText: string[] = [];
  let owed = false;
  const addText = (lines: readonly string[], apart: boolean) => {
    if (lines.length === 0) return;
    if ((apart || owed) && bodyText.length > 0 && bodyText.at(-1) !== "" && lines[0] !== "") bodyText.push("");
    bodyText.push(...lines);
    owed = apart;
  };
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item.kind === "highlight") {
      const run: BodyItem[] = [item];
      while (items[index + 1]?.kind === "highlight") run.push(items[(index += 1)]);
      bodyHtml.push(
        highlightBand(
          run.map((member) => (member.inner !== undefined ? bandLine(member.inner) : member.html)).join(""),
        ),
      );
      addText(marked(run.flatMap((member) => member.text)), true);
    } else {
      bodyHtml.push(item.html);
      addText(item.text, false);
    }
    if (actionEarly && index === actionAt) {
      bodyHtml.push(...actionHtml);
      addText(actionText, true);
    }
  }

  /*
    The reminder's start and place (§580): a line of its own on the band, under the greeting. When it
    is the §81 facts line itself, that line is the band, its links under it on the band, not twice.
  */
  const factsOnBand = content.highlightLine !== undefined && content.facts !== undefined && content.facts.line === content.highlightLine;
  const factsLinksHtml = content.facts
    ? content.facts.links.map((link) => `<br><a href="${link.url}" style="color:${COLOR.blueInk}">${escapeHtml(link.label)}</a>`).join("")
    : "";
  const factsLinksText = content.facts ? content.facts.links.map((link) => `${link.label}: ${link.url}`) : [];
  const headHtml = [
    paragraph(escapeHtml(content.greeting)),
    ...(content.highlightLine !== undefined
      ? [highlightBand(bandLine(`<strong>${emphasise(escapeHtml(content.highlightLine))}</strong>${factsOnBand ? factsLinksHtml : ""}`))]
      : []),
    // The facts first and bold: what the eye finds on a phone the morning of.
    ...(content.facts && !factsOnBand ? [paragraph(`<strong>${escapeHtml(content.facts.line)}</strong>${factsLinksHtml}`)] : []),
  ];
  const headText = [
    content.greeting,
    "",
    ...(content.highlightLine !== undefined ? [...marked([plain(content.highlightLine)]), ...(factsOnBand ? factsLinksText : []), ""] : []),
    ...(content.facts && !factsOnBand ? [content.facts.line, ...factsLinksText, ""] : []),
  ];

  const tailText = [
    ...(content.eventFacts ? ["", ...content.eventFacts.text.split("\n")] : []),
    ...(content.image ? ["", `${content.image.caption}: ${content.image.url}`] : []),
    ...(content.action && !actionEarly ? ["", ...actionText] : []),
    ...(content.signDeclaration ? ["", `${content.signDeclaration.label}: ${content.signDeclaration.url}`, content.signDeclaration.note] : []),
    ...(content.reconfirm ? ["", `${content.reconfirm.label}: ${content.reconfirm.url}`, content.reconfirm.note] : []),
    ...(content.cannotCome ? ["", `${content.cannotCome.label}: ${content.cannotCome.url}`, content.cannotCome.note] : []),
    ...(content.links ?? []).map((link) => `${link.label}: ${link.url}`),
    "",
    content.closing,
    SIGN_OFF[locale],
    ...(content.footer ? ["", content.footer] : []),
    // The address last, with nothing after it: a text client that links it could take a
    // trailing full stop into the link (review nit). The HTML part keeps the sentence's stop.
    ...(content.privacy ? ["", `${content.privacy.text} ${content.privacy.url}`] : []),
  ];
  // A band that ends the body keeps its blank line under it, whatever follows.
  const textLines = [...headText, ...bodyText, ...(owed && bodyText.at(-1) !== "" && tailText[0] !== "" ? [""] : []), ...tailText];

  const htmlParts = [
    ...headHtml,
    ...bodyHtml,
    // The event's facts under the club's text and above the QR — what the eye finds on a phone
    // on race morning (§81, restored by the fix round; §392).
    ...(content.eventFacts ? [content.eventFacts.html] : []),
    // A hosted image, never a data URI: several mail clients strip inline data, and a QR that
    // does not render is a participant at the desk with nothing to show.
    ...(content.image
      ? [
          `<p style="margin:0 0 6px"><img src="${content.image.url}" alt="${escapeHtml(content.image.alt)}" width="240" height="240" style="display:block;width:240px;height:240px"></p>`,
          paragraph(escapeHtml(content.image.caption)),
        ]
      : []),
    ...(actionEarly ? [] : actionHtml),
    /*
      «Semnează declarația» (§947): what the person still owes, so the first of the three — filled in the club's blue, the
      card's width and at least 48 pixels tall like the two under it, and its one sentence saying why it is there.
    */
    ...(content.signDeclaration
      ? [
          `<div data-email-part="sign-declaration" style="margin:20px 0">` +
            `<a href="${content.signDeclaration.url}" style="display:block;box-sizing:border-box;width:100%;text-align:center;background:${COLOR.blueInk};color:${COLOR.surface};text-decoration:none;font-weight:700;font-size:16px;line-height:20px;padding:14px 16px;border:2px solid ${COLOR.blueInk};border-radius:10px">` +
            `${escapeHtml(content.signDeclaration.label)}</a>` +
            `<p style="margin:8px 0 0;text-align:center;color:${COLOR.inkMuted};font-size:14px;line-height:1.4">${escapeHtml(content.signDeclaration.note)}</p>` +
            `</div>`,
        ]
      : []),
    /*
      «Vin» (the decision «Cere reconfirmarea»): the answer the club asked for, filled in the club's blue so it reads as
      the message's point, just above «Nu mai pot ajunge» — the same width, the same 48 pixels at least, its glyph a
      hosted PNG (`alt=""`), and its one sentence saying what the answer is for.
    */
    ...(content.reconfirm
      ? [
          `<div data-email-part="reconfirm" style="margin:20px 0">` +
            `<a href="${content.reconfirm.url}" style="display:block;box-sizing:border-box;width:100%;text-align:center;background:${COLOR.blueInk};color:${COLOR.surface};text-decoration:none;font-weight:700;font-size:16px;line-height:20px;padding:14px 16px;border:2px solid ${COLOR.blueInk};border-radius:10px">` +
            `<img src="${env.APP_BASE_URL}${RECONFIRM_GLYPH_PATH}" alt="" width="20" height="20" style="display:inline-block;width:20px;height:20px;vertical-align:-4px;margin:0 8px 0 0;border:0">` +
            `${escapeHtml(content.reconfirm.label)}</a>` +
            `<p style="margin:8px 0 0;text-align:center;color:${COLOR.inkMuted};font-size:14px;line-height:1.4">${escapeHtml(content.reconfirm.note)}</p>` +
            `</div>`,
        ]
      : []),
    /*
      «Nu mai pot ajunge» (§558; the owner: «în fiecare mail trebuie să fie clar butonul»): the whole
      card's width, so a thumb finds it on a phone and the eye on a desktop, outlined in the club's
      blue under the message's own button, the manage page's cancel glyph before the words (§521) —
      a hosted PNG, decorative (`alt=""`), so a client that blocks pictures shows the words alone —
      and its one sentence under it. At least 48 pixels tall (BR-REQ-041-01 criterion 6).
    */
    ...(content.cannotCome
      ? [
          `<div data-email-part="cannot-come" style="margin:20px 0">` +
            `<a href="${content.cannotCome.url}" style="display:block;box-sizing:border-box;width:100%;text-align:center;background:${COLOR.surface};color:${COLOR.blueInk};text-decoration:none;font-weight:700;font-size:16px;line-height:20px;padding:14px 16px;border:2px solid ${COLOR.blueInk};border-radius:10px">` +
            `<img src="${env.APP_BASE_URL}${CANNOT_COME_GLYPH_PATH}" alt="" width="20" height="20" style="display:inline-block;width:20px;height:20px;vertical-align:-4px;margin:0 8px 0 0;border:0">` +
            `${escapeHtml(content.cannotCome.label)}</a>` +
            `<p style="margin:8px 0 0;text-align:center;color:${COLOR.inkMuted};font-size:14px;line-height:1.4">${escapeHtml(content.cannotCome.note)}</p>` +
            `</div>`,
        ]
      : []),
    ...(content.links && content.links.length > 0
      ? [
          `<ul style="margin:0 0 18px;padding:0 0 0 18px;font-size:15px;line-height:1.7">${content.links
            .map((link) => `<li><a href="${link.url}" style="color:${COLOR.blueInk}">${escapeHtml(link.label)}</a></li>`)
            .join("")}</ul>`,
        ]
      : []),
    paragraph(`${escapeHtml(content.closing)}<br>${escapeHtml(SIGN_OFF[locale])}`),
    ...(content.footer ? [`<p style="margin:0;color:${COLOR.inkMuted};font-size:13px">${escapeHtml(content.footer)}</p>`] : []),
    ...(content.privacy
      ? [
          `<p style="margin:${content.footer ? "8px" : "0"} 0 0;color:${COLOR.inkMuted};font-size:13px">${escapeHtml(content.privacy.text)} <a href="${content.privacy.url}" style="color:${COLOR.blueInk}">${escapeHtml(content.privacy.url)}</a>.</p>`,
        ]
      : []),
  ];

  return { html: card([htmlParts], locale), text: textLines.join("\n"), htmlParts, textLines };
}

/**
 * One card, the club's name on a blue band above it (§96), holding one language's parts — or
 * two, one under the other with a rule between (§96: "make the email bilingual by default").
 * Inline styles only — mail clients drop stylesheets — and a table-free layout that Gmail,
 * Outlook and Apple Mail all keep. The document's `lang` is the message's own language — the first half's (§887):
 * «ro» for a Romanian message as before, «en» for one that starts in English.
 */
function card(blocks: string[][], lang: EmailLocale): string {
  const rule = `<hr style="border:0;border-top:1px solid ${COLOR.line};margin:24px 0">`;
  /**
   * The club's lockup on the band, not its name in letters (§174; the owner: "în mailul de
   * înregistrare am nevoie de logoul BVR").
   *
   * A hosted **PNG**, because half the mail clients in use refuse SVG, and the white-on-blue
   * raster is generated from the same source the site serves (`scripts/brand-assets.mjs`). The
   * `alt` is the club's name, so a client with images off shows exactly what the band said
   * before — nothing is lost when the picture is blocked, which is the common case on a first
   * message from an unknown sender.
   *
   * The address derives from `APP_BASE_URL` like every other absolute URL here (`AGENTS.md`
   * §8): no hostname is written in `src/`.
   */
  const logo = `<img src="${env.APP_BASE_URL}/brand/logo-email-banner.png" alt="${escapeHtml(CLUB_NAME)}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0">`;
  /**
   * The header is a **white banner**, and the message declares itself a light-scheme document
   * (§218; the Organizer: "this email header looks ugly! it should be a banner with white background").
   *
   * ## What was actually wrong, because the card was already white
   *
   * `COLOR.surface` is `#ffffff`, so in an ordinary inbox the band and the logo were the same
   * colour and nothing showed. The screenshot was Gmail's **dark mode**, which re-colours what
   * it can and cannot re-colour a raster: the card went dark, the logo's own white rectangle
   * did not, and the lockup ended up looking like a sticker on a dark wall — the exact thing
   * §189 changed the blue band to avoid.
   *
   * ## The two halves of the fix
   *
   * `color-scheme: light` in both the meta and a `:root` rule is what tells Apple Mail, Outlook
   * and Gmail's webmail to leave the colours alone. It is declared twice on purpose: the meta
   * is what most clients read, and Gmail strips `<head>` but keeps a `<style>` block.
   *
   * And the band is **the picture**, edge to edge (§239; the owner: "the email banner must
   * be edge-to-edge"). A white cell with a small logo centred in it is not what arrives in
   * Gmail's dark theme: the cell is re-coloured, the raster is not, and the white band
   * shrinks to a white rectangle the size of the lockup. A client cannot invert the inside
   * of a PNG, so the white margin now belongs to `logo-email-banner.png` and there is no
   * edge between two whites left to expose. The cell keeps its `bgcolor` underneath for the
   * common case of a first message with images blocked, and pads nothing.
   *
   * It is still a **table cell with a `bgcolor` attribute**, not a styled `<div>`. A
   * client that inverts anyway has to fight an HTML attribute rather than a CSS declaration,
   * which is the one lever that still works in the clients that ignore `color-scheme`; the
   * logo is centred in it so a band wider than the picture still reads as a letterhead rather
   * than as a picture with space beside it.
   *
   * A full document rather than a fragment, for the same reason: there was no `<head>` to put
   * any of this in.
   */
  return [
    "<!DOCTYPE html>",
    `<html lang="${lang}"><head>`,
    '<meta charset="utf-8">',
    '<meta name="color-scheme" content="light">',
    '<meta name="supported-color-schemes" content="light">',
    "<style>:root{color-scheme:light;supported-color-schemes:light}</style>",
    "</head>",
    `<body style="margin:0;padding:0;background:${COLOR.surface}">`,
    `<div style="max-width:600px;margin:0 auto;font-family:Roboto,Helvetica,Arial,sans-serif;color:${COLOR.ink}">`,
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse">`,
    `<tr><td bgcolor="${COLOR.surface}" align="center" style="background-color:${COLOR.surface};padding:0;font-size:0;line-height:0;border:1px solid ${COLOR.line};border-bottom:0;border-radius:12px 12px 0 0">${logo}</td></tr>`,
    "</table>",
    `<div style="padding:24px;border:1px solid ${COLOR.line};border-top:0;border-radius:0 0 12px 12px;background-color:${COLOR.surface}">`,
    ...blocks.flatMap((parts, index) => (index > 0 ? [rule, ...parts] : parts)),
    "</div></div></body></html>",
  ].join("\n");
}

const OTHER_LOCALE: Record<EmailLocale, EmailLocale> = { ro: "en", en: "ro" };

/**
 * Both languages in one message, the registration's own first (§96): a runner from abroad
 * registered in English still shows the mail to a Romanian friend, and a Romanian who chose
 * English by accident reads the top half. Two subjects joined with " / ", within what a
 * subject line bears; the plain-text body reads the same, the second language after a rule.
 */
export function renderBilingual(
  messageType: EmailMessageType,
  locale: EmailLocale,
  data: TemplateData,
  actionUrl: string | undefined,
  /** The club's own wording (§247); both halves read it, each in its own language. */
  overrides?: EmailCopy | null,
): { subject: string; html: string; text: string } {
  const first = buildTemplateContent(messageType, locale, data, actionUrl, overrides);
  // The second language repeats the words, not the picture: one QR per message is enough —
  // and its date is its own ("Sunday 11 October", not "duminică").
  const otherData: TemplateData = {
    ...data,
    ...(data.eventStartsAtFormattedOther ? { eventStartsAtFormatted: data.eventStartsAtFormattedOther } : {}),
    // Every date of the second half in its own language (§349), not only the event's.
    ...(data.holdExpiresAtFormattedOther ? { holdExpiresAtFormatted: data.holdExpiresAtFormattedOther } : {}),
    // The release's deadline (§914), likewise.
    ...(data.releaseDeadlineFormattedOther ? { releaseDeadlineFormatted: data.releaseDeadlineFormattedOther } : {}),
    // A family's reservations, in the second half's own words (§543).
    ...(data.familyReservedUntilFormattedOther ? { familyReservedUntilFormatted: data.familyReservedUntilFormattedOther } : {}),
    ...(data.signedAtFormattedOther ? { signedAtFormatted: data.signedAtFormattedOther } : {}),
    // The re-sent verification email's deadline (§653), in the second half's own words.
    ...(data.confirmationRetryDeadlineOther ? { confirmationRetryDeadline: data.confirmationRetryDeadlineOther } : {}),
    // A group run series' rhythm in the second half's language (§523).
    ...(data.seriesRhythmOther ? { seriesRhythm: data.seriesRhythmOther } : {}),
    ...(data.eventLocationNameOther ? { eventLocationName: data.eventLocationNameOther } : {}),
    ...(data.eventProgrammeOther ? { eventProgramme: data.eventProgrammeOther } : {}),
    // The facts block in the second half's language, from its own page (§392): its place's name,
    // its programme labels, its page's sections — drawn once per half (§373).
    ...(data.eventFactsOther ? { eventFacts: data.eventFactsOther } : {}),
    // The status in the other language's own words (§373, email follow-up), never the registrant's.
    ...(data.currentStatusOther ? { currentStatus: data.currentStatusOther } : {}),
    /*
      The event's own words in the second half's language (§373, email follow-up): its title — in
      the second subject too, and in a `{eventTitle}` of the club's words for that language — and
      what to bring, or nothing when that language has none. Absent when the event has no text in
      the other language: both halves read the row's, as before.
    */
    ...(data.eventTitleOther ? { eventTitle: data.eventTitleOther } : {}),
    ...(data.eventChecklistOther !== undefined ? { eventChecklist: data.eventChecklistOther ?? undefined } : {}),
    // The club's weather text in the second half's language (§666), or no row there — never the first half's words.
    ...(data.eventWeatherNoteOther !== undefined ? { eventWeatherNote: data.eventWeatherNoteOther ?? undefined } : {}),
    // The organizer's own words in the second half's language (§354, bilingual everywhere) —
    // absent only for a row queued with one text, which both halves then read as before.
    ...(data.organizerNoteOther ? { organizerNote: data.organizerNoteOther } : {}),
    ...(data.cancellationReasonOther ? { cancellationReason: data.cancellationReasonOther } : {}),
    // The club's line of an invitation to volunteer, in the second half's own language (§354): never the first half's words.
    ...(data.volunteerInvitation ? { volunteerInvitation: { ...data.volunteerInvitation, message: data.volunteerInvitation.messageOther } } : {}),
    // The plan's pictures once a message (§956, §978), as one QR is enough: the second half keeps its words, the links to the whole of each, and the plan's links.
    ...(data.volunteerPoint ? { volunteerPoint: { ...data.volunteerPoint, pictureLinkOnly: true } } : {}),
    // A family's blocks in the second half: the words and the numbers, not the QR pictures again (§519).
    ...(data.familyConfirmed ? { familyConfirmed: data.familyConfirmed.map((person) => ({ ...person, qrUrl: undefined })) } : {}),
    // The organizer's message (§364): its own subject and body in the second half's language.
    ...(data.organizerSubjectOther ? { organizerSubject: data.organizerSubjectOther } : {}),
    ...(data.organizerBodyOther ? { organizerBody: data.organizerBodyOther } : {}),
    // «Spune-ne ceva» (§676): the form in the second half's own language, as a link and as `{feedbackLink}`.
    // The half's button is the first half's (one action per message), so a thank-you without results also
    // lists the form in this half's own language under it (`feedbackButtonOtherLanguage`).
    ...(data.feedbackUrlOther ? { feedbackUrl: data.feedbackUrlOther, feedbackButtonOtherLanguage: true } : {}),
    ...(data.feedbackLinkOther ? { feedbackLink: data.feedbackLinkOther } : {}),
    // «Vii mâine?» (§823): the day in the second half's own words.
    ...(data.rsvpAskDayOther ? { rsvpAskDay: data.rsvpAskDayOther } : {}),
    // The newsletter's own words and topics in the second half's language (§445).
    ...(data.newsletterSubjectOther ? { newsletterSubject: data.newsletterSubjectOther } : {}),
    ...(data.newsletterBodyOther ? { newsletterBody: data.newsletterBodyOther } : {}),
    ...(data.newsletterBodyDocOther ? { newsletterBodyDoc: data.newsletterBodyDocOther } : {}),
    ...(data.newsletterTopicsOther ? { newsletterTopics: data.newsletterTopicsOther } : {}),
    // The organizer's message reads the same `eventTitleOther`/`eventChecklistOther` fields above
    // (§364) — every message's second half does now (§373, email follow-up), so no separate gate
    // is needed for this one.
  };
  const second = { ...buildTemplateContent(messageType, OTHER_LOCALE[locale], otherData, actionUrl, overrides), image: undefined };
  const a = renderContent(first, locale);
  const b = renderContent(second, OTHER_LOCALE[locale]);
  return {
    // A message for the club or a colleague starts with its tags, once, before the two halves (§786); every other type has none.
    subject: tagSubject(tagsOfMessageType(messageType), `${first.subject} / ${second.subject}`),
    html: card([a.htmlParts, b.htmlParts], locale),
    text: [...a.textLines, "", "— — —", "", ...b.textLines].join("\n"),
  };
}

/**
 * The reminder's night line's facts (§394, §404): empty strings for what is not named. `after`
 * marks the shape where the sun alone made the call and the start was already past sunset — no
 * end was ever named, and the line says the start came after that sunset instead of leaving the
 * sunset looking like the reason on its own. `sunrise` (non-empty) marks the dawn shape: an
 * early-morning start before that day's sunrise, named instead of the evening's sunset.
 */
type NightReminderLine = {
  sunset: string;
  sunrise: string;
  start: string;
  end: string;
  endSource: "event" | "programme" | null;
  isGroupRun: boolean;
  after: boolean;
};

/**
 * Where the person stood in the line when `WAITLIST_JOINED` was rendered (§629): the position, the line's
 * length, whether offers go in order, and whether the club says the count publicly (§634; absent is on).
 */
type WaitlistStandingLine = { position: number; length: number; autoOffer: boolean; countPublic?: boolean };

/** What every template needs beyond the locale — never a rendered body, never a token. */
export type TemplateData = {
  participantName: string;
  /** An invitation with no name (§925, «Locuri»): a place for one more person who registers with the address. */
  invitationForAnother?: boolean;
  /**
   * This is the club's copy of a participant's message (§320): "[Copie club]" in front of the
   * subject, one line at the top saying the personal links were taken out, no action button, and
   * none of the links or codes only the participant may hold — whatever else the data carries.
   */
  clubCopy?: boolean;
  /**
   * This message is a re-send, because the form was filled in again with an address that is
   * already registered (§199, §235). One sentence goes in front of the body saying so.
   */
  alreadyRegistered?: boolean;
  eventTitle?: string;
  /** The event's title in the other language, for the bilingual message's second half (§373, email follow-up). */
  eventTitleOther?: string;
  eventLocationName?: string;
  /**
   * The place in the other language's words, for the bilingual message's second half: that
   * language's own name for it (§373, email follow-up; §362) — "Tractorul Park" under "Parcul
   * Tractorul" — or, while the place is to be announced (§328), the sentence that says so in
   * that language. Absent: the second half reads `eventLocationName`.
   */
  eventLocationNameOther?: string;
  eventStartsAtFormatted?: string;
  /** The same instant in the other language's words, for the bilingual message's second half (§96). */
  eventStartsAtFormattedOther?: string;
  /** A race's gun time, "10:00", when it has one apart from the gathering (§71); on the update notice (§331). */
  eventRaceStartsAtFormatted?: string;
  /**
   * «Schimbă adresa», on `REGISTRATION_ADDRESS_ADDED` only: the move queued the state's own message to this address as
   * well (a verification, the waiting list, the offer, the declaration or the confirmation), so the notice says the next
   * step follows; false for a cancelled or lapsed registration, or an event that is over, which get the notice alone.
   */
  addressNextStep?: boolean;
  currentStatus?: string;
  /** The same status in the other language's words, for the bilingual message's second half (§373, email follow-up). */
  currentStatusOther?: string;
  /** The desk code and the address of its QR image, on the confirmation and the reminder (BR-REQ-037-08). */
  checkinCode?: string;
  checkinQrUrl?: string;
  /**
   * The same two on an organizers' message whose send ticked «Trimite și numărul de concurs și codul QR», for a
   * registration confirmed as it renders (§943) — the block's own, apart from `checkinCode`: that one is a field the
   * club's words may name (§247), and the organizers' words, the same for everybody, never fill it
   * (`ORGANIZER_MESSAGE_PLACEHOLDERS`). Set by the renderer and by the composer's preview, never by a sample.
   */
  organizerQr?: { checkinCode: string; qrUrl: string };
  /** The race number, given at the confirmation (§87, §548) — on the confirmation and the reminder, never before — as the event writes it («007», §735). */
  bibNumber?: number | string;
  /** The event's map link and Strava event link, when set (§81). */
  eventMapUrl?: string;
  eventStravaEventUrl?: string;
  /** "What to bring", the translation's one line (§81). */
  eventChecklist?: string;
  /**
   * Set only on the reminder of a date that is a night event (§394): the sunset of that day,
   * "16:36", on the event's clock — the same in both halves, a 24-hour time is no language's.
   * The line says it and says to bring a light. An empty string is a night event whose sunset
   * could not be computed (a polar night); the line then says the light alone.
   */
  nightEventSunset?: string;
  /**
   * Set alongside `nightEventSunset` (§394): whether this event is a group run, since the night
   * line calls it a run («Alergare de noapte») rather than an event («Eveniment de noapte») only
   * then — the owner calls a run a run.
   */
  nightEventIsGroupRun?: boolean;
  /**
   * Set alongside `nightEventSunset` (§404): the date's start on the event's clock, "19:00" — named
   * before the sunset, so the sunset is never read as the start. Absent or empty: the line says the
   * sunset alone.
   */
  nightEventStart?: string;
  /**
   * Set alongside `nightEventSunset` only when the end is why the date is dark (§394, §404): that
   * end on the event's clock, and whether «Durata» (`event`) or the day's last programme row
   * (`programme`) gave it.
   */
  nightEventEnd?: string;
  nightEventEndSource?: "event" | "programme";
  /**
   * Set alongside `nightEventSunset` (§404): the sun alone made the call and the start was
   * already past that sunset, so no end was ever named — the line says the start came *after*
   * the sunset instead of leaving the sunset looking like the reason on its own.
   */
  nightEventAfter?: boolean;
  /**
   * Set alongside `nightEventSunset` (§404) for the dawn shape: the start is before that day's
   * sunrise, "07:52" — the line names the sunrise, never an evening sunset the run is not after.
   */
  nightEventSunrise?: string;
  /**
   * The same line in the other language, for the second half (§373, email follow-up); `null` when
   * that language has none, and the second half then says nothing rather than the first half's
   * words. Absent when the other language was not read — both halves read `eventChecklist`.
   */
  eventChecklistOther?: string | null;
  /** Set when the club has a reply address: the footer says to use it. */
  replyTo?: string;
  /** The thank-you's optional link — results, photos (§82). Carried in the payload, not a token. */
  thanksUrl?: string;
  /**
   * «Spune-ne cum a fost» (§676): the anonymous form's «Cum a fost» for this event and its day, while
   * that branch is open — the thank-you's button (or the link under its results button). Read at send
   * time from the setting and the notice in force; absent while the branch is closed.
   */
  feedbackUrl?: string;
  /** The same form in the other language, for the bilingual message's second half. */
  feedbackUrlOther?: string;
  /**
   * Set on the bilingual message's second half alone: its action button opens the form in the first
   * half's language (one action URL per message), so the thank-you without a results link also lists
   * `feedbackUrl` — this half's own language — as a link under it.
   */
  feedbackButtonOtherLanguage?: boolean;
  /**
   * `{feedbackLink}` in the organizer's message (§676): `feedbackUrl` while «Cum a fost» is open, the
   * contact page's address otherwise — never empty, so a sentence the organizer wrote around it reads.
   */
  feedbackLink?: string;
  feedbackLinkOther?: string;
  /** The signed declaration as a PDF, on the confirmation (§95): the same manage token, read-only. */
  declarationPdfUrl?: string;
  /** When it was signed, formatted for the locale — on the declaration's own message. */
  signedAtFormatted?: string;
  /** The same instant in the other language's words, for the bilingual message's second half (§349). */
  signedAtFormattedOther?: string;
  /** The event's public page, and the manage page (§96): the deep links under the action. */
  eventUrl?: string;
  /** The rules on that page, when the organizer wrote some (§96). */
  eventRulesUrl?: string;
  /** The programme on that page, when there is one (§96). */
  eventScheduleUrl?: string;
  /** "Linkuri și fișiere" on that page (`#links`), when the event has any (§332); on the confirmation and the reminder. */
  eventLinksUrl?: string;
  /**
   * The forecast for the start (§402), on the reminder only: the start's hour, the hours the event
   * is out and which place it was read at (§484), which each half of the bilingual message words in
   * its own language (`weatherSpanWords`). Absent beyond seven days and whenever Open-Meteo did not
   * answer — the facts block's «Vremea» row is then simply not there.
   */
  eventWeather?: EventForecast;
  /**
   * The club's own weather text in place of the forecast (§666), on the reminder only, when the
   * event's «Vremea» is «Text scris de club» and this half's language has one — the facts block's
   * «Vremea» row says it as written, with no credit. Absent otherwise: no row.
   */
  eventWeatherNote?: string;
  /** The same in the other language, for the second half; `null` when that language has none (§28). */
  eventWeatherNoteOther?: string | null;
  /** The programme's rows as lines, in the message's language and in the other's (§117); on the update notice (§331). */
  eventProgramme?: string[];
  eventProgrammeOther?: string[];
  /**
   * What the facts block says about the event (§392, `domain/event-facts.ts`), in this half's
   * language, and in the other's for the bilingual message's second half. Read by the confirmation,
   * the reminder and the declaration request only — and, for its programme's rows alone, by an
   * organizers' message with `organizerProgramme` (§958); absent when the message is about no event.
   */
  eventFacts?: EmailEventFacts;
  eventFactsOther?: EmailEventFacts;
  /**
   * When the hold on the place lapses, in the event's zone (§104); on `COMPLETE_DECLARATION`,
   * and only while it is ahead — past it the place is kept for as long as nobody waits (§160).
   */
  holdExpiresAtFormatted?: string;
  /** The same deadline in the other language's words, for the second half (§349). */
  holdExpiresAtFormattedOther?: string;
  /** True when the hold is the participation window's (§104), not the club's minutes. */
  confirmLater?: boolean;
  /**
   * True when the event's participation window is already open (§104, §377): the message is the
   * send when the window opens (or a resend after it), itself the reminder, so it does not promise
   * "or when we remind you".
   */
  windowOpen?: boolean;
  /**
   * The deadlines this message states, as numbers (§377): the club's "Termene" in force when it is
   * rendered, this event's own reminder lead, its participation window's opening, and how long a
   * link with no deadline of its own lives. Each half of a bilingual message words them in its own
   * language (`buildTemplateContent`), so the English half never carries "48 de ore".
   */
  timings?: {
    confirmationHours: number;
    holdMinutes: number;
    offerHours: number;
    /**
     * This offer's own length in minutes, from `offerCreatedAt` to the (possibly capped)
     * `holdExpiresAt` (`render.ts`, §419): `{offerHours}` then says whole hours only when the
     * span is exactly that many, and minutes otherwise — "20 de minute", "91 de minute" — never a
     * length longer than the real span.
     */
    offerMinutes?: number;
    /** This event's lead — its own, or the club's (`reminderHoursFor`); zero is none. */
    reminderHours: number;
    /** `events.confirmation_opens_days_before`, when the message is about an event. */
    confirmationOpensDays?: number;
    /** How long the "my registrations" link lives, in days (`render.ts`, `DEFAULT_TOKEN_HOURS`). */
    linkDays?: number;
  };
  /**
   * The same deadlines as words, in this half's language — "48 de ore", "30 de minute", "24 de
   * ore", "2 zile" — set by `buildTemplateContent` from `timings`, whatever a caller put here.
   * They are what `{confirmationHours}`, `{holdMinutes}`, `{offerHours}` and `{reminderHours}`
   * fill in the club's own words (§247), number and noun together so the Romanian agrees for any
   * value; `reminderHours` is empty when the event sends no reminder.
   */
  confirmationHours?: string;
  holdMinutes?: string;
  offerHours?: string;
  reminderHours?: string;
  /** The participation window's opening in words ("o săptămână"), and the link's lifetime ("14 zile"). */
  confirmationOpens?: string;
  linkLifetime?: string;
  manageUrl?: string;
  /**
   * «Nu mai pot ajunge» (§558): the registration's manage page at its own person's cancel
   * (`…/manage/<token>#cancel`), from the manage token this send minted or already carries. Set by
   * the renderer only on a message of `CANNOT_COME_MESSAGES` about a live registration at its own
   * address; drawn only on those, and never on a club copy (§320).
   */
  cannotComeUrl?: string;
  /**
   * «Vin» (the decision «Cere reconfirmarea»): the same manage page at `#reconfirm`, on the same token as
   * `cannotComeUrl`. Set by the renderer only on an organizer's message whose send ticked «Cere reconfirmarea», for a
   * registration in `RECONFIRM_STATUSES` (`reconfirmApplies`); drawn only there, and never on a club copy (§320).
   */
  reconfirmUrl?: string;
  /**
   * «Semnează declarația» (§947): the person's own declaration page (`/registrations/declare/<token>`), on a
   * declaration link minted for this send. Set by the renderer only on an organizer's message whose send ticked
   * «Trimite și linkul pentru semnarea declarației», for a registration that owes its declaration as the email leaves;
   * drawn only there, and never on a club copy (§320).
   */
  signDeclarationUrl?: string;
  /**
   * The public participant list's own switch, on the confirmation (BR-REQ-039-01; `DECISIONS.md`
   * §143): its own token, read at send time. `listed` is whether the name is on the list today,
   * so the link reads the right way round — "take me off" or "show my name".
   */
  listConsentUrl?: string;
  listed?: boolean;
  /**
   * The listing and the contact page (§239; the owner: "I need more links in that email").
   *
   * Set on every participant message, so the footer list is the same wherever somebody
   * lands in the journey — the event, its rules, its programme, their own registrations,
   * the other races, and a way to reach a human.
   */
  eventsUrl?: string;
  contactUrl?: string;
  /**
   * The privacy notice (§323), in the language of the half being built. Set by
   * `buildTemplateContent` itself — each half of a bilingual message points at its own
   * language's notice — so whatever a caller put here is replaced.
   */
  privacyUrl?: string;
  /** The staff invitation (§141): who is invited, as what, by whom, and where to sign in. */
  staffRole?: string;
  inviterName?: string;
  staffEmail?: string;
  signInUrl?: string;
  /**
   * Whose the sign-in account is, in the invitation's numbered steps (§1000): `zitadel` — the press asked Zitadel, whose
   * email to choose a password comes first; `self` — the person makes it at the sign-in page; `ready` — the account already
   * signs in with its password, so Zitadel sends nothing and the button is the one step. Absent reads as `zitadel`.
   */
  signInSteps?: SignInSteps;
  /** Zitadel's email by its subject, in the account's language, named the same in both halves (§1000); absent, the half's own. */
  zitadelSubject?: string;
  /** Zitadel's email's button, «Acceptare invitație» / “Accept invite”, in the account's language like the subject (§1000). */
  zitadelButton?: string;
  /**
   * «Șabloanele textelor legale s-au schimbat» (§639): the keys of the texts whose template is newer
   * than the text in force, as the maintenance job found them. Each half names them in its own
   * language, from the catalogue `/admin/legal` lists them by (`legal-templates-words.ts`).
   */
  legalTemplateKeys?: readonly string[];
  /**
   * The outage grace's two emails to the Administrators (§657): the window's instants, what it gave back, the club's cap
   * and the counts, as the maintenance job wrote them. Each half writes them in its own language.
   */
  unreachableWindow?: UnreachableWindowFacts;
  /**
   * «Anunță-mă când rămân N locuri» (§906): which crossing (`LOW`, the free places down to the club's N; `FULL`, none
   * left), the free places and the capacity counted under the lock that crossed it, and the N itself.
   */
  placesAlert?: { stage: "LOW" | "FULL"; free: number; capacity: number; alertAt: number };
  /**
   * «Eliberează singur locurile nesemnate la termen» (§914): the participation window's deadline the release ran for, in
   * each language's words; the real registrations it released and, apart, the test ones; the holds still unsigned it left
   * (a special guest's, one whose first email is still queued, one whose own deadline is later); the places after it — free
   * of the capacity, and the people waiting — and whether it ticked «Locurile libere le dau doar eu». Counted in the
   * release's own transaction, under the event's lock.
   */
  unsignedReleased?: {
    deadline: { ro: string; en: string } | null;
    released: number;
    test: number;
    unsigned: number;
    free: number;
    capacity: number;
    waiting: number;
    offerOnlyTicked: boolean;
  };
  /**
   * The members' shop's order (§683), from the order's own copy at the send: the bold line, the
   * payment words and the note, each half in its own language (`shop-order-words.ts`).
   */
  shopOrder?: ShopOrderFacts;
  /**
   * A volunteer's sign-up (§754), read at the send: the person's name and the role in each language (the
   * club typed both), so each half of the bilingual message names the role in its own words. Never the
   * address or the telephone number — the organizers read those on the card, behind the sign-in.
   */
  volunteer?: {
    name: string;
    /** The roles the organizers gave the person, in each language, joined by «, » — or null while nobody has (§761, §837). */
    roleRo: string | null;
    roleEn: string | null;
    /** How many roles were given (§837): the role-given message says «rolul» for one and «rolurile» for several. */
    roleCount?: number;
    /** What the given roles ask, in each language, when the club wrote it (the role-given message says it). */
    roleDescriptionRo?: string | null;
    roleDescriptionEn?: string | null;
    /** The roles the person said they would do (§761), in the club's order, in each language. */
    chosenRo: string[];
    chosenEn: string[];
    /** The volunteer agreement's PDF rides along (§758): the person accepted it, and their copy is attached. */
    agreementAttached?: boolean;
    /** A volunteer under eighteen with a parent or guardian still to accept (§768): the «am primit» says their parent was emailed. */
    guardianPending?: boolean;
    /**
     * What the person ticked and wrote, for the organizers' notice alone (the owner, 2026-10-21: «so I can see what each volunteer
     * checked»): the message, the two yes/no boxes of the profile (§765) when the form asked them — null when it did not, so the
     * notice does not say «Nu» for a question never put —, the T-shirt size when the event gives one, the public-list tick (§821)
     * and whether the person is a minor whose parent is asked (§768). Never the address, the telephone number, the city, the date of
     * birth or the sex: the card has those, behind the sign-in; a mailbox keeps a copy for ever.
     */
    message?: string | null;
    profile?: { volunteeredBefore: boolean; clubMember: boolean } | null;
    shirtSize?: string | null;
    listOptIn?: boolean;
    minor?: boolean;
    /**
     * The contact persons of the categories of the role (or roles) concerned (§774), when the club has set them: the footer of the
     * three messages that reach a volunteer or their guardian says «Întrebări despre voluntariat? Ana · 0712 345 678 · ana@club.test».
     * The club's own business contact; never in the club's notice and never in a copy to the club.
     */
    contacts?: { name: string | null; phone: string | null; email: string | null; categoryRo?: string; categoryEn?: string }[];
  };
  /**
   * The club's invitation to volunteer (§820): the club's own line to the person (plain text, at most 500 characters) in the first
   * half's language (`message`) and the second half's (`messageOther`, §354 — each half reads its own, or both are null), and the roles
   * the event still needs people for, in each language. The link is the message's button; the address is the recipient's, never a name.
   */
  volunteerInvitation?: { message: string | null; messageOther: string | null; rolesRo: string[]; rolesEn: string[] };
  /**
   * «Punctul tău de voluntar» (§956, `VOLUNTEER_POINT`): the point of the route the person stands at, read at the send
   * (`volunteers/point-mail.ts#volunteerPointAtSend`) — its place in the route's order (the number the plan's page gives it),
   * its name and its note in each language (the club typed both), its kilometre, and the plan's pictures and links when it
   * has some (§978, amending §952's one picture): each picture at a size for a message and whole, both at the store's public
   * addresses; each link its address, its label (one for both languages) or null, and its host. What the person does there is
   * `volunteer` above — the roles given and what they ask, as the role's own message says them. It names no other volunteer.
   * `pictureLinkOnly` is the second half's (`renderBilingual`): the words and the links again, not the pictures.
   *
   * Since §961 a point is of one of two kinds. `startFinish` true is a point at the start–finish: the message says the
   * place with no number and no kilometre (`number` is null, `km` is not read). `coordinates` is where the point is,
   * when the organizers typed it: the numbers and a link to a map stand under the band; absent or null, the message is
   * what it was. Both are absent on the preview's made-up point, which is a point on the route with no coordinates.
   *
   * `volunteerNoteRo` / `volunteerNoteEn` (§1009) are the point's «Notă pentru voluntari» — what everybody standing there has
   * to know, written on the plan's page in both languages (line breaks as `\n`): its own paragraph right under the band,
   * each half in its own language (`volunteerPointNotePart`); absent or null, nothing is said.
   */
  volunteerPoint?: {
    number: number | null;
    nameRo: string;
    nameEn: string;
    km: number;
    noteRo: string | null;
    noteEn: string | null;
    volunteerNoteRo?: string | null;
    volunteerNoteEn?: string | null;
    startFinish?: boolean;
    coordinates?: { latitude: number; longitude: number } | null;
    pictures: { displayUrl: string; fullUrl: string; width: number; height: number }[];
    links?: { url: string; label: string | null; host: string }[];
    pictureLinkOnly?: boolean;
  };
  /**
   * "Detalii actualizate" (§331): which facts the save changed — the place, the start, the
   * programme, the event on again. The values are the event's as it stands at send time, in the
   * fields above; this says which of them to name as new.
   */
  updateChanges?: readonly EventChangeKind[];
  /** The organizer's own words on that message, plain text, at most 500 characters — in this half's language. */
  organizerNote?: string;
  /**
   * The same note in the other language, for the bilingual message's second half (§354, bilingual
   * everywhere). Absent for a row queued before the note was written twice: both halves then
   * carry `organizerNote`, as they always did.
   */
  organizerNoteOther?: string;
  /** Why the event was cancelled, as the organizer typed it (§331) — in this half's language. */
  cancellationReason?: string;
  /** The same reason in the other language, for the second half (§354); absent on an older row. */
  cancellationReasonOther?: string;
  /**
   * "Trimite un mesaj participanților" (§364): the subject and the body the organizer wrote for
   * this send, in this half's language — plain text, placeholders still in it, filled here with
   * this half's facts. Absent only for a row whose payload cannot be read, which then goes with
   * the platform's own subject and framing sentence.
   */
  organizerSubject?: string;
  organizerBody?: string;
  /** The same two in the other language, for the second half — never the same text twice (§354). */
  organizerSubjectOther?: string;
  organizerBodyOther?: string;
  /**
   * «Include programul evenimentului» (§958): the send ticked it, so the organizers' message draws the event's programme
   * under its words — the «Program» row of the facts block, alone, from `eventFacts` (each half from its own). Set by
   * the renderer from the row's flag and by the composer's preview from the box, never by a sample; read by the
   * organizers' message alone, the club's copy of it included: the programme is the event's, and nobody's.
   */
  organizerProgramme?: boolean;
  /**
   * «Atașează traseul (GPX)» (§987): the send ticked it and the event has a GPX as the message leaves — the line under the
   * organizers' words, with `url`, the address the event page's «Descarcă traseul (GPX)» opens (`getStorage().publicUrl`,
   * never a host typed here), under `fileName`, the file's own name. `attached` says whether the file rides on this very
   * email: the line says «atașat» only then — never on a club copy (§320), nor when the store gave no file. Set by the
   * renderer from the row's flag and by the composer's preview from the box, never by a sample; read by the organizers'
   * message alone. The file itself is the renderer's attachment, never data of the template.
   */
  organizerRouteGpx?: { url: string; fileName: string; attached: boolean };
  /**
   * "Înscrierile mele" without a token (§77): the page that asks for an address and mails the link.
   * On the organizer's message, which mints nothing, so its reader can still find their registration.
   */
  myRegistrationsUrl?: string;
  /**
   * The link for another person on one address (§389, `REGISTER_ANOTHER_PERSON`): the club's limit
   * of registrations per address as it stood when the form was sent, and whether the address had
   * reached it — then the message says so and carries no link. Both from the row's payload: the
   * email says what the submission decided.
   */
  addressCap?: number;
  addressAtCap?: boolean;
  /**
   * Another person on the address, confirmed from the inbox (§446): who the address holds at the
   * event now, as "Ana P." — its own active registrations, never anybody else's — and the person
   * the form named, in full, with the birth date as "2012-03-12", written in words per language (§468). Read from the kept form at send
   * time; absent at the limit or once the form is gone, and then there is no button either.
   */
  familyRegistered?: string[];
  familyPersonName?: string;
  familyPersonBirthDate?: string;
  /**
   * The same single-use link's other answer (§468): the confirmation page in its "no" shape, where
   * one press deletes the kept form. Set only beside the button, from the one token minted for it.
   */
  familyDeclineUrl?: string;
  /**
   * «Confirmă că vii» (§811, «Vin!» part 1), which of its three shapes this send is: `confirm` — the button counts the person and
   * `rsvpWithdrawUrl` is the quieter «Nu vin» under it; `counted` — the address is already counted, the one button takes the answer
   * back; `withdraw` — the person asked, from the page, to take it back. Absent is `confirm` (the editor's starting text).
   */
  rsvpStage?: "confirm" | "counted" | "withdraw";
  /** The `RSVP_WITHDRAW` link of the same send (§811), under the confirm button as «Nu vin». Minted at the send, never stored. */
  rsvpWithdrawUrl?: string;
  /**
   * «Vii …?» (§818, §823): when the day is, in words — «mâine», «poimâine», «peste 3 zile» — read at the send from the club's calendar, so a
   * question the club set three days ahead never says «mâine». Absent is «mâine»/«tomorrow», the question's own starting text.
   */
  rsvpAskDay?: string;
  /** `rsvpAskDay` in the second half's language (§823): both halves of the message say the day in their own words. */
  rsvpAskDayOther?: string;
  /**
   * The question went to an address that answered «Vin!» at an earlier date of the series (§823), not to a subscriber: the message says why
   * it is received, and carries `rsvpRefuseUrl`. Absent for a subscriber, whose way out is the topics page.
   */
  rsvpAskAnswerer?: boolean;
  /** The `RSVP_REFUSE` link of the same send (§823), «Nu mă mai întreba la seria aceasta»: one press, for this series for good. Minted at the send. */
  rsvpRefuseUrl?: string;
  /**
   * The name the answer asks to show on the event's page (§811), on the `confirm` shape only: whoever typed the address chose it, so the person who
   * presses «Da, vin» is told which name their press makes public, and can press «Nu vin» instead. A line the platform adds after the body
   * whoever wrote it, like the waiting list's standing.
   */
  rsvpShownName?: string;
  /** With `rsvpShownName` (§831): the same press would also show the member mark beside that name, ticked by whoever typed the address. */
  rsvpShownMember?: boolean;
  /**
   * A family sitting's one message (§519): everybody the sitting sent the form for and nobody
   * confirmed yet, by full name and birth date ("YYYY-MM-DD"), in the order sent — read at send time.
   * Set, the message is the family's: its subject, its facts box, its button and its words.
   */
  familySittingPeople?: ReadonlyArray<FamilySittingPerson>;
  /**
   * Until when the family's places are reserved (§543), in the reader's language and the other's —
   * the sitting's fixed deadline, as the reservations of the people listed carry it; this send moves
   * nothing. Absent when nobody holds one.
   */
  familyReservedUntilFormatted?: string;
  familyReservedUntilFormattedOther?: string;
  /**
   * Who the address held before the sitting (§543, amending §446's list of names): each by first name
   * and initial with their state — confirmed, signing, on the waiting list, waiting for the address —
   * and asked nothing again. Set on a family sitting's message; `familyRegistered` stays the plain names.
   */
  familyRegisteredStates?: ReadonlyArray<{ name: string; state: FamilyEarlierState }>;
  /**
   * Somebody the family message names already got an email of their own, which left before «Da» took
   * them in (§536, `sittingEarlierEmailSent`): one line says this message's button covers them too.
   */
  familyEarlierSent?: boolean;
  /** «Toate înscrierile mele» beside the family's button (§77, §519): the address's own page, its own token. */
  familyMineUrl?: string;
  /**
   * A family's one confirmation (§519; the owner: «în mail trebuie să vină toate QR-urile pentru toată
   * familia»): everybody confirmed by the family's one button, in the order the forms were sent — the
   * name, the desk code and its QR (never on a club copy, §320), and the race number each person's
   * own confirmation gave (`raceNumberOf`, §548), or null while there is none. Set, the confirmation is the family's, and it
   * greets everybody by `firstName` (the name's first word when absent), in that order (§519).
   */
  familyConfirmed?: ReadonlyArray<{
    name: string;
    firstName?: string;
    checkinCode?: string;
    qrUrl?: string;
    raceNumber: number | string | null;
  }>;
  /**
   * A message re-sent because the form came back with a registration's name or birth date but not
   * both (§446): one sentence says how to register somebody else. Only ever in the inbox.
   */
  anotherPersonHint?: boolean;
  /**
   * The verification email re-sent by the maintenance job (§653), to whoever had not confirmed. One
   * sentence in front of the body says why it came and the deadline its first email started
   * (`confirmationRetryDeadline`, in the event's zone; `…Other` for the second half). Only ever in the inbox.
   */
  confirmationRetry?: boolean;
  confirmationRetryDeadline?: string;
  confirmationRetryDeadlineOther?: string;
  /**
   * The slip was another name on a registered birth date (§493): twins, perhaps, whom "send the form
   * again" cannot help — the sentence says what can (another address, or the club at the desk).
   */
  sameBirthDateHint?: boolean;
  /**
   * The kept form behind the message is gone (§446): confirmed already, or lapsed and purged —
   * a row the outbox deferred past the window (§40), or sent again after the press. There is no
   * button and no person to name, so the message says the request lapsed and how to start again.
   */
  familyEntryGone?: boolean;
  /**
   * The declaration request of one person on an address that holds others still to sign at the
   * event (§471): their names as "Maria P.", read at send time. The line says the one link signs
   * them all, one after the other. Absent for a person alone, and on a club copy.
   */
  familyToSign?: string[];
  /**
   * A verification link's other people on the address at the event, each with their state (§588):
   * the one link confirms everybody still waiting for the address. Absent for a person alone.
   */
  familyOnAddress?: ReadonlyArray<{ name: string; state: FamilyEarlierState }>;
  /**
   * Where the person stood in the waiting list's line when this message was rendered (§629), on
   * `WAITLIST_JOINED` only: «Când am trimis acest email, erai pe locul 3 din 10.» while the event offers
   * freed places in order (`autoOffer`), and without any position, «… pe lista de așteptare mai
   * așteptau alte 9 persoane.», while the club chooses whom to offer one (§629, amending §615). Read at
   * render time from `readWaitlistPosition` — the same reader the registration's own page uses — and
   * worded as of that moment, since the line moves after the email is read. Absent when the
   * registration is no longer waiting or its event is cancelled, or for any other message. Numbers only; nobody else is named.
   * With the event's «Arată public câți așteaptă» off (`countPublic: false`, §634), no length: the place
   * alone with offers in order, else only that the person was on the list and that the club chooses.
   */
  waitlistStanding?: WaitlistStandingLine;
  /**
   * `WAITLIST_JOINED` sent again by an Administrator's «Retrimite emailul» (§641, §654): the row's
   * `isManualResend`. The person joined earlier, so the opening says they are still waiting rather than
   * that we just added them. Absent on the first send and on the form sent again (§217).
   */
  waitlistResent?: boolean;
  /**
   * `WAITLIST_JOINED` (§906): the person waits for the organizers to give out the places, not because every place is
   * held — «Locurile libere le dau doar eu» is in force, or a place nobody holds stands beside the line (`render.ts#waitlistByHand`,
   * the allocator's rule read at render time). The message then says the organizers give the places one at a time and
   * never «este complet»: the event is not full. Absent: every place is held, and the event is full — and the promise
   * after «este complet momentan» is still the organizers' while no place reaches the line by itself («Nu»: the
   * standing's `autoOffer` false, `templates.ts#organizersGiveThePlaces`).
   */
  waitlistByHand?: boolean;
  /**
   * `WAITLIST_SPOT_OFFER` (§906): false while no place goes out by itself (`offersOnItsOwn`: «Nu», or «Locurile libere le
   * dau doar eu»), read at render time — the deadline's sentence then says the organizers may give the place to someone
   * else, never that it passes to the next person on the waiting list by itself. Absent reads as true: those words.
   */
  offerPassesOnItsOwn?: boolean;
  /**
   * A cancellation (§547): whether the person was on the waiting list rather than holding a place,
   * from the state the registration left (the row's payload), and who else the address still holds
   * at the event, each with their state — read at send time, the address's own rows only (§39).
   */
  cancelledFromWaitlist?: boolean;
  cancelledOthers?: ReadonlyArray<{ name: string; state: FamilyEarlierState }>;
  /**
   * A released declaration hold (§638), on `DECLARATION_HOLD_EXPIRED` only: whether somebody on the
   * waiting list wanted the place (a fact of the release, from the row's payload) — else a newcomer
   * the line had no room for took it — and what the person can do now, read at the send
   * (`domain/hold-lapsed.ts`). The deadline that passed is `holdExpiresAtFormatted`.
   */
  holdLapsedToWaitlist?: boolean;
  /** The release was «Eliberează singur locurile nesemnate la termen»'s own (§914): the sentence says the deadline released every unsigned place. */
  holdLapsedAtDeadline?: boolean;
  /**
   * The declaration's message (§104, §665): the hold is one «Eliberează singur locurile nesemnate la termen» takes at its
   * deadline (§914) — so the message says the place goes then, never that it is kept while nobody asks for it.
   */
  releasesAtDeadline?: boolean;
  /** The release's deadline (§914), each half in its own words: the moment the declaration's message names for the release. */
  releaseDeadlineFormatted?: string;
  releaseDeadlineFormattedOther?: string;
  /** The hold ends before the release's deadline (a place taken inside the window): its own instant is said for the waiting list. */
  holdEndsBeforeRelease?: boolean;
  holdLapsedNext?: HoldLapsedNext;
  /**
   * Why the participant cancelled (§558), from the row: the answer, and the words of «Alt motiv».
   * Quoted on the club's copy of the cancellation only — the person knows why.
   */
  cancelReasonKind?: RegistrationCancelReasonKind;
  cancelReasonText?: string;
  /**
   * The club's refusal under the terms (§618): the ground the Administrator typed, under a box that
   * said it is emailed to the person. Absent for every other cancellation.
   */
  refusedGround?: string;
  /**
   * A minor's registration (§108): the parent's or guardian's name, as typed on the form. The
   * message greets them and says whose registration it is about (§419) — the address is theirs.
   */
  guardianName?: string;
  /**
   * On a declaration request for a minor (§419): whether the declaration in force asks the minor to
   * sign beside the parent (§330, `asksForMinorSignature`) — the line then says both sign, each
   * with their own identity document.
   */
  minorSigns?: boolean;
  /**
   * On a declaration request or a freed place's offer (§905): the registration lacks answers the form requires, and
   * the page the link opens asks them before the signature — one sentence says so.
   */
  answersToComplete?: boolean;
  /**
   * A group run's declaration signed by a minor beside a parent (§769, §330's two signatures): the minor's name.
   * `participantName` is then the parent's or guardian's, the declarant, and both messages say both signed.
   */
  groupRunMinorName?: string;
  /**
   * A bulk send's one club copy (§419; `enqueueBulkClubCopies`): how many real participants the
   * send reached. The copy then greets the club, names nobody and says the count.
   */
  clubCopyRecipients?: number;
  /**
   * A group run's signer's copy whose PDF shows the identity document masked (§419): the text asked
   * for one, and the address it goes to was never confirmed. The message says so.
   */
  idDocumentMasked?: boolean;
  /**
   * A group run's declaration that covers the run's series (§523): both emails name the series —
   * the run's title — and its rhythm, «în fiecare marți, la 18:30», in each half's language, and say
   * it is valid for every run of it. Unset for a one-off run's, which names that run as before.
   */
  groupRunSeries?: boolean;
  seriesRhythm?: string;
  seriesRhythmOther?: string;
  /**
   * The newsletter (§445). The topics this subscriber chose, as a phrase in this half's language —
   * "„Evenimente mari” și „Testări de încălțăminte”" — and in the other half's.
   */
  newsletterTopics?: string;
  newsletterTopicsOther?: string;
  /** The confirmation message went to an address already subscribed: its action is the subscriber's own page. */
  newsletterAlready?: boolean;
  /** …and it was asked for from the contact page's «Vreau să mă dezabonez» (§550), not by subscribing again. */
  newsletterManageRequest?: boolean;
  /** The subscriber's own page — the topics and "unsubscribe" — on every newsletter message; never on anything else. */
  newsletterManageUrl?: string;
  /** A newsletter's own words (§445): this half's subject and body, and the other half's. */
  newsletterSubject?: string;
  newsletterSubjectOther?: string;
  newsletterBody?: string;
  newsletterBodyOther?: string;
  /**
   * A newsletter written in the editor (§550): this half's document and the other half's. Set, it
   * is what the message carries; `newsletterBody` is the plain text of a send written before.
   */
  newsletterBodyDoc?: RichTextDoc;
  newsletterBodyDocOther?: RichTextDoc;
};

/**
 * The organizer's own words — the note on an update, the reason for a cancellation — as a block
 * of its own (§331): a bold label, then the text escaped, its line breaks kept, and **no**
 * emphasis markers read inside it. The platform's sentences may carry `**` and `__` (§189,
 * §309); a note typed in the backoffice is not the platform's sentence, and a stray pair of
 * asterisks in it must print as asterisks.
 */
function organizerTextPart(label: string, text: string): EmailBodyPart {
  const lines = text.split("\n");
  return {
    html: `<p style="margin:0 0 14px;font-size:16px;line-height:1.5"><strong>${escapeHtml(label)}</strong><br>${lines.map(escapeHtml).join("<br>")}</p>`,
    text: [label, ...lines],
  };
}

/**
 * A neutral word for the runner the one bulk club copy names nobody in particular (§419, review
 * finding): the organizer's body may read "Salut, {participantName}!", and the bulk copy has no
 * one registration to fill that with — never a blank ("Salut, !").
 */
function bulkParticipantWord(locale: EmailLocale): string {
  return locale === "ro" ? "participantul" : "the participant";
}

/**
 * The organizer's own message (§364), after the platform's one framing sentence: the body they
 * typed, its placeholders filled with this half's facts, a blank line starting a paragraph and a
 * single line break kept. Escaped as plain text; `**like this**` is bold since §947 (until then no
 * emphasis was read in it, as in the note on an update, §331), and `__` stays what was typed. Drawn
 * as one panel of its own (§947), apart from the platform's sentences around it.
 *
 * On the one bulk club copy (`bulkCopy`), `{participantName}` and `{bibNumber}` — facts this
 * copy has none of — read as a neutral word and nothing, rather than the blank a per-registration
 * send's missing field would leave (§419, review finding: "Salut, !" is not a sentence).
 */
function organizerMessageParts(messageType: EmailMessageType, data: TemplateData, locale: EmailLocale, bulkCopy: boolean): EmailBodyPart[] {
  if (messageType !== "ORGANIZER_MESSAGE" || !data.organizerBody) return [];
  const fields = bulkCopy ? { ...data, participantName: bulkParticipantWord(locale), bibNumber: undefined } : data;
  const paragraphs = organizerParagraphs(fillPlaceholders(data.organizerBody, fields as unknown as Record<string, unknown>));
  if (paragraphs.length === 0) return [];
  /*
    `**like this**` is bold in the organizers' words too (§947, amending §364's «no emphasis is read in it»; the owner
    typed it into the box and asked to format the message): applied **after** escaping, as for the platform's own
    sentences (§189), so the marker can only ever wrap text already made safe. The plain-text half drops the markers.
  */
  // The marker hugs its words, as somebody typing means it: «2 ** 3» and a pair left open stay what was typed.
  const BOLD = /\*\*(?=\S)([^*]+?)(?<=\S)\*\*/g;
  const bold = (escaped: string) => escaped.replace(BOLD, "<strong>$1</strong>");
  const unmarked = (line: string) => line.replace(BOLD, "$1");
  const last = paragraphs.length - 1;
  const inner = paragraphs
    .map((lines, index) => `<p style="margin:0 0 ${index < last ? "12px" : "0"};font-size:17px;line-height:1.6">${lines.map((line) => bold(escapeHtml(line))).join("<br>")}</p>`)
    .join("");
  /*
    One panel for the whole message (§947; the owner, 2026-11-16: «as vrea sa aiba alt font si alt backround acest mesaj,
    sa fie mai vizibil»): what the organizers wrote stands apart from what every message says — a tinted ground, an edge
    in the club's secondary colour and a serif face (`EMAIL_ORGANIZER_WORDS`), a size above the body's. Inline styles
    and a background colour, as the band's: what Gmail, Outlook and Apple Mail all keep.
  */
  return [
    {
      html: `<div data-email-part="organizer-words" style="margin:0 0 16px;padding:16px 18px;background-color:${EMAIL_ORGANIZER_WORDS.panel};border-left:4px solid ${EMAIL_ORGANIZER_WORDS.edge};border-radius:8px;color:${EMAIL_ORGANIZER_WORDS.ink};font-family:${EMAIL_ORGANIZER_WORDS.font}">${inner}</div>`,
      // A blank line between paragraphs in the plain-text part too, so it reads as it was typed.
      text: paragraphs.flatMap((lines, index) => (index < last ? [...lines.map(unmarked), ""] : lines.map(unmarked))),
    },
  ];
}

/** The subject the organizer wrote, filled with this half's facts (§364); the platform's own when a row carries none. */
function organizerSubject(d: TemplateData, fallback: string): string {
  if (!d.organizerSubject) return fallback;
  return fillPlaceholders(d.organizerSubject, d as unknown as Record<string, unknown>) || fallback;
}

/** The bold line and its links, shared by the confirmation and the reminder. */
function eventFacts(d: TemplateData, labels: { map: string; strava: string }) {
  // The date starts this line, so it takes its capital here (§349); every sentence keeps the
  // language's own lower case. `capitalizeFirst` is the same in both languages' rules for the
  // letters a weekday starts with.
  const line = [d.eventStartsAtFormatted ? capitalizeFirst(d.eventStartsAtFormatted, "ro") : undefined, d.eventLocationName].filter(Boolean).join(" · ");
  if (!line) return undefined;
  const links = [
    ...(d.eventMapUrl ? [{ label: labels.map, url: d.eventMapUrl }] : []),
    ...(d.eventStravaEventUrl ? [{ label: labels.strava, url: d.eventStravaEventUrl }] : []),
  ];
  return { line, links };
}

/**
 * The bold line of a volunteer's messages (§754): the role first — a fact of this person, kept whoever wrote the
 * message's words — then the event's start and place, with the event's own links. The role is the one the
 * organizers gave; while nobody has, the roles the person offered for (§761): «Te-ai oferit pentru: Masă, Traseu».
 */
function volunteerFacts(locale: EmailLocale, d: TemplateData, labels: { map: string; strava: string }) {
  const role = locale === "ro" ? d.volunteer?.roleRo : d.volunteer?.roleEn;
  const chosen = (locale === "ro" ? d.volunteer?.chosenRo : d.volunteer?.chosenEn) ?? [];
  const event = eventFacts(d, labels);
  const several = (d.volunteer?.roleCount ?? 1) > 1;
  const roleLine = role
    ? `${locale === "ro" ? (several ? "Roluri" : "Rol") : several ? "Roles" : "Role"}: ${role}`
    : chosen.length > 0
      ? `${locale === "ro" ? "Te-ai oferit pentru" : "You offered for"}: ${chosen.join(", ")}`
      : undefined;
  const line = [roleLine, event?.line].filter(Boolean).join(" · ");
  return line ? { line, links: event?.links ?? [] } : undefined;
}

/**
 * What the roles given ask, as one sentence (§761; several roles since §837): «Ce presupune rolul: …» for one,
 * «Ce presupune fiecare rol: … — …; … — ….» for several — or nothing while the club wrote no description. The one
 * sentence the role's own message and the point's (§956) both say, so the two never word a role differently.
 */
function roleTasksLines(locale: EmailLocale, volunteer: TemplateData["volunteer"]): string[] {
  const tasks = locale === "ro" ? volunteer?.roleDescriptionRo : volunteer?.roleDescriptionEn;
  if (!tasks) return [];
  const several = (volunteer?.roleCount ?? 1) > 1;
  return [locale === "ro" ? `${several ? "Ce presupune fiecare rol" : "Ce presupune rolul"}: ${tasks}` : `${several ? "What each role involves" : "What the role involves"}: ${tasks}`];
}

/**
 * A point of the route as «Planul voluntarilor» titles it (§956): its number in the route's order, its kilometre — up to
 * two decimals, a comma in Romanian and a point in English, as the plan's page writes it — and its name in this half's
 * language: «3. 5,5 km — Apă la cabană», "3. 5.5 km — Water at the hut".
 */
function volunteerPointTitle(locale: EmailLocale, point: NonNullable<TemplateData["volunteerPoint"]>): string {
  const km = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(point.km);
  return `${point.number}. ${km} km — ${locale === "ro" ? point.nameRo : point.nameEn}`;
}

/** Whether the point is at the start–finish (§961): said with no number and no kilometre. A point with no number is said so too. */
function volunteerPointAtStartFinish(point: NonNullable<TemplateData["volunteerPoint"]>): boolean {
  return point.startFinish === true || point.number === null;
}

/**
 * The one fact «Punctul tău» is about (§956), on the band under the greeting: the event and the point —
 * «Punctul tău la Crosul: 3. 5,5 km — Apă la cabană». The platform's, whoever wrote the words under it, so a text the club
 * rewrote still says where the person stands. Nothing without the point (the editor's starting text, a preview without one).
 *
 * A person at the start–finish (§961) is told the place by its name alone — «Ești la start–finish: Kituri» — never a
 * number or a kilometre: such a point has neither. The event is in the subject and in the words under the band.
 */
function volunteerPointLine(locale: EmailLocale, d: TemplateData): string | undefined {
  if (!d.volunteerPoint) return undefined;
  const words = T[locale].volunteerPointWords;
  if (volunteerPointAtStartFinish(d.volunteerPoint)) return words.startFinishLine(locale === "ro" ? d.volunteerPoint.nameRo : d.volunteerPoint.nameEn);
  const event = d.eventTitle ?? (locale === "ro" ? "eveniment" : "the event");
  return words.line(event, volunteerPointTitle(locale, d.volunteerPoint));
}

/**
 * Where the point is (§961), under the band that names it and only when the organizers typed its coordinates: the two
 * numbers as a maps application takes them back, and «Deschide pe hartă» — Google Maps' own «open this place», built from
 * the numbers alone (`event-checkpoints/domain/coordinates.ts#mapUrlOf`). The plain-text half writes the address out. A
 * fact of this send, as the note and the roles are, so a text the club rewrote still says it.
 */
function volunteerPointWhere(locale: EmailLocale, coordinates: { latitude: number; longitude: number }): EmailBodyPart {
  const words = T[locale].volunteerPointWords;
  const numbers = formatCoordinates(coordinates);
  const url = mapUrlOf(coordinates);
  return {
    html: `<p data-email-part="volunteer-point-where" style="margin:0 0 14px;font-size:16px;line-height:1.5"><strong>${escapeHtml(words.whereLabel)}</strong><br>${escapeHtml(numbers)} · <a href="${escapeHtml(url)}" style="color:${COLOR.blueInk}">${escapeHtml(words.mapOpen)}</a></p>`,
    text: [words.whereLabel, `${numbers} — ${words.mapOpen}: ${url}`],
  };
}

/**
 * «Notă pentru voluntari» (§1009), its own paragraph right under the band that names the point: the label in bold and the note
 * on the same line — «Notă pentru voluntari: Direcționați spre stânga la intersecție» —, its own line breaks kept, escaped as
 * plain text with no emphasis read inside it (as an organizer's note is drawn, §331). The plain-text half the same, a line of
 * the note a line.
 */
function volunteerPointNotePart(label: string, note: string): EmailBodyPart {
  const lines = note.split("\n");
  return {
    html: `<p data-email-part="volunteer-point-note" style="margin:0 0 14px;font-size:16px;line-height:1.5"><strong>${escapeHtml(label)}:</strong> ${lines.map(escapeHtml).join("<br>")}</p>`,
    text: [`${label}: ${lines[0]}`, ...lines.slice(1)],
  };
}

/**
 * What the platform says of the point before the words of «Punctul tău» (§956), under the band that names it — each only
 * when there is something to say: the point's «Notă pentru voluntari» in this half's language (§1009,
 * `volunteerPointNotePart`); where the point is, when it has coordinates (§961, `volunteerPointWhere`); the point's
 * own note as the club typed it (its label bold, no emphasis read inside it, as an organizer's note is drawn, §331); then
 * the roles the organizers gave the person and what they ask, in the role message's own sentence — nothing about roles
 * while none was given. Facts of this send, so a text the club rewrote keeps them.
 */
function volunteerPointLines(locale: EmailLocale, d: TemplateData): (string | EmailBodyPart)[] {
  const point = d.volunteerPoint;
  if (!point) return [];
  const words = T[locale].volunteerPointWords;
  const volunteerNote = (locale === "ro" ? point.volunteerNoteRo : point.volunteerNoteEn)?.trim();
  const note = (locale === "ro" ? point.noteRo : point.noteEn)?.trim();
  const roles = locale === "ro" ? d.volunteer?.roleRo : d.volunteer?.roleEn;
  return [
    ...(volunteerNote ? [volunteerPointNotePart(words.volunteerNoteLabel, volunteerNote)] : []),
    ...(point.coordinates ? [volunteerPointWhere(locale, point.coordinates)] : []),
    ...(note ? [organizerTextPart(words.noteLabel, note)] : []),
    ...(roles ? [words.roles(roles, (d.volunteer?.roleCount ?? 1) > 1), ...roleTasksLines(locale, d.volunteer)] : []),
  ];
}

/**
 * The plan's pictures and links, after the words of «Punctul tău» (§956; several of each since §978) and only what the plan
 * has. Each picture as wide as the card's column and never wider than its own pixels, the whole of it one press away, and the
 * same link in words under it — for a client that blocks pictures or cannot draw the store's WebP, and for the second half
 * of the message, which carries the links alone (`pictureLinkOnly`); with several, each link says which one it opens. A
 * hosted picture at the store's public address, as the QR and a newsletter's pictures are: never a data URI, which mail
 * clients strip. Then the plan's links — a Google My Maps map, for instance —, each its label or, with none, its host, in
 * both halves. The plain-text half names each picture and each link with its address.
 */
function volunteerPointMaps(locale: EmailLocale, d: TemplateData): EmailBodyPart[] {
  const point = d.volunteerPoint;
  if (!point) return [];
  const words = T[locale].volunteerPointWords;
  const linkOnly = point.pictureLinkOnly === true;
  const pictures = point.pictures ?? [];
  const parts: EmailBodyPart[] = pictures.map((picture, at) => {
    const full = escapeHtml(picture.fullUrl);
    const width = Math.max(1, Math.min(CARD_COLUMN_PX, Math.round(picture.width)));
    const open = words.pictureOpen(at + 1, pictures.length);
    const image = linkOnly
      ? ""
      : `<a href="${full}" style="display:block;line-height:0"><img src="${escapeHtml(picture.displayUrl)}" alt="${escapeHtml(words.pictureAlt)}" width="${width}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;margin:0 auto"></a>`;
    const link = `<p style="margin:${linkOnly ? "0" : "8px 0 0"};font-size:15px;line-height:1.5"><a href="${full}" style="color:${COLOR.blueInk}">${escapeHtml(open)}</a></p>`;
    return {
      html: `<div data-email-part="volunteer-plan-picture" style="margin:0 0 16px">${image}${link}</div>`,
      text: [`${words.pictureText(at + 1, pictures.length)}: ${picture.fullUrl}`],
    };
  });
  const links = point.links ?? [];
  if (links.length > 0) {
    const items = links.map((link) => `<a href="${escapeHtml(link.url)}" style="color:${COLOR.blueInk}">${escapeHtml(link.label ?? link.host)}</a>`);
    parts.push({
      html: `<p data-email-part="volunteer-plan-links" style="margin:0 0 16px;font-size:15px;line-height:1.5"><strong>${escapeHtml(words.linksLabel)}</strong><br>${items.join("<br>")}</p>`,
      text: [words.linksLabel, ...links.map((link) => `${link.label ?? link.host}: ${link.url}`)],
    });
  }
  return parts;
}

/** The organizers' line about a volunteer (§754): the name and the roles the person offered for (§761). */
function volunteerClubLine(d: TemplateData, locale: EmailLocale): string | undefined {
  if (!d.volunteer) return undefined;
  const chosen = locale === "ro" ? d.volunteer.chosenRo : d.volunteer.chosenEn;
  const role = locale === "ro" ? d.volunteer.roleRo : d.volunteer.roleEn;
  const words = chosen.length > 0 ? chosen.join(", ") : (role ?? "");
  return words ? `${d.volunteer.name} — ${words}` : d.volunteer.name;
}

/** The organizers' notice's checklist (§837's follow-up, 2026-10-21), one language's words. */
const VOLUNTEER_CHECKLIST_WORDS = {
  ro: {
    roles: "Roluri bifate",
    noRoles: "niciun rol bifat",
    message: "Mesaj",
    before: "A mai fost voluntar la alte curse",
    club: "Face parte din grupul clubului",
    list: "Vrea să apară pe lista publică a voluntarilor",
    shirt: "Mărimea tricoului",
    minor: "Sub 18 ani: acordul părintelui sau tutorelui se cere pe e-mail",
    yes: "Da",
    no: "Nu",
  },
  en: {
    roles: "Roles ticked",
    noRoles: "no role ticked",
    message: "Message",
    before: "Has volunteered at other races before",
    club: "Belongs to the club's group",
    list: "Wants to appear on the public list of volunteers",
    shirt: "T-shirt size",
    minor: "Under 18: the parent's or guardian's consent is asked by email",
    yes: "Yes",
    no: "No",
  },
} as const;

/**
 * What the volunteer ticked and wrote, as one boxed block of the organizers' notice (the owner, 2026-10-21: «the volunteers
 * confirmation email should be better formatted so I can see what each volunteer checked»): the roles ticked one per line, the
 * message in the person's own words, then one line per box the form asked — «A mai fost voluntar: Da», «Din grupul clubului: Nu»,
 * the size when the event gives shirts, the public-list tick when given, the minor's line when a parent is asked. A box the form
 * did not ask (`profile` null: an older form, or a notice that did not describe the profile yet) is not a «Nu». The plain-text
 * half reads one line per fact, the roles each on their own line with a dash.
 */
function volunteerChecklistPart(volunteer: NonNullable<TemplateData["volunteer"]>, locale: EmailLocale): EmailBodyPart {
  const words = VOLUNTEER_CHECKLIST_WORDS[locale];
  const roles = locale === "ro" ? volunteer.chosenRo : volunteer.chosenEn;
  const yesNo = (on: boolean) => (on ? words.yes : words.no);
  const facts: { label: string; value: string }[] = [
    ...(volunteer.message ? [{ label: words.message, value: volunteer.message }] : []),
    ...(volunteer.profile ? [{ label: words.before, value: yesNo(volunteer.profile.volunteeredBefore) }, { label: words.club, value: yesNo(volunteer.profile.clubMember) }] : []),
    ...(volunteer.shirtSize ? [{ label: words.shirt, value: volunteer.shirtSize }] : []),
    ...(volunteer.listOptIn ? [{ label: words.list, value: words.yes }] : []),
  ];
  const line = (inner: string, last: boolean) => `<p style="margin:${last ? "0" : "0 0 10px"};font-size:15px;line-height:1.5">${inner}</p>`;
  const rolesHtml = roles.length > 0 ? `<ul style="margin:4px 0 0;padding:0 0 0 18px">${roles.map((role) => `<li>${escapeHtml(role)}</li>`).join("")}</ul>` : `<br>${escapeHtml(words.noRoles)}`;
  const blocks = [
    `<strong>${escapeHtml(words.roles)}</strong>${rolesHtml}`,
    ...facts.map((fact) => `${escapeHtml(fact.label)}<br><strong>${escapeHtml(fact.value)}</strong>`),
    ...(volunteer.minor ? [escapeHtml(words.minor)] : []),
  ];
  return {
    html: `<div data-email-part="volunteer-checklist" style="margin:0 0 18px;padding:14px 16px;border:1px solid ${COLOR.line};border-radius:10px">${blocks.map((block, index) => line(block, index === blocks.length - 1)).join("")}</div>`,
    text: [
      `${words.roles}:`,
      ...(roles.length > 0 ? roles.map((role) => `- ${role}`) : [`- ${words.noRoles}`]),
      ...facts.map((fact) => `${fact.label}: ${fact.value}`),
      ...(volunteer.minor ? [words.minor] : []),
      "",
    ],
  };
}

/**
 * The links every participant message ends with (§239; the owner, of a confirmation: "I need
 * more links in that email").
 *
 * They were per-template, so which of them a message carried depended on which message it
 * was: the confirmation of an address — the first mail anybody gets, and the one most likely
 * to be the only one they read carefully — carried none at all. Somebody who wants to check
 * the start time, re-read the rules or say they cannot come should not have to find a
 * different email to do it.
 *
 * Each one is dropped when there is nothing to point at: no rules written, no programme, no
 * manage token on this message. The list is deduplicated against whatever the template
 * already named, by URL and with the template's own label winning — the reminder calls the
 * event page something of its own, and that wording is the one that fits its sentence.
 *
 * Not on the club's own copies (`DECLARATION_ARCHIVE`) or the staff invitation: neither is a
 * participant's message, and a manage link in either would be a link to somebody else's
 * registration.
 */
function standardLinks(
  d: TemplateData,
  labels: { event: string; rules: string; schedule: string; manage: string; events: string; contact: string },
) {
  return [
    ...(d.eventUrl ? [{ label: labels.event, url: d.eventUrl }] : []),
    ...(d.eventRulesUrl ? [{ label: labels.rules, url: d.eventRulesUrl }] : []),
    ...(d.eventScheduleUrl ? [{ label: labels.schedule, url: d.eventScheduleUrl }] : []),
    ...(d.manageUrl ? [{ label: labels.manage, url: d.manageUrl }] : []),
    ...(d.eventsUrl ? [{ label: labels.events, url: d.eventsUrl }] : []),
    ...(d.contactUrl ? [{ label: labels.contact, url: d.contactUrl }] : []),
  ];
}

/**
 * The club's Facebook and Instagram pages, last under the organizers' message to an event's participants (§957; the owner,
 * 2026-11-17: «în mailul către toți participanții pune și link-urile către social media pages: facebook și instagram»).
 * The same two addresses the site's footer links (`CLUB_FACEBOOK_URL`, `CLUB_INSTAGRAM_URL`; `shared/ui/club-socials.ts`),
 * read from the environment as the footer reads them: one that is not set is left out, and with neither the message is as
 * it was. Facebook first, as the footer has them.
 */
function organizerSocialLinks(labels: { facebook: string; instagram: string }) {
  return [
    ...(env.CLUB_FACEBOOK_URL ? [{ label: labels.facebook, url: env.CLUB_FACEBOOK_URL }] : []),
    ...(env.CLUB_INSTAGRAM_URL ? [{ label: labels.instagram, url: env.CLUB_INSTAGRAM_URL }] : []),
  ];
}

/**
 * What one message emphasises (§580): the paragraphs on the band, the line of its own on it, the
 * quieter sentences and the paragraph the button goes under — each by its words, as the message's
 * body writes them for this data (`TemplateContent`).
 */
type Emphasis = Pick<TemplateContent, "highlight" | "highlightLine" | "quiet" | "actionAfter">;

/** The facts line alone (§81), for the band: its links are drawn only where the line itself is. */
const NO_FACT_LINKS = { map: "", strava: "" } as const;

/**
 * The confirmation's two facts for the desk (§189, §580): the number, bold, and the code, bold —
 * one sentence each, on one band. Written once, so the band finds the paragraph the body wrote.
 */
function confirmedNumberLine(locale: EmailLocale, number: number | string): string {
  return locale === "ro"
    ? `Numărul tău de concurs: **${number}**. Îl primești la masă, în ziua cursei.`
    : `Your race number: **${number}**. You collect it at the desk on race day.`;
}
function confirmedCodeLine(locale: EmailLocale, code: string): string {
  return locale === "ro"
    ? `La ridicarea numărului de concurs arată codul QR de mai jos sau spune codul **${code}**.`
    : `When you pick up your race number, show the QR code below or say the code **${code}**.`;
}

/**
 * «Trimite și numărul de concurs și codul QR» (§943): under the organizers' words, the two sentences the confirmation
 * writes for the desk — the number, when the runner has one, and the code — on the same band; the QR picture follows
 * them (`organizerQrImage`). Only with `organizerQr` in hand: the renderer sets it only for a row its send flagged whose
 * registration is confirmed as it leaves, and a club copy has lost it (§320) — so a message without it is built exactly
 * as before, whatever else its data holds.
 */
function organizerQrLines(locale: EmailLocale, d: TemplateData): string[] {
  if (!d.organizerQr) return [];
  return [...(d.bibNumber ? [confirmedNumberLine(locale, d.bibNumber)] : []), confirmedCodeLine(locale, d.organizerQr.checkinCode)];
}

/** Those sentences on the band (§580), as the confirmation draws its own; nothing to emphasise without them. */
function organizerQrEmphasis(locale: EmailLocale, d: TemplateData): Emphasis {
  const lines = organizerQrLines(locale, d);
  return lines.length > 0 ? { highlight: lines } : {};
}

/** …and the confirmation's own QR figure — whose it is, the number, the code — under them (§943, §547). */
function organizerQrImage(locale: EmailLocale, d: TemplateData): TemplateContent["image"] {
  return d.organizerQr ? qrImage(locale, { ...d, checkinCode: d.organizerQr.checkinCode, checkinQrUrl: d.organizerQr.qrUrl }) : undefined;
}

/**
 * «Atașează traseul (GPX)» (§987; the owner, 2026-11-19: «vreau să pot pune în mail și traseul cursei GPX»): under the
 * organizers' words — and under the number and the desk code of §943 — one line in this half's language with the link to
 * the route's file, under the file's own name, so a mail client that hides attachments still gives it. It says the file
 * is attached only when it is (`attached`, as the volunteer agreement's sentence is said only when the PDF rides along,
 * §758); a club copy (§320), or a store that gave no file, gets the link alone. Only with `organizerRouteGpx` in hand:
 * the renderer sets it only for a row its send flagged and an event with a GPX as it leaves, so a message without it is
 * built exactly as before.
 */
function organizerRouteGpxLines(locale: EmailLocale, d: TemplateData): EmailBodyPart[] {
  const gpx = d.organizerRouteGpx;
  if (!gpx) return [];
  const sentence = gpx.attached ? T[locale].routeGpx.attached : T[locale].routeGpx.linkOnly;
  return [
    {
      html: `<p data-email-part="route-gpx" style="margin:0 0 14px;font-size:16px;line-height:1.5">${escapeHtml(sentence)} <a href="${escapeHtml(gpx.url)}" style="color:${COLOR.blueInk}">${escapeHtml(gpx.fileName)}</a></p>`,
      text: [`${sentence} ${gpx.url}`],
    },
  ];
}

/**
 * The link for another person (§389, §446): its first line on the band and the button under it;
 * "ignore it" and the consent line quieter. At the limit and once the kept form is gone there is no
 * button, only the fact and the one quieter line.
 */
function anotherPersonEmphasis(d: TemplateData, b: readonly string[]): Emphasis {
  if (d.addressAtCap || d.familyEntryGone) return { highlight: [b[0]], quiet: b.slice(2) };
  return { highlight: [b[0]], actionAfter: b[0], quiet: b.slice(1) };
}

/** The newsletter's confirmation (§445): what the button does on the band, the button under it. */
function newsletterConfirmEmphasis(d: TemplateData, b: readonly string[]): Emphasis {
  if (d.newsletterAlready && !d.newsletterManageRequest) return { highlight: [b[0]], actionAfter: b[1] };
  return { highlight: [b[1]], actionAfter: b[1] };
}

/** An invitation's emphasis (§647): the invitation and its deadline on the band, the button under them, the "ignore it" quiet. */
function invitationEmphasis(d: TemplateData, b: readonly string[]): Emphasis {
  const lead = d.holdExpiresAtFormatted ? b.slice(0, 2) : b.slice(0, 1);
  return { highlight: lead, actionAfter: lead[lead.length - 1], quiet: [b[b.length - 1]] };
}

/**
 * An invitation with no name (§925, «Locuri»): a place for one more person who registers with the address.
 * It greets nobody by name, says what the place is for, and that each such email's link registers one person.
 */
function invitationForAnotherBody(locale: EmailLocale, d: TemplateData): string[] {
  const when = d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted},` : "";
  if (locale === "ro") {
    return [
      `${CLUB_NAME} îți păstrează la ${d.eventTitle ?? "eveniment"}${when} **un loc pentru încă o persoană** care se înscrie cu această adresă de email.`,
      ...(d.holdExpiresAtFormatted ? [`Locul e păstrat până **${d.holdExpiresAtFormatted}**; după termen se eliberează.`] : []),
      "Apasă butonul de mai jos: se deschide formularul de înscriere cu această adresă. Completezi numele și datele persoanei care vine și accepți termenii; apoi la această adresă vine emailul cu declarația, pe care o semnează persoana care vine.",
      "Fiecare link înscrie o singură persoană: dacă ai primit mai multe emailuri ca acesta, folosește câte unul pentru fiecare persoană.",
      "Dacă nu te așteptai la acest email, ignoră-l: nu se întâmplă nimic.",
    ];
  }
  return [
    `${CLUB_NAME} is keeping **a place for one more person** who registers with this email address at ${d.eventTitle ?? "the event"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted}` : ""}.`,
    ...(d.holdExpiresAtFormatted ? [`The place is kept until **${d.holdExpiresAtFormatted}**; after the deadline it is released.`] : []),
    "Press the button below: the registration form opens with this address. Fill in the name and details of the person who is coming and accept the terms; the email with the declaration then comes to this address, and that person signs it.",
    "Each link registers one person: if you received several emails like this one, use one for each person.",
    "If you were not expecting this email, ignore it: nothing happens.",
  ];
}

/**
 * The sign-in steps of a colleague's or a member's invitation (§1000; the owner, 2026-11-19: «cumva trebuie un delay intre
 * mailurile de logare, sau sa fie instructiunile mai clare»), numbered, in this half's language, each its own paragraph —
 * so a text the club saves from the editor keeps them as it keeps any sentence.
 *
 * `zitadel` — the press asked Zitadel for the account: who sends which email, Zitadel's named by its subject (in the
 * account's language, `zitadelSubject`) and said to come first, about a minute and a half before this one — the press lets
 * the club's go that long after Zitadel answered (§1021, `staff-identity/service.ts#INVITATION_GAP_MS`); Zitadel's first,
 * then the button; a line for an account that already signs in; and the trap. Zitadel's sign-in page sends a new code each time somebody without a password yet types their address —
 * an attempt before step 1, or its «Resend code» — and a new code cancels the one before, so the link in Zitadel's first
 * email stops working. `self` — no key, or Zitadel refused: the button, then the account made at the sign-in page with
 * exactly this address. The page's labels as it shows them (`ZITADEL_LOGIN_LABELS`).
 */
function signInStepsWords(locale: EmailLocale, d: TemplateData, button: string, team: boolean): string[] {
  const { register, resendCode } = ZITADEL_LOGIN_LABELS;
  const subject = d.zitadelSubject ?? zitadelInviteSubject(locale);
  const accept = d.zitadelButton ?? zitadelInviteButton(locale);
  if (locale === "ro") {
    const email = d.staffEmail ?? "aceasta";
    const access = team ? " Accesul începe la prima autentificare." : "";
    // A member at Entra (§1160): no password and no other email — the code comes when they sign in.
    if (d.signInSteps === "code") {
      return [
        "Intri fără parolă, cu un cod primit pe email:",
        `1. Apasă „${button}”, mai jos.`,
        `2. Scrie adresa ${email}; prima dată îți faci contul, cu exact această adresă. Primești pe email un cod de unică folosință: scrie-l pe pagină și ai intrat.`,
      ];
    }
    // An account that already signs in with its password (`ready`): Zitadel sends nothing, the button is the one step.
    if (d.signInSteps === "ready") {
      return [`Ai deja cont de autentificare (Zitadel), cu parolă: apasă „${button}”, mai jos, și intră cu adresa ${email} și parola ta.${access}`];
    }
    if (d.signInSteps === "self") {
      return [
        "Contul de autentificare ți-l faci singur, în doi pași:",
        `1. Apasă „${button}”, mai jos.`,
        `2. Pe pagina de autentificare alege „${register}” și fă-ți contul cu exact adresa ${email} (contul e legat de adresă). Dacă ai deja cont, intră direct cu adresa și parola ta.${access}`,
      ];
    }
    return [
      `Primești două emailuri: întâi unul de la Zitadel, sistemul nostru de autentificare, cu subiectul „**${subject}**” și butonul „**${accept}**”, cam cu un minut și jumătate înaintea acestuia (caută-l și în Spam); apoi acesta, de la noi. Pașii, în ordine:`,
      `1. Deschide emailul de la Zitadel, apasă „${accept}” și alege-ți parola.`,
      `2. Apoi apasă „${button}”, mai jos, și intră cu adresa ${email} și parola aleasă.${access}`,
      "Ai deja cont (ai mai intrat la noi)? Sari peste pasul 1.",
      `**Nu încerca să intri înainte de pasul 1**: până îți alegi parola, fiecare încercare — și „${resendCode}” de pe pagina de autentificare — îți trimite alt email de la Zitadel, cu alt cod, și îl anulează pe cel de dinainte. Dacă ai primit mai multe, folosește-l doar pe cel mai nou.`,
    ];
  }
  const email = d.staffEmail ?? "this address";
  const access = team ? " Access begins at your first sign-in." : "";
  if (d.signInSteps === "code") {
    return [
      "You sign in without a password, with a code sent by email:",
      `1. Press “${button}”, below.`,
      `2. Type ${email}; the first time, you create your account with exactly this address. You get a one-time code by email: type it on the page and you are in.`,
    ];
  }
  if (d.signInSteps === "ready") {
    return [`You already have a sign-in account (Zitadel) with a password: press “${button}”, below, and sign in with ${email} and your password.${access}`];
  }
  if (d.signInSteps === "self") {
    return [
      "You make your sign-in account yourself, in two steps:",
      `1. Press “${button}”, below.`,
      `2. On the sign-in page choose “${register}” and create your account with exactly ${email} (the account is tied to the address). If you already have an account, sign in with your address and password.${access}`,
    ];
  }
  return [
    `You get two emails: first one from Zitadel, our sign-in system, with the subject “**${subject}**” and the button “**${accept}**”, about a minute and a half before this one (look in your spam folder too); then this one, from us. The steps, in order:`,
    `1. Open the email from Zitadel, press “${accept}” and choose your password.`,
    `2. Then press “${button}”, below, and sign in with ${email} and the password you chose.${access}`,
    "Already have an account (signed in with us before)? Skip step 1.",
    `**Do not try to sign in before step 1**: until you choose your password, every attempt — and “${resendCode}” on the sign-in page — sends you another email from Zitadel, with a new code, and cancels the one before. If you got several, use only the newest.`,
  ];
}

/**
 * The texts whose template moved (§639), on the message's bold line: «Șablon nou: GDPR · Termeni de
 * concurs», the chip's own words and the names `/admin/legal` lists, in this half's language. None
 * when the payload names no text the catalogue knows.
 */
function legalTemplatesFacts(locale: EmailLocale, d: TemplateData): TemplateContent["facts"] {
  const names = legalTemplateNames(locale, d.legalTemplateKeys ?? []);
  if (names.length === 0) return undefined;
  return { line: `${legalTemplatesWords(locale).templateNew}: ${names.join(" · ")}`, links: [] };
}

/**
 * Whom a lawyer should read first (§639), from the texts that moved and nothing else: the declarations
 * when one of them is among them, the terms when they are, and otherwise the changed texts — so a later
 * change of the privacy notice alone never asks for the declarations or the terms. A key the catalogue
 * does not know is ignored, as on the bold line.
 */
export function lawyerReads(locale: EmailLocale, keys: readonly string[]): string {
  const moved = LEGAL_DOCUMENT_KEYS.filter((key) => keys.includes(key));
  const declarations = moved.some(
    (key) => key !== "TERMS" && key !== "PRIVACY_NOTICE" && key !== "VOLUNTEER_AGREEMENT" && key !== "RAFFLE_RULES" && key !== "STAFF_DATA_AGREEMENT",
  );
  const terms = moved.includes("TERMS");
  // The volunteer agreement (§758) is a contract, not a declaration: named as itself, for the lawyer to read too.
  const agreement = moved.includes("VOLUNTEER_AGREEMENT");
  // «Regulamentul tombolei» (§984) is a raffle's rules, not a declaration: named as itself too.
  const raffle = moved.includes("RAFFLE_RULES");
  // The team's undertaking (§1006) is the colleagues' own text, not a declaration: named as itself too.
  const team = moved.includes("STAFF_DATA_AGREEMENT");
  const words = locale === "ro"
    ? { declarations: "declarațiile", terms: "termenii", agreement: "contractul de voluntariat", raffle: "regulamentul tombolei", team: "angajamentul echipei", and: " și ", changed: "textele schimbate", first: "mai ales", lead: "Înainte de aprobare, un jurist ar trebui să citească" }
    : { declarations: "the declarations", terms: "the terms", agreement: "the volunteer agreement", raffle: "the raffle rules", team: "the team's undertaking", and: " and ", changed: "the changed texts", first: "above all", lead: "Before approving, a lawyer should read" };
  const items = [
    declarations ? words.declarations : null,
    terms ? words.terms : null,
    agreement ? words.agreement : null,
    raffle ? words.raffle : null,
    team ? words.team : null,
  ].filter((w): w is string => w !== null);
  const named = items.length <= 2 ? items.join(words.and) : `${items.slice(0, -1).join(", ")}${words.and}${items[items.length - 1]}`;
  const nothingElse = moved.every((key) => key !== "PRIVACY_NOTICE");
  if (!named) return `${words.lead} ${words.changed}.`;
  if (nothingElse) return `${words.lead} ${named}.`;
  return `${words.lead} ${words.changed}, ${words.first} ${named}.`;
}

/**
 * One line of the «Vin!» confirmation's «counted» shape (§827), whose one button is the withdraw link itself: that link's page also shows or hides
 * the person's name, and the answer goes only by the page's own button. Above `T` because both languages' bodies read it.
 */
const RSVP_NAME_COUNTED = {
  ro: "Pe pagina butonului îți arăți sau ascunzi numele la „Cine vine”; răspunsul se șterge doar dacă apeși acolo „Nu mai vin”.",
  en: "On the button's page you can also show or hide your name under “Who's coming”; your answer goes only if you press “I'm not coming any more” there.",
} as const;

/** The two invitations' buttons (§141, §524), which their numbered steps name (§1000): one string each, so a step says the button's own words. */
const INVITATION_BUTTON = {
  ro: { team: "Intră în backoffice", member: "Intră în zona membrilor" },
  en: { team: "Open the backoffice", member: "Open the members' area" },
} as const;

const T = {
  ro: {
    hi: (name: string) => `Salut, ${name},`,
    moreLinks: {
      event: "Pagina evenimentului",
      rules: "Regulamentul evenimentului",
      schedule: "Programul evenimentului",
      manage: "Înscrierile mele",
      events: "Toate evenimentele",
      contact: "Scrie-ne",
      // The club's own pages elsewhere, under the organizers' message (§957): the header's words for them (`Site.followOn`).
      facebook: `${CLUB_NAME} pe Facebook`,
      instagram: `${CLUB_NAME} pe Instagram`,
    },
    verify: {
      // The event in the subject (§536): a parent with two races open sees which one this is.
      subject: (d: TemplateData) => `Confirmă adresa — ${d.eventTitle ?? "eveniment"}`,
      /*
        What to press and what follows, in the first line (§536; the owner, 2026-09-28): confirming the
        address runs the allocator (`allocateOrWaitlist`), which gives a place — then the declaration
        and the QR code (no registration without a declaration, §29) — or the waiting list when the
        event is full by then; the renderer cannot know which, so the line promises the declaration
        only «if there is still a place» and is true of both outcomes (the review of 2026-09-28). Then the
        first message to whoever the form named (§419; GDPR art. 12(1), 14(2)(f), 14(3)(b)): whose
        registration it is, how long the link lasts and that the registration lapses without it,
        where the data came from — a family member registered on this address (§389) reads it
        first, and the privacy notice is the footer's link. The event's facts block (§392) follows.
      */
      body: (d: TemplateData) => [
        "Apasă butonul ca să confirmi adresa. Dacă mai e loc, semnezi apoi declarația și primești codul QR.",
        `Am primit o înscriere la ${d.eventTitle ?? "eveniment"} pe numele ${d.participantName}, trimisă cu această adresă de email.`,
        `Linkul e valabil **${d.confirmationHours ?? hoursPhrase("ro", DEFAULT_DEADLINES.confirmationHours)}**; fără confirmare, înscrierea expiră.`,
        `Datele din înscriere ni le-a trimis cine a completat formularul cu această adresă. Dacă nu ${d.participantName} l-a completat, arată-i acest mesaj: cum folosim datele scrie în nota de confidențialitate, la linkul de la sfârșitul mesajului. Dacă ${d.participantName} nu vrea să participe, nu confirma: înscrierea expiră singură.`,
        "Dacă nu ai solicitat această înscriere, poți ignora acest mesaj.",
      ],
      action: "Confirmă adresa de email",
      // The button under what it does, the data's origin and "ignore it" quieter (§580).
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0], quiet: b.slice(3) }),
    },
    completeDeclaration: {
      subject: (d: TemplateData) =>
        d.confirmLater
          ? `Ești înscris — confirmă participarea până ${d.holdExpiresAtFormatted ?? "termen"}`
          : "Un loc te așteaptă — semnează declarația",
      body: (d: TemplateData) => [
        d.confirmLater
          ? // No "the race is free" (§419): said of any event more than a day away, paid or not a race.
            `Locul tău la ${d.eventTitle ?? "eveniment"} este rezervat. Înscrierea este completă doar după ce **semnezi declarația pe proprie răspundere**. ${d.windowOpen ? "Semnează acum, din linkul de mai jos." : `Poți semna acum, din linkul de mai jos, sau când îți reamintim, ${d.confirmationOpens ? `cu ${d.confirmationOpens} înainte de start` : "înainte de start"}.`}`
          : `Un loc la ${d.eventTitle ?? "eveniment"} este rezervat pentru tine. Înscrierea este completă doar cu **declarația pe proprie răspundere semnată** — citește-o și semneaz-o din linkul de mai jos.`,
        d.releasesAtDeadline && d.releaseDeadlineFormatted
          ? `${d.holdEndsBeforeRelease && d.holdExpiresAtFormatted ? `Dacă se formează lista de așteptare, locul îți este ținut până **${d.holdExpiresAtFormatted}**. ` : ""}Dacă nu semnezi până **${d.releaseDeadlineFormatted}**, locul se eliberează și nu mai este rezervat pentru tine.`
          : `Dacă nu apuci online, semnezi declarația pe hârtie la masa de înscrieri, în ziua cursei, înainte să-ți ridici numărul.${d.holdExpiresAtFormatted ? ` Dacă se formează lista de așteptare, locul îți este ținut până **${d.holdExpiresAtFormatted}**; până atunci semnează.` : ""}`,
      ],
      action: "Semnează declarația",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0] }),
      links: (d: TemplateData) => (d.eventRulesUrl ? [{ label: "Regulamentul evenimentului", url: d.eventRulesUrl }] : []),
    },
    waitlistJoined: {
      subject: "Ești pe lista de așteptare",
      /*
        Full, or the organizers' places (§906): while «Locurile libere le dau doar eu» is in force, or a place nobody
        holds stands beside the line, the event is not full — the person waits for the organizers to give the places,
        so it says that, never «este complet» (`waitlistByHand`, read at render time by the allocator's rule). Full
        with «Nu», «este complet» stays true, but no freed place reaches anybody by itself: the promise is the
        organizers' too, never «Te vom anunța dacă se eliberează un loc.» (`organizersGiveThePlaces`).
      */
      body: (d: TemplateData) => [
        d.waitlistResent
          ? `Îți retrimitem emailul: ești în continuare **pe lista de așteptare** la ${d.eventTitle ?? "eveniment"}. ${organizersGiveThePlaces(d) ? "Locurile le dau organizatorii, pe rând: îți scriem când îți putem da un loc." : "Te vom anunța dacă se eliberează un loc."}`
          : d.waitlistByHand
            ? `La ${d.eventTitle ?? "eveniment"}, locurile le dau organizatorii, pe rând: te-am trecut **pe lista de așteptare** și îți scriem când îți putem da un loc.`
            : `${d.eventTitle ?? "Evenimentul"} este complet momentan, așa că te-am adăugat **pe lista de așteptare**. ${organizersGiveThePlaces(d) ? "Locurile le dau organizatorii, pe rând: îți scriem când îți putem da un loc." : "Te vom anunța dacă se eliberează un loc."}`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    waitlistSpotOffer: {
      subject: "S-a eliberat un loc pentru tine",
      /*
        The message that starts the clock says when it stops (§419; Codul civil art. 1191, 1193;
        terms §2's {{offerHours}}): the moment, in the event's zone, and the length the club set in
        "Termene" (§377). A resend after the offer lapsed names no moment that has passed. After the
        deadline the place passes to the next person by itself only while places go out by themselves
        (§906, `offerPassesOnItsOwn`); otherwise the organizers give it.
      */
      body: (d: TemplateData) => [
        d.holdExpiresAtFormatted
          ? `S-a eliberat un loc la ${d.eventTitle ?? "eveniment"}. Este al tău dacă semnezi declarația pe propria răspundere până **${d.holdExpiresAtFormatted}** (ai la dispoziție **${d.offerHours ?? hoursPhrase("ro", DEFAULT_DEADLINES.offerHours)}**); după acest termen, ${d.offerPassesOnItsOwn === false ? "organizatorii pot da locul altcuiva" : "locul trece la următorul de pe lista de așteptare"}.`
          : `S-a eliberat un loc la ${d.eventTitle ?? "eveniment"}. Ai la dispoziție **${d.offerHours ?? hoursPhrase("ro", DEFAULT_DEADLINES.offerHours)}** de la ofertă să semnezi declarația pe propria răspundere; după aceea, ${d.offerPassesOnItsOwn === false ? "organizatorii pot da locul altcuiva" : "locul trece la următorul de pe lista de așteptare"}.`,
      ],
      action: "Confirmă locul",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0] }),
    },
    // «Vin!» (§811): the one message of an answer typed on a turn-up event's page. Three shapes by `rsvpStage`; the club's own words
    // apply to the first alone (a statement about the answer's state is the platform's, like the address's limit, §389).
    rsvpConfirm: {
      subject: (d: TemplateData) =>
        d.rsvpStage === "counted"
          ? `Ești numărat la ${d.eventTitle ?? "eveniment"}`
          : d.rsvpStage === "withdraw"
            ? `Nu mai vii la ${d.eventTitle ?? "eveniment"}?`
            : `Confirmă că vii la ${d.eventTitle ?? "eveniment"}${d.eventStartsAtFormatted ? ` — ${d.eventStartsAtFormatted}` : ""}`,
      greeting: () => "Salut,",
      facts: (d: TemplateData) => eventFacts(d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) =>
        d.rsvpStage === "counted"
          ? [
              `Ești deja numărat printre cei care vin la ${d.eventTitle ?? "eveniment"}. Dacă nu mai poți veni, apasă butonul de mai jos și răspunsul tău se șterge.`,
              RSVP_NAME_COUNTED.ro,
              "Primești acest mesaj pentru că cineva a scris adresa ta la „Vin și eu!” pe pagina evenimentului.",
            ]
          : d.rsvpStage === "withdraw"
            ? [
                `Ai cerut să nu mai vii la ${d.eventTitle ?? "eveniment"}. Apasă butonul de mai jos și răspunsul tău se șterge.`,
                "Dacă nu ai cerut tu, nu apăsa nimic: răspunsul rămâne cum e.",
              ]
            : [
                `Apasă butonul de mai jos ca să confirmi că vii la ${d.eventTitle ?? "eveniment"}.`,
                `Fără confirmare nu te numărăm: cineva ar fi putut scrie adresa ta din greșeală. Linkurile sunt doar pentru tine și merg o singură dată: „Da, vin” timp de ${RSVP_CONFIRM_HOURS} de ore (cel târziu până la start), „Nu vin” până la start.`,
                "Dacă nu ai scris tu adresa sau nu mai poți veni, apasă „Nu vin” și răspunsul se șterge.",
              ],
      action: (d: TemplateData) => (d.rsvpStage === "counted" || d.rsvpStage === "withdraw" ? "Nu mai vin" : "Da, vin"),
      emphasis: (d: TemplateData, b: readonly string[]): Emphasis =>
        d.rsvpStage === "counted"
          ? { highlight: [b[0]], actionAfter: b[0], quiet: [b[1], b[2]] }
          : d.rsvpStage === "withdraw"
            ? { highlight: [b[0]], actionAfter: b[0], quiet: [b[1]] }
            : { highlight: [b[0]], actionAfter: b[0], quiet: [b[1], b[2]] },
      links: (d: TemplateData) => [...(d.eventUrl ? [{ label: "Pagina evenimentului", url: d.eventUrl }] : [])],
    },
    registrationConfirmed: {
      subject: "Înscrierea este confirmată",
      facts: (d: TemplateData) => eventFacts(d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        `Înscrierea ta la ${d.eventTitle ?? "eveniment"} este confirmată. Te așteptăm!`,
        ...(d.bibNumber ? [confirmedNumberLine("ro", d.bibNumber)] : []),
        // The code beside the number (§580): the two facts the desk asks for, on one band.
        ...(d.checkinCode ? [confirmedCodeLine("ro", d.checkinCode)] : []),
        ...(d.eventChecklist ? [`Ce să aduci: ${d.eventChecklist}`] : []),
        "Mai jos: înscrierea ta, „Nu mai pot ajunge” și pagina evenimentului.",
      ],
      emphasis: (d: TemplateData, b: readonly string[]): Emphasis => ({
        highlight: [...(d.bibNumber ? [confirmedNumberLine("ro", d.bibNumber)] : []), ...(d.checkinCode ? [confirmedCodeLine("ro", d.checkinCode)] : [])],
        quiet: [b[b.length - 1]],
      }),
      action: "Vezi înscrierea",
      image: (d: TemplateData) => qrImage("ro", d),
      // «Nu mai pot ajunge» is the button under the action now (§558), no longer a line of this list.
      links: (d: TemplateData) => [
        // The list switch, worded by the row (§143): the answer given on the form, reversible here.
        ...(d.listConsentUrl
          ? [{ label: d.listed === false ? "Vreau să apar pe lista de participanți & rezultate" : "Nu vreau să apar pe lista de participanți & rezultate", url: d.listConsentUrl }]
          : []),
        ...(d.eventUrl ? [{ label: "Pagina evenimentului", url: d.eventUrl }] : []),
        ...(d.eventScheduleUrl ? [{ label: "Programul evenimentului", url: d.eventScheduleUrl }] : []),
        ...(d.eventRulesUrl ? [{ label: "Regulamentul evenimentului", url: d.eventRulesUrl }] : []),
        // One line for the links (§332), never the links themselves: they live on the page.
        ...(d.eventLinksUrl ? [{ label: "Linkuri și fișiere: pe pagina evenimentului", url: d.eventLinksUrl }] : []),
        ...(d.declarationPdfUrl ? [{ label: "Declarația pe care ai semnat-o (PDF)", url: d.declarationPdfUrl }] : []),
      ],
    },
    eventReminder: {
      subject: "Ne vedem în curând — detaliile pentru ziua cursei",
      facts: (d: TemplateData) => eventFacts(d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        // "Se apropie", never a number of days: a runner confirmed late gets this a day after confirming, nearer the start (§126, §357).
        `${d.eventTitle ?? "Evenimentul"} se apropie. Iată ce ai nevoie.`,
        // The programme is the facts block's own row now (§392), under the QR.
        ...(d.bibNumber ? [`Numărul tău de concurs: **${d.bibNumber}**.`] : []),
        ...(d.eventChecklist ? [`Ce să aduci: ${d.eventChecklist}`] : []),
        ...(d.checkinCode
          ? [`La masă arată codul QR de mai jos sau spune codul **${d.checkinCode}**.`]
          : []),
        /*
          «Nu poți veni? Anulează înscrierea cu linkul de mai jos» is gone (§558): the button says it, with
          its own sentence under it, and a reminder sent after the start or for an event cancelled
          meanwhile carries no button — a body line would point at a link that is not there.
        */
      ],
      // No action of its own (§558): «Nu mai pot ajunge» is the reminder's one button, its cancel.
      image: (d: TemplateData) => qrImage("ro", d),
      // The start and the place on the band, under the greeting (§580): what a runner opens it for.
      emphasis: (d: TemplateData): Emphasis => ({ highlightLine: eventFacts(d, NO_FACT_LINKS)?.line }),
      links: (d: TemplateData) => [
        ...(d.eventUrl ? [{ label: "Pagina evenimentului", url: d.eventUrl }] : []),
        ...(d.eventScheduleUrl ? [{ label: "Programul evenimentului", url: d.eventScheduleUrl }] : []),
        ...(d.eventRulesUrl ? [{ label: "Regulamentul evenimentului", url: d.eventRulesUrl }] : []),
        ...(d.eventLinksUrl ? [{ label: "Linkuri și fișiere: pe pagina evenimentului", url: d.eventLinksUrl }] : []),
      ],
    },
    eventThanks: {
      subject: "Mulțumim că ai alergat cu noi",
      body: (d: TemplateData) => [
        `Mulțumim că ai fost la ${d.eventTitle ?? "eveniment"}. Ne-a bucurat să te vedem la start.`,
        ...(d.thanksUrl ? ["Rezultatele și pozele sunt la linkul de mai jos."] : []),
        // «Spune-ne cum a fost» (§676): the button when there are no results, the link under them otherwise.
        ...(d.feedbackUrl ? [d.thanksUrl ? "Ne spui cum a fost? E anonim și durează un minut: „Spune-ne cum a fost”, mai jos." : "Ne spui cum a fost? E anonim și durează un minut."] : []),
        "Ne vedem la următoarea alergare.",
      ],
      action: (d: TemplateData) => (d.thanksUrl || !d.feedbackUrl ? "Rezultate și poze" : "Spune-ne cum a fost"),
      links: (d: TemplateData) =>
        !d.feedbackUrl
          ? []
          : d.thanksUrl
            ? [{ label: "Spune-ne cum a fost", url: d.feedbackUrl }]
            : d.feedbackButtonOtherLanguage
              ? [{ label: "Spune-ne cum a fost, în română", url: d.feedbackUrl }]
              : [],
      emphasis: (d: TemplateData, b: readonly string[]): Emphasis => (d.thanksUrl || d.feedbackUrl ? { highlight: [b[1]], actionAfter: b[1] } : { highlight: [b[0]] }),
    },
    declarationSigned: {
      subject: "Declarația ta semnată",
      body: (d: TemplateData) => [
        `Atașată găsești declarația pe proprie răspundere pe care ai semnat-o pentru ${d.eventTitle ?? "eveniment"}${d.signedAtFormatted ? `, ${d.signedAtFormatted}` : ""}. **Păstreaz-o: este copia ta.**`,
        "Kitul de participare se ridică **personal, pe baza actului de identitate** scris în declarație.",
        "Dacă nu vezi atașamentul, același document este la linkul de mai jos.",
      ],
      action: "Gestionează înscrierea",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], quiet: [b[2]] }),
      links: (d: TemplateData) => (d.declarationPdfUrl ? [{ label: "Declarația semnată (PDF)", url: d.declarationPdfUrl }] : []),
    },
    bibAssigned: {
      subject: (d: TemplateData) => `Numărul tău de concurs: ${d.bibNumber ?? "—"}`,
      facts: (d: TemplateData) => eventFacts(d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        `Ți-am dat numărul **${d.bibNumber ?? "—"}** la ${d.eventTitle ?? "eveniment"}. Îl ridici la masă în ziua cursei${d.checkinCode ? `, cu codul QR de mai jos sau spunând codul **${d.checkinCode}**` : ""}.`,
        "Dacă ai primit deja un alt număr prin email, acesta îl înlocuiește.",
      ],
      action: "Vezi înscrierea",
      image: (d: TemplateData) => qrImage("ro", d),
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
      links: (d: TemplateData) => [...(d.eventUrl ? [{ label: "Pagina evenimentului", url: d.eventUrl }] : [])],
    },
    declarationArchive: {
      // Searchable in the mailbox by who and for what: the subject carries both.
      subject: (d: TemplateData) => `Declarație semnată: ${d.participantName || "participant"} — ${d.eventTitle ?? "eveniment"}`,
      greeting: () => "Salut,",
      body: (d: TemplateData) => [
        `Atașată este declarația pe proprie răspundere semnată de ${d.participantName || "participant"} pentru ${d.eventTitle ?? "eveniment"}${d.signedAtFormatted ? `, ${d.signedAtFormatted}` : ""}.`,
        /*
          The PDF attached masks the identity document (§320); the sentence says how, how long the copy
          is kept — nothing sweeps a mailbox, so the email is where the reader learns when to delete
          it — and where the whole one is, until when (§419). Every period from `RETENTION`, never a literal.
        */
        `Copia pentru arhiva clubului, cu seria și numărul actului de identitate mascate (rămân cel mult primele două și ultimele două caractere). Păstreaz-o în căsuța clubului ${archivePeriod("ro")} de la eveniment, ca în nota de confidențialitate, apoi șterge-o de aici; documentul întreg este în PDF-ul cu toate declarațiile de pe pagina evenimentului din backoffice, până la ${identityDays("ro")} după eveniment.`,
      ],
    },
    groupRunDeclarationSigned: {
      // The signer's copy of a group run's optional self-declaration (§393): the PDF attached, no token.
      // A series' names the series (§523): «seria Tura de marți», valid for every run of it.
      subject: (d: TemplateData) =>
        `Declarația ta pe propria răspundere — ${d.groupRunSeries ? `seria ${d.eventTitle ?? "alergării de grup"}` : (d.eventTitle ?? "alergarea de grup")}`,
      body: (d: TemplateData) => [
        d.groupRunSeries
          ? `Atașată găsești declarația pe propria răspundere pe care ai semnat-o pentru seria de alergări de grup ${d.eventTitle ?? ""}${d.seriesRhythm ? ` (${d.seriesRhythm})` : ""}${d.signedAtFormatted ? `, ${d.signedAtFormatted}` : ""}. **Păstreaz-o: este copia ta.**`
          : `Atașată găsești declarația pe propria răspundere pe care ai semnat-o pentru ${d.eventTitle ?? "alergarea de grup"}${d.signedAtFormatted ? `, ${d.signedAtFormatted}` : ""}. **Păstreaz-o: este copia ta.**`,
        // One declaration for every run of the series (§523): a returning runner signs it once.
        d.groupRunSeries
          ? `Semnarea a fost opțională și **nu te înscrie nicăieri: la alergare vii ca de obicei**. Declarația este valabilă pentru toate alergările seriei, așa că nu o mai semnezi la următoarele; dacă organizatorul aprobă o versiune nouă a textului, pagina alergării ți-o cere din nou. Clubul o păstrează cât timp este necesară pentru alergările la care se aplică; dacă ceri retragerea ei, nu o mai folosește, iar o copie o păstrează cel mult termenul de prescripție, apoi o șterge.`
          : `Semnarea a fost opțională și **nu te înscrie nicăieri: la alergare vii ca de obicei**. Clubul o păstrează cât timp este necesară pentru alergările la care se aplică; dacă ceri retragerea ei, nu o mai folosește, iar o copie o păstrează cel mult termenul de prescripție, apoi o șterge.`,
      ],
      // The signer's own link (§523): the run's page says there that they have signed.
      action: "Vezi pe pagina alergării",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    groupRunDeclarationArchive: {
      // The club's archive copy (§393, §99): searchable by who and for what; the document masked (§320).
      subject: (d: TemplateData) =>
        `Declarație semnată (alergare de grup): ${d.participantName || "alergător"}${d.groupRunMinorName ? ` (pentru minorul ${d.groupRunMinorName})` : ""} — ${d.groupRunSeries ? `seria ${d.eventTitle ?? ""}` : (d.eventTitle ?? "eveniment")}`,
      greeting: () => "Salut,",
      body: (d: TemplateData) => [
        d.groupRunSeries
          ? `Atașată este declarația pe propria răspundere semnată de ${d.participantName || "un alergător"} pentru seria de alergări de grup ${d.eventTitle ?? ""}${d.seriesRhythm ? ` (${d.seriesRhythm})` : ""}${d.signedAtFormatted ? `, ${d.signedAtFormatted}` : ""}. Este valabilă pentru toate alergările seriei.`
          : `Atașată este declarația pe propria răspundere semnată de ${d.participantName || "un alergător"} pentru alergarea de grup ${d.eventTitle ?? ""}${d.signedAtFormatted ? `, ${d.signedAtFormatted}` : ""}.`,
        /*
          The legitimate-interest choice of the notice, and the right to object (§419) — kept while the
          declaration is active and, after the runner asks for its withdrawal, at most the three-year
          limitation period (§534, the counsel's second pass, replacing §523's "three years from the
          signing", untrue of a declaration still active). Counted from the withdrawal: any claim
          arises at a run it covered, all of which came before.
        */
        `Copia pentru arhiva clubului. Păstreaz-o în căsuța clubului cât timp declarația este activă, ca în nota de confidențialitate. Declarația întreagă este în backoffice, pe pagina evenimentului, la „Declarații semnate (alergare de grup)”, cât timp declarația este activă; când alergătorul cere retragerea ei, o ștergi de acolo, cu motivul, iar copia de aici o mai păstrezi cel mult ${archivePeriod("ro")} de la retragere (termenul general de prescripție), apoi o ștergi, cu copiile ei; dacă alergătorul se opune și nu avem un motiv legitim mai puternic, șterge-o mai devreme.`,
      ],
    },
    clubConfirmationNotice: {
      // Searchable in the club's mailbox by who and for what, like the archive copy above.
      subject: (d: TemplateData) => `Înscriere confirmată: ${d.participantName || "participant"} — ${d.eventTitle ?? "eveniment"}`,
      greeting: () => "Salut,",
      body: (d: TemplateData) => [
        `${d.participantName || "Un participant"} și-a confirmat înscrierea la ${d.eventTitle ?? "eveniment"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted}` : ""}.${d.bibNumber ? ` Numărul de concurs: ${d.bibNumber}.` : ""}`,
        "Mesaj pentru club: lista completă, filtrele și exportul sunt în backoffice, la Înscrieri. Participantul a primit confirmarea lui separat.",
      ],
    },
    staffInvitation: {
      subject: `Ești în echipa ${CLUB_NAME}`,
      body: (d: TemplateData) => [
        `${d.inviterName || "Un coleg"} te-a adăugat în echipa care administrează site-ul ${CLUB_NAME}, ca ${d.staffRole ?? "membru al echipei"}.`,
        // The steps, numbered, by whose the account is (§1000): Zitadel's email first, or the account the person makes.
        ...signInStepsWords("ro", d, INVITATION_BUTTON.ro.team, true),
        // What the club keeps about its own team (§323), said to the person it is kept about.
        "Pentru cont folosim Zitadel, cu numele și adresa ta; ce faci în backoffice rămâne în jurnalul clubului, cu numele tău, cel mult trei ani. Detalii în nota de confidențialitate.",
      ],
      action: INVITATION_BUTTON.ro.team,
      links: (d: TemplateData) => (d.privacyUrl ? [{ label: "Nota de confidențialitate", url: d.privacyUrl }] : []),
    },
    // A club member added on Echipa (§524): the members' zone, never the backoffice.
    memberInvitation: {
      subject: `Ai cont de membru ${CLUB_NAME}`,
      body: (d: TemplateData) => [
        `${d.inviterName || "Un coleg"} ți-a făcut cont de membru ${CLUB_NAME}: cu el intri în zona membrilor de pe site, unde clubul pune ce e doar pentru membri.`,
        // The same steps as the team's (§1000), to the members' zone.
        ...signInStepsWords("ro", d, INVITATION_BUTTON.ro.member, false),
        d.signInSteps === "code"
          ? "Pentru cont folosim Microsoft Entra, cu adresa ta. Detalii în nota de confidențialitate."
          : "Pentru cont folosim Zitadel, cu numele și adresa ta. Detalii în nota de confidențialitate.",
      ],
      action: INVITATION_BUTTON.ro.member,
      links: (d: TemplateData) => (d.privacyUrl ? [{ label: "Nota de confidențialitate", url: d.privacyUrl }] : []),
    },
    // The answer to «Vreau să fiu membru» (§1165): approved, or declined — plainly, with somebody to write to.
    membershipApproved: {
      subject: `Ești membru ${CLUB_NAME}`,
      body: () => [
        `Clubul ți-a aprobat cererea: de acum ai cont de membru ${CLUB_NAME}.`,
        "Intri în zona membrilor la fel ca atunci când ai trimis cererea, cu aceeași adresă de email.",
      ],
      action: INVITATION_BUTTON.ro.member,
      links: (d: TemplateData) => (d.privacyUrl ? [{ label: "Nota de confidențialitate", url: d.privacyUrl }] : []),
    },
    membershipDeclined: {
      subject: `Cererea ta de membru ${CLUB_NAME}`,
      body: () => [
        `Clubul nu ți-a aprobat cererea de membru ${CLUB_NAME}. Am șters-o de pe site.`,
        "Dacă vrei să afli de ce sau crezi că e o greșeală, scrie-ne. La alergările deschise tuturor te așteptăm oricând.",
      ],
      action: "Scrie-ne",
      links: (d: TemplateData) => (d.privacyUrl ? [{ label: "Nota de confidențialitate", url: d.privacyUrl }] : []),
    },
    // A personal invitation to an event (§647): the place kept until the deadline, one link to the form.
    eventInvitation: {
      subject: (d: TemplateData) =>
        d.invitationForAnother ? `Un loc pentru încă o persoană la ${d.eventTitle ?? "eveniment"}` : `Invitație la ${d.eventTitle ?? "eveniment"}`,
      // A place for one more person on the address (§925): no name to greet, and its own words.
      greeting: (d: TemplateData) => (d.invitationForAnother ? "Salut," : `Salut, ${d.participantName},`),
      body: (d: TemplateData) => (d.invitationForAnother ? invitationForAnotherBody("ro", d) : [
        `${CLUB_NAME} te invită la ${d.eventTitle ?? "eveniment"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted}` : ""}: **ți-am păstrat un loc**.`,
        // Its own paragraph, so a club text that names the deadline leaves it out with the deadline (§359).
        ...(d.holdExpiresAtFormatted ? [`Locul e al tău dacă accepți invitația până **${d.holdExpiresAtFormatted}**; după termen se eliberează.`] : []),
        "Apasă butonul de mai jos: se deschide formularul de înscriere cu numele și adresa ta. Completezi restul și accepți termenii; apoi primești emailul cu declarația, pe care o semnezi tu.",
        "Dacă nu te așteptai la acest email, ignoră-l: nu se întâmplă nimic.",
      ]),
      action: "Acceptă invitația",
      emphasis: invitationEmphasis,
    },
    // To an Administrator or a Superadministrator (§639): a release moved a legal template. The texts are
    // named on the bold line, the platform's (a club text for this message keeps them); the words ask a
    // person to regenerate and approve — the platform approves nothing (§29, AGENTS.md §10.8).
    legalTemplatesChanged: {
      subject: "Șabloanele textelor legale s-au schimbat: regenerează și aprobă",
      facts: (d: TemplateData) => legalTemplatesFacts("ro", d),
      body: (d: TemplateData) => {
        const w = legalTemplatesWords("ro");
        return [
          `Șabloanele textelor de mai sus nu mai spun ce spun textele în vigoare: pe «${w.documents}» au «${w.templateNew}». Textele în vigoare rămân cum sunt, cu cuvintele lor, până când clubul aprobă versiuni noi: platforma nu aprobă nimic în locul clubului.`,
          `Ce ai de făcut: «${w.documents}» → «${w.newVersion}» → «${w.regenerateAll}» (butonul de mai jos te duce acolo). Se face câte o ciornă pentru fiecare text; deschide-le pe rând, citește-le și completează ce a rămas de forma <…>, în română și în engleză, apoi apasă «${w.approveDrafts}» pe «${w.documents}».`,
          `Un text care are deja o ciornă în așteptare arată «${w.draftExists}»: aprob-o sau șterge-o mai întâi, apoi regenerează-l.`,
          // A digest (§775): one email a day for everything that moved, so one sitting approves it all.
          "Aprobă-le pe toate într-o singură ședință, nu pe rând, în zile diferite.",
          lawyerReads("ro", d.legalTemplateKeys ?? []),
          `«${w.tasks}» arată aceleași rânduri până când textele sunt aprobate. Mesajul acesta vine cel mult o dată pe zi, după ora ${LEGAL_TEMPLATES_DIGEST_CLOCK} (${ZONE_WORDS.ro}), cu tot ce așteaptă încă aprobarea, fiecărui Administrator și Superadministrator.`,
        ];
      },
      // The screen the button opens and what is done there (§654): «Versiune nouă» regenerates; approving is on «Documente legale».
      action: `${legalTemplatesWords("ro").newVersion}: regenerează textele`,
    },
    // To the Administrators (§657): the site's name does not resolve, and nothing lapses until it does.
    // No button: the address it would open is the one that is gone.
    unreachableWindowOpened: {
      subject: "Site-ul nu se găsește după nume: termenele stau pe loc",
      facts: (d: TemplateData) => (d.unreachableWindow ? { line: windowOpenedFactsLine("ro", d.unreachableWindow), links: [] } : undefined),
      body: (d: TemplateData) => windowOpenedBody("ro", d.unreachableWindow),
    },
    // To the Administrators (§657): the window is over, what moved, and what to check.
    unreachableWindowClosed: {
      subject: "Site-ul nu a răspuns o vreme: termenele au fost prelungite",
      facts: (d: TemplateData) => (d.unreachableWindow ? { line: windowClosedFactsLine("ro", d.unreachableWindow), links: notRevivedLinks("ro", d.unreachableWindow) } : undefined),
      body: (d: TemplateData) => windowClosedBody("ro", d.unreachableWindow),
      action: "Deschide «Sarcini»",
    },
    // The members' shop (§683): to the member, the order received — and how to pay, outside the site.
    shopOrderPlaced: {
      subject: (d: TemplateData) => `Comanda ta a fost primită: ${shopOrderTitle("ro", d.shopOrder)}`,
      facts: (d: TemplateData) => (d.shopOrder ? { line: shopOrderLine("ro", d.shopOrder), links: [] } : undefined),
      body: () => [
        "Am primit comanda ta din magazinul clubului. Plata nu se face pe site: plătești prin transfer sau în numerar, cum scrie mai jos, iar clubul marchează comanda plătită când primește banii.",
        "Comanda o vezi în zona membrilor, la „Comenzile mele”; cât timp nu e plătită, o poți anula de acolo.",
      ],
      action: "Deschide zona membrilor",
    },
    // …and the payment received, marked by an Administrator.
    shopOrderPaid: {
      subject: (d: TemplateData) => `Comanda ta e plătită: ${shopOrderTitle("ro", d.shopOrder)}`,
      facts: (d: TemplateData) => (d.shopOrder ? { line: shopOrderLine("ro", d.shopOrder), links: [] } : undefined),
      body: () => ["Clubul a primit plata pentru comanda ta. Produsul ți-l predă un organizator, la o alergare sau unde vă înțelegeți."],
      action: "Deschide zona membrilor",
    },
    // To «Cine primește comenzile» (§683): who ordered what; the list, behind the sign-in, has the rest.
    shopOrderClubNotice: {
      subject: (d: TemplateData) => `Comandă nouă în magazin: ${shopOrderTitle("ro", d.shopOrder)} — ${d.shopOrder?.memberName ?? "un membru"}`,
      greeting: () => "Salut,",
      facts: (d: TemplateData) => (d.shopOrder ? { line: shopOrderLine("ro", d.shopOrder), links: [] } : undefined),
      body: (d: TemplateData) => [
        `${d.shopOrder?.memberName || "Un membru"} a comandat din magazinul membrilor.`,
        "Comenzile, cu „Marchează plătită” și „Marchează predată”, sunt în backoffice, la „Magazin”, în bara de sus. Plata nu trece prin site.",
      ],
      action: "Deschide comenzile",
    },
    // A volunteer's sign-up (§754): to the person, «am primit» — nothing to press, nothing to confirm; an organizer answers.
    volunteerReceived: {
      subject: (d: TemplateData) => `Ți-am primit oferta de voluntar pentru ${d.eventTitle ?? "eveniment"}`,
      facts: (d: TemplateData) => volunteerFacts("ro", d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        `Mulțumim! Am primit oferta ta de a ajuta ca voluntar la ${d.eventTitle ?? "eveniment"}; ce ești dispus(ă) să faci e scris mai sus, lângă data și locul.`,
        // The agreement accepted with the offer (§758): the person's copy, attached — said only when it is.
        ...(d.volunteer?.agreementAttached ? ["Contractul de voluntariat pe care l-ai acceptat e atașat, ca PDF. Păstrează-l: e copia ta."] : []),
        // Under eighteen (§768): the parent or guardian was emailed their own link; until they accept, the organizers cannot confirm. Said before «Ce urmează», so a minor reads the parent's condition before «te confirmă».
        ...(d.volunteer?.guardianPending
          ? ["Fiind sub 18 ani, ai nevoie și de acordul unui părinte sau tutore. Părintelui sau tutorelui pe care l-ai trecut i-am trimis un email cu un link; până își dă acordul, organizatorii nu te pot confirma."]
          : []),
        // «Ce urmează» (§800), the facts the volunteers' page and its thank-you give as steps: the organizers choose the role and confirm, the role comes by email, nothing is owed until then, and the day.
        "Ce urmează: organizatorii îți aleg rolul și te confirmă. Îți scriem pe email rolul tău, cu data și locul, și te căutăm pe email sau la telefon dacă mai trebuie ceva. Ora de întâlnire și ce mai e de știut le afli de la organizatori, înainte de eveniment. Până atunci nu ai nimic de făcut: oferta nu e o înscriere la cursă și nu ține loc.",
        "În ziua evenimentului vii la ora și la locul pe care ți le spun organizatorii.",
        `Dacă nu tu ai trimis oferta, scrie-ne din pagina de contact și o ștergem; altfel rămâne la organizatori cel mult ${volunteerDays("ro")} de la începutul evenimentului sau de la trimiterea ofertei, dacă e mai târziu.`,
      ],
    },
    // The volunteer agreement (§758): to a volunteer who has not accepted it — entered by hand, or an offer made on the
    // page before the agreement existed — the link to read and accept it. Its words are true for both.
    volunteerAgreementRequest: {
      subject: (d: TemplateData) => `Contractul de voluntariat pentru ${d.eventTitle ?? "eveniment"}`,
      facts: (d: TemplateData) => volunteerFacts("ro", d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        `Mulțumim că ne ajuți ca voluntar la ${d.eventTitle ?? "eveniment"}! Ești pe lista voluntarilor; rolul tău, sau rolurile pentru care te-ai oferit, sunt scrise mai sus.`,
        "Înainte de eveniment, te rugăm să citești și să accepți contractul de voluntariat: spune că ajutorul e neplătit, ce face voluntarul și ce face clubul. Îl deschizi cu butonul de mai jos.",
        `Linkul este valabil **${d.linkLifetime ?? defaultLinkLifetime("ro")}** și doar pentru tine. Dacă preferi hârtia, îl poți semna și la organizatori.`,
      ],
      action: "Citește și acceptă contractul",
    },
    // …and the person's copy, after the link or after «Semnat pe hârtie» at the desk: the accepted agreement as a PDF.
    volunteerAgreementAccepted: {
      subject: (d: TemplateData) => `Ai acceptat contractul de voluntariat pentru ${d.eventTitle ?? "eveniment"}`,
      facts: (d: TemplateData) => volunteerFacts("ro", d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        `Mulțumim! Ai acceptat contractul de voluntariat pentru ${d.eventTitle ?? "eveniment"}.`,
        ...(d.volunteer?.agreementAttached ? ["Contractul e atașat, ca PDF. Păstrează-l: e copia ta."] : []),
        "Dacă nu tu ai acceptat contractul, scrie-ne din pagina de contact.",
      ],
    },
    // The parent or guardian of a volunteer under eighteen (§768): the link to read the agreement and accept it in their own name.
    volunteerGuardianRequest: {
      subject: (d: TemplateData) => `Acordul tău pentru un voluntar minor la ${d.eventTitle ?? "eveniment"}`,
      greeting: () => "Bună ziua,",
      facts: (d: TemplateData) => volunteerFacts("ro", d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        `${d.volunteer?.name ?? "O persoană"} s-a oferit voluntar la ${d.eventTitle ?? "eveniment"} și, fiind sub 18 ani, are nevoie de acordul unui părinte sau tutore. Te-a trecut pe tine.`,
        "Dacă ești părintele sau tutorele lui și ești de acord, citește contractul de voluntariat și acceptă-l în numele tău, cu butonul de mai jos. Contractul spune că ajutorul e neplătit, ce face voluntarul și ce face clubul.",
        `Linkul este valabil **${d.linkLifetime ?? defaultLinkLifetime("ro")}** și doar pentru tine. Dacă preferi hârtia, poți semna contractul și la organizatori.`,
        "Dacă nu te așteptai la acest mesaj, ignoră-l: fără acordul tău, voluntarul nu e confirmat.",
      ],
      action: "Citește contractul și dă-ți acordul",
    },
    // The club's invitation to volunteer (§820): to an address the club typed; the button is the volunteers' page with the invitation's link.
    volunteerInvitation: {
      subject: (d: TemplateData) => `Te invităm să fii voluntar la ${d.eventTitle ?? "eveniment"}`,
      greeting: () => "Bună ziua,",
      body: (d: TemplateData) => {
        const roles = d.volunteerInvitation?.rolesRo ?? [];
        return [
          `${CLUB_NAME} te invită să fii voluntar la ${d.eventTitle ?? "eveniment"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted}` : ""}.`,
          ...(roles.length > 0 ? [`Căutăm oameni pentru: **${roles.join(", ")}**.`] : []),
          "Apasă butonul de mai jos: se deschide pagina voluntarilor, cu adresa ta deja scrisă. Alegi ce ai vrea să faci și completezi restul; apoi organizatorii îți dau un rol și te confirmă.",
          "Invitația e doar a ta, iar linkul se folosește o singură dată. Dacă nu te așteptai la acest email, ignoră-l: nu se întâmplă nimic.",
        ];
      },
      action: "Mă ofer voluntar",
    },
    // To each Organizer and Administrator (§754): who offered for which role; the card «Voluntari» has the rest.
    volunteerClubNotice: {
      subject: (d: TemplateData) => `Voluntar nou la ${d.eventTitle ?? "eveniment"}`,
      greeting: () => "Salut,",
      facts: (d: TemplateData) => {
        const line = volunteerClubLine(d, "ro");
        return line ? { line, links: [] } : undefined;
      },
      body: (d: TemplateData) => [
        `O persoană s-a oferit voluntar la ${d.eventTitle ?? "eveniment"}; numele ei, rolurile pentru care s-a oferit și ce a bifat sunt scrise mai sus.`,
        "Oferta are starea «Înscris» și încă niciun rol: îi dai unul, o confirmi sau o anulezi din cardul «Voluntari» al evenimentului (butonul de mai jos). Adresa și telefonul sunt acolo, nu aici.",
      ],
      action: "Deschide «Voluntari»",
    },
    // «Anunță-mă când rămân N locuri» (§906): to the Administrators, once per crossing — the free places and what to do.
    placesAlert: {
      subject: (d: TemplateData) =>
        d.placesAlert?.stage === "FULL"
          ? `Toate locurile s-au ocupat la ${d.eventTitle ?? "eveniment"}`
          : `Locurile se împuținează la ${d.eventTitle ?? "eveniment"}`,
      facts: (d: TemplateData) => placesAlertFacts("ro", d),
      body: (d: TemplateData) => placesAlertBody("ro", d),
      action: "Deschide înscrierile",
    },
    // «Eliberează singur locurile nesemnate la termen» (§914): to the Administrators, once per deadline — what was released and what now.
    unsignedReleased: {
      subject: (d: TemplateData) =>
        (d.unsignedReleased?.released ?? 0) > 0
          ? `Locurile nesemnate s-au eliberat la ${d.eventTitle ?? "eveniment"}`
          : `A trecut termenul declarației la ${d.eventTitle ?? "eveniment"}`,
      facts: (d: TemplateData) => unsignedReleasedFacts("ro", d),
      body: (d: TemplateData) => unsignedReleasedBody("ro", d),
      action: "Deschide înscrierile",
    },
    // The role the organizers gave a volunteer (§761): one short message naming it — nothing to press.
    volunteerRoleAssigned: {
      subject: (d: TemplateData) => `Rolul tău de voluntar la ${d.eventTitle ?? "eveniment"}`,
      facts: (d: TemplateData) => volunteerFacts("ro", d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        (d.volunteer?.roleCount ?? 1) > 1
          ? `Mulțumim că ne ajuți! Organizatorii ți-au dat mai multe roluri la ${d.eventTitle ?? "eveniment"}: ${d.volunteer?.roleRo ?? "cele scrise mai sus"}. Data și locul sunt scrise mai sus.`
          : `Mulțumim că ne ajuți! Organizatorii ți-au dat un rol la ${d.eventTitle ?? "eveniment"}: ${d.volunteer?.roleRo ?? "cel scris mai sus"}. Data și locul sunt scrise mai sus.`,
        ...roleTasksLines("ro", d.volunteer),
        "Ora de întâlnire și ce mai e de știut le afli de la organizatori, înainte de eveniment. Dacă nu mai poți veni, scrie-ne din pagina de contact.",
      ],
    },
    /*
      «Punctul tău de voluntar la …» (§956): an organizer pressed «Trimite fiecăruia punctul lui» on «Planul voluntarilor».
      Nothing to press. The point is the band's line and the event's start and place the bold one under it; the point's
      note and the roles given with what they ask stand before these words, the plan's pictures and links after them
      (`volunteerPointLines`, `volunteerPointMaps`, §978) — facts of this send, whoever wrote the words.
      A person at the start–finish (§961) is not «at a point of the route»: the first sentence says the start–finish for
      them, and for a point of the route not a word of it changed.
    */
    volunteerPoint: {
      subject: (d: TemplateData) => `Punctul tău de voluntar la ${d.eventTitle ?? "eveniment"}`,
      facts: (d: TemplateData) => eventFacts(d, { map: "Locul de întâlnire al evenimentului, pe hartă", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        d.volunteerPoint && volunteerPointAtStartFinish(d.volunteerPoint)
          ? `Mulțumim că ne ajuți la ${d.eventTitle ?? "eveniment"}! Organizatorii te-au pus la start–finish: locul tău e cel scris mai sus.`
          : `Mulțumim că ne ajuți la ${d.eventTitle ?? "eveniment"}! Organizatorii te-au pus la un punct de pe traseu: e cel scris mai sus.`,
        "Ora de întâlnire și ce mai e de știut le afli de la organizatori, înainte de eveniment. Dacă nu mai poți veni sau nu găsești punctul, scrie-ne din pagina de contact.",
      ],
      emphasis: (d: TemplateData): Emphasis => {
        const line = volunteerPointLine("ro", d);
        return line ? { highlightLine: line } : {};
      },
    },
    registrationOpened: {
      // To an address, not a participant (§146): the greeting names nobody.
      subject: (d: TemplateData) => `Înscrierile la ${d.eventTitle ?? "eveniment"} s-au deschis`,
      greeting: () => "Salut,",
      facts: (d: TemplateData) => eventFacts(d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        `Înscrierile la ${d.eventTitle ?? "eveniment"} s-au deschis. Te poți înscrie cu butonul de mai jos.`,
        "Primești acest mesaj pentru că ai cerut, pe pagina evenimentului, să fii anunțat când se deschid înscrierile. E singurul: adresa ta a fost ștearsă din lista de anunțare odată cu trimiterea lui.",
      ],
      action: "Înscrie-te",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0], quiet: [b[1]] }),
      links: (d: TemplateData) => [
        ...(d.eventUrl ? [{ label: "Pagina evenimentului", url: d.eventUrl }] : []),
        ...(d.eventRulesUrl ? [{ label: "Regulamentul evenimentului", url: d.eventRulesUrl }] : []),
      ],
    },
    /*
      One message per cancelled person (§547; the owner, 2026-09-28: «vreau mail de confirmare că
      participarea a fost anulată pentru persoana X»): the person, the event and its date. What the
      person held and who else the address still holds are the platform's lines after the body
      (`cancelledReleased`, `cancelledOthers`), facts of this send whoever wrote the words.
    */
    registrationCancelled: {
      subject: (d: TemplateData) => `Înscrierea${d.participantName ? ` pentru ${d.participantName}` : ""} la ${d.eventTitle ?? "eveniment"} a fost anulată`,
      body: (d: TemplateData) => [
        `Înscrierea${d.participantName ? ` pentru ${d.participantName}` : ""} la ${d.eventTitle ?? "eveniment"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted},` : ""} **a fost anulată**.`,
      ],
      // The fact first, and what it released under it on the same band (`cancelledReleased`, §580).
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    /*
      A declaration hold released to somebody who wanted the place (§638; the owner, 2026-10-02: «Da, fă
      emailul pentru cel care pierde locul»): the fact, in the second person. When it lapsed and where the
      place went, and what the person can do now, are the platform's lines after the body
      (`holdLapsed`, `holdLapsedNext`), facts of this send whoever wrote the words.
    */
    declarationHoldExpired: {
      // The person named when known (§654): on an address that registers a family, the subject says whose place it was.
      subject: (d: TemplateData) => `${d.participantName ? `Locul pentru ${d.participantName}` : "Locul tău"} la ${d.eventTitle ?? "eveniment"} a expirat`,
      body: (d: TemplateData) => [
        `Locul tău la ${d.eventTitle ?? "eveniment"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted},` : ""} **a expirat**: declarația nu a fost semnată la timp.`,
      ],
      // The button exists only when the form would take the person (`render.ts`): never on «desk», nor while the organizers keep the site shut (§906).
      action: (d: TemplateData) => (d.holdLapsedNext === "register" ? "Înscrie-te din nou" : "Intră pe lista de așteptare"),
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    /*
      Never queued (§331, `domain/never-queued.ts`): an offer's lapse is silent, and the row goes to EXPIRED, not back to
      the line (AGENTS.md §10.5). So its words are left as they were, not made to follow «Nu» or «Locurile libere le dau
      doar eu» as every other waiting-list sentence is (§908): «Rămâi pe lista de așteptare» is already untrue of what the
      allocator does, whatever the settings, and sending it again would be a decision about a lapsed offer, not a wording.
    */
    waitlistOfferExpired: {
      subject: "Timpul pentru confirmarea locului a expirat",
      body: (d: TemplateData) => [
        `Timpul disponibil pentru a confirma locul eliberat la ${d.eventTitle ?? "eveniment"} **a expirat**. **Rămâi pe lista de așteptare** și te vom anunța dacă se mai eliberează un loc.`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    registrationManageLink: {
      subject: "Linkul tău de gestionare a înscrierii",
      body: () => ["Iată linkul cu care poți vedea sau anula înscrierea ta."],
      action: "Gestionează înscrierea",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0] }),
    },
    profileManageLink: {
      subject: `Înscrierile tale la ${CLUB_NAME}`,
      body: (d: TemplateData) => [
        "Iată linkul cu care vezi toate înscrierile tale active: starea fiecăreia, codul de acces și codul QR pentru ziua cursei, și posibilitatea de a renunța.",
        `Linkul este valabil **${d.linkLifetime ?? defaultLinkLifetime("ro")}** și doar pentru tine.`,
      ],
      action: "Vezi înscrierile mele",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0] }),
    },
    registrationStateNotice: {
      subject: "Starea înscrierii tale",
      body: (d: TemplateData) => [
        `Înscrierea ta la ${d.eventTitle ?? "eveniment"} are starea: **${d.currentStatus ?? "necunoscută"}**.`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    /*
      «Schimbă adresa»: an Administrator moved the registration to another address. To the old address: what happened, that
      its links are dead, and where to object — never the new address, which this inbox has no right to read. No token, no
      button. The fact is the body the club may reword; that the links are dead and the contact page to object are the
      platform's lines after it (`addressRemovedLinks`, `addressRemovedObject`), so no rewording loses them.
    */
    registrationAddressRemoved: {
      subject: (d: TemplateData) => `Adresa de email a înscrierii la ${d.eventTitle ?? "eveniment"} a fost schimbată`,
      body: (d: TemplateData) => [
        `Organizatorii au schimbat adresa de email a înscrierii${d.participantName ? ` pentru ${d.participantName}` : ""} la ${d.eventTitle ?? "eveniment"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted}` : ""}. **De acum, emailurile despre această înscriere merg la altă adresă.**`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    /*
      «Schimbă adresa», to the new address: from now on it receives this registration's messages. Where the registration
      stands, that the next step follows in an email of its own (a cancelled or lapsed registration has none), and the
      contact page if it is not this person's, are the platform's lines after the body (`addressAddedStatus`, `addressAddedNotYours`).
    */
    registrationAddressAdded: {
      subject: (d: TemplateData) => `De acum primești emailurile înscrierii la ${d.eventTitle ?? "eveniment"}`,
      body: (d: TemplateData) => [
        `Organizatorii au trecut această adresă de email pe înscrierea${d.participantName ? ` pentru ${d.participantName}` : ""} la ${d.eventTitle ?? "eveniment"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted}` : ""}. **De acum, emailurile despre această înscriere vin aici.**`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    /*
      The wish recorded at the desk (§1017): a desk role pressed the row's eye on the person's spoken word. The fact is the body the
      club may reword; the way back — the button, the public list's own switch — and the sentence that offers it are the platform's
      (`listConsentRecordedUndo`), after the body whoever wrote it, so no rewording loses them. A minor's message goes to the parent
      or guardian, greeted by name (`guardianName`): it says whose name it is.
    */
    listConsentRecorded: {
      subject: (d: TemplateData) => `Cu nume pe lista participanților la ${d.eventTitle ?? "eveniment"}`,
      body: (d: TemplateData) => [
        d.guardianName
          ? `La masa de ridicare a numerelor${d.eventTitle ? ` de la ${d.eventTitle}` : ""} ai cerut ca **${d.participantName ?? "participantul"} să apară cu numele pe lista participanților și în clasament**.`
          : `La masa de ridicare a numerelor${d.eventTitle ? ` de la ${d.eventTitle}` : ""} ai cerut să apari **cu numele pe lista participanților și în clasament**.`,
      ],
      action: "Nu vreau să apar pe lista de participanți & rezultate",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    eventUpdateNotice: {
      subject: (d: TemplateData) => `Detalii actualizate pentru ${d.eventTitle ?? "eveniment"}`,
      facts: (d: TemplateData) => eventFacts(d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        `Organizatorii au actualizat detaliile pentru ${d.eventTitle ?? "evenimentul"} la care ești înscris.`,
        // A way out when the change does not suit, so the place goes to the waiting list (§419).
        "Înscrierea ta rămâne valabilă și **nu trebuie să faci nimic**. Dacă noua dată sau noul loc nu ți se potrivește, renunță la înscriere din „Înscrierile mele” (linkul de mai jos), ca locul să treacă la altcineva. Detaliile la zi sunt pe pagina evenimentului.",
      ],
      action: "Vezi pagina evenimentului",
      // What changed is the band (`noticeParts`, set in `buildTemplateContent`); with nothing named, this line.
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
      links: (d: TemplateData) => (d.myRegistrationsUrl ? [{ label: "Înscrierile mele (îți trimitem linkul pe email)", url: d.myRegistrationsUrl }] : []),
    },
    eventCancelled: {
      // Without a title the sentence names no event — never the club's name standing in for one (§357).
      subject: (d: TemplateData) => (d.eventTitle ? `Evenimentul „${d.eventTitle}” a fost anulat` : "Evenimentul a fost anulat"),
      body: (d: TemplateData) => [
        `Ne pare rău: evenimentul${d.eventTitle ? ` „${d.eventTitle}”` : ""}${d.eventStartsAtFormatted ? `, programat ${d.eventStartsAtFormatted},` : ""} **a fost anulat**.`,
        "Înscrierea ta rămâne la noi ca înregistrare și **nu trebuie să faci nimic**: nu e nevoie să o anulezi.",
        `Pentru întrebări, scrie-ne din pagina de contact (linkul „Scrie-ne” de mai jos)${d.replyTo ? " sau răspunde la acest email" : ""}.`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    /**
     * "Trimite un mesaj participanților" (§364): the organizer's subject and body, written for this
     * send; the platform adds only the facts line, one sentence saying who writes and why this
     * person receives it, the event's page as the button and the usual links. Nothing to act on.
     *
     * And, where the send ticked «Trimite și numărul de concurs și codul QR» and the runner is confirmed (§943), the
     * confirmation's own block under the organizers' words: the number and the desk code on the band, then the QR.
     */
    organizerMessage: {
      // Without a title the sentences name no event — never the club's name standing in for one (§357).
      subject: (d: TemplateData) => organizerSubject(d, d.eventTitle ? `Un mesaj despre ${d.eventTitle}` : "Un mesaj despre evenimentul la care te-ai înscris"),
      facts: (d: TemplateData) => eventFacts(d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        d.eventTitle
          ? `Un mesaj de la organizatorii evenimentului ${d.eventTitle}, la care te-ai înscris:`
          : "Un mesaj de la organizatorii evenimentului la care te-ai înscris:",
      ],
      action: "Vezi pagina evenimentului",
      image: (d: TemplateData) => organizerQrImage("ro", d),
      emphasis: (d: TemplateData): Emphasis => organizerQrEmphasis("ro", d),
      links: (d: TemplateData) => (d.myRegistrationsUrl ? [{ label: "Înscrierile mele (îți trimitem linkul pe email)", url: d.myRegistrationsUrl }] : []),
    },
    /**
     * The form sent again from a registered address, for a different person (§389, §446): nobody
     * was registered yet, and this is the address's answer. Two shapes: the question, with one
     * button that confirms the person the form named — who the address holds and who that person
     * is are lines the platform adds before these words (`familyLines`); or, when the address
     * already carries the club's limit at the event, the sentence that says so and no button.
     * Addressed to the inbox, not to one runner — a parent reads it as often as the runner does —
     * so the greeting names nobody.
     */
    registerAnotherPerson: {
      subject: (d: TemplateData) =>
        d.addressAtCap
          ? `Adresa ta are deja numărul maxim de înscrieri la ${d.eventTitle ?? "eveniment"}`
          : d.familyEntryGone
            ? `Cererea de a înscrie încă o persoană la ${d.eventTitle ?? "eveniment"} nu mai este valabilă`
            : `Înscrii încă o persoană la ${d.eventTitle ?? "eveniment"}?`,
      greeting: () => "Salut,",
      body: (d: TemplateData) =>
        d.addressAtCap
          ? [
              `Formularul de înscriere la ${d.eventTitle ?? "eveniment"} a fost trimis din nou cu această adresă și un alt nume. **Nu am înscris pe nimeni**: pe o adresă de email se pot înscrie cel mult ${peoplePhrase("ro", d.addressCap)} la un eveniment, iar adresa ta le are deja.`,
              "Pentru încă o persoană, folosește adresa ei de email. Dacă cineva de pe adresa ta nu mai vine, îi anulezi înscrierea din linkul primit la confirmare sau din „Înscrierile mele”, și locul de pe adresă se eliberează.",
              "Dacă nu tu ai trimis formularul, poți ignora acest mesaj: nu s-a schimbat nimic.",
            ]
          : d.familyEntryGone
            ? [
                `Formularul de înscriere la ${d.eventTitle ?? "eveniment"} a fost trimis din nou cu această adresă, pentru o altă persoană, dar cererea nu mai este valabilă: a fost deja confirmată sau a expirat, iar datele trimise s-au șters.`,
                "Dacă persoana nu este încă înscrisă, trimite din nou formularul cu numele ei complet și data nașterii: primești un email nou, cu un buton de confirmare.",
                "Dacă nu tu ai trimis formularul, poți ignora acest mesaj: nu s-a schimbat nimic.",
              ]
            : [
              // One line to open, the facts in the box above (§468); the consent line keeps the privacy link (§419; GDPR art. 14).
              "Formularul a fost trimis din nou cu această adresă, pentru o altă persoană — nu am înscris-o încă: confirmă cu primul buton sau renunță cu al doilea.",
              "Dacă nu tu ai trimis formularul, ignoră mesajul: nu se înscrie nimeni, iar datele se șterg singure când linkul expiră.",
              "Înscrie pe cineva doar cu acordul lui și spune-i cum îi folosim datele: nota de confidențialitate e la linkul de la sfârșitul mesajului.",
            ],
      action: "Confirm că înscriu altă persoană",
      emphasis: (d: TemplateData, b: readonly string[]): Emphasis => anotherPersonEmphasis(d, b),
    },
    /**
     * The newsletter's one message to an address left in the contact page's pop-up (§445): the
     * double opt-in's link, or — for an address already subscribed — the link to its own page, and
     * nothing changed. To an address, not a person: the greeting names nobody.
     */
    newsletterConfirm: {
      subject: (d: TemplateData) => (d.newsletterAlready ? `Abonamentul tău la noutățile ${CLUB_NAME}` : `Confirmă abonarea la noutățile ${CLUB_NAME}`),
      greeting: () => "Salut,",
      body: (d: TemplateData) =>
        d.newsletterManageRequest
          ? [
              "Cineva — probabil tu — a cerut, pe pagina noastră de contact, linkul abonamentului la noutăți pentru această adresă.",
              "Cu butonul de mai jos te dezabonezi de la tot sau îți schimbi temele. Dacă nu ai cerut tu, ignoră emailul: abonamentul rămâne cum e.",
            ]
          : d.newsletterAlready
          ? [
              "Cineva — probabil tu — a cerut din nou, pe pagina noastră de contact, noutățile clubului pe această adresă. **Ești deja abonat(ă)**, așa că nu s-a schimbat nimic.",
              "Cu butonul de mai jos vezi temele alese; acolo le poți schimba sau te poți dezabona.",
            ]
          : [
              "Ai cerut, pe pagina noastră de contact, să primești noutățile clubului pe această adresă.",
              "Confirmă abonarea cu butonul de mai jos. Până nu confirmi nu îți trimitem nimic altceva, iar dacă nu confirmi, adresa se șterge.",
            ],
      action: (d: TemplateData) => (d.newsletterAlready ? "Vezi abonamentul" : "Confirmă abonarea"),
      emphasis: (d: TemplateData, b: readonly string[]): Emphasis => newsletterConfirmEmphasis(d, b),
    },
    /** A newsletter the club wrote (§445): its own subject and body, the link to choose topics or unsubscribe. */
    newsletter: {
      subject: (d: TemplateData) => d.newsletterSubject ?? `Noutăți de la ${CLUB_NAME}`,
      greeting: () => "Salut,",
      body: () => [],
    },
    /** "A new event is on the calendar" (§445), from the maintenance job, to the subscribers of its topics. */
    newEventAlert: {
      subject: (d: TemplateData) => (d.eventTitle ? `Eveniment nou în calendar: ${d.eventTitle}` : "Un eveniment nou în calendarul clubului"),
      greeting: () => "Salut,",
      facts: (d: TemplateData) => eventFacts(d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        `${d.eventTitle ?? "Un eveniment nou"} e acum în calendarul clubului. Tot ce ține de el — programul, traseul și, unde e cazul, înscrierea — e pe pagina lui.`,
      ],
      action: "Vezi evenimentul",
      emphasis: (d: TemplateData): Emphasis => ({ highlightLine: eventFacts(d, NO_FACT_LINKS)?.line }),
    },
    /**
     * «Vii mâine la …?» (§818), from the maintenance job the day before a ticked turn-up event, to the newsletter's subscribers of its
     * topics. Two buttons: «Vin» counts the person at once (the personal link is the proof of the address) and «Nu vin», under it, counts
     * nobody. The club may reword it in `/admin/emails` like the rest (`copyFor`); the buttons' targets, the facts and the newsletter's lines
     * (the topics, the way out) are the platform's.
     */
    rsvpAsk: {
      subject: (d: TemplateData) => `Vii ${d.rsvpAskDay ?? "mâine"} la ${d.eventTitle ?? "eveniment"}?`,
      greeting: () => "Salut,",
      facts: (d: TemplateData) => eventFacts(d, { map: "Harta punctului de întâlnire", strava: "Evenimentul pe Strava" }),
      body: (d: TemplateData) => [
        `Vii ${d.rsvpAskDay ?? "mâine"} la ${d.eventTitle ?? "eveniment"}? Apasă „Vin”, apoi „Da, vin” pe pagina care se deschide — fără cont.`,
        "„Da, vin” te numără printre cei care vin. „Nu vin” nu te numără și nu te mai întrebăm pentru acest eveniment; poți răspunde altfel, de pe pagina evenimentului, până la start.",
        "Linkurile sunt doar pentru tine și merg o singură dată.",
      ],
      action: "Vin",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0], quiet: [b[1], b[2]] }),
      links: (d: TemplateData) => [...(d.eventUrl ? [{ label: "Pagina evenimentului", url: d.eventUrl }] : [])],
    },
    /** The newsletter's own lines (§445), which the platform adds whoever wrote the words above them. */
    newsletterWords: {
      topics: (topics: string) => `Primești noutățile clubului despre: ${topics}.`,
      link: (lifetime: string) => `Linkul este valabil ${lifetime} și se poate folosi o singură dată. Dacă nu tu ai cerut, ignoră acest mesaj.`,
      manage: "Alege ce primești sau dezabonează-te",
      // §823: the question to someone who answered «Vin!» before: why it came, and the way out for the whole series.
      answerer: "Îți scriem pentru că ai răspuns „Vin și eu!” la un eveniment anterior din aceeași serie. Dacă nu vrei să mai fii întrebat, apasă linkul de mai jos: nu te mai întrebăm niciodată pentru această serie.",
      refuse: "Nu mă mai întreba la seria aceasta",
      stopAsk: "Nu mai vreau emailurile „Vii?”",
    },
    /** What the update and the cancellation add around the club's words (§331): the facts named as new, the labels of the organizer's text. */
    noticeWords: {
      place: (d: TemplateData) => (d.eventLocationName ? `Locul de întâlnire este acum: ${d.eventLocationName}.` : "Locul de întâlnire s-a schimbat — îl găsești pe pagina evenimentului."),
      time: (d: TemplateData) =>
        d.eventStartsAtFormatted
          ? `Data și ora sunt acum: ${d.eventStartsAtFormatted}${d.eventRaceStartsAtFormatted ? `; startul cursei la ${d.eventRaceStartsAtFormatted}` : ""}.`
          : "Data sau ora s-au schimbat — le găsești pe pagina evenimentului.",
      programme: (d: TemplateData) =>
        d.eventProgramme?.length ? `Programul actualizat: ${d.eventProgramme.join("; ")}.` : "Programul s-a schimbat — îl găsești pe pagina evenimentului.",
      reinstated: () => "Evenimentul nu mai este anulat: are loc.",
      noteLabel: "Mesajul organizatorilor:",
      reasonLabel: "Motivul:",
      messageLabel: "Mesajul clubului:",
    },
    closing: "Alergare plăcută,",
    /**
     * In front of a message re-sent because the form was filled in again (§235, §286).
     *
     * The owner: "cand omul se re-inscrie cu acelasi mail, trebuie sa ii dam un mesaj mai clar,
     * gen «ne bucuram ca esti entuziasmat dar esti deja inscris cu numaru ...»". Filling the form
     * twice is enthusiasm, not a mistake, and the sentence says so — then answers the question
     * that was actually being asked, which is "am I in?". The number is named when there is one,
     * because that is the fact somebody is hunting for; it is safe here and nowhere else, since
     * only the owner of the address reads it (§19.4).
     */
    alreadyRegistered: (bib?: number | string | null) =>
      bib
        ? `Ne bucurăm că ești nerăbdător! __Ești deja înscris__ la acest eveniment, cu numărul **${bib}** — nu s-a creat o a doua înscriere. Mai jos este înscrierea pe care o ai.`
        : "Ne bucurăm că ești nerăbdător! __Ești deja înscris__ la acest eveniment, așa că nu s-a creat o a doua înscriere — mai jos este înscrierea pe care o ai deja.",
    /**
     * The reminder of a night event (§394), after the body whoever wrote it — «Alergare de
     * noapte» on a group run (the owner calls a run a run, not an "event"), «Eveniment de
     * noapte» on every other type.
     */
    nightEvent: (night: NightReminderLine) => {
      const label = night.isGroupRun ? "Alergare de noapte" : "Eveniment de noapte";
      if (!night.sunset) return `${label}: ia o frontală.`;
      // Every time named, the start first (§404): «începe la 19:00, apusul la 19:00» is not «apusul începe» — the same wording as the pill and the calendar (§404 nit).
      const start = night.start ? `începe la ${night.start}, ` : "";
      if (night.sunrise) return `${label}: ${start}înainte de răsăritul de la ${night.sunrise}. Ia o frontală.`;
      if (night.after) return `${label}: ${start}după apusul de la ${night.sunset}. Ia o frontală.`;
      const end = night.end ? (night.endSource === "programme" ? `, ultimul punct din program la ${night.end}` : `, se termină la ${night.end}`) : "";
      return `${label}: ${start}apusul la ${night.sunset}${end}. Ia o frontală.`;
    },
    /** After the body of the link for another person (§389): the club's limit, whoever wrote the words. */
    addressCapLine: (cap: number) => `Pe o adresă de email se pot înscrie cel mult ${peoplePhrase("ro", cap)} la un eveniment.`,
    /**
     * Before the body of the confirmation for another person (§446): who the address holds at the
     * event, and who the form named — facts of this send, whoever wrote the words around them.
     */
    familyFacts: (f: FamilyFactsInput): FamilyFact[] => [
      ...(f.event ? [{ label: "Evenimentul", value: [{ text: f.when ? `${f.event}, ${f.when}` : f.event, bold: true }] }] : []),
      { label: "Înscriși deja cu această adresă", value: [{ text: f.registered.length > 0 ? f.registered.join(", ") : "nimeni în acest moment", bold: true }] },
      { label: "Persoana din formular", value: [{ text: f.name, bold: true }] },
      ...(formatBirthDate(f.birthDate, "ro") ? [{ label: "Data nașterii", value: [{ text: formatBirthDate(f.birthDate, "ro"), bold: true }] }] : []),
      { label: "Ce se întâmplă dacă apeși", value: [{ text: "primește propriul loc", bold: true }, { text: ", propriul email cu declarația și propriul cod QR, pe această adresă" }] },
      { label: "Termen", value: [{ text: "linkul e valabil " }, { text: f.hours, bold: true }, { text: " și se folosește o singură dată" }] },
      ...(f.cap !== undefined
        ? [{ label: "Limita", value: [{ text: "cel mult " }, { text: peoplePhrase("ro", f.cap), bold: true }, { text: " pe o adresă, la un eveniment" }] }]
        : []),
    ],
    /**
     * A family sitting's one message (§519): everybody the forms of one sitting named, one button for
     * all of them, and the address's own page beside it. The platform's words: the message's facts are
     * the sitting's, and a club text for the single-person link would promise the wrong button.
     */
    familySitting: {
      subject: (d: TemplateData) => `Înscriere de familie: ${peoplePhrase("ro", d.familySittingPeople?.length ?? 1)} la ${d.eventTitle ?? "eveniment"}`,
      /*
        The first line (§536; the owner, 2026-09-28): the one button does everything. Confirming runs the
        allocator per person, so the declarations are promised only to whoever still has a place — a
        full event puts the rest on the waiting list (the review of 2026-09-28). The count is a number
        in the sentence, its Romanian form from `countForm` as everywhere here (§341).
      */
      lead: (count: number) =>
        count <= 1
          ? "Un singur buton: confirmi adresa și înscrierea, apoi, dacă mai e loc, semnezi declarația."
          : `Un singur buton: confirmi adresa și cele ${count}${countForm(count, "ro") === "other" ? " de" : ""} înscrieri, apoi semnezi pe rând declarațiile celor care mai au loc.`,
      /*
        When somebody listed already got an email of their own before «Da» (§536): that email's
        button still works for that one person, so this says only what is true — this one covers
        everybody, that registration included.
      */
      earlier: "Acest email îi cuprinde pe toți: butonul de mai jos confirmă și înscrierea din emailul anterior.",
      /*
        The family marker at the head of the message (§543; the owner, 2026-09-28: «trebuie un marker
        pentru familie»): everybody by first name, then how many places are reserved and until when,
        and who waits for a place. The same line the screen after the form shows.
      */
      heading: (people: ReadonlyArray<FamilySittingPerson>, reservedUntil: string | undefined): string => {
        const names = joinNames("ro", people.map((person) => firstNameOf(person.name)));
        const reserved = people.filter((person) => person.place === "reserved").length;
        const waiting = people.filter((person) => person.place === "waitlist").length;
        const parts = [
          ...(reserved > 0 ? [`${reserved === 1 ? "un loc rezervat" : `${reserved}${countForm(reserved, "ro") === "other" ? " de" : ""} locuri rezervate`}${reservedUntil ? ` ${reservedUntil}` : ""}`] : []),
          ...(waiting > 0 ? [`${waiting === 1 ? "o persoană" : `${waiting}${countForm(waiting, "ro") === "other" ? " de" : ""} persoane`} pe lista de așteptare`] : []),
        ];
        return `Înscriere de familie: ${names}${parts.length > 0 ? ` — ${parts.join(", ")}` : ""}.`;
      },
      facts: (f: FamilySittingFactsInput): FamilyFact[] => [
        ...(f.event ? [{ label: "Evenimentul", value: [{ text: f.when ? `${f.event}, ${f.when}` : f.event, bold: true }] }] : []),
        ...f.people.map((person, index) => ({
          label: `Persoana ${index + 1} din ${f.people.length}`,
          value: [
            { text: person.name, bold: true },
            ...(formatBirthDate(person.birthDate, "ro") ? [{ text: ", data nașterii " }, { text: formatBirthDate(person.birthDate, "ro"), bold: true }] : []),
            // Their place (§543): reserved by the form, or the waiting list once the address is confirmed.
            ...(person.place === "reserved"
              ? [{ text: " — " }, { text: `loc rezervat${f.reservedUntil ? ` ${f.reservedUntil}` : ""}`, bold: true }]
              : person.place === "waitlist"
                ? [{ text: " — " }, { text: "pe lista de așteptare", bold: true }, { text: ", după confirmare" }]
                : []),
          ],
        })),
        // Who the address held before, with their state (§543): confirmed already, and asked nothing again.
        ...(f.registeredStates && f.registeredStates.length > 0
          ? [
              {
                label: "Înscriși deja cu această adresă",
                value: f.registeredStates.flatMap((person, index) => [
                  ...(index > 0 ? [{ text: "; " }] : []),
                  { text: person.name, bold: true },
                  { text: ` — ${EARLIER_STATE_WORDS.ro[person.state]}` },
                ]),
              },
            ]
          : f.registered.length > 0
            ? [{ label: "Înscriși deja cu această adresă", value: [{ text: f.registered.join(", "), bold: true }] }]
            : []),
        // What the press does is the message's first line now (§536), so the box keeps only facts.
        { label: "Termen", value: [{ text: "linkul e valabil " }, { text: f.hours, bold: true }, { text: " și se folosește o singură dată" }] },
        ...(f.cap !== undefined
          ? [{ label: "Limita", value: [{ text: "cel mult " }, { text: peoplePhrase("ro", f.cap), bold: true }, { text: " pe o adresă, la un eveniment" }] }]
          : []),
      ],
      body: (): string[] => [
        // The sitting's people are registrations now (§543): withdrawn from «Toate înscrierile mele», their place freed.
        "Cineva din listă nu trebuie înscris? După confirmare, îl retragi din „Toate înscrierile mele” și locul lui se eliberează.",
        "Dacă nu tu ai trimis formularul, ignoră mesajul: nu se confirmă nimeni, locurile rezervate se eliberează singure, iar datele se șterg.",
        "Înscrie pe cineva doar cu acordul lui și spune-i cum îi folosim datele: nota de confidențialitate e la linkul de la sfârșitul mesajului.",
      ],
      action: (count: number) => `Confirm și semnez declarațiile (${count})`,
      mine: "Toate înscrierile mele",
    },
    /** A family's one confirmation (§519): everybody's QR code, desk code and race number, one block each. */
    familyConfirmed: {
      subject: (d: TemplateData) => `Confirmat: ${peoplePhrase("ro", d.familyConfirmed?.length ?? 1)} la ${d.eventTitle ?? "eveniment"}`,
      /*
        One line of intro (§536; the owner, 2026-09-28), then one block per person. The club's copy
        (§320) carries no desk code and no QR, so its line names only what it shows.
      */
      body: (d: TemplateData): string[] => [
        d.clubCopy
          ? `Toți cei de mai jos sunt înscriși la ${d.eventTitle ?? "eveniment"}; sub fiecare nume, numărul de concurs.`
          : `Toți cei de mai jos sunt înscriși la ${d.eventTitle ?? "eveniment"}; sub fiecare nume, numărul, codul și QR-ul de arătat la masă.`,
        ...(d.eventChecklist ? [`Ce să aduceți: ${d.eventChecklist}`] : []),
      ],
      words: {
        number: "Număr de concurs",
        noNumber: "încă fără număr",
        code: "Codul pentru masă",
        qr: "Cod QR",
      },
      action: "Toate înscrierile mele",
    },
    /** The family link's second button (§468): the kept form deleted, nobody registered. */
    familyDecline: "Nu înscriu această persoană",
    /** «Vin!» (§811): the quieter button under «Da, vin» — the same message's other link. */
    rsvpNo: "Nu vin",
    /**
     * Under «Nu vin» (§827), before the answer is counted: the same link's page shows or hides the name once it is — and says that the answer goes
     * only by the page's own button, since the body above says «Nu vin» deletes it.
     */
    rsvpNameNote: "După „Da, vin”, tot din „Nu vin” îți arăți sau ascunzi numele; răspunsul se șterge doar dacă apeși „Nu mai vin” pe pagina lui.",
    /** «Vin!» (§811): which name the press makes public, since whoever typed the address chose it. */
    rsvpShownName: (name: string) => `Dacă apeși „Da, vin”, pe pagina evenimentului va apărea numele „${name}”: cine a scris adresa a bifat că vrea să apară cu numele. Dacă nu vrei, apasă „Nu vin”.`,
    /** «Vin!» (§831): the mark that goes with the name, ticked by whoever typed the address — said before the press, like the name. */
    rsvpShownMember: (name: string, mark: string) => `Dacă apeși „Da, vin”, numele „${name}” va apărea cu semnul ${mark}: cine a scris adresa a bifat că ești membru. Dacă nu vrei, apasă „Nu vin”.`,
    /** «Nu mai pot ajunge» (§558; the owner's words), and its one sentence under the button. */
    cannotCome: {
      label: "Nu mai pot ajunge",
      note: "Locul se eliberează pentru altcineva.",
    },
    /**
     * «Vin» (the decision «Cere reconfirmarea»), on a send that asked, and its one sentence: what the answer is for. It said
     * «Nu e obligatoriu» until §947 (the owner, 2026-11-16: «nu scrie nicaieri ca "nu e obligatoriu", vreau sa incurajez
     * oamenii sa reconfirme»). Still true and still unsaid: nothing happens to whoever does not press it.
     */
    reconfirm: {
      label: "Vin",
      note: "Ne spui că vii: așa știm pe cine așteptăm la start.",
    },
    /** «Semnează declarația» (§947), on a send that ticked it, for whoever owes the declaration — and its one sentence. */
    signDeclaration: {
      label: "Semnează declarația",
      note: "Încă nu ai semnat declarația pe proprie răspundere: înscrierea ta este completă doar după ce o semnezi.",
    },
    /**
     * «Atașează traseul (GPX)» (§987), on a send that ticked it: the line under the organizers' words, before the link to
     * the file — «atașat» only when the file rides on this email, the link alone on a club copy or when the store gave none.
     */
    routeGpx: {
      attached: "Traseul e atașat acestui email, ca fișier GPX. Îl poți descărca și de aici:",
      linkOnly: "Traseul, ca fișier GPX, îl descarci de aici:",
    },
    /** Under "you are already registered", on a re-send for a slip (§446): the one way to register somebody else. */
    anotherPersonHint: "Dacă vrei să înscrii pe altcineva, trimite formularul cu numele complet și data de naștere a acelei persoane.",
    /** In front of the verification email re-sent by itself (§653): why it came, and that the deadline did not move. */
    confirmationRetry: (deadline: string) =>
      `Nu am primit încă confirmarea adresei tale, așa că îți retrimitem linkul. Termenul curge de la primul email: **${deadline}**.`,
    /** In its place when the slip was another name on a registered birth date (§493): how twins are registered. */
    sameBirthDateHint:
      "Pe aceeași adresă de email nu pot fi înscrise din formular două persoane născute în aceeași zi. Pentru un frate geamăn sau o soră geamănă, trimite formularul de pe altă adresă de email, ori răspunde la acest email și facem noi înscrierea.",
    /** After the body of a declaration request, on an address with more to sign (§471): the one link signs them all. */
    familyToSign: (names: readonly string[]) =>
      `Pe această adresă mai așteaptă semnătura declarațiile pentru: ${names.join(", ")}. Le poți semna pe toate din acest link, una după alta: câte o persoană la fiecare pas.`,
    /** `WAITLIST_JOINED`'s one added sentence (§629): the place in the line, as of the moment the message was rendered. */
    waitlistPosition: (standing: WaitlistStandingLine) => waitlistPositionLine("ro", standing),
    // A cancellation (§547): what the cancelled person held, and who else the address still holds.
    cancelledReleased: (name: string, fromWaitlist: boolean) =>
      fromWaitlist ? `${name || "Persoana"} nu mai este pe lista de așteptare.` : "Locul a fost eliberat.",
    /**
     * A released declaration hold (§638): the deadline that passed (§377), and where the place went. On
     * the band with the body's first line; no bold inside, so the editor's «Înlocuiește cu câmpurile»
     * recognises it as the platform's line (`framingSentencesOf`).
     */
    holdLapsed: (deadline: string | undefined, toWaitlist: boolean, atDeadline = false) =>
      atDeadline
        ? `Termenul pentru semnarea declarației a fost ${deadline ?? "depășit"}. Locurile celor care nu semnaseră până atunci au fost eliberate, așa că locul tău nu mai este rezervat.`
        : `Termenul pentru semnare a fost ${deadline ?? "depășit"}. ${toWaitlist ? "Altcineva aștepta un loc, așa că locul tău a fost eliberat." : "Altcineva a cerut un loc, așa că locul tău a devenit liber."}`,
    /**
     * …and what the person can do now, by the event as it stands at the send (`holdLapsedNext`). A site the
     * organizers keep shut (§906) is said in the card's own words — the platform's sentence, «închise momentan» since
     * §948, never the event's own note, which the email is not handed — with «scrie-ne», the footer's «Scrie-ne» link.
     */
    holdLapsedNext: (next: HoldLapsedNext) =>
      next === "register"
        ? "Dacă mai vrei să vii, te poți înscrie din nou: mai sunt locuri libere."
        : next === "waitlist"
          ? "Dacă mai vrei să vii, poți intra pe lista de așteptare."
          : next === "paused"
            ? "Înscrierile pe site sunt închise momentan. Dacă mai vrei să vii, scrie-ne din pagina de contact."
            : next === "offersOnly"
              ? "Locurile rămase le dau organizatorii: nu te poți înscrie direct pe site. Dacă mai vrei să vii, scrie-ne din pagina de contact."
              : "Online nu se mai poate face nimic. Dacă în ziua evenimentului rămân locuri libere, le dă masa de înscriere.",
    /** A verification link on an address with others at the event (§588): the one link confirms everybody waiting. */
    verifyCoversFamily: (others: ReadonlyArray<{ name: string; state: FamilyEarlierState }>) =>
      `Pe această adresă sunt înscriși și: ${others.map((other) => `${other.name} (${EARLIER_STATE_WORDS.ro[other.state]})`).join(", ")}. Butonul de mai sus confirmă adresa pentru toți cei care o așteaptă.`,
    cancelledOthers: (others: ReadonlyArray<{ name: string; state: FamilyEarlierState }>) =>
      `Pe această adresă rămân înscriși: ${others.map((other) => `${other.name} (${EARLIER_STATE_WORDS.ro[other.state]})`).join(", ")}.`,
    /** The club's copy of a cancellation (§558): the reason the participant gave, their words quoted. */
    cancelReason: (kind: RegistrationCancelReasonKind, text: string | undefined) =>
      `Motivul anulării: ${CANCEL_REASON_WORDS.ro[kind]}${kind === "OTHER" && text ? ` — „${text}”` : ""}.`,
    /** The club's refusal under the terms (§618): the fact and the ground the club gave. */
    refusedByClub: (ground: string) =>
      `Clubul a refuzat această înscriere. Motivul: „${ground}”.`,
    termsLink: "Termenii și condițiile",
    footer: "Răspunde la acest email pentru întrebări.",
    /** The volunteer category's contact person (§774), the words of «Persoana de contact» already joined: «Ana · 0712 345 678 · ana@club.test». */
    volunteerContact: (contacts: string) => `Întrebări despre voluntariat? ${contacts}`,
    /**
     * «Punctul tău» (§956), the words around its own: the band's line, the note's label, the roles given, and the plan's pictures
     * and links (§978) — and, since §961, the band of a person at the start–finish and where a point with coordinates is; since
     * §1009, the label of the point's «Notă pentru voluntari».
     */
    volunteerPointWords: {
      line: (event: string, point: string) => `Punctul tău la ${event}: ${point}`,
      startFinishLine: (name: string) => `Ești la start–finish: ${name}`,
      whereLabel: "Unde e punctul",
      mapOpen: "Deschide pe hartă",
      volunteerNoteLabel: "Notă pentru voluntari",
      noteLabel: "De știut la acest punct",
      roles: (roles: string, several: boolean) => `${several ? "Rolurile tale" : "Rolul tău"}: ${roles}.`,
      pictureAlt: "Planul voluntarilor desenat pe traseu",
      pictureOpen: (number: number, of: number) => (of > 1 ? `Deschide poza ${number} din ${of} a planului (întreagă)` : "Deschide planul voluntarilor (poza întreagă)"),
      pictureText: (number: number, of: number) => (of > 1 ? `Planul voluntarilor, poza ${number} din ${of}` : "Planul voluntarilor pe traseu, ca poză"),
      linksLabel: "Hărțile și linkurile planului",
    },
    /** The club's copy of a participant's message (§320): in front of the subject, and the first line. */
    clubCopy: {
      subject: "[Copie club] ",
      note: "Copie pentru club a mesajului trimis participantului. Legăturile personale, codul QR și atașamentele au fost scoase.",
      /** A bulk send's one copy (§419): how many received it, and nobody's name. */
      bulkNote: (count: number) =>
        `Copie pentru club a mesajului trimis la ${participantsPhrase("ro", count)}, fiecăruia în limba înscrierii lui. Numele destinatarilor nu apar aici, iar legăturile personale au fost scoase.`,
      /** A newsletter's or a new-event alert's one copy (§445): how many subscribers, and no address. */
      subscribersNote: (count: number) =>
        `Copie pentru club a mesajului trimis la ${subscribersPhrase("ro", count)} la noutăți, fiecăruia în limba aleasă. Adresele destinatarilor nu apar aici, iar linkul personal de dezabonare a fost scos.`,
    },
    /** The greeting of a message addressed to nobody by name — a bulk send's club copy (§419). */
    hello: "Salut,",
    /** Under the parent's or guardian's greeting on a minor's registration (§419). */
    guardianIntro: (participant: string) => `Mesajul privește înscrierea pe care ai făcut-o, ca părinte sau tutore, pentru ${participant}.`,
    /** Who signs a minor's declaration (§419, §330): both when the text in force asks the minor too. */
    minorSigners: (participant: string, both: boolean) =>
      both
        ? `Declarația o semnați amândoi, tu ca părinte sau tutore și ${participant}, fiecare cu actul lui de identitate; țineți-le pe amândouă la îndemână.`
        : `Declarația o semnezi tu, ca părinte sau tutore, pentru ${participant}.`,
    /** The registration lacks answers the form requires (§905): the page the link opens asks them first. */
    answersToComplete: "Pe pagina din link îți completezi mai întâi datele care lipsesc din înscrierea ta, apoi semnezi.",
    /** A group run's signer's copy (§419): the document masked, and the way out for a declaration one did not sign. */
    groupRunMasked: "În copia ta, seria și numărul actului de identitate apar mascate, pentru siguranță: adresa de e-mail nu a fost verificată înainte de trimitere.",
    groupRunNotYou: (contactUrl?: string) =>
      `Dacă nu tu ai semnat această declarație, scrie-ne din pagina de contact${contactUrl ? ` (${contactUrl})` : ""} și o ștergem.`,
    /** «Schimbă adresa», to the old address: its links are dead, and how to object (the platform's lines, after the body). */
    addressRemovedLinks: "Linkurile primite la această adresă pentru această înscriere nu mai funcționează.",
    addressRemovedObject: (contactUrl?: string) => `Dacă nu ai cerut schimbarea, scrie-ne din pagina de contact${contactUrl ? ` (${contactUrl})` : ""}.`,
    /** «Schimbă adresa», to the new address: where the registration stands, whether the next step follows, and who to tell if it is not theirs. */
    addressAddedStatus: (status: string | undefined, nextStep: boolean) =>
      `Înscrierea are starea: ${status ?? "necunoscută"}.${nextStep ? " Pasul următor îl primești într-un email separat." : ""}`,
    addressAddedNotYours: (contactUrl?: string) => `Dacă înscrierea nu este a ta, scrie-ne din pagina de contact${contactUrl ? ` (${contactUrl})` : ""}.`,
    // The wish recorded at the desk (§1017): the way back, above its button, whoever wrote the words before it.
    listConsentRecordedUndo: "Dacă nu e așa, apasă butonul de mai jos și numele nu mai apare pe site. Alegerea se poate schimba oricând.",
    /** A group run's declaration signed for a minor (§769): who signed, in the signer's copy and in the club's archive copy. */
    groupRunMinor: (parent: string, minor: string, archive: boolean) =>
      archive
        ? `Declarația este a minorului ${minor}: a semnat-o minorul, pentru el, și ${parent}, ca părinte sau tutore legal.`
        : `Declarația este a minorului ${minor}: a semnat-o minorul, pentru el, și tu, ca părinte sau tutore legal. Copia este pentru amândoi.`,
    /**
     * Who sends it, and the notice (§323); the address follows the sentence. Neutral since §419: the
     * registration may be somebody else's made with this address — a child's, a family member's (§389).
     */
    privacyFooter: (club: string) => `Primești acest mesaj de la ${club} pentru o înscriere făcută cu această adresă de e-mail. Cum folosim datele:`,
    /** The same for "registration is open" (§146), which answers a request, not a registration. */
    privacyFooterInterest: (club: string) =>
      `Primești acest mesaj de la ${club} pentru că ai cerut să fii anunțat. Cum folosim datele tale:`,
    /** «Vin!» (§811): the person typed their address under the answer on an event's page; the club sends this once. */
    privacyFooterRsvp: (club: string) =>
      `Primești acest mesaj de la ${club} pentru că cineva a scris această adresă la „Vin și eu!” pe pagina unui eveniment. Cum folosim datele tale:`,
    /** An invitation (§647): the club typed the name and the address to send it; nobody asked yet. */
    privacyFooterInvitation: (club: string) =>
      `Primești acest mesaj pentru că ${club} ți-a trecut numele și adresa ca să te invite la acest eveniment. Cum folosim datele tale:`,
    /** A volunteer's sign-up (§754): the person offered on the event's page; no registration behind it. */
    privacyFooterVolunteer: (club: string) =>
      `Primești acest mesaj de la ${club} pentru că te-ai oferit, pe site-ul clubului, să ajuți ca voluntar. Cum folosim datele tale:`,
    /** The volunteer agreement (§758): whether the person offered on the page or an organizer entered them, they are on the list. */
    privacyFooterVolunteerAgreement: (club: string) =>
      `Primești acest mesaj de la ${club} pentru că ești pe lista voluntarilor unui eveniment al clubului. Cum folosim datele tale:`,
    /** The guardian's link (§768): the guardian is not on any list — somebody named them as the parent or guardian of a volunteer under eighteen. */
    privacyFooterGuardian: (club: string) =>
      `Primești acest mesaj de la ${club} pentru că cineva te-a trecut ca părinte sau tutore al unui voluntar sub 18 ani la un eveniment al clubului. Cum folosim datele tale:`,
    /** The club's invitation to volunteer (§820): the club typed the address to send it; nobody asked yet. */
    privacyFooterVolunteerInvitation: (club: string) =>
      `Primești acest mesaj de la ${club} pentru că ți-a trecut adresa ca să te invite voluntar la unul dintre evenimentele sale. Cum folosim datele tale:`,
    /** The same for a group run's self-declaration (§393): signed on a page, no registration behind it. */
    privacyFooterDeclaration: (club: string) =>
      `Primești acest mesaj de la ${club} pentru că ai semnat o declarație pe site-ul clubului. Cum folosim datele tale:`,
    /** The same for the newsletter (§445): a consent the person gave, withdrawn from the link above. */
    privacyFooterNewsletter: (club: string) =>
      `Primești acest mesaj de la ${club} pentru că ai cerut noutățile clubului pe această adresă. Te dezabonezi oricând din linkul de mai sus. Cum folosim datele tale:`,
  },
  en: {
    hi: (name: string) => `Hi ${name},`,
    moreLinks: {
      event: "The event's page",
      rules: "The event's rules",
      schedule: "The event's programme",
      manage: "My registrations",
      events: "All our events",
      contact: "Write to us",
      facebook: `${CLUB_NAME} on Facebook`,
      instagram: `${CLUB_NAME} on Instagram`,
    },
    verify: {
      subject: (d: TemplateData) => `Confirm your address — ${d.eventTitle ?? "the event"}`,
      body: (d: TemplateData) => [
        "Press the button to confirm your address. If there is still a place, you then sign the declaration and get your QR code.",
        `We have received a registration for ${d.eventTitle ?? "an event"} in the name of ${d.participantName}, sent with this email address.`,
        `The link is valid for **${d.confirmationHours ?? hoursPhrase("en", DEFAULT_DEADLINES.confirmationHours)}**; without a confirmation, the registration expires.`,
        `The details in this registration were sent to us by whoever filled in the form with this address. If that was not ${d.participantName}, show them this message: how we use the details is in the privacy notice, linked at the end of this message. If ${d.participantName} does not want to take part, do not confirm: the registration lapses by itself.`,
        "If you did not request this registration, you can ignore this message.",
      ],
      action: "Confirm your email",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0], quiet: b.slice(3) }),
    },
    completeDeclaration: {
      subject: (d: TemplateData) =>
        d.confirmLater
          ? `You are registered — confirm your participation by ${d.holdExpiresAtFormatted ?? "the deadline"}`
          : "A place is waiting — sign the declaration",
      body: (d: TemplateData) => [
        d.confirmLater
          ? `Your place at ${d.eventTitle ?? "the event"} is held. Your registration is complete only once you **sign the declaration of own responsibility**. ${d.windowOpen ? "Sign now, from the link below." : `You can sign now, from the link below, or when we remind you ${d.confirmationOpens ? `${d.confirmationOpens} before the start` : "before the start"}.`}`
          : `A place at ${d.eventTitle ?? "the event"} is held for you. The registration is complete only with the **signed declaration of own responsibility** — read and sign it from the link below.`,
        d.releasesAtDeadline && d.releaseDeadlineFormatted
          ? `${d.holdEndsBeforeRelease && d.holdExpiresAtFormatted ? `If a waiting list forms, the place is held for you until **${d.holdExpiresAtFormatted}**. ` : ""}If you do not sign by **${d.releaseDeadlineFormatted}**, the place is released and no longer held for you.`
          : `If you do not get to it online, you sign the declaration on paper at the registration desk on race day, before picking up your number.${d.holdExpiresAtFormatted ? ` If a waiting list forms, the place is held for you until **${d.holdExpiresAtFormatted}**; sign before then.` : ""}`,
      ],
      action: "Sign the declaration",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0] }),
      links: (d: TemplateData) => (d.eventRulesUrl ? [{ label: "The event's rules", url: d.eventRulesUrl }] : []),
    },
    waitlistJoined: {
      subject: "You're on the waiting list",
      body: (d: TemplateData) => [
        d.waitlistResent
          ? `We are sending this again: you are still on **the waiting list** for ${d.eventTitle ?? "the event"}. ${organizersGiveThePlaces(d) ? "The organizers give out the places one at a time: we will write to you when we can give you a place." : "We'll let you know if a place opens up."}`
          : d.waitlistByHand
            ? `At ${d.eventTitle ?? "the event"}, the organizers give out the places one at a time: we have put you on **the waiting list** and will write to you when we can give you a place.`
            : `${d.eventTitle ?? "The event"} is full right now, so we added you to **the waiting list**. ${organizersGiveThePlaces(d) ? "The organizers give out the places one at a time: we will write to you when we can give you a place." : "We'll let you know if a place opens up."}`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    waitlistSpotOffer: {
      subject: "A place has opened up for you",
      body: (d: TemplateData) => [
        d.holdExpiresAtFormatted
          ? `A place has opened up at ${d.eventTitle ?? "the event"}. It is yours if you sign the self-declaration by **${d.holdExpiresAtFormatted}** (you have **${d.offerHours ?? hoursPhrase("en", DEFAULT_DEADLINES.offerHours)}**); after that, ${d.offerPassesOnItsOwn === false ? "the organizers may give the place to someone else" : "the place passes to the next person on the waiting list"}.`
          : `A place has opened up at ${d.eventTitle ?? "the event"}. You have **${d.offerHours ?? hoursPhrase("en", DEFAULT_DEADLINES.offerHours)}** from the offer to sign the self-declaration; after that, ${d.offerPassesOnItsOwn === false ? "the organizers may give the place to someone else" : "the place passes to the next person on the waiting list"}.`,
      ],
      action: "Confirm the place",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0] }),
    },
    eventReminder: {
      subject: "See you soon — the details for race day",
      facts: (d: TemplateData) => eventFacts(d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        `${d.eventTitle ?? "The event"} is coming up. Here is what you need.`,
        ...(d.bibNumber ? [`Your race number: **${d.bibNumber}**.`] : []),
        ...(d.eventChecklist ? [`What to bring: ${d.eventChecklist}`] : []),
        ...(d.checkinCode ? [`At the desk show the QR code below or say the code **${d.checkinCode}**.`] : []),
        // "Can't come? Cancel with the link below" is gone (§558): the button and its sentence say it.
      ],
      // No action of its own (§558): "I can't make it any more" is the reminder's one button, its cancel.
      image: (d: TemplateData) => qrImage("en", d),
      emphasis: (d: TemplateData): Emphasis => ({ highlightLine: eventFacts(d, NO_FACT_LINKS)?.line }),
      links: (d: TemplateData) => [
        ...(d.eventUrl ? [{ label: "The event's page", url: d.eventUrl }] : []),
        ...(d.eventScheduleUrl ? [{ label: "The event's programme", url: d.eventScheduleUrl }] : []),
        ...(d.eventRulesUrl ? [{ label: "The event's rules", url: d.eventRulesUrl }] : []),
        ...(d.eventLinksUrl ? [{ label: "Links and files: on the event's page", url: d.eventLinksUrl }] : []),
      ],
    },
    eventThanks: {
      subject: "Thank you for running with us",
      body: (d: TemplateData) => [
        `Thank you for being at ${d.eventTitle ?? "the event"}. It was good to see you at the start.`,
        ...(d.thanksUrl ? ["The results and the photos are at the link below."] : []),
        // «Tell us how it was» (§676): the button when there are no results, the link under them otherwise.
        ...(d.feedbackUrl ? [d.thanksUrl ? "Will you tell us how it was? It is anonymous and takes a minute: “Tell us how it was”, below." : "Will you tell us how it was? It is anonymous and takes a minute."] : []),
        "See you at the next run.",
      ],
      action: (d: TemplateData) => (d.thanksUrl || !d.feedbackUrl ? "Results and photos" : "Tell us how it was"),
      links: (d: TemplateData) =>
        !d.feedbackUrl
          ? []
          : d.thanksUrl
            ? [{ label: "Tell us how it was", url: d.feedbackUrl }]
            : d.feedbackButtonOtherLanguage
              ? [{ label: "Tell us how it was, in English", url: d.feedbackUrl }]
              : [],
      emphasis: (d: TemplateData, b: readonly string[]): Emphasis => (d.thanksUrl || d.feedbackUrl ? { highlight: [b[1]], actionAfter: b[1] } : { highlight: [b[0]] }),
    },
    declarationSigned: {
      subject: "Your signed declaration",
      body: (d: TemplateData) => [
        `Attached is the declaration of own responsibility you signed for ${d.eventTitle ?? "the event"}${d.signedAtFormatted ? `, on ${d.signedAtFormatted}` : ""}. **Keep it: it is your copy.**`,
        "The race kit is collected **in person, against the identity document** written in the declaration.",
        "If you cannot see the attachment, the same document is at the link below.",
      ],
      action: "Manage your registration",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], quiet: [b[2]] }),
      links: (d: TemplateData) => (d.declarationPdfUrl ? [{ label: "Signed declaration (PDF)", url: d.declarationPdfUrl }] : []),
    },
    bibAssigned: {
      subject: (d: TemplateData) => `Your race number: ${d.bibNumber ?? "—"}`,
      facts: (d: TemplateData) => eventFacts(d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        `You have number **${d.bibNumber ?? "—"}** at ${d.eventTitle ?? "the event"}. Collect it at the desk on race day${d.checkinCode ? `, with the QR code below or by saying the code **${d.checkinCode}**` : ""}.`,
        "If an earlier email gave you a different number, this one replaces it.",
      ],
      action: "See your registration",
      image: (d: TemplateData) => qrImage("en", d),
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
      links: (d: TemplateData) => [...(d.eventUrl ? [{ label: "The event's page", url: d.eventUrl }] : [])],
    },
    declarationArchive: {
      subject: (d: TemplateData) => `Signed declaration: ${d.participantName || "participant"} — ${d.eventTitle ?? "event"}`,
      greeting: () => "Hello,",
      body: (d: TemplateData) => [
        `Attached is the declaration of own responsibility signed by ${d.participantName || "participant"} for ${d.eventTitle ?? "the event"}${d.signedAtFormatted ? `, on ${d.signedAtFormatted}` : ""}.`,
        `The club's archive copy, with the identity document's series and number masked (at most the first two and last two characters remain). Keep it in the club's mailbox for ${archivePeriod("en")} from the event, as the privacy notice says, then delete it from here; the full document is in the event's declarations PDF in the backoffice until ${identityDays("en")} after the event.`,
      ],
    },
    groupRunDeclarationSigned: {
      subject: (d: TemplateData) =>
        `Your self-declaration — ${d.groupRunSeries ? `${d.eventTitle ?? "the group run"} (series)` : (d.eventTitle ?? "the group run")}`,
      body: (d: TemplateData) => [
        d.groupRunSeries
          ? `Attached is the self-declaration you signed for the group run series ${d.eventTitle ?? ""}${d.seriesRhythm ? ` (${d.seriesRhythm})` : ""}${d.signedAtFormatted ? `, on ${d.signedAtFormatted}` : ""}. **Keep it: it is your copy.**`
          : `Attached is the self-declaration you signed for ${d.eventTitle ?? "the group run"}${d.signedAtFormatted ? `, on ${d.signedAtFormatted}` : ""}. **Keep it: it is your copy.**`,
        d.groupRunSeries
          ? `Signing it was optional and **registers you for nothing: come to the run as usual**. The declaration is valid for every run of the series, so you do not sign it again for the next ones; if the organiser approves a new version of the text, the run's page asks you for it again. The club keeps it as long as it is needed for the runs it applies to; if you ask for its withdrawal, it no longer uses it, keeps a copy at most for the limitation period, then deletes it.`
          : `Signing it was optional and **registers you for nothing: come to the run as usual**. The club keeps it as long as it is needed for the runs it applies to; if you ask for its withdrawal, it no longer uses it, keeps a copy at most for the limitation period, then deletes it.`,
      ],
      action: "See it on the run's page",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    groupRunDeclarationArchive: {
      subject: (d: TemplateData) =>
        `Signed declaration (group run): ${d.participantName || "runner"}${d.groupRunMinorName ? ` (for the minor ${d.groupRunMinorName})` : ""} — ${d.groupRunSeries ? `${d.eventTitle ?? ""} (series)` : (d.eventTitle ?? "event")}`,
      greeting: () => "Hello,",
      body: (d: TemplateData) => [
        d.groupRunSeries
          ? `Attached is the self-declaration signed by ${d.participantName || "a runner"} for the group run series ${d.eventTitle ?? ""}${d.seriesRhythm ? ` (${d.seriesRhythm})` : ""}${d.signedAtFormatted ? `, on ${d.signedAtFormatted}` : ""}. It is valid for every run of the series.`
          : `Attached is the self-declaration signed by ${d.participantName || "a runner"} for the group run ${d.eventTitle ?? ""}${d.signedAtFormatted ? `, on ${d.signedAtFormatted}` : ""}.`,
        `The club's archive copy. Keep it in the club's mailbox while the declaration is active, as the privacy notice says. The full declaration is in the backoffice, on the event's page, under “Signed declarations (group run)”, while the declaration is active; when the runner asks for its withdrawal, erase it there, with the reason, and keep this copy for at most ${archivePeriod("en")} from the withdrawal (the general limitation period), then delete it, with its copies; if the runner objects and we have no stronger legitimate reason, delete it sooner.`,
      ],
    },
    clubConfirmationNotice: {
      subject: (d: TemplateData) => `Registration confirmed: ${d.participantName || "participant"} — ${d.eventTitle ?? "event"}`,
      greeting: () => "Hello,",
      body: (d: TemplateData) => [
        `${d.participantName || "A participant"} has confirmed their registration for ${d.eventTitle ?? "the event"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted}` : ""}.${d.bibNumber ? ` Race number: ${d.bibNumber}.` : ""}`,
        "A note for the club: the full list, the filters and the export are in the backoffice, under Registrations. The participant received their own confirmation separately.",
      ],
    },
    staffInvitation: {
      subject: `You are on the ${CLUB_NAME} team`,
      body: (d: TemplateData) => [
        `${d.inviterName || "A colleague"} added you to the team that runs the ${CLUB_NAME} website, as ${d.staffRole ?? "a team member"}.`,
        ...signInStepsWords("en", d, INVITATION_BUTTON.en.team, true),
        "Your account is held by Zitadel, with your name and address; what you do in the backoffice stays in the club's log, under your name, for at most three years. Details in the privacy notice.",
      ],
      action: INVITATION_BUTTON.en.team,
      links: (d: TemplateData) => (d.privacyUrl ? [{ label: "Privacy notice", url: d.privacyUrl }] : []),
    },
    memberInvitation: {
      subject: `You have a ${CLUB_NAME} member account`,
      body: (d: TemplateData) => [
        `${d.inviterName || "A colleague"} made you a ${CLUB_NAME} member account: with it you open the members' area of the website, where the club puts what is for members only.`,
        ...signInStepsWords("en", d, INVITATION_BUTTON.en.member, false),
        d.signInSteps === "code"
          ? "Your account is held by Microsoft Entra, with your address. Details in the privacy notice."
          : "Your account is held by Zitadel, with your name and address. Details in the privacy notice.",
      ],
      action: INVITATION_BUTTON.en.member,
      links: (d: TemplateData) => (d.privacyUrl ? [{ label: "Privacy notice", url: d.privacyUrl }] : []),
    },
    membershipApproved: {
      subject: `You are a ${CLUB_NAME} member`,
      body: () => [
        `The club approved your request: you now have a ${CLUB_NAME} member account.`,
        "You open the members' area the same way you sent the request, with the same email address.",
      ],
      action: INVITATION_BUTTON.en.member,
      links: (d: TemplateData) => (d.privacyUrl ? [{ label: "Privacy notice", url: d.privacyUrl }] : []),
    },
    membershipDeclined: {
      subject: `Your ${CLUB_NAME} membership request`,
      body: () => [
        `The club did not approve your request to become a ${CLUB_NAME} member. We deleted it from the site.`,
        "If you want to know why, or think it is a mistake, write to us. You are always welcome at the runs that are open to everyone.",
      ],
      action: "Write to us",
      links: (d: TemplateData) => (d.privacyUrl ? [{ label: "Privacy notice", url: d.privacyUrl }] : []),
    },
    eventInvitation: {
      subject: (d: TemplateData) =>
        d.invitationForAnother ? `A place for one more person at ${d.eventTitle ?? "the event"}` : `Invitation to ${d.eventTitle ?? "the event"}`,
      greeting: (d: TemplateData) => (d.invitationForAnother ? "Hi," : `Hi ${d.participantName},`),
      body: (d: TemplateData) => (d.invitationForAnother ? invitationForAnotherBody("en", d) : [
        `${CLUB_NAME} invites you to ${d.eventTitle ?? "the event"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted}` : ""}: **we are keeping a place for you**.`,
        ...(d.holdExpiresAtFormatted ? [`The place is yours if you accept the invitation by **${d.holdExpiresAtFormatted}**; after the deadline it is released.`] : []),
        "Press the button below: the registration form opens with your name and address. You fill in the rest and accept the terms; then you receive the email with the declaration, which you sign yourself.",
        "If you were not expecting this email, ignore it: nothing happens.",
      ]),
      action: "Accept the invitation",
      emphasis: invitationEmphasis,
    },
    legalTemplatesChanged: {
      subject: "The legal templates changed: regenerate and approve",
      facts: (d: TemplateData) => legalTemplatesFacts("en", d),
      body: (d: TemplateData) => {
        const w = legalTemplatesWords("en");
        return [
          `The templates of the texts above no longer say what the texts in force say: on «${w.documents}» they show «${w.templateNew}». The texts in force keep their words until the club approves new versions: the platform approves nothing in the club's place.`,
          `What to do: «${w.documents}» → «${w.newVersion}» → «${w.regenerateAll}» (the button below takes you there). One draft is made for each text; open each one, read it and fill in what is left written <…>, in Romanian and in English, then press «${w.approveDrafts}» on «${w.documents}».`,
          `A text that already has a draft waiting shows «${w.draftExists}»: approve it or delete it first, then regenerate it.`,
          "Approve them all in one sitting, not one at a time over several days.",
          lawyerReads("en", d.legalTemplateKeys ?? []),
          `«${w.tasks}» shows the same rows until the texts are approved. This message comes at most once a day, after ${LEGAL_TEMPLATES_DIGEST_CLOCK} ${ZONE_WORDS.en}, with everything still waiting for approval, to every Administrator and Superadministrator.`,
        ];
      },
      action: `${legalTemplatesWords("en").newVersion}: regenerate the texts`,
    },
    unreachableWindowOpened: {
      subject: "The site's name does not resolve: the deadlines are held",
      facts: (d: TemplateData) => (d.unreachableWindow ? { line: windowOpenedFactsLine("en", d.unreachableWindow), links: [] } : undefined),
      body: (d: TemplateData) => windowOpenedBody("en", d.unreachableWindow),
    },
    unreachableWindowClosed: {
      subject: "The site did not answer for a while: deadlines were extended",
      facts: (d: TemplateData) => (d.unreachableWindow ? { line: windowClosedFactsLine("en", d.unreachableWindow), links: notRevivedLinks("en", d.unreachableWindow) } : undefined),
      body: (d: TemplateData) => windowClosedBody("en", d.unreachableWindow),
      action: "Open «Tasks»",
    },
    // The members' shop (§683): to the member, the order received — and how to pay, outside the site.
    shopOrderPlaced: {
      subject: (d: TemplateData) => `Your order has been received: ${shopOrderTitle("en", d.shopOrder)}`,
      facts: (d: TemplateData) => (d.shopOrder ? { line: shopOrderLine("en", d.shopOrder), links: [] } : undefined),
      body: () => [
        "We have received your order from the club's shop. Payment is not made on the site: you pay by bank transfer or in cash, as written below, and the club marks the order paid when it receives the money.",
        "You can see the order in the members' area, under “My orders”; while it is not paid, you can cancel it there.",
      ],
      action: "Open the members' area",
    },
    // …and the payment received, marked by an Administrator.
    shopOrderPaid: {
      subject: (d: TemplateData) => `Your order is paid: ${shopOrderTitle("en", d.shopOrder)}`,
      facts: (d: TemplateData) => (d.shopOrder ? { line: shopOrderLine("en", d.shopOrder), links: [] } : undefined),
      body: () => ["The club has received the payment for your order. An organizer will hand it over to you, at a run or wherever you agree."],
      action: "Open the members' area",
    },
    // To «Cine primește comenzile» (§683): who ordered what; the list, behind the sign-in, has the rest.
    shopOrderClubNotice: {
      subject: (d: TemplateData) => `New order in the shop: ${shopOrderTitle("en", d.shopOrder)} — ${d.shopOrder?.memberName ?? "a member"}`,
      greeting: () => "Hello,",
      facts: (d: TemplateData) => (d.shopOrder ? { line: shopOrderLine("en", d.shopOrder), links: [] } : undefined),
      body: (d: TemplateData) => [
        `${d.shopOrder?.memberName || "A member"} has placed an order in the members' shop.`,
        "The orders, with “Mark paid” and “Mark handed over”, are in the backoffice, under “Shop”, in the top bar. Payment does not go through the site.",
      ],
      action: "Open the orders",
    },
    volunteerReceived: {
      subject: (d: TemplateData) => `We received your offer to volunteer for ${d.eventTitle ?? "the event"}`,
      facts: (d: TemplateData) => volunteerFacts("en", d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        `Thank you! We received your offer to help as a volunteer at ${d.eventTitle ?? "the event"}; what you are willing to do is written above, with the date and place.`,
        ...(d.volunteer?.agreementAttached ? ["The volunteer agreement you accepted is attached as a PDF. Keep it: it is your copy."] : []),
        ...(d.volunteer?.guardianPending
          ? ["Being under 18, you also need a parent's or guardian's consent. We emailed the parent or guardian you named a link; until they give it, the organizers cannot confirm you."]
          : []),
        "What happens next: the organizers choose your role and confirm you. We email you your role, with the date and place, and get in touch by email or phone if anything else is needed. The meeting time and anything else you need to know come from the organizers, before the event. Until then there is nothing for you to do: the offer is not a race registration and holds no place.",
        "On the day of the event you come at the time and place the organizers tell you.",
        `If you did not send the offer, write to us from the contact page and we will delete it; otherwise the organizers keep it at most ${volunteerDays("en")} from the event's start or from the offer, whichever is later.`,
      ],
    },
    volunteerAgreementRequest: {
      subject: (d: TemplateData) => `The volunteer agreement for ${d.eventTitle ?? "the event"}`,
      facts: (d: TemplateData) => volunteerFacts("en", d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        `Thank you for helping as a volunteer at ${d.eventTitle ?? "the event"}! You are on the volunteers' list; your role, or the roles you offered for, are written above.`,
        "Before the event, please read and accept the volunteer agreement: it says the help is unpaid, what the volunteer does and what the club does. Open it with the button below.",
        `The link is valid for **${d.linkLifetime ?? defaultLinkLifetime("en")}** and only for you. If you prefer paper, you can also sign it with the organizers.`,
      ],
      action: "Read and accept the agreement",
    },
    volunteerAgreementAccepted: {
      subject: (d: TemplateData) => `You accepted the volunteer agreement for ${d.eventTitle ?? "the event"}`,
      facts: (d: TemplateData) => volunteerFacts("en", d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        `Thank you! You accepted the volunteer agreement for ${d.eventTitle ?? "the event"}.`,
        ...(d.volunteer?.agreementAttached ? ["The agreement is attached as a PDF. Keep it: it is your copy."] : []),
        "If you did not accept the agreement, write to us from the contact page.",
      ],
    },
    volunteerGuardianRequest: {
      subject: (d: TemplateData) => `Your consent for a young volunteer at ${d.eventTitle ?? "the event"}`,
      greeting: () => "Hello,",
      facts: (d: TemplateData) => volunteerFacts("en", d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        `${d.volunteer?.name ?? "Someone"} offered to volunteer at ${d.eventTitle ?? "the event"} and, being under 18, needs a parent's or guardian's consent. They named you.`,
        "If you are their parent or guardian and you agree, read the volunteer agreement and accept it in your own name with the button below. The agreement says the help is unpaid, what the volunteer does and what the club does.",
        `The link is valid for **${d.linkLifetime ?? defaultLinkLifetime("en")}** and only for you. If you prefer paper, you can also sign the agreement with the organizers.`,
        "If you were not expecting this message, ignore it: without your consent the volunteer is not confirmed.",
      ],
      action: "Read the agreement and give your consent",
    },
    volunteerInvitation: {
      subject: (d: TemplateData) => `We invite you to volunteer at ${d.eventTitle ?? "the event"}`,
      greeting: () => "Hello,",
      body: (d: TemplateData) => {
        const roles = d.volunteerInvitation?.rolesEn ?? [];
        return [
          `${CLUB_NAME} invites you to volunteer at ${d.eventTitle ?? "the event"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted}` : ""}.`,
          ...(roles.length > 0 ? [`We are looking for people for: **${roles.join(", ")}**.`] : []),
          "Press the button below: the volunteers' page opens with your address already written. You choose what you would like to do and fill in the rest; then the organizers give you a role and confirm you.",
          "The invitation is yours alone, and the link works once. If you were not expecting this email, ignore it: nothing happens.",
        ];
      },
      action: "I want to volunteer",
    },
    volunteerClubNotice: {
      subject: (d: TemplateData) => `New volunteer for ${d.eventTitle ?? "the event"}`,
      greeting: () => "Hello,",
      facts: (d: TemplateData) => {
        const line = volunteerClubLine(d, "en");
        return line ? { line, links: [] } : undefined;
      },
      body: (d: TemplateData) => [
        `Someone offered to volunteer at ${d.eventTitle ?? "the event"}; their name, the roles they offered for and what they ticked are written above.`,
        "The offer's state is «Registered» and it has no role yet: give it one, confirm or cancel it on the event's «Volunteers» card (the button below). The address and the telephone number are there, not here.",
      ],
      action: "Open «Volunteers»",
    },
    placesAlert: {
      subject: (d: TemplateData) =>
        d.placesAlert?.stage === "FULL"
          ? `Every place is taken at ${d.eventTitle ?? "the event"}`
          : `Places are running out at ${d.eventTitle ?? "the event"}`,
      facts: (d: TemplateData) => placesAlertFacts("en", d),
      body: (d: TemplateData) => placesAlertBody("en", d),
      action: "Open the registrations",
    },
    unsignedReleased: {
      subject: (d: TemplateData) =>
        (d.unsignedReleased?.released ?? 0) > 0
          ? `The unsigned places were released at ${d.eventTitle ?? "the event"}`
          : `The declaration deadline has passed at ${d.eventTitle ?? "the event"}`,
      facts: (d: TemplateData) => unsignedReleasedFacts("en", d),
      body: (d: TemplateData) => unsignedReleasedBody("en", d),
      action: "Open the registrations",
    },
    volunteerRoleAssigned: {
      subject: (d: TemplateData) => `Your volunteer role at ${d.eventTitle ?? "the event"}`,
      facts: (d: TemplateData) => volunteerFacts("en", d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        (d.volunteer?.roleCount ?? 1) > 1
          ? `Thank you for helping! The organizers have given you several roles at ${d.eventTitle ?? "the event"}: ${d.volunteer?.roleEn ?? "the ones written above"}. The date and place are written above.`
          : `Thank you for helping! The organizers have given you a role at ${d.eventTitle ?? "the event"}: ${d.volunteer?.roleEn ?? "the one written above"}. The date and place are written above.`,
        ...roleTasksLines("en", d.volunteer),
        "The meeting time and anything else you need to know come from the organizers, before the event. If you can no longer come, write to us from the contact page.",
      ],
    },
    volunteerPoint: {
      subject: (d: TemplateData) => `Your volunteer point at ${d.eventTitle ?? "the event"}`,
      facts: (d: TemplateData) => eventFacts(d, { map: "The event's meeting point, on the map", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        d.volunteerPoint && volunteerPointAtStartFinish(d.volunteerPoint)
          ? `Thank you for helping at ${d.eventTitle ?? "the event"}! The organizers have put you at the start–finish: your place is the one written above.`
          : `Thank you for helping at ${d.eventTitle ?? "the event"}! The organizers have put you at a point of the route: the one written above.`,
        "The meeting time and anything else you need to know come from the organizers, before the event. If you can no longer come or cannot find the point, write to us from the contact page.",
      ],
      emphasis: (d: TemplateData): Emphasis => {
        const line = volunteerPointLine("en", d);
        return line ? { highlightLine: line } : {};
      },
    },
    registrationOpened: {
      subject: (d: TemplateData) => `Registration for ${d.eventTitle ?? "the event"} is open`,
      greeting: () => "Hello,",
      facts: (d: TemplateData) => eventFacts(d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        `Registration for ${d.eventTitle ?? "the event"} is open. Register with the button below.`,
        "You are getting this because you asked, on the event's page, to be told when registration opens. It is the only one: your address was deleted from the notification list when it was sent.",
      ],
      action: "Register",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0], quiet: [b[1]] }),
      links: (d: TemplateData) => [
        ...(d.eventUrl ? [{ label: "The event's page", url: d.eventUrl }] : []),
        ...(d.eventRulesUrl ? [{ label: "The event's rules", url: d.eventRulesUrl }] : []),
      ],
    },
    rsvpConfirm: {
      subject: (d: TemplateData) =>
        d.rsvpStage === "counted"
          ? `You're counted for ${d.eventTitle ?? "the event"}`
          : d.rsvpStage === "withdraw"
            ? `Not coming to ${d.eventTitle ?? "the event"} any more?`
            : `Confirm you're coming to ${d.eventTitle ?? "the event"}${d.eventStartsAtFormatted ? ` — ${d.eventStartsAtFormatted}` : ""}`,
      greeting: () => "Hello,",
      facts: (d: TemplateData) => eventFacts(d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) =>
        d.rsvpStage === "counted"
          ? [
              `You are already counted among those coming to ${d.eventTitle ?? "the event"}. If you can't come any more, press the button below and your answer is deleted.`,
              RSVP_NAME_COUNTED.en,
              "You are getting this because someone typed your address under “I'm coming!” on the event's page.",
            ]
          : d.rsvpStage === "withdraw"
            ? [
                `You said you're not coming to ${d.eventTitle ?? "the event"} any more. Press the button below and your answer is deleted.`,
                "If it wasn't you, press nothing: your answer stays as it is.",
              ]
            : [
                `Press the button below to confirm you're coming to ${d.eventTitle ?? "the event"}.`,
                `Without a confirmation we don't count you: someone may have typed your address by mistake. The links are for you only and work once: “Yes, I'm coming” for ${RSVP_CONFIRM_HOURS} hours (at the latest until the start), “I'm not coming” until the start.`,
                "If you didn't type the address or can't come any more, press “I'm not coming” and the answer is deleted.",
              ],
      action: (d: TemplateData) => (d.rsvpStage === "counted" || d.rsvpStage === "withdraw" ? "I'm not coming any more" : "Yes, I'm coming"),
      emphasis: (d: TemplateData, b: readonly string[]): Emphasis =>
        d.rsvpStage === "counted"
          ? { highlight: [b[0]], actionAfter: b[0], quiet: [b[1], b[2]] }
          : d.rsvpStage === "withdraw"
            ? { highlight: [b[0]], actionAfter: b[0], quiet: [b[1]] }
            : { highlight: [b[0]], actionAfter: b[0], quiet: [b[1], b[2]] },
      links: (d: TemplateData) => [...(d.eventUrl ? [{ label: "The event's page", url: d.eventUrl }] : [])],
    },
    registrationConfirmed: {
      subject: "Your registration is confirmed",
      facts: (d: TemplateData) => eventFacts(d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        `Your registration for ${d.eventTitle ?? "the event"} is confirmed. See you there!`,
        ...(d.bibNumber ? [confirmedNumberLine("en", d.bibNumber)] : []),
        ...(d.checkinCode ? [confirmedCodeLine("en", d.checkinCode)] : []),
        ...(d.eventChecklist ? [`What to bring: ${d.eventChecklist}`] : []),
        "Below: your registration, “I can't make it any more” and the event's page.",
      ],
      emphasis: (d: TemplateData, b: readonly string[]): Emphasis => ({
        highlight: [...(d.bibNumber ? [confirmedNumberLine("en", d.bibNumber)] : []), ...(d.checkinCode ? [confirmedCodeLine("en", d.checkinCode)] : [])],
        quiet: [b[b.length - 1]],
      }),
      action: "See your registration",
      image: (d: TemplateData) => qrImage("en", d),
      // "I can't make it any more" is the button under the action now (§558), no longer a line of this list.
      links: (d: TemplateData) => [
        // The list switch, worded by the row (§143): the answer given on the form, reversible here.
        ...(d.listConsentUrl
          ? [{ label: d.listed === false ? "I want to appear on the participants & results list" : "I do not want to appear on the participants & results list", url: d.listConsentUrl }]
          : []),
        ...(d.eventUrl ? [{ label: "The event's page", url: d.eventUrl }] : []),
        ...(d.eventScheduleUrl ? [{ label: "The event's programme", url: d.eventScheduleUrl }] : []),
        ...(d.eventRulesUrl ? [{ label: "The event's rules", url: d.eventRulesUrl }] : []),
        ...(d.eventLinksUrl ? [{ label: "Links and files: on the event's page", url: d.eventLinksUrl }] : []),
        ...(d.declarationPdfUrl ? [{ label: "The declaration you signed (PDF)", url: d.declarationPdfUrl }] : []),
      ],
    },
    registrationCancelled: {
      subject: (d: TemplateData) => `The registration${d.participantName ? ` for ${d.participantName}` : ""} at ${d.eventTitle ?? "the event"} has been cancelled`,
      body: (d: TemplateData) => [
        `The registration${d.participantName ? ` for ${d.participantName}` : ""} at ${d.eventTitle ?? "the event"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted},` : ""} **has been cancelled**.`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    declarationHoldExpired: {
      subject: (d: TemplateData) => `${d.participantName ? `The place for ${d.participantName}` : "Your place"} at ${d.eventTitle ?? "the event"} has expired`,
      body: (d: TemplateData) => [
        `Your place at ${d.eventTitle ?? "the event"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted},` : ""} **has expired**: the declaration was not signed in time.`,
      ],
      action: (d: TemplateData) => (d.holdLapsedNext === "register" ? "Register again" : "Join the waiting list"),
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    // Never queued, its words left as they were: the Romanian entry above says why (§908).
    waitlistOfferExpired: {
      subject: "The time to confirm your place has expired",
      body: (d: TemplateData) => [
        `The time available to confirm the place that opened up at ${d.eventTitle ?? "the event"} **has expired**. **You remain on the waiting list** and we'll let you know if another place opens up.`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    registrationManageLink: {
      subject: "Your registration management link",
      body: () => ["Here is the link to view or cancel your registration."],
      action: "Manage your registration",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0] }),
    },
    profileManageLink: {
      subject: `Your registrations at ${CLUB_NAME}`,
      body: (d: TemplateData) => [
        "Here is the link to every active registration of yours: the state of each, the access code and QR for race day, and the option to withdraw.",
        `The link is valid for **${d.linkLifetime ?? defaultLinkLifetime("en")}** and only for you.`,
      ],
      action: "See my registrations",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0] }),
    },
    registrationStateNotice: {
      subject: "Your registration status",
      body: (d: TemplateData) => [
        `Your registration for ${d.eventTitle ?? "the event"} currently has this status: **${d.currentStatus ?? "unknown"}**.`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    // «Schimbă adresa»: the Romanian entries above say what each one is for.
    registrationAddressRemoved: {
      subject: (d: TemplateData) => `The email address of the registration at ${d.eventTitle ?? "the event"} has been changed`,
      body: (d: TemplateData) => [
        `The organizers changed the email address of the registration${d.participantName ? ` for ${d.participantName}` : ""} at ${d.eventTitle ?? "the event"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted}` : ""}. **From now on, the emails about this registration go to another address.**`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    registrationAddressAdded: {
      subject: (d: TemplateData) => `From now on you receive the emails of the registration at ${d.eventTitle ?? "the event"}`,
      body: (d: TemplateData) => [
        `The organizers put this email address on the registration${d.participantName ? ` for ${d.participantName}` : ""} at ${d.eventTitle ?? "the event"}${d.eventStartsAtFormatted ? `, ${d.eventStartsAtFormatted}` : ""}. **From now on, the emails about this registration come here.**`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    listConsentRecorded: {
      subject: (d: TemplateData) => `By name on the participant list at ${d.eventTitle ?? "the event"}`,
      body: (d: TemplateData) => [
        d.guardianName
          ? `At the race-number pick-up desk${d.eventTitle ? ` of ${d.eventTitle}` : ""} you asked for **${d.participantName ?? "the participant"} to appear by name on the participant list and in the results**.`
          : `At the race-number pick-up desk${d.eventTitle ? ` of ${d.eventTitle}` : ""} you asked to appear **by name on the participant list and in the results**.`,
      ],
      action: "I do not want to appear on the participants & results list",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    eventUpdateNotice: {
      subject: (d: TemplateData) => `Updated details for ${d.eventTitle ?? "the event"}`,
      facts: (d: TemplateData) => eventFacts(d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        `The organizers have updated the details of ${d.eventTitle ?? "the event"}, which you are registered for.`,
        "Your registration stays valid and **there is nothing you need to do**. If the new date or place does not suit you, withdraw from “My registrations” (the link below) so the place goes to someone else. The latest details are on the event's page.",
      ],
      action: "See the event's page",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
      links: (d: TemplateData) => (d.myRegistrationsUrl ? [{ label: "My registrations (we email you the link)", url: d.myRegistrationsUrl }] : []),
    },
    eventCancelled: {
      subject: (d: TemplateData) => (d.eventTitle ? `“${d.eventTitle}” has been cancelled` : "The event has been cancelled"),
      body: (d: TemplateData) => [
        `We are sorry: ${d.eventTitle ? `“${d.eventTitle}”` : "the event"}${d.eventStartsAtFormatted ? `, planned for ${d.eventStartsAtFormatted},` : ""} **has been cancelled**.`,
        "Your registration stays with us as a record, and **there is nothing you need to do**: you do not need to cancel it.",
        `For questions, write to us from the contact page (the “Write to us” link below)${d.replyTo ? " or reply to this email" : ""}.`,
      ],
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]] }),
    },
    organizerMessage: {
      subject: (d: TemplateData) => organizerSubject(d, d.eventTitle ? `A message about ${d.eventTitle}` : "A message about the event you registered for"),
      facts: (d: TemplateData) => eventFacts(d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        d.eventTitle
          ? `A message from the organizers of ${d.eventTitle}, which you registered for:`
          : "A message from the organizers of the event you registered for:",
      ],
      action: "See the event's page",
      image: (d: TemplateData) => organizerQrImage("en", d),
      emphasis: (d: TemplateData): Emphasis => organizerQrEmphasis("en", d),
      links: (d: TemplateData) => (d.myRegistrationsUrl ? [{ label: "My registrations (we email you the link)", url: d.myRegistrationsUrl }] : []),
    },
    registerAnotherPerson: {
      subject: (d: TemplateData) =>
        d.addressAtCap
          ? `Your address already has the most registrations allowed for ${d.eventTitle ?? "the event"}`
          : d.familyEntryGone
            ? `The request to register one more person for ${d.eventTitle ?? "the event"} has lapsed`
            : `Registering one more person for ${d.eventTitle ?? "the event"}?`,
      greeting: () => "Hello,",
      body: (d: TemplateData) =>
        d.addressAtCap
          ? [
              `The registration form for ${d.eventTitle ?? "the event"} was sent again with this address and another name. **We registered nobody**: one email address may register at most ${peoplePhrase("en", d.addressCap)} for an event, and yours already has.`,
              "For one more person, use their own email address. If someone on your address is no longer coming, cancel their registration from the link in their confirmation or from “My registrations”, and the place on the address is freed.",
              "If you did not send the form, you can ignore this message: nothing has changed.",
            ]
          : d.familyEntryGone
            ? [
                `The registration form for ${d.eventTitle ?? "the event"} was sent again with this address, for another person, but the request has lapsed: it was already confirmed or it expired, and the details sent have been deleted.`,
                "If the person is not registered yet, send the form again with their full name and birth date: you will get a new email with a button to confirm.",
                "If you did not send the form, you can ignore this message: nothing has changed.",
              ]
            : [
              "The form was sent again with this address, for another person — we have not registered them yet: confirm with the first button or decline with the second.",
              "If you did not send the form, ignore this message: nobody is registered, and the details are deleted when the link expires.",
              "Register someone only with their agreement, and tell them how we use their details: the privacy notice is at the link at the end of this message.",
            ],
      action: "I confirm I am registering another person",
      emphasis: (d: TemplateData, b: readonly string[]): Emphasis => anotherPersonEmphasis(d, b),
    },
    /**
     * The newsletter's one message to an address left in the contact page's pop-up (§445): the
     * double opt-in's link, or — for an address already subscribed — the link to its own page, and
     * nothing changed. To an address, not a person: the greeting names nobody.
     */
    newsletterConfirm: {
      subject: (d: TemplateData) => (d.newsletterAlready ? `Your subscription to ${CLUB_NAME}'s news` : `Confirm your subscription to ${CLUB_NAME}'s news`),
      greeting: () => "Hello,",
      body: (d: TemplateData) =>
        d.newsletterManageRequest
          ? [
              "Someone — probably you — asked, on our contact page, for the link to this address's subscription to the club's news.",
              "With the button below you unsubscribe from everything or change your topics. If it was not you, ignore this email: the subscription stays as it is.",
            ]
          : d.newsletterAlready
          ? [
              "Someone — probably you — asked again, on our contact page, for the club's news at this address. **You are already subscribed**, so nothing has changed.",
              "The button below shows the topics you chose; you can change them there or unsubscribe.",
            ]
          : [
              "You asked, on our contact page, to receive the club's news at this address.",
              "Confirm your subscription with the button below. Until you do we send you nothing else, and if you do not, the address is deleted.",
            ],
      action: (d: TemplateData) => (d.newsletterAlready ? "See my subscription" : "Confirm my subscription"),
      emphasis: (d: TemplateData, b: readonly string[]): Emphasis => newsletterConfirmEmphasis(d, b),
    },
    /** A newsletter the club wrote (§445): its own subject and body, the link to choose topics or unsubscribe. */
    newsletter: {
      subject: (d: TemplateData) => d.newsletterSubject ?? `News from ${CLUB_NAME}`,
      greeting: () => "Hello,",
      body: () => [],
    },
    /** "A new event is on the calendar" (§445), from the maintenance job, to the subscribers of its topics. */
    newEventAlert: {
      subject: (d: TemplateData) => (d.eventTitle ? `New on the calendar: ${d.eventTitle}` : "A new event on the club's calendar"),
      greeting: () => "Hello,",
      facts: (d: TemplateData) => eventFacts(d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        `${d.eventTitle ?? "A new event"} is now on the club's calendar. Everything about it — the programme, the route and, where there is one, the registration — is on its page.`,
      ],
      action: "See the event",
      emphasis: (d: TemplateData): Emphasis => ({ highlightLine: eventFacts(d, NO_FACT_LINKS)?.line }),
    },
    /** «Coming tomorrow?» (§818): the English half of `rsvpAsk` above. */
    rsvpAsk: {
      subject: (d: TemplateData) => `Coming to ${d.eventTitle ?? "the event"} ${d.rsvpAskDay ?? "tomorrow"}?`,
      greeting: () => "Hello,",
      facts: (d: TemplateData) => eventFacts(d, { map: "Map of the meeting point", strava: "The event on Strava" }),
      body: (d: TemplateData) => [
        `Are you coming to ${d.eventTitle ?? "the event"} ${d.rsvpAskDay ?? "tomorrow"}? Press “I'm coming”, then “Yes, I'm coming” on the page that opens — no account.`,
        "“Yes, I'm coming” counts you among those coming. “I'm not coming” counts you out and we don't ask again for this event; you can answer differently, from the event's page, until the start.",
        "The links are for you only and work once.",
      ],
      action: "I'm coming",
      emphasis: (_d: TemplateData, b: readonly string[]): Emphasis => ({ highlight: [b[0]], actionAfter: b[0], quiet: [b[1], b[2]] }),
      links: (d: TemplateData) => [...(d.eventUrl ? [{ label: "The event's page", url: d.eventUrl }] : [])],
    },
    /** The newsletter's own lines (§445), which the platform adds whoever wrote the words above them. */
    newsletterWords: {
      topics: (topics: string) => `You receive the club's news about: ${topics}.`,
      link: (lifetime: string) => `The link is valid for ${lifetime} and can be used once. If you did not ask for this, ignore this message.`,
      manage: "Choose what you receive, or unsubscribe",
      // §823: the question to someone who answered “I'm coming!” before: why it came, and the way out for the whole series.
      answerer: "We write because you answered “I'm coming!” at an earlier event of the same series. If you do not want to be asked again, press the link below: we will never ask you again for this series.",
      refuse: "Don't ask me again for this series",
      stopAsk: "Stop the “Coming?” emails",
    },
    noticeWords: {
      place: (d: TemplateData) => (d.eventLocationName ? `The meeting point is now: ${d.eventLocationName}.` : "The meeting point has changed — it is on the event's page."),
      time: (d: TemplateData) =>
        d.eventStartsAtFormatted
          ? `The date and time are now: ${d.eventStartsAtFormatted}${d.eventRaceStartsAtFormatted ? `; the race starts at ${d.eventRaceStartsAtFormatted}` : ""}.`
          : "The date or the time has changed — it is on the event's page.",
      programme: (d: TemplateData) =>
        d.eventProgramme?.length ? `The updated programme: ${d.eventProgramme.join("; ")}.` : "The programme has changed — it is on the event's page.",
      reinstated: () => "The event is no longer cancelled: it is going ahead.",
      noteLabel: "A message from the organizers:",
      reasonLabel: "The reason:",
      messageLabel: "A message from the club:",
    },
    closing: "Happy running,",
    /** In front of a message re-sent because the form was filled in again (§235, §286). */
    alreadyRegistered: (bib?: number | string | null) =>
      bib
        ? `We are glad you are keen! __You are already registered__ for this event, with number **${bib}** — no second registration was created. Below is the one you have.`
        : "We are glad you are keen! __You are already registered__ for this event, so no second registration was created — below is the registration you already have.",
    /** «Night run» on a group run (the owner calls a run a run, not an "event"), «Night event» otherwise. */
    nightEvent: (night: NightReminderLine) => {
      const label = night.isGroupRun ? "Night run" : "Night event";
      if (!night.sunset) return `${label}: bring a headlamp.`;
      const start = night.start ? `starts at ${night.start}, ` : "";
      if (night.sunrise) return `${label}: ${start}before sunrise at ${night.sunrise}. Bring a headlamp.`;
      if (night.after) return `${label}: ${start}after the ${night.sunset} sunset. Bring a headlamp.`;
      const end = night.end ? (night.endSource === "programme" ? `, the programme's last row at ${night.end}` : `, ends at ${night.end}`) : "";
      return `${label}: ${start}sunset at ${night.sunset}${end}. Bring a headlamp.`;
    },
    addressCapLine: (cap: number) => `One email address may register at most ${peoplePhrase("en", cap)} for an event.`,
    familyFacts: (f: FamilyFactsInput): FamilyFact[] => [
      ...(f.event ? [{ label: "The event", value: [{ text: f.when ? `${f.event}, ${f.when}` : f.event, bold: true }] }] : []),
      { label: "Already registered with this address", value: [{ text: f.registered.length > 0 ? f.registered.join(", ") : "nobody at the moment", bold: true }] },
      { label: "The person in the form", value: [{ text: f.name, bold: true }] },
      ...(formatBirthDate(f.birthDate, "en") ? [{ label: "Date of birth", value: [{ text: formatBirthDate(f.birthDate, "en"), bold: true }] }] : []),
      { label: "What happens if you press", value: [{ text: "they get their own place", bold: true }, { text: ", their own email with the declaration and their own QR code, at this address" }] },
      { label: "Deadline", value: [{ text: "the link is valid for " }, { text: f.hours, bold: true }, { text: " and can be used once" }] },
      ...(f.cap !== undefined
        ? [{ label: "The limit", value: [{ text: "at most " }, { text: peoplePhrase("en", f.cap), bold: true }, { text: " per address, for an event" }] }]
        : []),
    ],
    familySitting: {
      subject: (d: TemplateData) => `Family registration: ${peoplePhrase("en", d.familySittingPeople?.length ?? 1)} for ${d.eventTitle ?? "the event"}`,
      lead: (count: number) =>
        count <= 1
          ? "One button: you confirm the address and the registration, then, if there is still a place, sign the declaration."
          : `One button: you confirm the address and the ${count} registrations, then sign, one by one, the declarations of those who still have a place.`,
      earlier: "This email covers everybody: the button below also confirms the registration from the earlier email.",
      heading: (people: ReadonlyArray<FamilySittingPerson>, reservedUntil: string | undefined): string => {
        const names = joinNames("en", people.map((person) => firstNameOf(person.name)));
        const reserved = people.filter((person) => person.place === "reserved").length;
        const waiting = people.filter((person) => person.place === "waitlist").length;
        const parts = [
          ...(reserved > 0 ? [`${reserved === 1 ? "one place reserved" : `${reserved} places reserved`}${reservedUntil ? ` ${reservedUntil}` : ""}`] : []),
          ...(waiting > 0 ? [`${waiting === 1 ? "one person" : `${waiting} people`} on the waiting list`] : []),
        ];
        return `Family registration: ${names}${parts.length > 0 ? ` — ${parts.join(", ")}` : ""}.`;
      },
      facts: (f: FamilySittingFactsInput): FamilyFact[] => [
        ...(f.event ? [{ label: "The event", value: [{ text: f.when ? `${f.event}, ${f.when}` : f.event, bold: true }] }] : []),
        ...f.people.map((person, index) => ({
          label: `Person ${index + 1} of ${f.people.length}`,
          value: [
            { text: person.name, bold: true },
            ...(formatBirthDate(person.birthDate, "en") ? [{ text: ", date of birth " }, { text: formatBirthDate(person.birthDate, "en"), bold: true }] : []),
            ...(person.place === "reserved"
              ? [{ text: " — " }, { text: `place reserved${f.reservedUntil ? ` ${f.reservedUntil}` : ""}`, bold: true }]
              : person.place === "waitlist"
                ? [{ text: " — " }, { text: "on the waiting list", bold: true }, { text: ", once confirmed" }]
                : []),
          ],
        })),
        ...(f.registeredStates && f.registeredStates.length > 0
          ? [
              {
                label: "Already registered with this address",
                value: f.registeredStates.flatMap((person, index) => [
                  ...(index > 0 ? [{ text: "; " }] : []),
                  { text: person.name, bold: true },
                  { text: ` — ${EARLIER_STATE_WORDS.en[person.state]}` },
                ]),
              },
            ]
          : f.registered.length > 0
            ? [{ label: "Already registered with this address", value: [{ text: f.registered.join(", "), bold: true }] }]
            : []),
        { label: "Deadline", value: [{ text: "the link is valid for " }, { text: f.hours, bold: true }, { text: " and can be used once" }] },
        ...(f.cap !== undefined
          ? [{ label: "The limit", value: [{ text: "at most " }, { text: peoplePhrase("en", f.cap), bold: true }, { text: " per address, for an event" }] }]
          : []),
      ],
      body: (): string[] => [
        "Someone on the list should not be registered? Once confirmed, withdraw them from “All my registrations” and their place is freed.",
        "If you did not send the form, ignore this message: nobody is confirmed, the reserved places are freed by themselves, and the details are deleted.",
        "Only register someone with their consent, and tell them how we use their data: the privacy notice is at the link at the end of this message.",
      ],
      action: (count: number) => `Confirm and sign the declarations (${count})`,
      mine: "All my registrations",
    },
    familyConfirmed: {
      subject: (d: TemplateData) => `Confirmed: ${peoplePhrase("en", d.familyConfirmed?.length ?? 1)} for ${d.eventTitle ?? "the event"}`,
      body: (d: TemplateData): string[] => [
        d.clubCopy
          ? `Everybody below is registered for ${d.eventTitle ?? "the event"}; under each name, the race number.`
          : `Everybody below is registered for ${d.eventTitle ?? "the event"}; under each name, the number, the code and the QR code to show at the desk.`,
        ...(d.eventChecklist ? [`What to bring: ${d.eventChecklist}`] : []),
      ],
      words: {
        number: "Race number",
        noNumber: "no number yet",
        code: "Desk code",
        qr: "QR code",
      },
      action: "All my registrations",
    },
    familyDecline: "I am not registering this person",
    rsvpNo: "I'm not coming",
    /** Under “I'm not coming” (§827), before the answer is counted: see the Romanian note. */
    rsvpNameNote: "After “Yes, I'm coming”, the “I'm not coming” link also lets you show or hide your name; your answer goes only if you press “I'm not coming any more” on its page.",
    rsvpShownName: (name: string) => `If you press “Yes, I'm coming”, the name “${name}” will show on the event's page: whoever typed the address ticked that they want their name to show. If you don't, press “I'm not coming”.`,
    rsvpShownMember: (name: string, mark: string) => `If you press “Yes, I'm coming”, the name “${name}” will show with the mark ${mark}: whoever typed the address ticked that you are a member. If you don't, press “I'm not coming”.`,
    cannotCome: {
      label: "I can't make it any more",
      note: "Your place goes to someone else.",
    },
    reconfirm: {
      label: "I'm coming",
      note: "Tells us you are coming, so we know who to expect at the start.",
    },
    signDeclaration: {
      label: "Sign the declaration",
      note: "You have not signed the declaration of own responsibility yet: your registration is complete only once you sign it.",
    },
    routeGpx: {
      attached: "The route is attached to this email as a GPX file. You can also download it here:",
      linkOnly: "Download the route as a GPX file here:",
    },
    anotherPersonHint: "If you want to register someone else, send the form with that person's full name and birth date.",
    /** In front of the verification email re-sent by itself (§653): why it came, and that the deadline did not move. */
    confirmationRetry: (deadline: string) =>
      `We have not received your address confirmation yet, so we are sending you the link again. The deadline runs from the first email: **${deadline}**.`,
    sameBirthDateHint:
      "Two people born on the same day cannot both be registered from one email address through the form. For a twin, send the form from another email address, or reply to this email and we will register them.",
    /** After the body of a declaration request, on an address with more to sign (§471): the one link signs them all. */
    familyToSign: (names: readonly string[]) =>
      `The declarations of ${names.join(", ")} on this address are waiting for a signature too. You can sign them all from this link, one after the other: one person per step.`,
    waitlistPosition: (standing: WaitlistStandingLine) => waitlistPositionLine("en", standing),
    cancelledReleased: (name: string, fromWaitlist: boolean) =>
      fromWaitlist ? `${name || "The person"} is no longer on the waiting list.` : "The place has been released.",
    holdLapsed: (deadline: string | undefined, toWaitlist: boolean, atDeadline = false) =>
      atDeadline
        ? `The deadline to sign the declaration was ${deadline ?? "missed"}. The places of those who had not signed by then were released, so your place is no longer held.`
        : `The deadline to sign was ${deadline ?? "missed"}. ${toWaitlist ? "Somebody was waiting for a place, so yours has been released." : "Somebody else asked for a place, so yours has been released."}`,
    holdLapsedNext: (next: HoldLapsedNext) =>
      next === "register"
        ? "If you still want to come, you can register again: there are places free."
        : next === "waitlist"
          ? "If you still want to come, you can join the waiting list."
          : next === "paused"
            ? "Registration on the site is closed for now. If you still want to come, write to us from the contact page."
            : next === "offersOnly"
              ? "The organizers hand out the remaining places themselves: you cannot register directly on the site. If you still want to come, write to us from the contact page."
              : "Nothing more can be done online. If places are left on the day of the event, the registration desk gives them out.",
    verifyCoversFamily: (others: ReadonlyArray<{ name: string; state: FamilyEarlierState }>) =>
      `Also registered on this address: ${others.map((other) => `${other.name} (${EARLIER_STATE_WORDS.en[other.state]})`).join(", ")}. The button above confirms the address for everybody waiting for it.`,
    cancelledOthers: (others: ReadonlyArray<{ name: string; state: FamilyEarlierState }>) =>
      `Still registered on this address: ${others.map((other) => `${other.name} (${EARLIER_STATE_WORDS.en[other.state]})`).join(", ")}.`,
    cancelReason: (kind: RegistrationCancelReasonKind, text: string | undefined) =>
      `Cancellation reason: ${CANCEL_REASON_WORDS.en[kind]}${kind === "OTHER" && text ? ` — “${text}”` : ""}.`,
    refusedByClub: (ground: string) =>
      `The club refused this registration. The ground: “${ground}”.`,
    termsLink: "Terms and conditions",
    footer: "Reply to this email with questions.",
    volunteerContact: (contacts: string) => `Questions about volunteering? ${contacts}`,
    volunteerPointWords: {
      line: (event: string, point: string) => `Your point at ${event}: ${point}`,
      startFinishLine: (name: string) => `You are at the start–finish: ${name}`,
      whereLabel: "Where the point is",
      mapOpen: "Open on the map",
      volunteerNoteLabel: "Note for the volunteers",
      noteLabel: "Good to know at this point",
      roles: (roles: string, several: boolean) => `${several ? "Your roles" : "Your role"}: ${roles}.`,
      pictureAlt: "The volunteers' plan drawn on the route",
      pictureOpen: (number: number, of: number) => (of > 1 ? `Open picture ${number} of ${of} of the plan (the whole of it)` : "Open the volunteers' plan (the whole picture)"),
      pictureText: (number: number, of: number) => (of > 1 ? `The volunteers' plan, picture ${number} of ${of}` : "The volunteers' plan on the route, as a picture"),
      linksLabel: "The plan's maps and links",
    },
    clubCopy: {
      subject: "[Club copy] ",
      note: "Club copy of the message sent to the participant. The personal links, the QR code and the attachments have been removed.",
      bulkNote: (count: number) =>
        `Club copy of the message sent to ${participantsPhrase("en", count)}, each in the language of their registration. The recipients' names are not included, and the personal links have been removed.`,
      /** A newsletter's or a new-event alert's one copy (§445): how many subscribers, and no address. */
      subscribersNote: (count: number) =>
        `Club copy of the message sent to ${subscribersPhrase("en", count)} to the news, each in the language they chose. The recipients' addresses are not included, and the personal unsubscribe link has been removed.`,
    },
    hello: "Hello,",
    guardianIntro: (participant: string) => `This message is about the registration you made, as parent or guardian, for ${participant}.`,
    minorSigners: (participant: string, both: boolean) =>
      both
        ? `You both sign the declaration, you as parent or guardian and ${participant}, each with your own identity document; keep both to hand.`
        : `You sign the declaration as parent or guardian for ${participant}.`,
    answersToComplete: "On the page the link opens you first fill in the details missing from your registration, then sign.",
    groupRunMasked: "In your copy, your identity document's series and number are masked, for safety: the email address was not verified before sending.",
    groupRunNotYou: (contactUrl?: string) =>
      `If you did not sign this declaration, write to us from the contact page${contactUrl ? ` (${contactUrl})` : ""} and we will delete it.`,
    addressRemovedLinks: "The links this address received for this registration no longer work.",
    addressRemovedObject: (contactUrl?: string) => `If you did not ask for this change, write to us from the contact page${contactUrl ? ` (${contactUrl})` : ""}.`,
    addressAddedStatus: (status: string | undefined, nextStep: boolean) =>
      `The registration's status: ${status ?? "unknown"}.${nextStep ? " The next step comes in an email of its own." : ""}`,
    addressAddedNotYours: (contactUrl?: string) => `If the registration is not yours, write to us from the contact page${contactUrl ? ` (${contactUrl})` : ""}.`,
    listConsentRecordedUndo: "If that is not so, press the button below and the name no longer appears on the site. The choice can be changed at any time.",
    groupRunMinor: (parent: string, minor: string, archive: boolean) =>
      archive
        ? `The declaration is the minor ${minor}'s: the minor signed it for themselves, and ${parent} signed it as parent or legal guardian.`
        : `The declaration is the minor ${minor}'s: the minor signed it for themselves, and you signed it as parent or legal guardian. The copy is for both of you.`,
    privacyFooter: (club: string) => `You are receiving this message from ${club} about a registration made with this email address. How we use the data:`,
    privacyFooterInterest: (club: string) => `This message comes from ${club} because you asked to be told. How we use your data:`,
    privacyFooterRsvp: (club: string) =>
      `This message comes from ${club} because someone typed this address under “I'm coming!” on an event's page. How we use your data:`,
    privacyFooterInvitation: (club: string) => `This message comes because ${club} entered your name and address to invite you to this event. How we use your data:`,
    privacyFooterVolunteer: (club: string) => `This message comes from ${club} because you offered, on the club's website, to help as a volunteer. How we use your data:`,
    privacyFooterVolunteerAgreement: (club: string) => `This message comes from ${club} because you are on the volunteers' list of one of the club's events. How we use your data:`,
    privacyFooterGuardian: (club: string) =>
      `This message comes from ${club} because someone named you as the parent or guardian of a volunteer under 18 at one of the club's events. How we use your data:`,
    privacyFooterVolunteerInvitation: (club: string) =>
      `This message comes from ${club} because it entered your address to invite you to volunteer at one of its events. How we use your data:`,
    privacyFooterDeclaration: (club: string) => `This message comes from ${club} because you signed a declaration on the club's website. How we use your data:`,
    privacyFooterNewsletter: (club: string) =>
      `This message comes from ${club} because you asked for the club's news at this address. Unsubscribe at any time from the link above. How we use your data:`,
  },
} as const;

/** A type with no template — a visitor's message or the road notice (§778) is composed when it is queued — never reaches this lookup. */
function templateKey(messageType: EmailMessageType): keyof typeof T.ro {
  if (isRelayMessage(messageType)) throw new Error(`${messageType} has no template: the relay composes it when it is queued`);
  return KEY_BY_MESSAGE_TYPE[messageType];
}

const KEY_BY_MESSAGE_TYPE: Record<Exclude<EmailMessageType, RelayMessageType>, keyof typeof T.ro> = {
  VERIFY_REGISTRATION_EMAIL: "verify",
  COMPLETE_DECLARATION: "completeDeclaration",
  WAITLIST_JOINED: "waitlistJoined",
  WAITLIST_SPOT_OFFER: "waitlistSpotOffer",
  REGISTRATION_CONFIRMED: "registrationConfirmed",
  REGISTRATION_CANCELLED: "registrationCancelled",
  WAITLIST_OFFER_EXPIRED: "waitlistOfferExpired",
  DECLARATION_HOLD_EXPIRED: "declarationHoldExpired",
  REGISTRATION_MANAGE_LINK: "registrationManageLink",
  PROFILE_MANAGE_LINK: "profileManageLink",
  REGISTRATION_STATE_NOTICE: "registrationStateNotice",
  EVENT_REMINDER: "eventReminder",
  EVENT_THANKS: "eventThanks",
  DECLARATION_SIGNED: "declarationSigned",
  DECLARATION_ARCHIVE: "declarationArchive",
  BIB_ASSIGNED: "bibAssigned",
  STAFF_INVITATION: "staffInvitation",
  REGISTRATION_OPENED: "registrationOpened",
  RSVP_CONFIRM: "rsvpConfirm",
  RSVP_ASK: "rsvpAsk",
  CLUB_CONFIRMATION_NOTICE: "clubConfirmationNotice",
  EVENT_UPDATE_NOTICE: "eventUpdateNotice",
  EVENT_CANCELLED: "eventCancelled",
  ORGANIZER_MESSAGE: "organizerMessage",
  GROUP_RUN_DECLARATION_SIGNED: "groupRunDeclarationSigned",
  GROUP_RUN_DECLARATION_ARCHIVE: "groupRunDeclarationArchive",
  REGISTER_ANOTHER_PERSON: "registerAnotherPerson",
  NEWSLETTER_CONFIRM: "newsletterConfirm",
  NEWSLETTER: "newsletter",
  NEW_EVENT_ALERT: "newEventAlert",
  MEMBER_INVITATION: "memberInvitation",
  MEMBERSHIP_APPROVED: "membershipApproved",
  MEMBERSHIP_DECLINED: "membershipDeclined",
  EVENT_INVITATION: "eventInvitation",
  LEGAL_TEMPLATES_CHANGED: "legalTemplatesChanged",
  UNREACHABLE_WINDOW_OPENED: "unreachableWindowOpened",
  UNREACHABLE_WINDOW_CLOSED: "unreachableWindowClosed",
  SHOP_ORDER_PLACED: "shopOrderPlaced",
  SHOP_ORDER_PAID: "shopOrderPaid",
  SHOP_ORDER_CLUB_NOTICE: "shopOrderClubNotice",
  VOLUNTEER_RECEIVED: "volunteerReceived",
  VOLUNTEER_CLUB_NOTICE: "volunteerClubNotice",
  VOLUNTEER_AGREEMENT_REQUEST: "volunteerAgreementRequest",
  VOLUNTEER_AGREEMENT_ACCEPTED: "volunteerAgreementAccepted",
  VOLUNTEER_ROLE_ASSIGNED: "volunteerRoleAssigned",
  VOLUNTEER_GUARDIAN_REQUEST: "volunteerGuardianRequest",
  VOLUNTEER_INVITATION: "volunteerInvitation",
  PLACES_ALERT: "placesAlert",
  UNSIGNED_RELEASED: "unsignedReleased",
  REGISTRATION_ADDRESS_REMOVED: "registrationAddressRemoved",
  REGISTRATION_ADDRESS_ADDED: "registrationAddressAdded",
  VOLUNTEER_POINT: "volunteerPoint",
  LIST_CONSENT_RECORDED: "listConsentRecorded",
};

/**
 * The deadline release's bold line (§914): what it released, the free places of the capacity after it and the people
 * waiting — «Eliberate: 12 · libere acum: 14 din 175 · pe lista de așteptare: 20» — then, only when there are any, the
 * holds still unsigned it left and the test registrations it released (never in production). The counts are this line's,
 * never fields of the words below, so a club text for the message (§359) never stores a sample number.
 */
function unsignedReleasedFacts(locale: "ro" | "en", d: TemplateData): { line: string; links: [] } | undefined {
  const facts = d.unsignedReleased;
  if (!facts) return undefined;
  const parts =
    locale === "ro"
      ? [
          `Eliberate: ${facts.released}`,
          `libere acum: ${facts.free} din ${facts.capacity}`,
          `pe lista de așteptare: ${facts.waiting}`,
          ...(facts.unsigned > 0 ? [`încă nesemnate, păstrate: ${facts.unsigned}`] : []),
          ...(facts.test > 0 ? [`înscrieri de test eliberate: ${facts.test}`] : []),
        ]
      : [
          `Released: ${facts.released}`,
          `free now: ${facts.free} of ${facts.capacity}`,
          `on the waiting list: ${facts.waiting}`,
          ...(facts.unsigned > 0 ? [`still unsigned, kept: ${facts.unsigned}`] : []),
          ...(facts.test > 0 ? [`test registrations released: ${facts.test}`] : []),
        ];
  return { line: parts.join(" · "), links: [] };
}

/**
 * The deadline release's paragraphs (§914), each half in its own language: what happened at the deadline, that each
 * person released was told, the holds it left and why, and who gives the free places from now — never a person's name,
 * nothing of a registration.
 */
function unsignedReleasedBody(locale: "ro" | "en", d: TemplateData): string[] {
  const facts = d.unsignedReleased;
  const event = d.eventTitle ?? (locale === "ro" ? "eveniment" : "the event");
  const deadline = facts?.deadline?.[locale];
  const released = (facts?.released ?? 0) + (facts?.test ?? 0) > 0;
  if (locale === "ro") {
    const when = deadline ? ` (${deadline})` : "";
    return [
      released
        ? `A trecut termenul pentru semnarea declarației la ${event}${when}: locurile celor care nu semnaseră până atunci s-au eliberat, fără să le primească cineva automat.`
        : `A trecut termenul pentru semnarea declarației la ${event}${when} și nu s-a eliberat niciun loc.`,
      ...(released ? ["Fiecare persoană al cărei loc s-a eliberat a primit emailul „Locul tău nu mai este rezervat”."] : []),
      ...((facts?.unsigned ?? 0) > 0
        ? ["Locurile încă nesemnate scrise mai sus nu s-au eliberat: ale invitaților speciali, cele al căror prim email n-a plecat încă și cele cu termenul lor după termenul declarației."]
        : []),
      facts?.offerOnlyTicked
        ? "Am bifat «Locurile libere le dau doar eu»: de acum locurile libere le dai doar tu, din pagina înscrierilor («Trimite-i oferta», «Oferă-i un loc acum», «Dă-i un loc acum»). Debifează-l în editorul evenimentului dacă vrei să le dea site-ul."
        : "«Locurile libere le dau doar eu» era deja bifat: locurile libere le dai doar tu, din pagina înscrierilor.",
    ];
  }
  const when = deadline ? ` (${deadline})` : "";
  return [
    released
      ? `The deadline to sign the declaration at ${event} has passed${when}: the places of those who had not signed by then were released, and nobody was given them automatically.`
      : `The deadline to sign the declaration at ${event} has passed${when}, and no place was released.`,
    ...(released ? ["Each person whose place was released got the email “Your place is no longer held”."] : []),
    ...((facts?.unsigned ?? 0) > 0
      ? ["The places still unsigned written above were not released: the special guests', those whose first email has not left yet, and those whose own deadline is after the declaration deadline."]
      : []),
    facts?.offerOnlyTicked
      ? "We ticked «I hand out the free places myself»: from now on you alone give the free places, from the registrations page («Send them the offer», «Offer them a place now», «Give them a place now»). Untick it in the event's editor if you want the site to give them."
      : "«I hand out the free places myself» was already ticked: you alone give the free places, from the registrations page.",
  ];
}

/**
 * The alert's bold line (§906): the free places of the capacity and the club's N, counted under the lock that
 * crossed it — «Locuri libere: 3 din 10 · pragul tău: 5». The counts are this line's, never fields of the words
 * below, so a club text for the message (§359) never stores a sample number. Nothing without the payload's facts.
 */
function placesAlertFacts(locale: "ro" | "en", d: TemplateData): { line: string; links: [] } | undefined {
  const alert = d.placesAlert;
  if (!alert) return undefined;
  return locale === "ro"
    ? { line: `Locuri libere: ${alert.free} din ${alert.capacity} · pragul tău: ${alert.alertAt}`, links: [] }
    : { line: `Free places: ${alert.free} of ${alert.capacity} · your threshold: ${alert.alertAt}`, links: [] };
}

/**
 * The alert's paragraphs (§906), each half in its own language: what happened, the settings that give the
 * Administrator the door, and the one-email-per-threshold rule — never a person's name, nothing of a registration.
 */
function placesAlertBody(locale: "ro" | "en", d: TemplateData): string[] {
  const full = d.placesAlert?.stage === "FULL";
  const event = d.eventTitle ?? (locale === "ro" ? "eveniment" : "the event");
  if (locale === "ro") {
    return [
      full
        ? `Toate locurile de la ${event} sunt ocupate: cine se înscrie de acum pe site intră pe lista de așteptare, dacă evenimentul are una.`
        : `Locurile libere de la ${event} au scăzut la pragul ales în «Anunță-mă când rămân N locuri»; cât a mai rămas e scris mai sus.`,
      "Din pagina înscrierilor, la «Locuri», vezi ce vede acum publicul pe site și poți opri înscrierile publice cu o bifă; în editorul evenimentului poți bifa «Locurile libere le dau doar eu» sau mări numărul de locuri.",
      "Primești câte un singur email la fiecare prag; altul vine doar după ce locurile libere urcă din nou peste prag.",
    ];
  }
  return [
    full
      ? `All places at ${event} are taken: from now on, whoever registers on the site joins the waiting list, if the event has one.`
      : `The free places at ${event} have dropped to the threshold set in «Email me when N places are left»; how many are left is written above.`,
    "On the registrations page, under «Places», you can see what the public sees on the site right now and stop registration from the site with one tick; in the event's editor you can tick «I hand out the free places myself» or raise the number of places.",
    "You get one email per threshold; another comes only after the free places climb back above it.",
  ];
}

/** The newsletter's three messages (§445) and «Vii mâine la …?» (§818): to a subscriber's address, never about a registration. */
const NEWSLETTER_MESSAGES: ReadonlySet<EmailMessageType> = new Set(["NEWSLETTER_CONFIRM", "NEWSLETTER", "NEW_EVENT_ALERT", "RSVP_ASK"]);

/**
 * A newsletter's own words (§445), as the organizer's message's are (§364): the body as typed, a
 * blank line starting a paragraph and a single break kept, escaped, no emphasis read inside it. No
 * placeholder is filled — the service refuses any.
 */
function newsletterParts(messageType: EmailMessageType, data: TemplateData): EmailBodyPart[] {
  if (messageType !== "NEWSLETTER") return [];
  // Written in the editor (§550): its blocks and its pictures, every picture's address absolute.
  if (data.newsletterBodyDoc) return newsletterBodyParts(data.newsletterBodyDoc, env.APP_BASE_URL);
  if (!data.newsletterBody) return [];
  const paragraphs = organizerParagraphs(data.newsletterBody);
  return paragraphs.map((lines, index) => ({
    html: `<p style="margin:0 0 14px;font-size:16px;line-height:1.5">${lines.map(escapeHtml).join("<br>")}</p>`,
    text: index < paragraphs.length - 1 ? [...lines, ""] : lines,
  }));
}

/**
 * The lines the platform adds to a newsletter message whoever wrote its words (§445): what the
 * subscriber chose, on the confirmation and on an alert; how long the confirmation link lives. The
 * link to choose topics or unsubscribe is under the button, on every one of them.
 */
function newsletterLines(messageType: EmailMessageType, locale: EmailLocale, data: TemplateData): string[] {
  if (!NEWSLETTER_MESSAGES.has(messageType)) return [];
  const words = T[locale].newsletterWords;
  const confirming = messageType === "NEWSLETTER_CONFIRM" && data.newsletterAlready !== true;
  return [
    ...(data.newsletterTopics && (confirming || messageType === "NEW_EVENT_ALERT" || messageType === "RSVP_ASK") ? [words.topics(data.newsletterTopics)] : []),
    // §823: an answerer's question says why it came — and only theirs: a subscriber's says the topics they chose.
    ...(messageType === "RSVP_ASK" && data.rsvpAskAnswerer === true && data.rsvpRefuseUrl ? [words.answerer] : []),
    ...(confirming ? [words.link(data.confirmationHours ?? hoursPhrase(locale, DEFAULT_DEADLINES.confirmationHours))] : []),
  ];
}

/** "12 participanți", "un participant" / "12 participants", "one participant" — a bulk copy's count (§419). */
function participantsPhrase(locale: EmailLocale, count: number): string {
  const form = countForm(count, locale);
  if (locale === "ro") return form === "one" ? "un participant" : form === "few" ? `${count} participanți` : `${count} de participanți`;
  return form === "one" ? "one participant" : `${count} participants`;
}

/**
 * Whether `WAITLIST_JOINED` promises the organizers' word rather than a notice when a place frees up (§906): no place
 * reaches the line by itself — «Nu», or «Locurile libere le dau doar eu» in force: the standing's `autoOffer`, the
 * allocator's own `offersOnItsOwn` read with the person's place in the line (`readWaitlistPosition`), the fact the
 * position sentence below is worded by — or the person waits beside a place nobody holds (`waitlistByHand`). The event
 * may still be «complet momentan», but «Te vom anunța dacă se eliberează un loc.» would promise a notice no freed place
 * sends. Read only while the person still waits: with no standing, nothing is said of the line and the promise stays.
 */
function organizersGiveThePlaces(d: TemplateData): boolean {
  return d.waitlistByHand === true || d.waitlistStanding?.autoOffer === false;
}

/**
 * What the `WAITLIST_JOINED` email adds about the line (§629, amending §615), worded as of the moment
 * the message was rendered, because an email is read later and the line moves — never «ești», which
 * would be a promise the line has already broken.
 *
 * - **Offers go out in order** (`autoOffer`): «Când am trimis acest email, erai pe locul 3 din 10.» /
 *   "When we sent this email, you were number 3 of 10."
 * - **The club chooses** (the owner: nobody learns an order the club does not keep): no position, only
 *   how many others waited — «Când am trimis acest email, pe lista de așteptare mai așteptau alte 9
 *   persoane.» / "When we sent this email, 9 other people were on the waiting list." — or, alone,
 *   «… erai singura persoană pe lista de așteptare.»
 *
 * Counted words through `countForm`, no ICU plural.
 */
function waitlistPositionLine(locale: EmailLocale, standing: WaitlistStandingLine): string {
  const ro = locale === "ro";
  /*
    The count kept private (§634): what the registration's page says at this moment, in the email's
    register — that they were on the list, and the setting's sentence. No position in either reading:
    the person who has just joined is last, so their place is the line's length. Never «singura persoană» either.
  */
  if (standing.countPublic === false) {
    if (standing.autoOffer) {
      return ro
        ? "Când am trimis acest email, erai pe lista de așteptare; locurile eliberate se oferă în ordine."
        : "When we sent this email, you were on the waiting list; freed places are offered in order.";
    }
    return ro
      ? "Când am trimis acest email, erai pe lista de așteptare; clubul alege cui oferă un loc eliberat."
      : "When we sent this email, you were on the waiting list; the club chooses whom to offer a freed place.";
  }
  const others = standing.length - 1;
  // Alone in the line, in either reading of the setting (the page's wording too): never «locul 1 din 1».
  if (others <= 0) {
    return ro
      ? "Când am trimis acest email, erai singura persoană pe lista de așteptare."
      : "When we sent this email, you were the only person on the waiting list.";
  }
  if (standing.autoOffer) {
    return ro
      ? `Când am trimis acest email, erai pe locul ${standing.position} din ${standing.length}.`
      : `When we sent this email, you were number ${standing.position} of ${standing.length}.`;
  }
  const form = countForm(others, locale);
  if (ro) {
    return form === "one"
      ? "Când am trimis acest email, pe lista de așteptare mai aștepta o altă persoană."
      : `Când am trimis acest email, pe lista de așteptare mai așteptau alte ${others}${form === "other" ? " de" : ""} persoane.`;
  }
  return form === "one"
    ? "When we sent this email, 1 other person was on the waiting list."
    : `When we sent this email, ${others} other people were on the waiting list.`;
}

/** "12 abonați", "un abonat" / "12 subscribers", "one subscriber" — a newsletter copy's count (§445). */
function subscribersPhrase(locale: EmailLocale, count: number): string {
  const form = countForm(count, locale);
  if (locale === "ro") return form === "one" ? "un abonat" : form === "few" ? `${count} abonați` : `${count} de abonați`;
  return form === "one" ? "one subscriber" : `${count} subscribers`;
}

/**
 * The sentences the update and the cancellation add after the body (§331) — machinery, so a club that rewrote the message's words (§247) still sends
 * the new place and the reason: they are statements about the event, not about how the club
 * likes to write. One line per kind the save changed, in the order a runner reads a morning — on
 * again, where, when, the programme — then the organizer's note, or the reason.
 */
function noticeParts(messageType: EmailMessageType, locale: EmailLocale, data: TemplateData): (string | EmailBodyPart)[] {
  const words = T[locale].noticeWords;
  if (messageType === "EVENT_CANCELLED") {
    return data.cancellationReason ? [organizerTextPart(words.reasonLabel, data.cancellationReason)] : [];
  }
  // The club's invitation to volunteer (§820): the club's own line, as typed, after the platform's sentences.
  if (messageType === "VOLUNTEER_INVITATION") {
    return data.volunteerInvitation?.message ? [organizerTextPart(words.messageLabel, data.volunteerInvitation.message)] : [];
  }
  if (messageType !== "EVENT_UPDATE_NOTICE") return [];
  const changes = new Set(data.updateChanges ?? []);
  return [
    ...(changes.has("reinstated") ? [words.reinstated()] : []),
    ...(changes.has("place") ? [words.place(data)] : []),
    ...(changes.has("time") ? [words.time(data)] : []),
    ...(changes.has("programme") ? [words.programme(data)] : []),
    ...(data.organizerNote ? [organizerTextPart(words.noteLabel, data.organizerNote)] : []),
  ];
}

/**
 * The part of one message the club may rewrite (§247), as the platform writes it: the subject and
 * the body, and nothing the platform adds around a body — not the club copy's first line (§320),
 * not "you were already registered" (§235), not the update's new place or the cancellation's
 * reason (§331). Those are sent whoever wrote the words,
 * so a club text that repeated them would say them twice.
 *
 * The editor's starting text is built from this (§359, `email-copy-fields.ts`), with every field of
 * the closed set standing for itself, so nothing of the page's sample reaches the box — and each
 * sentence the platform adds only when a fact exists in a paragraph of its own, so a saved text
 * drops it the same way. The send path never calls it: `buildTemplateContent` below reads the same
 * entries itself, unchanged.
 */
export function platformWords(
  messageType: EmailMessageType,
  locale: EmailLocale,
  data: TemplateData,
): { subject: string; paragraphs: string[] } {
  const entry = T[locale][templateKey(messageType)] as {
    subject: string | ((d: TemplateData) => string);
    body: (d: TemplateData) => string[];
  };
  return {
    subject: typeof entry.subject === "function" ? entry.subject(data) : entry.subject,
    paragraphs: entry.body(data),
  };
}

/**
 * Every message type's content, for one locale, given the data the renderer looked up.
 * `actionUrl` is undefined for the message types that carry none — `REGISTRATION_STATE_NOTICE`
 * (§16.3: "carries no scoped token and creates none") and the two waiting-list notices, which
 * point participants back at the ordinary event page rather than at a fresh action link.
 */
export function buildTemplateContent(
  messageType: EmailMessageType,
  locale: EmailLocale,
  given: TemplateData,
  actionUrl: string | undefined,
  /** The club's own wording for this message, when it has written some (§247). */
  overrides?: EmailCopy | null,
): TemplateContent {
  // The notice in this half's own language (§323): the Romanian half links /ro/…, the English /en/….
  const privacyUrl = privacyNoticeUrl(locale);
  let data: TemplateData = { ...given, privacyUrl, ...timingWords(locale, given.timings) };
  const copy = T[locale];
  const key = templateKey(messageType);
  /*
    The club's copy (§320) is the participant's message minus what only the participant may hold.
    The renderer already mints no token and sets none of these for one; they are dropped here as
    well, so the template cannot print a manage link, a list switch, the PDF-by-link, the desk
    code or its QR into a club mailbox whatever it is handed — and the action button goes too.
  */
  const clubCopy = data.clubCopy === true;
  if (clubCopy) {
    // `thanksUrl` too: it is the thank-you's action, so its "the link below" sentence goes with the button (review nit).
    data = {
      ...data,
      manageUrl: undefined,
      // «Nu mai pot ajunge» is the participant's own cancel (§558): never in a club mailbox.
      cannotComeUrl: undefined,
      // «Vin» (the decision «Cere reconfirmarea») is the participant's own answer, on the same token: never in a club mailbox.
      reconfirmUrl: undefined,
      listConsentUrl: undefined,
      declarationPdfUrl: undefined,
      checkinCode: undefined,
      checkinQrUrl: undefined,
      // …nor the same two as an organizers' message carries them for one runner (§943).
      organizerQr: undefined,
      // …nor the link to anybody's declaration (§947): it signs for one person, and is that person's alone.
      signDeclarationUrl: undefined,
      // The route's link names nobody and stays (§987); the file is never on a copy (§320), so the line does not say it is.
      organizerRouteGpx: data.organizerRouteGpx ? { ...data.organizerRouteGpx, attached: false } : undefined,
      thanksUrl: undefined,
      // «Spune-ne cum a fost» (§676) goes with the button it may be, as the results link does.
      feedbackUrl: undefined,
      // A family's confirmation keeps the names and the numbers, never a code or a QR (§519).
      familyConfirmed: data.familyConfirmed?.map((person) => ({
        name: person.name,
        firstName: person.firstName,
        raceNumber: person.raceNumber,
      })),
    };
    actionUrl = undefined;
  }
  // TypeScript can't see that every key but "hi"/"closing" shares this shape; the
  // `KEY_BY_MESSAGE_TYPE` map is what actually guarantees it.
  const entry = copy[key] as {
    subject: string | ((d: TemplateData) => string);
    body: (d: TemplateData) => string[];
    /** The archive copy greets the club, not the participant whose name is in the subject. */
    greeting?: (d: TemplateData) => string;
    action?: string | ((d: TemplateData) => string);
    facts?: (d: TemplateData) => TemplateContent["facts"];
    image?: (d: TemplateData) => TemplateContent["image"];
    links?: (d: TemplateData) => TemplateContent["links"];
    /** What the message emphasises (§580), from the body the platform writes for this data. */
    emphasis?: (d: TemplateData, body: readonly string[]) => Emphasis;
  };

  /*
    The club's own words, where it has written some (§247).

    Only the subject and the body. The greeting, the facts line, the action button and its
    token, the QR, the links and the sign-off are the message's machinery and stay in code —
    and so does the sentence below that the platform adds *around* a body: "you were already
    registered" (§235). It is a statement about the state of a registration rather than about
    how the club likes to write, and a club that rewrote the confirmation would otherwise
    silently lose it.
  */
  // The organizer's message is written per send (§364): there is no stored wording to apply, and a
  // hand-made entry for it in the setting must not replace what the organizer wrote this time.
  /*
    The link for another person, at the address's limit (§389), is the platform's sentence alone:
    it is a statement about the address's state — like "you were already registered" (§235) — and
    the club's words for this message are the question and the link, which this send carries
    neither of. A club text would otherwise offer a button the message does not have.
  */
  const atAddressCap = messageType === "REGISTER_ANOTHER_PERSON" && data.addressAtCap === true;
  /*
    …and so is the one whose kept form is gone (§446): the club's words promise a button this send
    cannot carry, so the platform's lapsed shape says what happened and how to start again.
  */
  const familyGone = messageType === "REGISTER_ANOTHER_PERSON" && !atAddressCap && data.familyEntryGone === true;
  /*
    …and a family sitting's one message (§519): its facts, its button and its words are the sitting's
    — everybody at once — and a club text written for one person's link would promise the wrong one.
  */
  const familySittingPeople = data.familySittingPeople ?? [];
  const familySittingShape = messageType === "REGISTER_ANOTHER_PERSON" && !atAddressCap && !familyGone && familySittingPeople.length > 0;
  /*
    …and a family's one confirmation (§519): everybody's blocks, the family's subject and button — a
    club text written for one runner's confirmation would say "your number" over three.
  */
  const familyConfirmedPeople = messageType === "REGISTRATION_CONFIRMED" ? (data.familyConfirmed ?? []) : [];
  const familyConfirmedShape = familyConfirmedPeople.length > 0;
  /*
    The freed place's offer with no deadline ahead (§419) — a resend after it lapsed — is the
    platform's sentence alone, which states the offer's length instead of a moment. The club's words
    name the moment (`{holdExpiresAtFormatted}`), and a sentence missing it would read "până la
    (ai la dispoziție …)": a statement about the offer's state, like the address's limit above.
  */
  const lapsedOffer = messageType === "WAITLIST_SPOT_OFFER" && !data.holdExpiresAtFormatted;
  /*
    The newsletter (§445) is written per send, like the organizer's message; and the confirmation
    that went to an address already subscribed is the platform's sentence alone — a statement about
    the address's state, like the limit above: the club's words for this message ask to confirm.
  */
  const newsletterState = messageType === "NEWSLETTER" || (messageType === "NEWSLETTER_CONFIRM" && data.newsletterAlready === true);
  // «Vin!» (§811): the shapes that are about the answer's state — already counted, or taken back — are the platform's sentence alone.
  const rsvpState = messageType === "RSVP_CONFIRM" && data.rsvpStage !== undefined && data.rsvpStage !== "confirm";
  /*
    An invitation whose account the person makes themselves (§1000) — no Zitadel key, or Zitadel refused it — or whose
    account already signs in with its password (`ready`) is the platform's steps alone: the club's words for the invitation
    are written for the press that asks Zitadel, whose email comes first, and would send the person to an email that is not
    coming.
  */
  const selfSignIn = (messageType === "STAFF_INVITATION" || messageType === "MEMBER_INVITATION") && (data.signInSteps === "self" || data.signInSteps === "ready" || data.signInSteps === "code");
  const written =
    messageType === "ORGANIZER_MESSAGE" || atAddressCap || familyGone || familySittingShape || familyConfirmedShape || lapsedOffer || newsletterState || rsvpState || selfSignIn
      ? null
      : copyFor(overrides, messageType, locale);
  const writtenBody = written?.body ? readEmailBody(written.body) : null;
  const fill = (text: string) => fillPlaceholders(text, data as unknown as Record<string, unknown>);

  const subject = familySittingShape
    ? copy.familySitting.subject(data)
    : familyConfirmedShape
      ? copy.familyConfirmed.subject(data)
      : written
    ? fill(written.subject)
    : typeof entry.subject === "function"
      ? entry.subject(data)
      : entry.subject;

  /*
    The event's facts as one block (§392), in this half's language, on the three messages a runner
    keeps to know where and when: the confirmation, the reminder, the declaration request (which is
    also the participation confirmation, §104). It says the date, the place and the map, so the one
    bold line of §81 gives way to it there, and it carries the event's own page and its sections
    (`#schedule`, `#rules`, `#route`, `#links`), so the list under the button does not name them a
    second time. A club copy keeps it: every fact in it is on the public page (§320 takes only what
    is the participant's own).
  */
  /*
    The reminder's forecast (§402) is a row of that block, in this half's words — the pieces the
    event page's «Vremea» row says. Only on the reminder, the message a runner opens the day
    before: a confirmation sent weeks ahead would carry a forecast long out of date by race day.
  */
  // Where and for which hours (§484): this half's name for the place — or the club's locality when
  // the forecast is the club's — and the event's own clock. The row's label is the sentence's head,
  // «Vremea la <loc>, <zi> 08:00–10:00», so the text reads it whole, a colon, the sky.
  const weatherWordsForRow =
    messageType === "EVENT_REMINDER" && data.eventWeather && data.eventFacts
      ? weatherSpanWords(data.eventWeather, locale, {
          place: forecastPlaceName(data.eventWeather.place, data.eventFacts.locationToBeAnnounced ? null : data.eventFacts.locationName, CLUB_LOCALITY),
          timeZone: data.eventFacts.timezone,
        })
      : undefined;
  // Or the club's own words (§666): «Vremea», then the text as written — no place, no hours, no credit.
  const weatherRow = weatherWordsForRow
    ? { label: weatherWordsForRow.heading, line: weatherWordsForRow.line, credit: weatherWordsForRow.credit }
    : messageType === "EVENT_REMINDER" && data.eventWeatherNote
      ? { label: weatherLabel(locale), line: data.eventWeatherNote }
      : undefined;
  const factsBlock = data.eventFacts && EVENT_FACTS_MESSAGES.has(messageType) ? eventFactsBlock(data.eventFacts, locale, weatherRow) : undefined;
  const linkData: TemplateData = factsBlock
    ? { ...data, eventUrl: undefined, eventScheduleUrl: undefined, eventRulesUrl: undefined, eventLinksUrl: undefined }
    : data;
  /*
    «Include programul evenimentului» (§958; the owner, 2026-11-17: «Vreau încă o bifă in acel eveniment de "include
    program"»): an organizers' message whose send ticked it draws the event's programme under the organizers' words —
    and under the number and the desk code of §943 — as the facts block's «Program» row alone, in the block's own box
    and from the block's own builder, in this half's language. Not the block: this message is not one of
    `EVENT_FACTS_MESSAGES`, so its facts line stays and its links list stays whole (`linkData` is `data`). With no timed
    row as the message leaves there is no block, and the message is the one without the tick. On the club's copy too
    (§320 takes only what is the participant's own; the programme is on the public page).
  */
  const programmeBlock =
    messageType === "ORGANIZER_MESSAGE" && data.organizerProgramme === true && data.eventFacts ? eventProgrammeBlock(data.eventFacts, locale) : undefined;

  // A bulk send's one club copy (§419): it greets the club and names nobody.
  const bulkCopy = clubCopy && data.clubCopyRecipients !== undefined;
  /*
    A minor's registration (§108, §419): the address is the parent's or guardian's, so the message
    greets them and its first line says whose registration it is about — never "Salut, Ioana," to a
    twelve-year-old in the parent's inbox. Not on the older declaration message (`DECLARATION_SIGNED`),
    kept as it was, nor on a message with a greeting of its own. An adult's greeting, the family's
    included (§389), is unchanged: that person confirms and signs for themselves.

    The link for another person (§389) is one of those: it is to the address's holder about
    registering somebody else, so it greets plainly ("Salut," / "Hello,", its own `greeting`)
    whoever the registration the address already holds is for, a minor included.
  */
  /*
    A family's one confirmation (§519, the owner's answer of 2026-09-27) greets everybody it confirms
    by first name, in the order of the forms — «Salut, Ana, Ion și Maria,» — and so no parent's
    greeting and no "whose registration this is" line: every name is already in the greeting.
  */
  const familyGreeting = familyConfirmedShape ? joinNames(locale, familyFirstNames(familyConfirmedPeople)) : undefined;
  const guardianName =
    data.guardianName && !entry.greeting && !bulkCopy && !familyGreeting && messageType !== "DECLARATION_SIGNED" ? data.guardianName : undefined;

  /*
    The emphasis (§580): the message's own, from the body the platform writes for this data — a text
    the club saved unchanged matches it, one the club rewrote keeps its own look — and then what the
    platform adds around any body. A family sitting's band is its marker (§543) and its button goes
    under the line that says what the one button does (§536); a family's confirmation draws a band
    in each person's block instead (`familyConfirmedPart`). A re-send's band is "you are already
    registered" (§235), the one sentence that person is hunting for; an update's is what changed
    (§331); a cancellation's carries what it released (§547).

    The club's copy of a participant message (§320) keeps the plain look — no band, no quieter line,
    the button where it always was: the emphasis is for the participant's inbox, and the copy is the
    club's own mail.
  */
  const familySittingWords = copy.familySitting;
  const own: Emphasis = clubCopy
    ? {}
    : familySittingShape
      ? {
          highlight: [familySittingWords.heading(familySittingPeople, data.familyReservedUntilFormatted)],
          actionAfter: data.familyEarlierSent ? familySittingWords.earlier : familySittingWords.lead(familySittingPeople.length),
          quiet: familySittingWords.body().slice(1),
        }
      : familyConfirmedShape
        ? {}
        : (entry.emphasis?.(data, entry.body(data)) ?? {});
  const changes = noticeParts(messageType, locale, data).filter((part): part is string => typeof part === "string");
  const emphasis: Emphasis = clubCopy
    ? {}
    : {
        ...own,
        highlight: data.alreadyRegistered
          ? [copy.alreadyRegistered(data.bibNumber ?? null)]
          : messageType === "EVENT_UPDATE_NOTICE" && changes.length > 0
            ? changes
            : messageType === "REGISTRATION_CANCELLED"
              ? [
                  ...(own.highlight ?? []),
                  ...(data.refusedGround ? [copy.refusedByClub(data.refusedGround)] : []),
                  copy.cancelledReleased(data.participantName, data.cancelledFromWaitlist === true),
                ]
              : messageType === "DECLARATION_HOLD_EXPIRED"
                ? [...(own.highlight ?? []), copy.holdLapsed(data.holdExpiresAtFormatted, data.holdLapsedToWaitlist === true, data.holdLapsedAtDeadline === true)]
                : own.highlight,
        quiet: [...(own.quiet ?? []), ...(messageType === "GROUP_RUN_DECLARATION_SIGNED" ? [copy.groupRunNotYou(data.contactUrl)] : [])],
      };

  return {
    ...emphasis,
    // Each half of a bilingual subject carries its own language's mark, so a mailbox filter on
    // either word finds every copy whichever language the runner chose (§96).
    subject: clubCopy ? `${copy.clubCopy.subject}${subject}` : subject,
    greeting: entry.greeting ? entry.greeting(data) : bulkCopy ? copy.hello : copy.hi(familyGreeting ?? guardianName ?? data.participantName),
    facts: factsBlock ? undefined : entry.facts?.(data),
    /*
      The re-send says it is one (§235).

      Filling the form again with an address that is already registered creates nothing and
      re-sends whatever the state can offer (§199) — for a confirmed entrant, the confirmation,
      QR and all. That arrived reading exactly like a first confirmation, so the owner read two
      of them as two registrations and said so: "te poți înscrie cu fix același mail de 2 ori,
      primești și QR și tot". No second registration exists; only the message was ambiguous.

      One sentence in front of the body, and it is **here** rather than in one template because
      the re-send picks its type from the state: confirmed gets the confirmation, unsigned gets
      the declaration, queued gets the waiting-list notice. All three needed the same sentence.

      This is the whole of what may be said. The screen stays generic whatever the state,
      because answering "is this address registered" there would answer it about *anybody*'s
      address ( §19.4); the inbox is the one place the question can be answered to
      the only person entitled to the answer.
    */
    paragraphs: [
      // What this is, before anything else is read (§320) — for a bulk send, to how many (§419).
      ...(clubCopy
        ? [
            bulkCopy
              ? NEWSLETTER_MESSAGES.has(messageType)
                ? copy.clubCopy.subscribersNote(data.clubCopyRecipients ?? 0)
                : copy.clubCopy.bulkNote(data.clubCopyRecipients ?? 0)
              : copy.clubCopy.note,
          ]
        : []),
      // Whose registration this is, under the parent's greeting (§419).
      ...(guardianName ? [copy.guardianIntro(data.participantName)] : []),
      // The number when the message carries one: a confirmed registration's (§286, §548).
      ...(data.alreadyRegistered ? [copy.alreadyRegistered(data.bibNumber ?? null)] : []),
      // …and, on a re-send for a slip (§446), how to register somebody else — the inbox's alone.
      ...(data.anotherPersonHint ? [data.sameBirthDateHint ? copy.sameBirthDateHint : copy.anotherPersonHint] : []),
      // …and the verification email re-sent by itself says why it came and its deadline (§653) — a fact of this send, whoever wrote the body.
      ...(messageType === "VERIFY_REGISTRATION_EMAIL" && data.confirmationRetry && data.confirmationRetryDeadline && !clubCopy
        ? [copy.confirmationRetry(data.confirmationRetryDeadline)]
        : []),
      /*
        Another person on the address (§446): who the address holds and who the form named, before
        the question — facts of this send, like "you were already registered" above, so a club that
        rewrote the words still says them. Only with the kept form in hand, as the button. One
        outlined box, the values bold (§468; the owner: "trebuie să avem bold pe chestiile
        importante"), so the parent sees at a glance which event and which person the button is for.
      */
      /*
        A family sitting's first line (§536): the one button does everything — and, when somebody listed
        already got an email of their own before «Da», that this one covers them too. Then its facts
        (§519): everybody joining now, each on a line of the one outlined box.
      */
      ...(familySittingShape
        ? [
            // The family marker first (§543): who, how many places are reserved and until when.
            copy.familySitting.heading(familySittingPeople, data.familyReservedUntilFormatted),
            copy.familySitting.lead(familySittingPeople.length),
            ...(data.familyEarlierSent ? [copy.familySitting.earlier] : []),
          ]
        : []),
      ...(familySittingShape
        ? [
            familyFactsPart(
              copy.familySitting.facts({
                event: data.eventTitle,
                when: data.eventStartsAtFormatted,
                people: familySittingPeople,
                registered: data.familyRegistered ?? [],
                registeredStates: data.familyRegisteredStates,
                reservedUntil: data.familyReservedUntilFormatted,
                hours: data.confirmationHours ?? hoursPhrase(locale, DEFAULT_DEADLINES.confirmationHours),
                cap: data.addressCap,
              }),
            ),
          ]
        : []),
      // The organizers' notice of a volunteer (§754): what the person ticked and wrote, boxed under the name line (2026-10-21).
      ...(messageType === "VOLUNTEER_CLUB_NOTICE" && data.volunteer ? [volunteerChecklistPart(data.volunteer, locale)] : []),
      // «Punctul tău» (§956): under the band that names the point, its note and the roles given with what they ask — before the words, whoever wrote them.
      ...(messageType === "VOLUNTEER_POINT" ? volunteerPointLines(locale, data) : []),
      ...(messageType === "REGISTER_ANOTHER_PERSON" && !atAddressCap && !familySittingShape && data.familyPersonName
        ? [
            familyFactsPart(
              copy.familyFacts({
                event: data.eventTitle,
                when: data.eventStartsAtFormatted,
                registered: data.familyRegistered ?? [],
                name: data.familyPersonName,
                birthDate: data.familyPersonBirthDate ?? "",
                hours: data.confirmationHours ?? hoursPhrase(locale, DEFAULT_DEADLINES.confirmationHours),
                cap: data.addressCap,
              }),
            ),
          ]
        : []),
      /*
        The club's own words, with their formatting when it wrote them in the editor (§270).
        A stored document that cannot be read — an older shape, a node an email may not carry —
        falls back to the plain paragraphs beside it rather than to nothing, which is the same
        direction `readEmailCopy` takes with an unreadable setting: a message still goes out.
        Either way a paragraph whose only fields are facts this message lacks is not sent
        (§359): the platform's "only when there is a number", said the one way a text the club
        wrote can.
      */
      ...(writtenBody
        ? emailBodyParts(writtenBody, data as unknown as Record<string, unknown>)
        : written
          ? written.paragraphs.filter((paragraph) => !onlyMissingFacts(paragraph, data as unknown as Record<string, unknown>)).map(fill)
          : familySittingShape
            ? copy.familySitting.body()
            : familyConfirmedShape
              ? [...copy.familyConfirmed.body(data), familyConfirmedPart(familyConfirmedPeople, copy.familyConfirmed.words, clubCopy)]
              : entry.body(data)),
      // «Punctul tău» (§956, §978): the plan's pictures, each linked to the whole of it, then its links, after the words whoever wrote them — only what the plan has.
      ...(messageType === "VOLUNTEER_POINT" ? volunteerPointMaps(locale, data) : []),
      /*
        Who signs a minor's declaration (§419, §330), after the body whoever wrote it — a fact about
        this registration and the text in force: on the request
        to sign and on the freed place, which asks the same signature.
      */
      ...(guardianName && (messageType === "COMPLETE_DECLARATION" || messageType === "WAITLIST_SPOT_OFFER")
        ? [copy.minorSigners(data.participantName, data.minorSigns === true)]
        : []),
      // The answers the page asks before the signature (§905), a fact of this registration — after the body whoever wrote it.
      ...(data.answersToComplete === true && (messageType === "COMPLETE_DECLARATION" || messageType === "WAITLIST_SPOT_OFFER") ? [copy.answersToComplete] : []),
      /*
        The family's other declarations (§471): that the one link signs them all, one after the other
        — a fact of this send, after the body whoever wrote it, and only when the renderer found some.
      */
      ...(messageType === "COMPLETE_DECLARATION" && data.familyToSign && data.familyToSign.length > 0
        ? [copy.familyToSign(data.familyToSign)]
        : []),
      // «Vin!» (§811): the name the press would make public, after the body whoever wrote it — only on the shape that counts the person.
      ...(messageType === "RSVP_CONFIRM" && data.rsvpShownName && (data.rsvpStage === undefined || data.rsvpStage === "confirm") ? [copy.rsvpShownName(data.rsvpShownName)] : []),
      ...(messageType === "RSVP_CONFIRM" && data.rsvpShownName && data.rsvpShownMember && (data.rsvpStage === undefined || data.rsvpStage === "confirm")
        ? [copy.rsvpShownMember(data.rsvpShownName, rsvpMemberClause(locale))]
        : []),
      // Where the person stood in the line when this was rendered (§629), after the body whoever wrote it.
      ...(messageType === "WAITLIST_JOINED" && data.waitlistStanding ? [copy.waitlistPosition(data.waitlistStanding)] : []),
      // The members' shop (§683): how to pay (the member's two) and the order's note, after the body whoever wrote it.
      ...((messageType === "SHOP_ORDER_PLACED" || messageType === "SHOP_ORDER_PAID" || messageType === "SHOP_ORDER_CLUB_NOTICE") && data.shopOrder
        ? shopOrderLines(locale, data.shopOrder, { payment: messageType === "SHOP_ORDER_PLACED" })
        : []),
      // The verification link's other people on the address (§588): its one click confirms everybody waiting.
      ...(messageType === "VERIFY_REGISTRATION_EMAIL" && data.familyOnAddress && data.familyOnAddress.length > 0
        ? [copy.verifyCoversFamily(data.familyOnAddress)]
        : []),
      /*
        A cancellation's facts (§547), after the body whoever wrote it: the place released — or the
        waiting list left — and who the address still holds at the event, with their states.
      */
      // The club's refusal under the terms (§618): the fact and the ground the club gave, before the place released.
      ...(messageType === "REGISTRATION_CANCELLED" && data.refusedGround ? [copy.refusedByClub(data.refusedGround)] : []),
      ...(messageType === "REGISTRATION_CANCELLED" ? [copy.cancelledReleased(data.participantName, data.cancelledFromWaitlist === true)] : []),
      ...(messageType === "REGISTRATION_CANCELLED" && data.cancelledOthers && data.cancelledOthers.length > 0
        ? [copy.cancelledOthers(data.cancelledOthers)]
        : []),
      /*
        A released declaration hold's facts (§638), after the body whoever wrote it: the deadline that
        passed and where the place went, then what the person can do now — one sentence, read at the send.
      */
      ...(messageType === "DECLARATION_HOLD_EXPIRED" ? [copy.holdLapsed(data.holdExpiresAtFormatted, data.holdLapsedToWaitlist === true, data.holdLapsedAtDeadline === true)] : []),
      ...(messageType === "DECLARATION_HOLD_EXPIRED" && data.holdLapsedNext ? [copy.holdLapsedNext(data.holdLapsedNext)] : []),
      // The participant's reason (§558), on the club's copy only: the club asked for it, the person knows it.
      ...(messageType === "REGISTRATION_CANCELLED" && clubCopy && data.cancelReasonKind
        ? [copy.cancelReason(data.cancelReasonKind, data.cancelReasonText)]
        : []),
      /*
        A group run's signer's copy (§419): that the document is masked in it, when the text asked
        for one, and always how to have a declaration one did not sign deleted — the address was
        never confirmed, so the message may have reached somebody who signed nothing.
      */
      ...((messageType === "GROUP_RUN_DECLARATION_SIGNED" || messageType === "GROUP_RUN_DECLARATION_ARCHIVE") && data.groupRunMinorName
        ? [copy.groupRunMinor(data.participantName, data.groupRunMinorName, messageType === "GROUP_RUN_DECLARATION_ARCHIVE")]
        : []),
      ...(messageType === "GROUP_RUN_DECLARATION_SIGNED"
        ? [...(data.idDocumentMasked ? [copy.groupRunMasked] : []), copy.groupRunNotYou(data.contactUrl)]
        : []),
      /*
        «Schimbă adresa»: after the body whoever wrote it — to the old address, that its links are dead and the contact
        page to object; to the new one, where the registration stands, whether its next step follows, and the contact page.
      */
      ...(messageType === "REGISTRATION_ADDRESS_REMOVED" ? [copy.addressRemovedLinks, copy.addressRemovedObject(data.contactUrl)] : []),
      ...(messageType === "REGISTRATION_ADDRESS_ADDED"
        ? [copy.addressAddedStatus(data.currentStatus, data.addressNextStep === true), copy.addressAddedNotYours(data.contactUrl)]
        : []),
      // The wish recorded at the desk (§1017): the way back, above its button — only where the button is (never a club copy, §320).
      ...(messageType === "LIST_CONSENT_RECORDED" && actionUrl ? [copy.listConsentRecordedUndo] : []),
      /*
        A night event (§394, the question §382 left open): the reminder of a date that starts after
        dusk says the sunset and to bring a light. After the body — a fact about this date, not a matter of how the club writes — so a reminder the club
        reworded still says it. Only when the renderer set it, and it sets it only on the reminder.
      */
      ...(messageType === "EVENT_REMINDER" && data.nightEventSunset !== undefined
        ? [
            copy.nightEvent({
              sunset: data.nightEventSunset,
              sunrise: data.nightEventSunrise ?? "",
              start: data.nightEventStart ?? "",
              end: data.nightEventEnd ?? "",
              endSource: data.nightEventEndSource ?? null,
              isGroupRun: data.nightEventIsGroupRun === true,
              after: data.nightEventAfter === true,
            }),
          ]
        : []),
      // What changed and the organizer's own words, after the body and whoever wrote it (§331).
      ...noticeParts(messageType, locale, data),
      // The organizer's message itself, after its one framing sentence (§364).
      ...organizerMessageParts(messageType, data, locale, bulkCopy),
      // …and under it, where the send asked for them, the confirmed runner's own number and desk code (§943).
      ...(messageType === "ORGANIZER_MESSAGE" ? organizerQrLines(locale, data) : []),
      // …and, where the send ticked «Atașează traseul (GPX)», the line with the route's file (§987).
      ...(messageType === "ORGANIZER_MESSAGE" ? organizerRouteGpxLines(locale, data) : []),
      // A newsletter's own words, and what the platform says around every newsletter message (§445).
      ...newsletterParts(messageType, data),
      ...newsletterLines(messageType, locale, data),
      /*
        The club's copy carries no QR (§320), so it says whose the QR was, in its place (§547): the
        person's name and race number, «—» before one is given — the line the runner's copy draws
        beside the code. Not a family's one confirmation, whose blocks already name everybody.
      */
      ...(clubCopy && !bulkCopy && QR_MESSAGES.has(messageType) && !familyConfirmedShape ? [qrIdentityLine(locale, data)] : []),
      // The club's limit under the link for another person (§389), whoever wrote the words above:
      // the number is the setting's, from the row, and a club text needs no field to state it.
      // In the facts box instead when the kept form is in hand (§468).
      ...(messageType === "REGISTER_ANOTHER_PERSON" && !atAddressCap && !familyGone && !familySittingShape && !data.familyPersonName && data.addressCap !== undefined
        ? [copy.addressCapLine(data.addressCap)]
        : []),
    ],
    action: familySittingShape
      ? actionUrl
        ? { label: copy.familySitting.action(familySittingPeople.length), url: actionUrl }
        : undefined
      : familyConfirmedShape
        ? actionUrl
          ? { label: copy.familyConfirmed.action, url: actionUrl }
          : undefined
        : entry.action && actionUrl
        ? { label: typeof entry.action === "function" ? entry.action(data) : entry.action, url: actionUrl }
        : undefined,
    /*
      «Nu înscriu această persoană» (§468): the same single-use link's other answer, under the
      confirmation button and only beside it — never at the limit, never once the kept form is gone,
      never on a club copy (which carries no action at all, §320).
    */
    secondaryAction:
      messageType === "REGISTER_ANOTHER_PERSON" && !atAddressCap && !familyGone && entry.action && actionUrl && data.familyDeclineUrl
        ? { label: copy.familyDecline, url: data.familyDeclineUrl }
        : // «Vin!» (§812): «Nu vin» under «Da, vin», the same send's other link — only beside the confirm button. «Vii mâine?» (§818) has the same two.
          (messageType === "RSVP_ASK" || (messageType === "RSVP_CONFIRM" && (data.rsvpStage === undefined || data.rsvpStage === "confirm"))) && entry.action && actionUrl && data.rsvpWithdrawUrl
          ? { label: copy.rsvpNo, url: data.rsvpWithdrawUrl, note: copy.rsvpNameNote }
          : undefined,
    // «Nu mai vreau emailurile „Vii?”» (§1123): a subscriber's one-press way out, under the two buttons, to their page's `?stop=ask`.
    // An earlier answerer's way out is «Nu mă mai întreba la seria aceasta», under the message as before.
    stopLink:
      messageType === "RSVP_ASK" && data.rsvpAskAnswerer !== true && entry.action && actionUrl && data.rsvpWithdrawUrl && data.newsletterManageUrl
        ? { label: copy.newsletterWords.stopAsk, url: `${data.newsletterManageUrl}?stop=ask` }
        : undefined,
    /*
      «Nu mai pot ajunge» (§558): only on a message about a live registration, and only with the link
      the renderer minted for this send — never on a club copy, whose data lost it above (§320).
    */
    cannotCome:
      !clubCopy &&
      CANNOT_COME_MESSAGES.has(messageType) &&
      data.cannotComeUrl &&
      // The family link only in the family sitting's shape (§558): the kept form's «Nu înscriu această
      // persoană» sits beside it, and a second "no" there would cancel the person already registered.
      (messageType !== "REGISTER_ANOTHER_PERSON" || familySittingShape)
        ? { label: copy.cannotCome.label, url: data.cannotComeUrl, note: copy.cannotCome.note }
        : undefined,
    /*
      «Vin» (the decision «Cere reconfirmarea»): only on an organizer's message, only beside «Nu mai pot ajunge» and only
      with the link the renderer set for a send that asked — never on a club copy, whose data lost it above (§320).
    */
    reconfirm:
      !clubCopy && messageType === "ORGANIZER_MESSAGE" && data.cannotComeUrl && data.reconfirmUrl
        ? { label: copy.reconfirm.label, url: data.reconfirmUrl, note: copy.reconfirm.note }
        : undefined,
    /*
      «Semnează declarația» (§947): only on an organizer's message, and only with the link the renderer minted for a send
      that ticked it and a registration that owes the declaration — never on a club copy, whose data lost it above (§320).
    */
    signDeclaration:
      !clubCopy && messageType === "ORGANIZER_MESSAGE" && data.signDeclarationUrl
        ? { label: copy.signDeclaration.label, url: data.signDeclarationUrl, note: copy.signDeclaration.note }
        : undefined,
    image: entry.image?.(data),
    // The facts block on the messages that carry it; on a ticked organizers' message, its «Program» row alone (§958).
    eventFacts: factsBlock ?? programmeBlock,
    links: (() => {
      const own = [
        // «Toate înscrierile mele» first under a family's button (§519): each person's state, before and after the press.
        ...(familySittingShape && data.familyMineUrl ? [{ label: copy.familySitting.mine, url: data.familyMineUrl }] : []),
        ...(entry.links?.(linkData) ?? []),
        // The club's refusal (§618): the terms it was made under, in this half's language, from `APP_BASE_URL`.
        ...(messageType === "REGISTRATION_CANCELLED" && data.refusedGround ? [{ label: copy.termsLink, url: termsUrl(locale) }] : []),
        // Every newsletter message's way out (§445; Legea 506/2004 art. 12(2)): the subscriber's own page.
        ...((messageType === "NEWSLETTER" || messageType === "NEW_EVENT_ALERT" || messageType === "RSVP_ASK") && data.newsletterManageUrl
          ? [{ label: copy.newsletterWords.manage, url: data.newsletterManageUrl }]
          : []),
        // «Nu mă mai întreba la seria aceasta» (§823): in the question an earlier answerer gets, never in a subscriber's — their way out is above.
        ...(messageType === "RSVP_ASK" && data.rsvpAskAnswerer === true && data.rsvpRefuseUrl ? [{ label: copy.newsletterWords.refuse, url: data.rsvpRefuseUrl }] : []),
      ];
      // The club's archive copy and the staff invitation are not a participant's message.
      if (
        messageType === "DECLARATION_ARCHIVE" ||
        messageType === "GROUP_RUN_DECLARATION_ARCHIVE" ||
        messageType === "STAFF_INVITATION" ||
        // …nor a member's invitation (§524): no event, no registration, nothing of a participant's to link.
        messageType === "MEMBER_INVITATION" ||
        // …nor the answer to a membership request (§1165).
        messageType === "MEMBERSHIP_APPROVED" ||
        messageType === "MEMBERSHIP_DECLINED" ||
        // …nor the Administrators' notice of a moved template (§639): its one link is its button.
        messageType === "LEGAL_TEMPLATES_CHANGED" ||
        // …nor the outage grace's two (§657): to the Administrators, about no event and nobody's data.
        messageType === "UNREACHABLE_WINDOW_OPENED" ||
        messageType === "UNREACHABLE_WINDOW_CLOSED" ||
        // …nor the members' shop's three (§683): about an order, no event and no registration.
        messageType === "SHOP_ORDER_PLACED" ||
        messageType === "SHOP_ORDER_PAID" ||
        messageType === "SHOP_ORDER_CLUB_NOTICE" ||
        // …nor the organizers' notice of a volunteer's sign-up (§754): to colleagues, its one link is its button.
        messageType === "VOLUNTEER_CLUB_NOTICE" ||
        // …nor the Administrators' places alert (§906): to colleagues, its one link is its button.
        messageType === "PLACES_ALERT" ||
        // …nor the deadline release's summary (§914), for the same reason.
        messageType === "UNSIGNED_RELEASED"
      ) {
        return own.length > 0 ? own : undefined;
      }
      const seen = new Set(own.map((link) => link.url));
      return [
        ...own,
        ...standardLinks(linkData, copy.moreLinks).filter((link) => !seen.has(link.url)),
        // The club's Facebook and Instagram, last, and on the organizers' own message alone (§957).
        ...(messageType === "ORGANIZER_MESSAGE" ? organizerSocialLinks(copy.moreLinks) : []),
      ];
    })(),
    closing: copy.closing,
    // The reply address's line, and — on the three messages that reach a volunteer or their guardian — the contact person of the
    // category of the role concerned (§774), when the club has set one. Not on the club's copy: it is the volunteer's message.
    // «Punctul tău» (§956) is the fourth: whom to ask about the point is the same person, as the role's message has it.
    footer: (() => {
      const concerned =
        !clubCopy &&
        (messageType === "VOLUNTEER_RECEIVED" || messageType === "VOLUNTEER_ROLE_ASSIGNED" || messageType === "VOLUNTEER_GUARDIAN_REQUEST" || messageType === "VOLUNTEER_POINT")
          ? (data.volunteer?.contacts ?? [])
          : [];
      // The telephone as a person reads it («+40 712 345 678»); with two persons or more each is said with its category, so no one
      // has to guess whose is whose («Traseu: Ana · …; Start / Sosire: Dan · …»).
      const contacts = concerned
        .map((contact) => {
          const words = contactParts(contact).join(" · ");
          const category = locale === "en" ? contact.categoryEn : contact.categoryRo;
          return words !== "" && concerned.length > 1 && category ? `${category}: ${words}` : words;
        })
        .filter((words) => words !== "");
      // The contact line ends on the last word of the last contact: a full stop after an address would read as part of it. When the
      // reply line follows, the stop is the join's.
      const lines = [contacts.length > 0 ? copy.volunteerContact(contacts.join("; ")) : undefined, data.replyTo ? copy.footer : undefined].filter(Boolean);
      return lines.length > 0 ? lines.join(". ") : undefined;
    })(),
    // Not on the club's copy either (§320, §324): "this message comes to you about your
    // registration" is addressed to the participant, and the copy lands in the club's mailbox.
    privacy: carriesNoPrivacyLine(messageType) || clubCopy
      ? undefined
      : {
          // The confirmation answers a request, as "registration is open" does; the newsletter
          // itself and its alerts name the way out that sits under their button (§445).
          text: (messageType === "REGISTRATION_OPENED" || messageType === "NEWSLETTER_CONFIRM"
            ? copy.privacyFooterInterest
            : messageType === "RSVP_CONFIRM"
              ? copy.privacyFooterRsvp
            : messageType === "GROUP_RUN_DECLARATION_SIGNED"
              ? copy.privacyFooterDeclaration
              : messageType === "EVENT_INVITATION"
                ? copy.privacyFooterInvitation
              : messageType === "VOLUNTEER_RECEIVED"
                ? copy.privacyFooterVolunteer
              : messageType === "VOLUNTEER_INVITATION"
                ? copy.privacyFooterVolunteerInvitation
              : messageType === "VOLUNTEER_GUARDIAN_REQUEST"
                ? copy.privacyFooterGuardian
              : messageType === "VOLUNTEER_AGREEMENT_REQUEST" ||
                  messageType === "VOLUNTEER_AGREEMENT_ACCEPTED" ||
                  messageType === "VOLUNTEER_ROLE_ASSIGNED" ||
                  // «Punctul tău» (§956): to a person on the event's volunteers' list, as the role's message is.
                  messageType === "VOLUNTEER_POINT"
                ? copy.privacyFooterVolunteerAgreement
              : NEWSLETTER_MESSAGES.has(messageType)
                ? copy.privacyFooterNewsletter
                : copy.privacyFooter)(controllerName()),
          url: privacyUrl,
        },
  };
}

/**
 * How long the "my registrations" link lives, from the constant it is minted with (`DEFAULT_TOKEN_HOURS`):
 * what a body built without `timingWords` says — the editor's starting text (`platformWords`) — so
 * no path reads "valabil  și".
 */
function defaultLinkLifetime(locale: EmailLocale): string {
  return durationPhrase(locale, DEFAULT_TOKEN_HOURS / 24, "days");
}

/**
 * How long the club keeps an archive copy of a declaration — "3 ani" / "3 years" — from the
 * retention sweep's own constant (§95, §419), so the copy's instruction and what the privacy notice
 * says cannot drift. The mailbox is not swept by the platform: the sentence is the reminder.
 */
export function archivePeriod(locale: EmailLocale): string {
  return durationPhrase(locale, RETENTION_PERIODS.registrationsYearsAfterEvent, "years");
}

/** How long the organizers keep a volunteer's offer from the event's start (§754), from the sweep's own constant. */
export function volunteerDays(locale: EmailLocale): string {
  return durationPhrase(locale, RETENTION_PERIODS.volunteerDaysAfterEvent, "days");
}

/** How long the backoffice keeps the whole identity document after the event (§95), from the same constants. */
export function identityDays(locale: EmailLocale): string {
  return durationPhrase(locale, RETENTION_PERIODS.identityAndHealthDaysAfterEvent, "days");
}

/**
 * The deadlines a message states, as words in one half's language (§377).
 *
 * The renderer and the preview always hand the numbers over; a caller that does not — a test, a
 * fixture — reads the club's defaults, which are exactly the numbers an unset setting has, so a
 * message never goes out with a blank where a duration belongs.
 */
function timingWords(locale: EmailLocale, timings: TemplateData["timings"]): Partial<TemplateData> {
  const numbers = timings ?? { ...DEFAULT_DEADLINES };
  return {
    confirmationHours: hoursPhrase(locale, numbers.confirmationHours),
    holdMinutes: minutesPhrase(locale, numbers.holdMinutes),
    offerHours:
      timings?.offerMinutes !== undefined ? minutesPhrase(locale, timings.offerMinutes) : hoursPhrase(locale, numbers.offerHours),
    reminderHours: numbers.reminderHours > 0 ? leadPhrase(locale, numbers.reminderHours) : "",
    confirmationOpens: timings?.confirmationOpensDays ? daysPhrase(locale, timings.confirmationOpensDays) : undefined,
    // The link's own lifetime (`domain/token-lifetime.ts`), the constant the token is minted with.
    linkLifetime: durationPhrase(locale, timings?.linkDays ?? DEFAULT_TOKEN_HOURS / 24, "days"),
  };
}

/**
 * The messages that carry the event's facts block (§392): the confirmation, the reminder, and the
 * declaration request — which, for a race with a participation window, is the participation
 * confirmation itself (§104), sent at once and again when the window opens. And the newsletter's
 * new-event alert (§445): a subscriber deciding whether to come reads the same when, where,
 * programme, route, cost and links as a runner who registered, from the same function. And the
 * verification email (§536; the owner, 2026-09-28): the first message says which event, when and
 * where, under the one line that says what to press.
 */
const EVENT_FACTS_MESSAGES: ReadonlySet<EmailMessageType> = new Set([
  "VERIFY_REGISTRATION_EMAIL",
  "REGISTRATION_CONFIRMED",
  "EVENT_REMINDER",
  "COMPLETE_DECLARATION",
  "NEW_EVENT_ALERT",
  // «Vin!» (§811): the person deciding whether to come reads the same when and where as the others.
  "RSVP_CONFIRM",
  // «Vii mâine la …?» (§818): the same, to the person asked.
  "RSVP_ASK",
  // The club's invitation to volunteer (§820): the person deciding whether to help reads the same when and where as the others.
  "VOLUNTEER_INVITATION",
]);

/**
 * The messages that are not to a person about their own data (§323), and so carry no privacy line:
 * the club's (the archive copies and the confirmation notice go to the club's mailboxes) and the
 * staff's (an invitation says what the account keeps in its own body; the Administrators' notices are
 * about nobody's data) — read from the audience map (`domain/email-audience.ts`, §670). The public's —
 * the newsletter, «registration is open», an invitation to an event — keep their line.
 */
function carriesNoPrivacyLine(messageType: EmailMessageType): boolean {
  const audience = audienceOf(messageType);
  return audience === "club" || audience === "staff";
}

/**
 * Who the controller is, as the privacy line names it (§323): the club's legal name from the
 * environment (`CLUB_LEGAL_NAME`, the same fact the legal templates are filled with), else the
 * club's everyday name. Never a literal of the legal name: the repository is public (§98).
 */
function controllerName(): string {
  return env.CLUB_LEGAL_NAME ?? CLUB_NAME;
}

/** The privacy notice's address in one language, from `APP_BASE_URL` like every link here (§8). */
function privacyNoticeUrl(locale: EmailLocale): string {
  return `${env.APP_BASE_URL}${getPathname({ locale, href: "/legal/privacy" })}`;
}

/** The terms' address in one language (§618), the same way. */
function termsUrl(locale: EmailLocale): string {
  return `${env.APP_BASE_URL}${getPathname({ locale, href: "/legal/terms" })}`;
}

export function buildOutgoingEmail(params: {
  to: string;
  locale: EmailLocale;
  idempotencyKey: string;
  messageType: EmailMessageType;
  data: TemplateData;
  actionUrl?: string;
  attachments?: OutgoingEmail["attachments"];
  /** A calendar invitation (§672), never on a club copy (§320). */
  calendar?: OutgoingEmail["calendar"];
  /** The club's own wording for this message (§247), read once per batch by the caller. */
  overrides?: EmailCopy | null;
  /** The club's copies of this one message (§244); empty for every other message type. */
  cc?: readonly string[];
  bcc?: readonly string[];
}): OutgoingEmail {
  const { subject, html, text } = renderBilingual(params.messageType, params.locale, params.data, params.actionUrl, params.overrides);
  return {
    to: params.to,
    subject,
    html,
    text,
    locale: params.locale,
    idempotencyKey: params.idempotencyKey,
    ...(params.attachments && params.attachments.length > 0 ? { attachments: params.attachments } : {}),
    // Absent unless the club named where the answers go (§672), so every other message is as before.
    ...(params.calendar ? { calendar: params.calendar } : {}),
    // Absent rather than empty, so a message with no copies is byte-identical to before.
    ...(params.cc && params.cc.length > 0 ? { cc: params.cc } : {}),
    ...(params.bcc && params.bcc.length > 0 ? { bcc: params.bcc } : {}),
  };
}
