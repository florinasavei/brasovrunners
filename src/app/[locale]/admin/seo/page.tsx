import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import RemoveIcon from "@mui/icons-material/Remove";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TableSortLabel from "@mui/material/TableSortLabel";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CLUB_TIME_ZONE, formatCalendarDay, formatDay } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import {
  dayBefore,
  filtered,
  firstDirection,
  parseSeoQuery,
  SEO_DEVICES,
  SEO_DIMENSIONS,
  SEO_MAX_TEXT,
  SEO_OPERATORS,
  SEO_PERIODS,
  type SeoDevice,
  type SeoParams,
  type SeoQuery,
  type SeoRow,
  type SeoSort,
  type SeoTotals,
  seoCalendarPeriods,
  seoSearch,
} from "@/modules/seo/query";
import { inspectSeoUrl, readSeoSitemaps, readSeoView, SEO_SHOWN_ROWS } from "@/modules/seo/search-console";
import { seoChange, seoTrend, type SeoTotalKey, type SeoTrendPoint } from "@/modules/seo/trend";
import SeoFilterFields from "@/modules/seo/ui/SeoFilterFields";
import { SeoTrendChart, SeoTrendKey } from "@/modules/seo/ui/SeoTrendChart";
import { canReadSeo } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { env } from "@/shared/config/env";
import ChipLink from "@/shared/ui/ChipLink";
import GlyphButton from "@/shared/ui/GlyphButton";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import Panel from "@/shared/ui/Panel";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import TopScrollbar from "@/shared/ui/TopScrollbar";
import { frameIdFor } from "@/shared/ui/top-scrollbar";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<SeoParams> };

export const dynamic = "force-dynamic";

/** A number column: right-aligned, never wrapped. */
const FIGURE_SX = { whiteSpace: "nowrap", textAlign: "right" } as const;
/** A button a thumb must hit (BR-REQ-041-01 criterion 6). */
const TAP_TARGET = { minHeight: 44 } as const;
/** Where the index check lands, so its answer opens in view. */
const INDEX_ANCHOR = "index";

