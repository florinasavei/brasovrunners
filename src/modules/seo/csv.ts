import { csvCell } from "@/modules/registrations/csv";
import { CSV_BOM } from "@/modules/newsletter/subscribers-csv";
import type { SeoRow } from "./query";

/**
 * «Descarcă CSV» on «SEO»: the breakdown on screen, every row Google gave (up to `SEO_ROW_LIMIT`), in the order on screen.
 * The registrations export's rules (`registrations/csv.ts`): every cell through `csvCell` — a search that starts with `=` opens
 * as text, never a formula — CRLF between lines and a BOM first for Excel on Windows (§550). Numbers as a spreadsheet reads
 * them: whole clicks and impressions, the click rate in per cent and the position with two decimals, a point between.
 */

export type SeoCsvHeader = { key: string; clicks: string; impressions: string; ctr: string; position: string; previousClicks: string };

export function buildSeoCsv(header: SeoCsvHeader, rows: readonly SeoRow[], compared: boolean): string {
  const head = [header.key, header.clicks, header.impressions, header.ctr, header.position, ...(compared ? [header.previousClicks] : [])];
  const lines = [
    head.map(csvCell).join(","),
    ...rows.map((row) =>
      [
        row.key,
        String(Math.round(row.clicks)),
        String(Math.round(row.impressions)),
        (row.ctr * 100).toFixed(2),
        row.impressions > 0 ? row.position.toFixed(2) : "",
        ...(compared ? [String(Math.round(row.previousClicks ?? 0))] : []),
      ]
        .map(csvCell)
        .join(","),
    ),
  ];
  return `${CSV_BOM}${lines.join("\r\n")}`;
}

/** `seo-cautari-2026-11-11-2026-12-08.csv`: the breakdown's word and the period. */
export function seoCsvFileName(word: string, from: string, to: string): string {
  return `seo-${word}-${from}-${to}.csv`;
}
