import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { formatCalendarDay } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { noticeDescribesSiteVisits } from "@/modules/legal-documents/repository";
import { countChange, seoTrend, type TrendPoint } from "@/modules/seo/trend";
import { SeoChangeCell } from "@/modules/seo/ui/SeoChangeCell";
import { CHIPS_SX, FIGURE_SX, SeoFrame } from "@/modules/seo/ui/SeoFrame";
import SeoTabs from "@/modules/seo/ui/SeoTabs";
import { SeoTrendChart, SeoTrendKey } from "@/modules/seo/ui/SeoTrendChart";
import { type Counted, dayFrom, VISIT_PERIOD_DAYS, VISIT_PERIODS, visitPeriod } from "@/modules/site-visits/domain/report";
import { readVisits } from "@/modules/site-visits/reader";
import { canReadSeo } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { env } from "@/shared/config/env";
import ChipLink from "@/shared/ui/ChipLink";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import Panel from "@/shared/ui/Panel";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ period?: string | string[] }> };

export const dynamic = "force-dynamic";

/** The rows a table shows; the rest of a long tail says nothing the first ones do not. */
const SHOWN_ROWS = 25;

/**
 * «Vizitatori» (§1126; the owner, 2026-12-22: «cum să fac să văd și de unde vin vizitatorii, ce surse de trafic avem și câți am
 * acum pe site?», «să văd și pe site ca admin», «vreau să văd și grafic … dacă a crescut sau scăzut»): the visits this site had,
 * read from the club's own Application Insights as the page opens (`site-visits/reader.ts`). «SEO»'s other half and for the same
 * readers, the Organizer and the Administrators (`canReadSeo`), asserted here (BR-REQ-060-01). Nothing on it writes.
 *
 * What is counted is visits, never people: no cookie, no number, nothing by which two visits could be told to be one reader's
 * (`site-visits/domain/view.ts`). The page says so once and names every figure for what it is.
 *
 * The totals, the arrows and the lines are «SEO»'s own (§1124), so the two halves read alike.
 */
