import { intlLocale } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import type { RichTextDoc } from "@/modules/content/rich-text/domain/schema";
import { CLUB_ORIGINS, type ClubOrigin } from "@/modules/legal-documents/templates/club-facts";

/**
 * How the club began, as the first text of the section «Cum a început» (§1063, made a section the club writes by §1065; the
 * owner, 2026-12-04: «nu ar trebui să afișez neapărat grupul de WhatsApp, să pot edita eu ce am făcut aici»): `club/legal.json`'s
 * `origins`, written once as a document of the site's rich-text editor, in each language — a list, oldest first, each step its
 * day, then its words, linked to the public page that shows it with that site's name after it, and the page's own words where the
 * club quotes them. Only the seed of a page saved before it had sections (`page-settings.ts`): from the first save on, the words
 * are the club's, kept in the page's row, and this file is no longer read for them.
 */

/** A day as the identity line writes it (§1061): «23 iulie 2025», "23 July 2025". */
export function foundedDay(locale: Locale, day: Date): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(day);
}

/** The site a step's page is on, as a reader recognises it: `www.facebook.com` → «facebook.com». */
function siteOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

/** The page's words quoted in the language's own marks: „…” in Romanian, “…” in English. */
function quoted(locale: Locale, words: string): string {
  return locale === "ro" ? `„${words}”` : `“${words}”`;
}

/** The steps as one document in `locale`; the empty document for a club whose file tells none. */
export function originsDoc(locale: Locale, steps: readonly ClubOrigin[] = CLUB_ORIGINS): RichTextDoc {
  if (steps.length === 0) return { type: "doc", content: [] };
  return {
    type: "doc",
    content: [
      {
        type: "bulletList",
        content: steps.map((step) => ({
          type: "listItem" as const,
          content: [
            {
              type: "paragraph" as const,
              content: [
                { type: "text" as const, text: foundedDay(locale, step.day), marks: [{ type: "bold" as const }] },
                ...(step.url
                  ? [
                      { type: "text" as const, text: ": " },
                      { type: "text" as const, text: step.words[locale], marks: [{ type: "link" as const, attrs: { href: step.url } }] },
                      { type: "text" as const, text: ` (${siteOf(step.url)})` },
                    ]
                  : [{ type: "text" as const, text: `: ${step.words[locale]}` }]),
              ],
            },
            ...(step.quote
              ? [{ type: "paragraph" as const, content: [{ type: "text" as const, text: quoted(locale, step.quote[locale]), marks: [{ type: "italic" as const }] }] }]
              : []),
          ],
        })),
      },
    ],
  };
}
