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
import type { ReactNode } from "react";
import { getDb } from "@/db/client";
import { formatCalendarDay } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { noticeDescribesSiteVisits, noticeDescribesVisitPlaces } from "@/modules/legal-documents/repository";
import { countChange, seoTrend, type TrendPoint } from "@/modules/seo/trend";
import { SeoChangeCell } from "@/modules/seo/ui/SeoChangeCell";
import { CHIPS_SX, FIGURE_SX, SeoFrame } from "@/modules/seo/ui/SeoFrame";
import SeoTabs from "@/modules/seo/ui/SeoTabs";
import { SeoTrendChart, SeoTrendKey } from "@/modules/seo/ui/SeoTrendChart";
import { type Drawn, drawnOn } from "@/modules/site-visits/domain/map";
import { countryIn, onCounties, onCountries, placeName } from "@/modules/site-visits/domain/places";
import { type Counted, dayFrom, VISIT_PERIOD_DAYS, VISIT_PERIODS, visitPeriod } from "@/modules/site-visits/domain/report";
import COUNTRIES from "@/modules/site-visits/maps/countries.json";
import COUNTIES from "@/modules/site-visits/maps/counties.json";
import { readVisitsKept } from "@/modules/site-visits/reader";
import VisitMap from "@/modules/site-visits/ui/VisitMap";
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

/** What visits came from: a source, a town, a country. */
type Origin = { key: string; name: ReactNode; visits: number; before: number };

