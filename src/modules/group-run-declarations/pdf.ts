import type { Database } from "@/db/types";
import { formatDay } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import { isLegalDocumentBody, type LegalDocumentBody } from "@/modules/legal-documents/domain/content-hash";
import { traceColumns } from "@/modules/legal-documents/domain/signature-trace";
import { declarationWords } from "@/modules/registrations/declaration-labels";
import { type DeclarationEntry, maskIdDocument, renderDeclarationPdf } from "@/modules/registrations/declaration-pdf";
import { type DeclarationAudience, eventMergeValues } from "@/modules/registrations/signed-declaration";
import { groupRunSignedFacts, groupRunSignedValues } from "./facts";
import { listSignedGroupRunDeclarations, type SignedGroupRunDeclaration } from "./repository";

/**
 * How a group-run declaration was signed, under the signature (§393): on the run's own page, not
 * from a link sent by email — the race's words (`signedByLink`) would say something untrue. The
 * same record beneath it: typed name, tick, the moment of signing, the text's fingerprint (§86).
 *
 * «Momentul semnării», as the platform records it, never a time stamp (§534, the counsel's point 14):
 * the text it signs says the same, and the Romanian law is cited by its number alone, so no title
 * beside the moment reads as a qualified eIDAS time stamp.
 */
const SIGNED_ON_PAGE: Record<Locale, string> = {
  ro: "Semnat electronic {when}, pe pagina alergării de pe site-ul clubului: nume tastat, bifă explicită de acceptare, momentul semnării, așa cum l-a înregistrat platforma clubului, și amprenta SHA-256 a textului citit — semnătură electronică simplă în sensul Regulamentului (UE) nr. 910/2014 (eIDAS) și al Legii nr. 214/2024.",
  en: "Signed electronically on {when}, on the run's page on the club's website: typed name, explicit acceptance tick, the moment of signing as the club's platform recorded it, and the SHA-256 fingerprint of the text read — a simple electronic signature under Regulation (EU) 910/2014 (eIDAS) and Romanian Law no. 214/2024.",
};

/**
 * The same line for a declaration a minor signed beside a parent (§769): two typed names, two ticks — the
 * minor's own signature and the parent's or guardian's — and the one moment and fingerprint, as the race's two
 * signatures are one press (§330).
 */
const SIGNED_ON_PAGE_MINOR: Record<Locale, string> = {
  ro: "Semnat electronic {when}, pe pagina alergării de pe site-ul clubului, de minor și de părintele sau tutorele legal, împreună: numele tastate ale amândurora, bifele explicite de acceptare, momentul semnării, așa cum l-a înregistrat platforma clubului, și amprenta SHA-256 a textului citit — semnătură electronică simplă în sensul Regulamentului (UE) nr. 910/2014 (eIDAS) și al Legii nr. 214/2024.",
  en: "Signed electronically on {when}, on the run's page on the club's website, by the minor and the parent or legal guardian together: both typed names, the explicit acceptance ticks, the moment of signing as the club's platform recorded it, and the SHA-256 fingerprint of the text read — a simple electronic signature under Regulation (EU) 910/2014 (eIDAS) and Romanian Law no. 214/2024.",
};

export function signedOnPageWords(locale: Locale, when: string, forMinor = false): string {
  return (forMinor ? SIGNED_ON_PAGE_MINOR : SIGNED_ON_PAGE)[locale].replace("{when}", when);
}

/**
 * One signed group-run declaration as a PDF (§393), drawn by the race declaration's own renderer
 * (§95): the lockup, the title, the text with its blanks filled in bold (§225), the typed name in a
 * hand, the version and the hash. Rendered from the rows on request, never stored as a file.
 *
 * `audience` as §320 decided for the race's: `participant` — the signer's own copy and the
 * backoffice's, the identity document as typed; `club` — the archive copy that leaves the platform
 * for a mailbox nothing sweeps, the document masked in the text and on the signature line alike,
 * from one value so the two cannot disagree. Required, never defaulted.
 *
 * The signer declares for themselves, so `{{participant}}` and `{{declarant}}` are the signer and
 * `{{guardian}}` an em dash, as on an adult's race declaration — or, since §769, a minor signs with a
 * parent, and the page draws **both signatures** with the race's own block (§330, `renderDeclarationPdf`'s
 * `signature.minor`): the minor's own signature, then the parent's or guardian's under it, one date, the
 * heading «DREPT PENTRU CARE SEMNĂM». No identity-document line: a group run asks none of a minor.
 */
