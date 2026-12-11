import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { routing } from "@/i18n/routing";
import { readSearchConsole, type SeoPageRow, type SeoRow, type SeoTotals } from "@/modules/seo/search-console";
import { canReadSeo } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { env } from "@/shared/config/env";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import Panel from "@/shared/ui/Panel";
import TopScrollbar from "@/shared/ui/TopScrollbar";
import { frameIdFor } from "@/shared/ui/top-scrollbar";

type Props = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

/** A number column: right-aligned, never wrapped. */
const FIGURE_SX = { whiteSpace: "nowrap", textAlign: "right" } as const;

/** A page's address as the reader knows it: its path, decoded; the site's root is «/». */
function shownPath(url: string): string {
  try {
    const path = new URL(url).pathname;
    return decodeURI(path);
  } catch {
    return url;
  }
}

/** A table that scrolls sideways on a phone rather than squeezing its columns into 320px, its scrollbar on top too (§977). */
function Frame({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  return (
    <Box>
      <TopScrollbar frameId={frameIdFor(name)} />
      <Box id={frameIdFor(name)} sx={{ overflowX: "auto" }}>
        <Table size="small" aria-label={label}>
          {children}
        </Table>
      </Box>
    </Box>
  );
}

/**
 * «SEO» (the owner, 2026-12-11: «under admin I wanna have SEO» — «I wanna see page vizits and searches inside the
 * <domain> backoffice»): what Google Search Console knows of the site, read as the club's Google account,
 * read-only — the month's clicks, impressions, click rate and position against the month before, the searches the site
 * was shown for, its pages, and the pages that lost clicks. For the Organizer and the Administrators (`canReadSeo`),
 * asserted here (BR-REQ-060-01). Nothing here writes, and nothing touches the database.
 *
 * Without the three `GSC_OAUTH_*` variables the page says which are missing; a refusal from Google is one line with its
 * reason, never an error page. Visits (Vercel Web Analytics) are not here: they wait for a line in the privacy notice.
 */
export default async function SeoPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const actor = await requireStaff();
  if (!canReadSeo(actor.role)) notFound();

  const t = await getTranslations("Admin");
  const format = await getFormatter();
  const answer = await readSearchConsole(env, new Date());

  const count = (value: number) => format.number(Math.round(value));
  const rate = (value: number) => format.number(value, { style: "percent", maximumFractionDigits: 1 });
  const place = (value: number) => (value > 0 ? format.number(value, { maximumFractionDigits: 1 }) : "–");
  const day = (iso: string) => format.dateTime(new Date(`${iso}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });

  const header = (
    <Box>
      <Typography variant="h2" sx={HEADING_SX.title}>
        {t("seo.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t("seo.intro")}
      </Typography>
    </Box>
  );

  if (!answer.ok) {
    const words =
      answer.reason === "unconfigured" ? t("seo.unconfigured") : answer.reason === "no-property" ? t("seo.noProperty") : t("seo.error", { reason: answer.reason });
    return (
      <Stack spacing={3} data-testid="seo-page">
        {header}
        <Alert severity={answer.reason === "unconfigured" ? "info" : "warning"} data-testid="seo-unread">
          {words}
        </Alert>
      </Stack>
    );
  }

  const report = answer.report;
  const totals: { key: keyof SeoTotals; shown: (value: number) => string }[] = [
    { key: "clicks", shown: count },
    { key: "impressions", shown: count },
    { key: "ctr", shown: rate },
    { key: "position", shown: place },
  ];
  const figures = (row: SeoRow) => (
    <>
      <TableCell sx={FIGURE_SX}>{count(row.clicks)}</TableCell>
      <TableCell sx={FIGURE_SX}>{count(row.impressions)}</TableCell>
      <TableCell sx={FIGURE_SX}>{rate(row.ctr)}</TableCell>
      <TableCell sx={FIGURE_SX}>{place(row.position)}</TableCell>
    </>
  );
  const figureHeads = (
    <>
      <TableCell sx={FIGURE_SX}>{t("seo.totals.clicks")}</TableCell>
      <TableCell sx={FIGURE_SX}>{t("seo.totals.impressions")}</TableCell>
      <TableCell sx={FIGURE_SX}>{t("seo.totals.ctr")}</TableCell>
      <TableCell sx={FIGURE_SX}>{t("seo.totals.position")}</TableCell>
    </>
  );
  const pageLink = (row: SeoPageRow) => (
    <MuiLink href={row.key} target="_blank" rel="noopener" sx={{ wordBreak: "break-word" }}>
      {shownPath(row.key)}
    </MuiLink>
  );

  return (
    <Stack spacing={3} data-testid="seo-page">
      {header}
      <Typography variant="body2" color="text.secondary">
        {t("seo.window", { from: day(report.from), to: day(report.to), previousFrom: day(report.previousFrom), previousTo: day(report.previousTo) })}
      </Typography>

      <Panel glyph="seoTotals" title={t("seo.totals.title")} intro={t("seo.totals.intro")} id="totals" data-testid="seo-totals">
        <Frame name="seo-totals" label={t("seo.totals.title")}>
          <TableHead>
            <TableRow>
              <TableCell>{t("seo.totals.measure")}</TableCell>
              <TableCell sx={FIGURE_SX}>{t("seo.totals.now")}</TableCell>
              <TableCell sx={FIGURE_SX}>{t("seo.totals.before")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {totals.map(({ key, shown }) => (
              <TableRow key={key}>
                <TableCell>{t(`seo.totals.${key}`)}</TableCell>
                <TableCell sx={{ ...FIGURE_SX, fontWeight: 700 }}>{shown(report.current[key])}</TableCell>
                <TableCell sx={FIGURE_SX}>{shown(report.previous[key])}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Frame>
      </Panel>

      <Panel glyph="seoSearches" title={t("seo.searches.title")} intro={t("seo.searches.intro")} id="searches" data-testid="seo-searches">
        {report.queries.length === 0 ? (
          <Typography variant="body2">{t("seo.searches.empty")}</Typography>
        ) : (
          <Frame name="seo-searches" label={t("seo.searches.title")}>
            <TableHead>
              <TableRow>
                <TableCell>{t("seo.searches.query")}</TableCell>
                {figureHeads}
              </TableRow>
            </TableHead>
            <TableBody>
              {report.queries.map((row) => (
                <TableRow key={row.key} data-testid="seo-search-row">
                  <TableCell>{row.key}</TableCell>
                  {figures(row)}
                </TableRow>
              ))}
            </TableBody>
          </Frame>
        )}
      </Panel>

      <Panel glyph="seoPages" title={t("seo.pages.title")} intro={t("seo.pages.intro")} id="pages" data-testid="seo-pages">
        {report.pages.length === 0 ? (
          <Typography variant="body2">{t("seo.pages.empty")}</Typography>
        ) : (
          <Frame name="seo-pages" label={t("seo.pages.title")}>
            <TableHead>
              <TableRow>
                <TableCell>{t("seo.pages.page")}</TableCell>
                {figureHeads}
                <TableCell sx={FIGURE_SX}>{t("seo.pages.before")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {report.pages.map((row) => (
                <TableRow key={row.key} data-testid="seo-page-row">
                  <TableCell>{pageLink(row)}</TableCell>
                  {figures(row)}
                  <TableCell sx={FIGURE_SX}>{count(row.previousClicks)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Frame>
        )}
      </Panel>

      <Panel glyph="seoDropped" title={t("seo.dropped.title")} intro={t("seo.dropped.intro")} id="dropped" data-testid="seo-dropped">
        {report.dropped.length === 0 ? (
          <Typography variant="body2">{t("seo.dropped.empty")}</Typography>
        ) : (
          <Frame name="seo-dropped" label={t("seo.dropped.title")}>
            <TableHead>
              <TableRow>
                <TableCell>{t("seo.pages.page")}</TableCell>
                <TableCell sx={FIGURE_SX}>{t("seo.totals.before")}</TableCell>
                <TableCell sx={FIGURE_SX}>{t("seo.totals.now")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {report.dropped.map((row) => (
                <TableRow key={row.key} data-testid="seo-dropped-row">
                  <TableCell>{pageLink(row)}</TableCell>
                  <TableCell sx={FIGURE_SX}>{count(row.previousClicks)}</TableCell>
                  <TableCell sx={FIGURE_SX}>{count(row.clicks)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Frame>
        )}
      </Panel>

      <Typography variant="caption" color="text.secondary">
        {t("seo.source", { property: report.property })}
      </Typography>
    </Stack>
  );
}
