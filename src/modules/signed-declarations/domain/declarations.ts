import { foldTerm } from "@/db/name-search";
import type { LegalDocumentKey } from "@/db/schema/legal-documents";
import type { RegistrationStatus } from "@/db/schema/registrations";
import { seriesKey } from "@/modules/events/domain/series";

/**
 * «Documente legale» → «Declarații semnate» (§1154), the pure half: what a row of the page is, the run it is counted under, the search
 * by name and the order. No database, no request, no words: `signed-declarations/declarations.ts` reads, the page says it.
 *
 * Two tables keep signatures and stay two: a race's declaration belongs to a registration (`declaration_acceptances`), a group run's
 * to nobody's registration (`group_run_declarations`, §393). Here they are one list, for whoever has to show them all at once.
 *
 * **No identity document is anywhere here**, as on the race-day list (§1018): it stays in the PDF, opened one at a time or as a run's
 * bundle, every download on the trail.
 */

/** Which of the two tables a row was read from: it says which PDF the row opens and which bundle its run downloads. */
export type DeclarationSource = "registration" | "groupRun";

/** The event a declaration was signed for, as the page names it. */
export type DeclarationEvent = {
  id: string;
  type: string;
  /** In the reader's language; null for an event that has no text in it. */
  title: string | null;
  /** In the site's default language: what names the run a weekly date belongs to (`seriesKey`, §113, §523). */
  seriesTitle: string | null;
  startsAt: Date;
  timezone: string;
};

/** One signed declaration: what a row of the page draws, and nothing more. */
export type SignedDeclarationRow = {
  source: DeclarationSource;
  /** The registration's id, or the group run's declaration's own: what the PDF's address names. */
  id: string;
  /** Who takes part: the runner, the minor included. */
  name: string;
  /** The parent or guardian who signed for a minor; null for an adult. */
  guardian: string | null;
  signedAt: Date;
  /** The version signed, and its row in «Documente legale», where its text is read. */
  documentId: string;
  documentKey: LegalDocumentKey;
  version: number;
  /** The SHA-256 of the exact text signed (§556); null on a signature from before it. */
  textHash: string | null;
  /** Signed on the printed form and recorded by a colleague (BR-REQ-037-07); a group run is always signed on its page. */
  paper: boolean;
  /** Who recorded the paper one; null for one signed online, and for an account deleted since. */
  recordedByName: string | null;
  /** The registration's state; null for a group run, which registers nobody. */
  status: RegistrationStatus | null;
  /** The one signature that covers every date of a weekly run (§523). */
  series: boolean;
  event: DeclarationEvent;
};

/** A run and the declarations signed for it: one line of the page's «Eveniment», and one PDF. */
export type SignedRun = {
  key: string;
  source: DeclarationSource;
  /** The newest signature: its event names the run and stands for it in the address and in the bundle's. */
  newest: SignedDeclarationRow;
  /** A weekly run rather than one date: signed for the series, or on more than one of its dates. */
  recurring: boolean;
  rows: readonly SignedDeclarationRow[];
};

/**
 * The run a declaration is counted under. A registration's is its event: two editions of a race are two races, whatever their
 * titles. A group run's is the series its date belongs to now (§113, §523) — the dates its own fold in the backoffice lists together,
 * and its bundle prints together — or the date alone when it has no title to be grouped by.
 */
export function runKeyOf({ source, event }: Pick<SignedDeclarationRow, "source" | "event">): string {
  return source === "groupRun" && event.seriesTitle !== null
    ? `${source}\n${seriesKey({ type: event.type, title: event.seriesTitle })}`
    : `${source}\n${event.id}`;
}

const newestFirst = (a: SignedDeclarationRow, b: SignedDeclarationRow) => b.signedAt.getTime() - a.signedAt.getTime() || a.id.localeCompare(b.id);

/** The runs somebody signed for, the one signed last first. */
export function runsOf(rows: readonly SignedDeclarationRow[]): SignedRun[] {
  const byKey = new Map<string, SignedDeclarationRow[]>();
  for (const row of [...rows].sort(newestFirst)) {
    const key = runKeyOf(row);
    const run = byKey.get(key);
    if (run) run.push(row);
    else byKey.set(key, [row]);
  }
  return [...byKey].map(([key, run]) => ({
    key,
    source: run[0].source,
    newest: run[0],
    recurring: run[0].source === "groupRun" && run.some((row) => row.series || row.event.id !== run[0].event.id),
    rows: run,
  }));
}

/**
 * The runs an event stands for in the address: any date of a weekly run names the whole run, so an address kept from an older date
 * still opens it. Empty for an event nobody signed for, which the page reads as no filter. An event that takes registrations and
 * offers the group run's declaration as well stands for both.
 */
export function runsOfEvent(runs: readonly SignedRun[], eventId: string): SignedRun[] {
  return runs.filter((run) => run.rows.some((row) => row.event.id === eventId));
}

/** Whether a row answers «Caută după nume»: a part of the runner's name or of the parent's, blind to case and diacritics (§312). */
export function matchesName(row: Pick<SignedDeclarationRow, "name" | "guardian">, typed: string): boolean {
  const term = foldTerm(typed.trim());
  return [row.name, row.guardian].some((name) => name !== null && foldTerm(name).includes(term));
}

/** The columns the list may be sorted by, as they stand in the address. */
export const SIGNED_DECLARATION_SORT_KEYS = ["name", "event", "signedAt"] as const;
export type SignedDeclarationSortKey = (typeof SIGNED_DECLARATION_SORT_KEYS)[number];

/**
 * The list in the asked order: a name and an event's title as the reader's language sorts them, an event's dates in their own order.
 * Ties go to the newest signature, then to the id, so a row never changes page between two visits.
 */
export function sortDeclarations(rows: readonly SignedDeclarationRow[], sort: SignedDeclarationSortKey, dir: "asc" | "desc", locale: string): SignedDeclarationRow[] {
  const words = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
  const compare: Record<SignedDeclarationSortKey, (a: SignedDeclarationRow, b: SignedDeclarationRow) => number> = {
    name: (a, b) => words.compare(a.name, b.name),
    event: (a, b) => words.compare(a.event.title ?? "", b.event.title ?? "") || a.event.startsAt.getTime() - b.event.startsAt.getTime(),
    signedAt: (a, b) => a.signedAt.getTime() - b.signedAt.getTime(),
  };
  const turn = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => turn * compare[sort](a, b) || newestFirst(a, b));
}