export async function renderGroupRunDeclarationPdf<T extends Record<string, unknown>>(
  db: Database<T>,
  signed: SignedGroupRunDeclaration,
  audience: DeclarationAudience,
  now: Date,
): Promise<Buffer | undefined> {
  const entry = await signedEntry(db, signed, audience);
  if (!entry) return undefined;
  return renderDeclarationPdf({ entries: [entry], locale: signed.locale, generatedAt: now, labels: declarationWords(signed.locale, now) });
}

/**
 * Every declaration signed for a group run, all its dates, in one PDF, oldest first (§1154) — what a
 * race has had since §95 (`renderEventDeclarationsPdf`), drawn the same way: the labels in the
 * reader's language, each declaration in the one it was signed in, whole, with the footer that says
 * when to delete the file while an old text's identity document is still in it (§320, §418).
 * Undefined when nobody signed.
 */
export async function renderGroupRunDeclarationsPdf<T extends Record<string, unknown>>(
  db: Database<T>,
  eventId: string,
  locale: Locale,
  now: Date,
): Promise<{ pdf: Buffer; count: number } | undefined> {
  const events = new Map<string, ReturnType<typeof eventMergeValues>>();
  const readEvent = (id: string, language: Locale) => {
    const key = `${id} ${language}`;
    const read = events.get(key) ?? eventMergeValues(db, id, language);
    events.set(key, read);
    return read;
  };
  const entries: DeclarationEntry[] = [];
  for (const signed of await listSignedGroupRunDeclarations(db, eventId)) {
    const entry = await signedEntry(db, signed, "participant", readEvent);
    if (entry) entries.push(entry);
  }
  if (entries.length === 0) return undefined;
  const labels = declarationWords(locale, now);
  const pdf = await renderDeclarationPdf({ entries, locale, generatedAt: now, labels, idDocumentsNotice: labels.idDocumentsNotice });
  return { pdf, count: entries.length };
}

/** One signature as the renderer draws it; undefined when its event is gone. */
async function signedEntry<T extends Record<string, unknown>>(
  db: Database<T>,
  signed: SignedGroupRunDeclaration,
  audience: DeclarationAudience,
  readEvent?: Parameters<typeof groupRunSignedFacts>[2],
): Promise<DeclarationEntry | undefined> {
  /*
    What the blanks said at the signing (§523, `signed_facts`): a date moved or renamed since never
    changes what a signed declaration says (§57). A row from before §523 kept none, and reads the
    event as it is — its text names no series field, so nothing of the series is filled or dropped.
    The signing's own reading (`groupRunSignedFacts`, §556), so the fingerprint is over this text.
  */
  const event = await groupRunSignedFacts(db, signed, readEvent);
  if (!event) return undefined;
  const idDocument = audience === "club" && signed.idDocument !== null ? maskIdDocument(signed.idDocument) : signed.idDocument;
  // Inside a sentence, and under the "Data" label where it starts the value (§349).
  const when = formatDay(signed.acceptedAt, { locale: signed.locale, timeZone: event.timezone, style: "long", withTime: true, position: "inline" });
  const whenStart = formatDay(signed.acceptedAt, { locale: signed.locale, timeZone: event.timezone, style: "long", withTime: true });
  const body: LegalDocumentBody = isLegalDocumentBody(signed.body) ? signed.body : { sections: [] };
  return {
    title: signed.title,
    body,
    values: groupRunSignedValues(event, { ...signed, idDocument }),
    eventTitle: event.title,
    version: signed.version,
    contentSha256: signed.contentSha256,
    effectiveAt: signed.effectiveAt,
    // The row's own fingerprint of what was signed (§556), never one computed now.
    textHash: signed.textHash,
    signature: {
      typedName: signed.typedName,
      idDocument,
      // The minor's own signature beside the parent's (§769, §330's block), when a parent signed for one.
      minor: signed.minorTypedName === null ? null : { typedName: signed.minorTypedName, idDocument: null },
      signedAt: whenStart,
      signedAtInline: when,
      acceptedAt: signed.acceptedAt,
      // The press's IP address and browser (§771, amending §769); a group run is always signed on its page.
      trace: traceColumns({ ip: signed.ip, userAgent: signed.userAgent }, true),
      method: signedOnPageWords(signed.locale, when, signed.minorTypedName !== null),
    },
  };
}