export default async function VisitsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const actor = await requireStaff();
  if (!canReadSeo(actor.role)) notFound();

  const chosen = visitPeriod((await searchParams).period);
  const [t, format, hostToken, described] = await Promise.all([
    getTranslations("Admin"),
    getFormatter(),
    headers().then((all) => all.get("x-vercel-oidc-token")),
    noticeDescribesSiteVisits(getDb(), new Date()),
  ]);
  const answer = await readVisits(env, VISIT_PERIOD_DAYS[chosen], hostToken);

  const path = getPathname({ locale, href: "/admin/seo/visits" });
  const count = (value: number) => format.number(value);
  const share = (part: number, whole: number) => (whole > 0 ? format.number(part / whole, { style: "percent", maximumFractionDigits: 0 }) : "–");
  const day = (iso: string) => formatCalendarDay(iso, { locale, style: "short", position: "inline" });
  const span = (from: string, to: string) =>
    from === to
      ? formatCalendarDay(from, { locale, style: "short", position: "start" })
      : `${formatCalendarDay(from, { locale, style: "short", position: "start" })} – ${formatCalendarDay(to, { locale, style: "short", position: "continues" })}`;
  /** A column's name with its days under it, as on «SEO». */
  const dated = (name: string, from: string, to: string) => (
    <>
      {name}
      <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 400, whiteSpace: "nowrap" }}>
        {span(from, to)}
      </Typography>
    </>
  );
  const changeCell = (now: number, before: number | null, testId?: string) => (
    <SeoChangeCell
      change={before === null ? null : countChange(now, before)}
      amount={(change) => format.number(change.amount, { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" })}
      word={(verdict) => t(`visits.verdicts.${verdict}`)}
      data-testid={testId}
    />
  );

  const top = (
    <>
      <SeoTabs locale={locale} active="visits" words={(key) => t(`visits.tabs.${key}`)} />
      <Box>
        <Typography variant="h2" sx={HEADING_SX.title}>
          {t("visits.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t("visits.intro")}
        </Typography>
      </Box>
      {!described && (
        <Alert severity="info" data-testid="visits-silent">
          {t("visits.silent")}{" "}
          <MuiLink href={getPathname({ locale, href: "/admin/legal" })} color="inherit">
            {t("visits.silentLink")}
          </MuiLink>
        </Alert>
      )}
    </>
  );

  if (!answer.ok) {
    return (
      <Stack spacing={3} data-testid="visits-page">
        {top}
        <Alert severity={answer.reason === "unconfigured" ? "info" : "warning"} data-testid="visits-unread">
          {answer.reason === "unconfigured"
            ? t("visits.unread.unconfigured")
            : answer.reason === "no-identity"
              ? t("visits.unread.noIdentity")
              : answer.reason === "not-allowed"
                ? t("visits.unread.notAllowed")
                : t("visits.unread.error", { reason: answer.reason })}
        </Alert>
      </Stack>
    );
  }

  const report = answer.value;
  const { before } = report;
  const limits = (
    <Typography variant="caption" color="text.secondary">
      {report.since && `${t("visits.source", { since: day(report.since) })} `}
      {t("visits.delay")} {t("visits.limits")} {t("visits.notCounted")}
    </Typography>
  );

  if (!report.since) {
    return (
      <Stack spacing={3} data-testid="visits-page">
        {top}
        {described && (
          <Alert severity="info" data-testid="visits-empty">
            {t("visits.empty")}
          </Alert>
        )}
        {limits}
      </Stack>
    );
  }

  /** Both periods as one line a measure, the finished days alone and none before the first whole day counted. */
  const trend = seoTrend(report.days, ["visits", "views"], { previousFrom: report.beforeFrom, from: report.from, to: dayFrom(report.to, -1) }, dayFrom(report.since, 1));
  const pointTip = (point: TrendPoint<"visits" | "views">) => t("visits.trend.tip", { when: day(point.from), visits: point.visits, views: point.views });

  /** Yesterday has figures only when it was counted from its first hour: the counting is older than it. */
  const moments: { key: "last30" | "today" | "yesterday"; counted: Counted | null }[] = [
    { key: "last30", counted: report.now },
    { key: "today", counted: report.today },
    { key: "yesterday", counted: report.since < dayFrom(report.to, -1) ? report.yesterday : null },
  ];
  /** The chosen period's first day, or the counting's own where that is later. */
  const firstDay = report.since > report.from ? report.since : report.from;
  const sources = report.sources.filter((row) => row.visits > 0 || before !== null);
  const beginnings = report.period.visits;

  return (
    <Stack spacing={3} data-testid="visits-page">
      {top}

      <Panel glyph="visitsNow" title={t("visits.now.title")} intro={t("visits.now.intro")} id="now" data-testid="visits-now">
        <SeoFrame name="visits-now" label={t("visits.now.title")}>
          <TableHead>
            <TableRow>
              <TableCell>{t("visits.now.when")}</TableCell>
              <TableCell sx={FIGURE_SX}>{t("visits.columns.visits")}</TableCell>
              <TableCell sx={FIGURE_SX}>{t("visits.columns.views")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {moments.map(({ key, counted }) => (
              <TableRow key={key} data-testid={`visits-${key}`}>
                <TableCell>{t(`visits.now.${key}`)}</TableCell>
                <TableCell sx={{ ...FIGURE_SX, fontWeight: 700 }}>{counted ? count(counted.visits) : "–"}</TableCell>
                <TableCell sx={FIGURE_SX}>{counted ? count(counted.views) : "–"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </SeoFrame>
      </Panel>

      <Stack direction="row" sx={CHIPS_SX} role="group" aria-label={t("visits.period.label")} data-testid="visits-periods">
        {VISIT_PERIODS.map((period) => (
          <ChipLink key={period} href={`${path}?period=${period}`} label={t(`visits.period.${period}`)} active={period === chosen} current={period === chosen ? "page" : undefined} keepScroll />
        ))}
      </Stack>

      <Panel glyph="seoTotals" title={t("visits.totals.title")} intro={t("visits.totals.intro")} id="totals" data-testid="visits-totals">
        <Stack spacing={1}>
          <SeoFrame name="visits-totals" label={t("visits.totals.title")} phoneColumns={before ? 3 : undefined}>
            <TableHead>
              <TableRow>
                <TableCell>{t("seo.totals.measure")}</TableCell>
                <TableCell sx={FIGURE_SX}>{dated(t("seo.totals.now"), firstDay, report.to)}</TableCell>
                {before && <TableCell sx={FIGURE_SX}>{dated(t("seo.totals.before"), report.beforeFrom, dayFrom(report.from, -1))}</TableCell>}
                {before && <TableCell sx={FIGURE_SX}>{t("seo.totals.change")}</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {(["visits", "views"] as const).map((measure) => (
                <TableRow key={measure}>
                  <TableCell>{t(`visits.columns.${measure}`)}</TableCell>
                  <TableCell sx={{ ...FIGURE_SX, fontWeight: 700 }}>{count(report.period[measure])}</TableCell>
                  {before && <TableCell sx={FIGURE_SX}>{count(before[measure])}</TableCell>}
                  {before && changeCell(report.period[measure], before[measure], `visits-change-${measure}`)}
                </TableRow>
              ))}
            </TableBody>
          </SeoFrame>
          {!before && (
            <Typography variant="body2" color="text.secondary" data-testid="visits-not-compared">
              {t(chosen === "90d" ? "visits.totals.notKept" : "visits.totals.notCompared")}
            </Typography>
          )}
        </Stack>
      </Panel>

      {chosen !== "today" && (
        <Panel glyph="seoTrend" title={t("visits.trend.title")} intro={t("visits.trend.intro")} id="trend" data-testid="visits-trend">
          {trend.points.length > 1 ? (
            <Stack spacing={2.5}>
              {(["visits", "views"] as const).map((measure) => (
                <SeoTrendChart
                  key={measure}
                  points={trend.points}
                  measure={measure}
                  name={t(`visits.trend.${measure}`)}
                  tip={pointTip}
                  figure={count}
                  locale={locale}
                  data-testid={`visits-trend-${measure}`}
                />
              ))}
              <SeoTrendKey before={t("seo.totals.before")} now={t("seo.totals.now")} />
              {/* The same days as figures: a phone and a keyboard have no mouse to hold over a line. */}
              <Panel glyph="visitDays" title={t("visits.trend.table")} level={3} collapsible data-testid="visits-days">
                <SeoFrame name="visits-days" label={t("visits.trend.table")}>
                  <TableHead>
                    <TableRow>
                      <TableCell>{t("visits.trend.day")}</TableCell>
                      <TableCell sx={FIGURE_SX}>{t("visits.columns.visits")}</TableCell>
                      <TableCell sx={FIGURE_SX}>{t("visits.columns.views")}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {[...trend.points].reverse().map((point) => (
                      <TableRow key={point.from} data-testid="visits-day-row">
                        <TableCell sx={{ whiteSpace: { sm: "nowrap" } }}>{day(point.from)}</TableCell>
                        <TableCell sx={{ ...FIGURE_SX, fontWeight: 700 }}>{count(point.visits)}</TableCell>
                        <TableCell sx={FIGURE_SX}>{count(point.views)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </SeoFrame>
              </Panel>
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t("visits.trend.soon")}
            </Typography>
          )}
        </Panel>
      )}

      <Panel glyph="visitSources" title={t("visits.sources.title")} intro={t("visits.sources.intro")} id="sources" data-testid="visits-sources">
        {sources.length === 0 ? (
          <Typography variant="body2">{t("visits.sources.none")}</Typography>
        ) : (
          <Stack spacing={1}>
            <SeoFrame name="visits-sources" label={t("visits.sources.title")} phoneColumns={before ? 4 : undefined}>
              <TableHead>
                <TableRow>
                  <TableCell>{t("visits.sources.source")}</TableCell>
                  <TableCell sx={FIGURE_SX}>{t("visits.columns.visits")}</TableCell>
                  <TableCell sx={FIGURE_SX}>{t("visits.columns.share")}</TableCell>
                  {before && <TableCell sx={FIGURE_SX}>{t("visits.columns.before")}</TableCell>}
                  {before && <TableCell sx={FIGURE_SX}>{t("seo.totals.change")}</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {sources.slice(0, SHOWN_ROWS).map((row) => (
                  <TableRow key={`${row.source}:${row.site}`} data-testid="visits-source-row">
                    {/* Another site's name as it reached us, never a link: anybody can send one. */}
                    <TableCell sx={{ wordBreak: "break-word", minWidth: { sm: 140 } }}>{row.site || t(`visits.sources.names.${row.source}`)}</TableCell>
                    <TableCell sx={{ ...FIGURE_SX, fontWeight: 700 }}>{count(row.visits)}</TableCell>
                    <TableCell sx={FIGURE_SX}>{share(row.visits, beginnings)}</TableCell>
                    {before && <TableCell sx={FIGURE_SX}>{count(row.before)}</TableCell>}
                    {before && changeCell(row.visits, row.before)}
                  </TableRow>
                ))}
              </TableBody>
            </SeoFrame>
            {sources.length > SHOWN_ROWS && (
              <Typography variant="caption" color="text.secondary">
                {t("visits.first", { shown: SHOWN_ROWS })}
              </Typography>
            )}
          </Stack>
        )}
      </Panel>

      <Panel glyph="visitPages" title={t("visits.pages.title")} intro={t("visits.pages.intro")} id="pages" data-testid="visits-pages">
        {report.pages.length === 0 ? (
          <Typography variant="body2">{t("visits.pages.none")}</Typography>
        ) : (
          <Stack spacing={1}>
            <SeoFrame name="visits-pages" label={t("visits.pages.title")}>
              <TableHead>
                <TableRow>
                  <TableCell>{t("visits.pages.page")}</TableCell>
                  <TableCell sx={FIGURE_SX}>{t("visits.columns.views")}</TableCell>
                  <TableCell sx={FIGURE_SX}>{t("visits.columns.started")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {report.pages.slice(0, SHOWN_ROWS).map((row) => (
                  <TableRow key={row.page} data-testid="visits-page-row">
                    <TableCell sx={{ wordBreak: "break-word", minWidth: { sm: 160 } }}>
                      <MuiLink href={row.page}>{row.page}</MuiLink>
                    </TableCell>
                    <TableCell sx={{ ...FIGURE_SX, fontWeight: 700 }}>{count(row.views)}</TableCell>
                    <TableCell sx={FIGURE_SX}>{count(row.visits)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </SeoFrame>
            {report.pages.length > SHOWN_ROWS && (
              <Typography variant="caption" color="text.secondary">
                {t("visits.first", { shown: SHOWN_ROWS })}
              </Typography>
            )}
          </Stack>
        )}
      </Panel>

      {limits}
    </Stack>
  );
}