/**
 * «Vizitatori» (§1126; the owner, 2026-12-22: «cum să fac să văd și de unde vin vizitatorii, ce surse de trafic avem și câți am
 * acum pe site?», «să văd și pe site ca admin», «vreau să văd și grafic … dacă a crescut sau scăzut»): the visits this site had,
 * read from the club's own Application Insights, two minutes old at most (`site-visits/reader.ts`). «SEO»'s other half and for the same
 * readers, the Organizer and the Administrators (`canReadSeo`), asserted here (BR-REQ-060-01). Nothing on it writes.
 *
 * What is counted is visits, never people: no cookie, no number, nothing by which two visits could be told to be one reader's
 * (`site-visits/domain/view.ts`). The page says so once and names every figure for what it is.
 *
 * «Orașe și țări» (§1138; the owner, 2026-12-25: «aș vrea să văd și din ce orașe sunt și ce locații») is what Azure makes of a visit's
 * internet address before it deletes it. It waits for a privacy notice that says so, and is on no public page. The same totals are drawn on two
 * maps (§1155), Romania's counties over the towns and the world over the countries.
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
  const [t, format, described, placesDescribed, answer] = await Promise.all([
    getTranslations("Admin"),
    getFormatter(),
    noticeDescribesSiteVisits(getDb(), new Date()),
    noticeDescribesVisitPlaces(getDb(), new Date()),
    headers().then((all) => readVisitsKept(env, VISIT_PERIOD_DAYS[chosen], all.get("x-vercel-oidc-token"))),
  ]);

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

  /** How many visits came from each, their share of `whole` and, once those are counted, what the days before had. */
  const originsTable = (
    rows: Origin[],
    { id, label, heading, whole, shareWord, compared }: { id: "source" | "town" | "country"; label: string; heading: string; whole: number; shareWord: string; compared: boolean },
  ) => (
    <Stack spacing={1}>
      <SeoFrame name={`visits-${id}`} label={label} phoneColumns={compared ? 4 : undefined}>
        <TableHead>
          <TableRow>
            <TableCell>{heading}</TableCell>
            <TableCell sx={FIGURE_SX}>{t("visits.columns.visits")}</TableCell>
            <TableCell sx={FIGURE_SX}>{shareWord}</TableCell>
            {compared && <TableCell sx={FIGURE_SX}>{t("visits.columns.before")}</TableCell>}
            {compared && <TableCell sx={FIGURE_SX}>{t("seo.totals.change")}</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.slice(0, SHOWN_ROWS).map((row) => (
            <TableRow key={row.key} data-testid={`visits-${id}-row`}>
              <TableCell sx={{ wordBreak: "break-word", minWidth: { sm: 140 } }}>{row.name}</TableCell>
              <TableCell sx={{ ...FIGURE_SX, fontWeight: 700 }}>{count(row.visits)}</TableCell>
              <TableCell sx={FIGURE_SX}>{share(row.visits, whole)}</TableCell>
              {compared && <TableCell sx={FIGURE_SX}>{count(row.before)}</TableCell>}
              {compared && changeCell(row.visits, row.before)}
            </TableRow>
          ))}
        </TableBody>
      </SeoFrame>
      {rows.length > SHOWN_ROWS && (
        <Typography variant="caption" color="text.secondary">
          {t("visits.first", { shown: SHOWN_ROWS })}
        </Typography>
      )}
    </Stack>
  );

  const legalTexts = (
    <MuiLink href={getPathname({ locale, href: "/admin/legal" })} color="inherit">
      {t("visits.silentLink")}
    </MuiLink>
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
          {t("visits.silent")} {legalTexts}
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
    { key: "yesterday", counted: report.since < dayFrom(report.readOn, -1) ? report.yesterday : null },
  ];
  /** The chosen period's first day, or the counting's own where that is one of its later days. */
  const firstDay = report.since > report.from && report.since <= report.to ? report.since : report.from;
  const sources = report.sources.filter((row) => row.visits > 0 || before !== null);
  const { places } = report;
  const placesCompared = places?.compared ?? false;
  const towns = places?.towns.filter((row) => row.visits > 0 || placesCompared) ?? [];
  const countries = places?.countries.filter((row) => row.visits > 0 || placesCompared) ?? [];
  const placed = countries.reduce((sum, row) => sum + row.visits, 0);
  const byCounty = drawnOn(COUNTIES, onCounties(places?.counties ?? []));
  const byCountry = drawnOn(COUNTRIES, onCountries(locale, countries));
  const onMap = byCounty.drawn.reduce((sum, { visits }) => sum + visits, 0);
  const mapWords = {
    tip: ({ name, visits }: Drawn) => t("visits.places.map.tip", { place: name, visits }),
    figure: count,
    words: { visits: t("visits.columns.visits"), none: t("visits.places.map.none") },
  };
  /** A map over its table, and on a computer beside it: the backoffice is as wide as the window. */
  const beside = (map: ReactNode, table: ReactNode) =>
    map ? (
      <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" }, alignItems: "start" }}>
        {map}
        {table}
      </Box>
    ) : (
      table
    );
  /** A town with its county and its country under it; a county of the same name says nothing more. */
  const townCell = ({ town, county, country }: { town: string; county: string; country: string }) => (
    <>
      {town ? placeName(town, country) : t("visits.places.unknownTown")}
      <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 400 }}>
        {[county !== town && placeName(county, country), countryIn(locale, country)].filter(Boolean).join(", ")}
      </Typography>
    </>
  );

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

      {report.from !== report.to && (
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
          originsTable(
            // Another site's name as it reached us, never a link: anybody can send one.
            sources.map(({ source, site, visits, before: earlier }) => ({ key: `${source}:${site}`, name: site || t(`visits.sources.names.${source}`), visits, before: earlier })),
            { id: "source", label: t("visits.sources.title"), heading: t("visits.sources.source"), whole: report.period.visits, shareWord: t("visits.columns.share"), compared: before !== null },
          )
        )}
      </Panel>

      <Panel glyph="visitPlaces" title={t("visits.places.title")} intro={t("visits.places.intro")} id="places" data-testid="visits-places">
        <Stack spacing={1.5}>
          {!placesDescribed && (
            <Alert severity="info" data-testid="visits-places-silent">
              {t("visits.places.silent")} {legalTexts}
            </Alert>
          )}
          {places && towns.length > 0 ? (
            <>
              {beside(
                onMap > 0 && (
                  <Stack spacing={1}>
                    <Typography variant="subtitle2" component="h3">
                      {t("visits.places.map.counties")}
                    </Typography>
                    <VisitMap size={COUNTIES} {...byCounty} {...mapWords} label={t("visits.places.map.counties")} numbers maxWidth={720} data-testid="visits-map-counties" />
                    {onMap < placed && (
                      <Typography variant="caption" color="text.secondary" data-testid="visits-map-rest">
                        {t("visits.places.map.rest", { shown: count(onMap), placed: count(placed) })}
                      </Typography>
                    )}
                  </Stack>
                ),
                originsTable(
                  towns.map((row) => ({ key: `${row.country}:${row.county}:${row.town}`, name: townCell(row), visits: row.visits, before: row.before })),
                  { id: "town", label: t("visits.places.title"), heading: t("visits.places.town"), whole: placed, shareWord: t("visits.places.share"), compared: placesCompared },
                ),
              )}
              <Typography variant="caption" color="text.secondary" data-testid="visits-places-known">
                {t("visits.places.known", { known: count(placed), visits: count(report.period.visits), since: day(places.since) })}
              </Typography>
              <Panel glyph="visitCountries" title={t("visits.places.byCountry")} level={3} collapsible data-testid="visits-countries">
                {beside(
                  byCountry.drawn.length > 0 && (
                    <VisitMap size={COUNTRIES} {...byCountry} {...mapWords} label={t("visits.places.byCountry")} maxWidth={900} data-testid="visits-map-countries" />
                  ),
                  originsTable(
                    countries.map((row) => ({ key: row.country, name: countryIn(locale, row.country), visits: row.visits, before: row.before })),
                    { id: "country", label: t("visits.places.byCountry"), heading: t("visits.places.country"), whole: placed, shareWord: t("visits.places.share"), compared: placesCompared },
                  ),
                )}
              </Panel>
            </>
          ) : (
            (places || placesDescribed) && <Typography variant="body2">{t(places ? "visits.places.none" : "visits.places.soon")}</Typography>
          )}
        </Stack>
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