/** A page's address as the reader knows it: its path, decoded; the site's root is «/». */
function shownPath(url: string): string {
  try {
    return decodeURI(new URL(url).pathname);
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

/** The question's state as hidden fields, for a form that changes only its own part. */
function Carried({ query, drop }: { query: SeoQuery; drop: readonly string[] }) {
  const params = new URLSearchParams(seoSearch(query).slice(1));
  return (
    <>
      {[...params]
        .filter(([name]) => !drop.includes(name))
        .map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
    </>
  );
}

/**
 * «SEO» (the owner, 2026-12-11: «under admin I wanna have SEO», then «I need more details on the SEO dashboard, so I can query»
 * and «I should also be able to sort and filter»): what Google Search Console knows of the site, read as the club's Google
 * account, read-only. For the Organizer and the Administrators (`canReadSeo`), asserted here and by the CSV route
 * (BR-REQ-060-01). Nothing here writes, and nothing touches the database.
 *
 * The whole question is the address (`modules/seo/query.ts`): the period (a preset or two dates), the filters (a search and a
 * page, each «conține / nu conține / este exact / regex», a country, a device), the breakdown (searches, pages, countries,
 * devices, days), the order (any column, either way) and an address to check in Google's index. A plain GET form and links,
 * so it works with JavaScript off and a link to a view is the view. A row is a link into itself: a search to its pages, a page
 * to its searches, a country, a device or a day to the searches from there. «Descarcă CSV» is the breakdown, every row.
 */
export default async function SeoPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const actor = await requireStaff();
  if (!canReadSeo(actor.role)) notFound();

  const now = new Date();
  const query = parseSeoQuery(await searchParams, now);
  const calendar = seoCalendarPeriods(now);
  const calendarChosen = calendar.some((period) => query.period === "custom" && query.from === period.from && query.to === period.to);
  const t = await getTranslations("Admin");
  const format = await getFormatter();
  const path = getPathname({ locale, href: "/admin/seo" });
  const href = (change: Parameters<typeof seoSearch>[1] = {}, anchor = "") => `${path}${seoSearch(query, change)}${anchor}`;

  const [answer, inspection, sitemaps] = await Promise.all([
    readSeoView(env, query),
    query.inspect ? inspectSeoUrl(env, query.inspect, locale === "ro" ? "ro" : "en-US") : Promise.resolve(null),
    readSeoSitemaps(env),
  ]);

  const count = (value: number) => format.number(Math.round(value));
  const rate = (value: number) => format.number(value, { style: "percent", maximumFractionDigits: 1 });
  const place = (value: number) => (value > 0 ? format.number(value, { maximumFractionDigits: 1 }) : "–");
  const day = (iso: string) => formatCalendarDay(iso, { locale, style: "short", position: "inline" });
  /**
   * A period as its two days (the owner, 2026-12-11, on «Ultimele 28 de zile» over a column: «nu e clar la ce perioadă ne
   * referim»): every figure's column says its own dates, and the line under the filters says both periods and their length.
   */
  const span = (from: string, to: string, position: "start" | "inline") =>
    `${formatCalendarDay(from, { locale, style: "short", position })} – ${formatCalendarDay(to, { locale, style: "short", position: "continues" })}`;
  const days = Math.round((Date.parse(`${query.to}T12:00:00Z`) - Date.parse(`${query.from}T12:00:00Z`)) / 86_400_000) + 1;
  /** A column's name with its period's dates under it. */
  const dated = (name: string, from: string, to: string) => (
    <>
      {name}
      <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 400, whiteSpace: "nowrap" }}>
        {span(from, to, "start")}
      </Typography>
    </>
  );
  const moment = (iso: string) => (iso ? formatDay(new Date(iso), { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true, position: "inline" }) : t("seo.index.none"));
  const reasonWords = (reason: string, fallback: (reason: string) => string) =>
    reason === "unconfigured" ? t("seo.unconfigured") : reason === "no-property" ? t("seo.noProperty") : fallback(reason);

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
    return (
      <Stack spacing={3} data-testid="seo-page">
        {header}
        <Alert severity={answer.reason === "unconfigured" ? "info" : "warning"} data-testid="seo-unread">
          {reasonWords(answer.reason, (reason) => t("seo.error", { reason }))}
        </Alert>
      </Stack>
    );
  }

  const view = answer.value;
  const compared = query.by !== "date";
  const shown = view.rows.slice(0, SEO_SHOWN_ROWS);
  const exportParams = new URLSearchParams(seoSearch({ ...query, inspect: "" }).slice(1));
  exportParams.set("lang", locale);

  const deviceWord = (key: string) => ((SEO_DEVICES as readonly string[]).includes(key) ? t(`seo.devices.${key as SeoDevice}`) : key);
  const keyWords = (key: string) =>
    query.by === "page" ? shownPath(key) : query.by === "country" ? key.toUpperCase() : query.by === "device" ? deviceWord(key) : query.by === "date" ? day(key) : key;
  const drill = (key: string) =>
    query.by === "query"
      ? href({ by: "page", query: { op: "equals", text: key } })
      : query.by === "page"
        ? href({ by: "query", page: { op: "equals", text: key } })
        : query.by === "country"
          ? href({ by: "query", country: key })
          : query.by === "device"
            ? href({ by: "query", device: key as SeoDevice })
            : href({ by: "query", period: "custom", from: key, to: key });

  const sortHead = (sort: SeoSort, words: string, figure = true) => {
    const active = query.sort === sort;
    const dir = active ? (query.dir === "asc" ? "desc" : "asc") : firstDirection(sort);
    return (
      <TableCell sx={figure ? FIGURE_SX : undefined} sortDirection={active ? query.dir : false}>
        <TableSortLabel component="a" href={href({ sort, dir })} active={active} direction={active ? query.dir : firstDirection(sort)}>
          {words}
        </TableSortLabel>
      </TableCell>
    );
  };

  const totals: { key: keyof SeoTotals & SeoTotalKey; shown: (value: number) => string }[] = [
    { key: "clicks", shown: count },
    { key: "impressions", shown: count },
    { key: "ctr", shown: rate },
    { key: "position", shown: place },
  ];

  /**
   * A total's arrow (§1124; the owner, 2026-12-22: «vreau și săgețile sus jos să văd dacă chiar s-a îmbunătățit ceva»): up
   * and green when the figure got better, down and red when worse — for the position a smaller number is the better one,
   * so its arrow points the way the site moved in the page — with the change beside it and the word for a screen reader.
   */
  const changeCell = (key: SeoTotalKey) => {
    const change = seoChange(key, view.current[key], view.previous[key]);
    if (!change) return <TableCell sx={FIGURE_SX}>–</TableCell>;
    const verdict = change.better === null ? "same" : change.better ? "better" : "worse";
    const Arrow = change.better === null ? RemoveIcon : change.better ? ArrowUpwardIcon : ArrowDownwardIcon;
    const amount =
      change.unit === "share"
        ? format.number(change.amount, { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" })
        : t("seo.totals.places", { places: format.number(change.amount, { maximumFractionDigits: 1, signDisplay: "exceptZero" }) });
    return (
      <TableCell sx={FIGURE_SX} data-testid={`seo-change-${key}`} data-verdict={verdict}>
        <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
          <Arrow fontSize="small" aria-hidden sx={{ color: change.better === null ? "text.secondary" : change.better ? "success.main" : "error.main" }} />
          {amount}
          <Box component="span" sx={SR_ONLY_SX}>
            {t(`seo.totals.${verdict}`)}
          </Box>
        </Box>
      </TableCell>
    );
  };

  /** «Evoluția» (§1124): both periods as one line a measure, by the day or, past four months, by the week. */
  const trend = seoTrend(view.trend ?? [], query, dayBefore(now, 486));
  const pointWhen = (point: SeoTrendPoint) => (point.from === point.to ? day(point.from) : span(point.from, point.to, "inline"));
  const pointTip = (point: SeoTrendPoint) => t("seo.trend.tip", { when: pointWhen(point), clicks: point.clicks, impressions: point.impressions });
  const trendPanel = trend.points.length > 1 && (
    <Panel glyph="seoTrend" title={t("seo.trend.title")} intro={t("seo.trend.intro")} id="trend" data-testid="seo-trend">
      <Stack spacing={2.5}>
        <SeoTrendChart
          points={trend.points}
          measure="clicks"
          name={t(trend.weekly ? "seo.trend.clicksWeekly" : "seo.trend.clicksDaily")}
          tip={pointTip}
          figure={count}
          date={day}
          data-testid="seo-trend-clicks"
        />
        <SeoTrendChart
          points={trend.points}
          measure="impressions"
          name={t(trend.weekly ? "seo.trend.impressionsWeekly" : "seo.trend.impressionsDaily")}
          tip={pointTip}
          figure={count}
          date={day}
          data-testid="seo-trend-impressions"
        />
        <SeoTrendKey before={t("seo.totals.before")} now={t("seo.totals.now")} />
      </Stack>
    </Panel>
  );

  const filters = (
    <Panel glyph="seoFilters" title={t("seo.filters.title")} intro={t("seo.filters.intro")} id="filters" data-testid="seo-filters">
      <Stack spacing={2}>
        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }} role="group" aria-label={t("seo.period.label")} data-testid="seo-periods">
          {SEO_PERIODS.filter((period) => period !== "custom" || (query.period === "custom" && !calendarChosen)).map((period) => (
            <ChipLink
              key={period}
              href={period === "custom" ? href() : href({ period })}
              label={period === "custom" ? `${t("seo.period.custom")}: ${day(query.from)} – ${day(query.to)}` : t(`seo.period.${period}`)}
              active={query.period === period}
              current={query.period === period ? "page" : undefined}
              keepScroll
            />
          ))}
          {/* A calendar chip is the reader's own two dates (`seoCalendarPeriods`): chosen while the period is exactly them. */}
          {calendar.map((period) => {
            const chosen = query.period === "custom" && query.from === period.from && query.to === period.to;
            return (
              <ChipLink
                key={period.name}
                href={href({ period: "custom", from: period.from, to: period.to })}
                label={t(`seo.period.${period.name}`)}
                active={chosen}
                current={chosen ? "page" : undefined}
                keepScroll
              />
            );
          })}
        </Stack>
        <Box component="form" method="get" action={path} role="search" aria-label={t("seo.filters.label")} data-testid="seo-filter-form">
          <Carried query={query} drop={["q", "qop", "p", "pop", "country", "device", "from", "to"]} />
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5, alignItems: "center" }}>
            <SeoFilterFields
              search={{ label: t("seo.filters.search"), value: query.query.text, maxLength: SEO_MAX_TEXT }}
              searchOp={{ label: t("seo.filters.op"), value: query.query.op, options: SEO_OPERATORS.map((op) => ({ value: op, label: t(`seo.filters.ops.${op}`) })) }}
              page={{ label: t("seo.filters.page"), value: query.page.text, maxLength: SEO_MAX_TEXT }}
              pageOp={{ label: t("seo.filters.op"), value: query.page.op, options: SEO_OPERATORS.map((op) => ({ value: op, label: t(`seo.filters.ops.${op}`) })) }}
              country={{
                label: t("seo.filters.country"),
                value: query.country,
                options: [
                  { value: "", label: t("seo.filters.countryAll") },
                  ...[...new Set([...(query.country ? [query.country] : []), ...view.countries])].map((code) => ({ value: code, label: code.toUpperCase() })),
                ],
              }}
              device={{
                label: t("seo.filters.device"),
                value: query.device,
                options: [{ value: "", label: t("seo.filters.deviceAll") }, ...SEO_DEVICES.map((device) => ({ value: device, label: t(`seo.devices.${device}`) }))],
              }}
              from={{ label: t("seo.filters.from"), value: query.period === "custom" ? query.from : "", min: dayBefore(now, 486), max: dayBefore(now, 1) }}
              to={{ label: t("seo.filters.to"), value: query.period === "custom" ? query.to : "", min: dayBefore(now, 486), max: dayBefore(now, 1) }}
            />
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
              <GlyphButton icon="filter" type="submit" variant="contained" sx={TAP_TARGET}>
                {t("seo.filters.apply")}
              </GlyphButton>
              {(filtered(query) || query.period === "custom") && (
                <GlyphButton icon="clearFilter" href={`${path}${seoSearch({ ...query, query: { op: "contains", text: "" }, page: { op: "contains", text: "" }, country: "", device: "", period: "28d" })}`} variant="outlined" sx={TAP_TARGET}>
                  {t("seo.filters.clear")}
                </GlyphButton>
              )}
            </Stack>
          </Stack>
        </Box>
        <Typography variant="body2" color="text.secondary" data-testid="seo-window">
          {t("seo.window", { now: span(query.from, query.to, "inline"), before: span(query.previousFrom, query.previousTo, "inline"), days })}
        </Typography>
      </Stack>
    </Panel>
  );

  const indexPanel = (
    <Panel glyph="seoIndex" title={t("seo.index.title")} intro={t("seo.index.intro")} id={INDEX_ANCHOR} data-testid="seo-index">
      <Stack spacing={2}>
        <Box component="form" method="get" action={`${path}#${INDEX_ANCHOR}`} data-testid="seo-index-form">
          <Carried query={query} drop={["inspect"]} />
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5, alignItems: "center" }}>
            <TextField
              size="small"
              name="inspect"
              id="seo-inspect"
              type="url"
              label={t("seo.index.address")}
              defaultValue={query.inspect || `${env.APP_BASE_URL}/`}
              autoComplete="off"
              slotProps={{ htmlInput: { maxLength: SEO_MAX_TEXT }, inputLabel: { shrink: true } }}
              sx={{ minWidth: 260, flex: "1 1 360px" }}
            />
            <GlyphButton icon="search" type="submit" variant="contained" sx={TAP_TARGET}>
              {t("seo.index.check")}
            </GlyphButton>
          </Stack>
        </Box>

        {inspection && !inspection.ok && (
          <Alert severity="warning" data-testid="seo-inspect-unread">
            {inspection.reason === "outside"
              ? t("seo.index.outside", { property: view.property })
              : reasonWords(inspection.reason, (reason) => t("seo.index.error", { reason }))}
          </Alert>
        )}
        {inspection?.ok && (
          <Stack spacing={1} data-testid="seo-inspection">
            <Frame name="seo-inspection" label={t("seo.index.title")}>
              <TableBody>
                {(
                  [
                    ["verdict", t.has(`seo.index.verdicts.${inspection.value.verdict}`) ? t(`seo.index.verdicts.${inspection.value.verdict}`) : t("seo.index.verdictUnknown")],
                    ["coverage", inspection.value.coverageState],
                    ["lastCrawl", moment(inspection.value.lastCrawlTime)],
                    ["crawledAs", t.has(`seo.index.crawledAsValues.${inspection.value.crawledAs}`) ? t(`seo.index.crawledAsValues.${inspection.value.crawledAs}`) : inspection.value.crawledAs],
                    ["robots", t.has(`seo.index.robotsStates.${inspection.value.robotsTxtState}`) ? t(`seo.index.robotsStates.${inspection.value.robotsTxtState}`) : inspection.value.robotsTxtState],
                    ["fetch", t.has(`seo.index.fetchStates.${inspection.value.pageFetchState}`) ? t(`seo.index.fetchStates.${inspection.value.pageFetchState}`) : inspection.value.pageFetchState],
                    ["indexing", t.has(`seo.index.indexingStates.${inspection.value.indexingState}`) ? t(`seo.index.indexingStates.${inspection.value.indexingState}`) : inspection.value.indexingState],
                    ["googleCanonical", inspection.value.googleCanonical],
                    ["userCanonical", inspection.value.userCanonical],
                    ["sitemaps", inspection.value.sitemaps.join("\n")],
                    ["referring", inspection.value.referringUrls.slice(0, 10).join("\n")],
                    ["rich", inspection.value.richResults ? [inspection.value.richResults.verdict, ...inspection.value.richResults.items].filter(Boolean).join(" · ") : ""],
                  ] as const
                ).map(([name, value]) => (
                  <TableRow key={name}>
                    <TableCell component="th" scope="row" sx={{ fontWeight: 500, whiteSpace: "nowrap", verticalAlign: "top" }}>
                      {t(`seo.index.${name}`)}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: "pre-line", wordBreak: "break-word" }}>{value || t("seo.index.none")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Frame>
            {inspection.value.link && (
              <Typography variant="body2">
                <MuiLink href={inspection.value.link} target="_blank" rel="noopener">
                  {t("seo.index.open")}
                </MuiLink>
              </Typography>
            )}
          </Stack>
        )}

        <Typography variant="subtitle2" component="h3">
          {t("seo.index.sitemapsTitle")}
        </Typography>
        {!sitemaps.ok ? (
          <Typography variant="body2">{t("seo.index.sitemapsError", { reason: sitemaps.reason })}</Typography>
        ) : sitemaps.value.length === 0 ? (
          <Typography variant="body2">{t("seo.index.noSitemaps")}</Typography>
        ) : (
          <Frame name="seo-sitemaps" label={t("seo.index.sitemapsTitle")}>
            <TableHead>
              <TableRow>
                <TableCell>{t("seo.index.sitemapPath")}</TableCell>
                <TableCell>{t("seo.index.submitted")}</TableCell>
                <TableCell>{t("seo.index.downloaded")}</TableCell>
                <TableCell>{t("seo.index.state")}</TableCell>
                <TableCell sx={FIGURE_SX}>{t("seo.index.urls")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {sitemaps.value.map((sitemap) => (
                <TableRow key={sitemap.path} data-testid="seo-sitemap-row">
                  <TableCell sx={{ wordBreak: "break-word" }}>{sitemap.path}</TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{moment(sitemap.lastSubmitted)}</TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{moment(sitemap.lastDownloaded)}</TableCell>
                  <TableCell>
                    {sitemap.isPending
                      ? t("seo.index.pending")
                      : sitemap.errors + sitemap.warnings > 0
                        ? t("seo.index.problems", { errors: sitemap.errors, warnings: sitemap.warnings })
                        : t("seo.index.clean")}
                  </TableCell>
                  <TableCell sx={FIGURE_SX}>{count(sitemap.submitted)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Frame>
        )}
      </Stack>
    </Panel>
  );

  return (
    <Stack spacing={3} data-testid="seo-page">
      {header}
      {filters}

      <Panel glyph="seoTotals" title={t("seo.totals.title")} intro={t("seo.totals.intro")} id="totals" data-testid="seo-totals">
        <Frame name="seo-totals" label={t("seo.totals.title")}>
          <TableHead>
            <TableRow>
              <TableCell>{t("seo.totals.measure")}</TableCell>
              <TableCell sx={FIGURE_SX}>{dated(t("seo.totals.now"), query.from, query.to)}</TableCell>
              <TableCell sx={FIGURE_SX}>{dated(t("seo.totals.before"), query.previousFrom, query.previousTo)}</TableCell>
              <TableCell sx={FIGURE_SX}>{t("seo.totals.change")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {totals.map(({ key, shown: words }) => (
              <TableRow key={key}>
                <TableCell>{t(`seo.columns.${key}`)}</TableCell>
                <TableCell sx={{ ...FIGURE_SX, fontWeight: 700 }}>{words(view.current[key])}</TableCell>
                <TableCell sx={FIGURE_SX}>{words(view.previous[key])}</TableCell>
                {changeCell(key)}
              </TableRow>
            ))}
          </TableBody>
        </Frame>
      </Panel>

      {trendPanel}

      <Panel glyph="seoResults" title={t("seo.results.title")} intro={t("seo.results.intro")} id="results" data-testid="seo-results">
        <Stack spacing={2}>
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }} role="group" aria-label={t("seo.results.title")} data-testid="seo-breakdowns">
            {SEO_DIMENSIONS.map((by) => (
              <ChipLink key={by} href={href({ by })} label={t(`seo.tabs.${by}`)} active={query.by === by} current={query.by === by ? "page" : undefined} keepScroll />
            ))}
          </Stack>
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5, alignItems: "center", justifyContent: "space-between" }}>
            <Typography variant="body2" sx={{ fontWeight: 500 }} data-testid="seo-results-count">
              {t("seo.results.count", { count: view.rows.length })}
              {view.rows.length > SEO_SHOWN_ROWS && ` · ${t("seo.results.shown", { shown: SEO_SHOWN_ROWS, count: view.rows.length })}`}
            </Typography>
            <GlyphButton icon="download" href={`/api/admin/seo/export?${exportParams}`} variant="outlined" sx={TAP_TARGET} data-testid="seo-csv">
              {t("seo.results.csv")}
            </GlyphButton>
          </Stack>
          {shown.length === 0 ? (
            <Typography variant="body2">{t("seo.results.empty")}</Typography>
          ) : (
            <Frame name="seo-results" label={t("seo.results.label", { by: t(`seo.by.${query.by}`) })}>
              <TableHead>
                <TableRow>
                  {sortHead("key", t(`seo.by.${query.by}`), false)}
                  {sortHead("clicks", t("seo.columns.clicks"))}
                  {sortHead("impressions", t("seo.columns.impressions"))}
                  {sortHead("ctr", t("seo.columns.ctr"))}
                  {sortHead("position", t("seo.columns.position"))}
                  {compared && <TableCell sx={FIGURE_SX}>{dated(t("seo.columns.previousClicks"), query.previousFrom, query.previousTo)}</TableCell>}
                  {compared && sortHead("change", t("seo.columns.change"))}
                </TableRow>
              </TableHead>
              <TableBody>
                {shown.map((row: SeoRow) => (
                  <TableRow key={row.key} data-testid="seo-result-row">
                    <TableCell sx={{ wordBreak: "break-word", minWidth: 160 }}>
                      <MuiLink href={drill(row.key)}>{keyWords(row.key)}</MuiLink>
                      {query.by === "page" && (
                        <Typography component="span" variant="caption" sx={{ display: "block" }}>
                          <MuiLink href={href({ inspect: row.key }, `#${INDEX_ANCHOR}`)} color="text.secondary">
                            {t("seo.results.inspect")}
                          </MuiLink>
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={FIGURE_SX}>{count(row.clicks)}</TableCell>
                    <TableCell sx={FIGURE_SX}>{count(row.impressions)}</TableCell>
                    <TableCell sx={FIGURE_SX}>{row.impressions > 0 ? rate(row.ctr) : "–"}</TableCell>
                    <TableCell sx={FIGURE_SX}>{row.impressions > 0 ? place(row.position) : "–"}</TableCell>
                    {compared && <TableCell sx={FIGURE_SX}>{count(row.previousClicks ?? 0)}</TableCell>}
                    {compared && (
                      <TableCell sx={FIGURE_SX}>{format.number(Math.round(row.clicks - (row.previousClicks ?? 0)), { signDisplay: "exceptZero" })}</TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Frame>
          )}
        </Stack>
      </Panel>

      {indexPanel}

      <Typography variant="caption" color="text.secondary">
        {t("seo.source", { property: view.property })}
      </Typography>
    </Stack>
  );
}
