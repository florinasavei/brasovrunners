import AltRouteIcon from "@mui/icons-material/AltRoute";
import DateRangeIcon from "@mui/icons-material/DateRange";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import ShowChartIcon from "@mui/icons-material/ShowChart";
import WebIcon from "@mui/icons-material/Web";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { calendarDayIn, CLUB_TIME_ZONE, formatCalendarDay, formatDay, formatTime } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SeoTrendChart } from "@/modules/seo/ui/SeoTrendChart";
import { FOLD_GLYPH_SX, PUBLIC_FOLD_SX } from "@/shared/ui/disclosure";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import { DENSITY } from "@/theme/density";
import { STATISTICS_LEAST, type Stretch } from "../domain/statistics";
import type { ShownStatistics } from "../shown-statistics";

/** A block of the page: «Unelte»'s card. */
const CARD_SX = { border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "background.paper", p: { xs: DENSITY.sectionGap, sm: 3 } } as const;

/** The large figure of a tile, in the site's primary, as the home page's numbers. */
const FIGURE_SX = { m: 0, fontSize: { xs: "2rem", sm: "2.5rem" }, fontWeight: 700, lineHeight: 1.1, color: "primary.main", fontVariantNumeric: "tabular-nums" } as const;

function Card({ id, title, intro, icon, children }: { id: string; title: string; intro?: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Box component="section" aria-labelledby={`statistics-${id}`} data-testid={`statistics-${id}`} sx={CARD_SX}>
      <Typography
        variant="h2"
        id={`statistics-${id}`}
        sx={{ display: "flex", alignItems: "center", gap: 1, fontSize: { xs: "1.25rem", sm: "1.5rem" }, fontWeight: 700, mb: intro ? 0.5 : 1.5 }}
      >
        {icon}
        {title}
      </Typography>
      {intro && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {intro}
        </Typography>
      )}
      {children}
    </Box>
  );
}

/** Rows with a figure each and a thin bar as long as its share of the largest: the figure is what is read, the bar only compares. */
function BarRows({ rows, figure, testId }: { rows: readonly { name: string; href?: string; value: number }[]; figure: (value: number) => string; testId: string }) {
  const largest = Math.max(...rows.map((row) => row.value));
  return (
    // The role is said again: Safari drops a list's own when it wears no markers (§169).
    <Box component="ol" role="list" sx={{ listStyle: "none", m: 0, p: 0 }}>
      {rows.map(({ name, href, value }) => (
        <Box component="li" key={name} data-testid={testId} sx={{ pb: 1 }}>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", columnGap: 2, minHeight: href ? 44 : 34 }}>
            {href ? (
              <MuiLink href={href} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, minWidth: 0, py: 0.75, overflowWrap: "anywhere" }}>
                {name}
              </MuiLink>
            ) : (
              <Box component="span" sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                {name}
              </Box>
            )}
            <Box component="span" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
              {figure(value)}
            </Box>
          </Box>
          <Box aria-hidden sx={{ height: 6, minWidth: 4, borderRadius: "0 3px 3px 0", bgcolor: "primary.main" }} style={{ width: `${((value / largest) * 100).toFixed(1)}%` }} />
        </Box>
      ))}
    </Box>
  );
}

/**
 * «Statistici»'s blocks (§1134; the owner, 2026-12-24: "can we create a public dashboard?"): the totals, the line of the visits a day with
 * its figures in a fold, the most opened pages, where the visits come from, and how they are counted. One component for the public page
 * and for its preview in the backoffice. A Server Component with no island: nothing here answers a press but the links and the fold.
 *
 * The page is kept for an hour, so nothing on it says «now» or «today»: it names the days its figures are of and the moment they were
 * read. A stranger's words never reach it (`domain/statistics.ts`).
 */
export default async function SiteStatistics({ locale, shown }: { locale: Locale; shown: ShownStatistics }) {
  const [t, words, legal, format] = await Promise.all([
    getTranslations({ locale, namespace: "Statistics" }),
    getTranslations({ locale, namespace: "Admin" }),
    getTranslations({ locale, namespace: "Legal" }),
    getFormatter({ locale }),
  ]);
  const count = (value: number) => format.number(value);
  const day = (iso: string) => formatCalendarDay(iso, { locale, style: "short", position: "start" });
  const instant = (at: Date) => formatDay(at, { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true, position: "continues" });

  const how = (
    <Card id="how" title={t("how.title")} icon={<InfoOutlinedIcon aria-hidden color="primary" />}>
      <Typography variant="body2">{t("how.body", { least: STATISTICS_LEAST })}</Typography>
      <MuiLink href={getPathname({ locale, href: "/legal/privacy" })} variant="body2" sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
        {legal("privacyTitle")}
      </MuiLink>
    </Card>
  );

  if (shown.state !== "shown") {
    return (
      <Stack spacing={2}>
        <Typography data-testid={`statistics-${shown.state}`}>{t(shown.state)}</Typography>
        {how}
      </Stack>
    );
  }

  const { at, figures, closures } = shown;
  /** «Vin., 6 nov. 2026, 14:00 – 19:00»: the second day only when it is another. */
  const stretch = ({ startedAt, endedAt }: Stretch) => {
    if (!endedAt) return instant(startedAt);
    const sameDay = calendarDayIn(startedAt, CLUB_TIME_ZONE) === calendarDayIn(endedAt, CLUB_TIME_ZONE);
    return `${instant(startedAt)} – ${sameDay ? formatTime(endedAt, { locale, timeZone: CLUB_TIME_ZONE }) : instant(endedAt)}`;
  };
  const sourceName = (source: (typeof figures.sources)[number]["source"]) => (source === "site" ? t("sources.other") : words(`visits.sources.names.${source}`));
  /** The two lists stand side by side where there is room; one alone takes the width. */
  const lists = [figures.pages, figures.sources].filter((rows) => rows.length > 0).length;

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary" data-testid="statistics-period">
        {t("period", { span: `${formatCalendarDay(figures.from, { locale, style: "short", position: "continues" })} – ${instant(at)}` })}
      </Typography>

      <Box component="section" aria-labelledby="statistics-totals">
        <Typography variant="h2" id="statistics-totals" sx={SR_ONLY_SX}>
          {t("totals")}
        </Typography>
        <Box
          component="dl"
          data-testid="statistics-totals"
          sx={{ m: 0, display: "grid", gap: 2, gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(3, minmax(0, 1fr))" }, "& dt": { typography: "body2", color: "text.secondary" } }}
        >
          <Box sx={CARD_SX}>
            <dt>{t("visits")}</dt>
            <Box component="dd" data-testid="statistics-visits" sx={FIGURE_SX}>
              {count(figures.visits)}
            </Box>
          </Box>
          <Box sx={CARD_SX}>
            <dt>{t("views")}</dt>
            <Box component="dd" data-testid="statistics-views" sx={FIGURE_SX}>
              {count(figures.views)}
            </Box>
          </Box>
          {closures && (
            <Box sx={{ ...CARD_SX, gridColumn: { xs: "1 / -1", sm: "auto" } }}>
              <dt>{t("site")}</dt>
              <Box component="dd" data-testid="statistics-site" sx={{ m: 0 }}>
                <Typography component="span" sx={{ display: "block", fontSize: "1.25rem", fontWeight: 700, lineHeight: 1.3 }}>
                  {closures.count === 0 ? t("noClosures") : t("closures", { count: closures.count })}
                </Typography>
                <Typography component="span" variant="body2" color="text.secondary">
                  {closures.last ? t("lastClosure", { span: stretch(closures.last) }) : t("watched")}
                </Typography>
              </Box>
            </Box>
          )}
        </Box>
      </Box>

      <Card id="days" title={t("days.title")} intro={t("days.intro")} icon={<ShowChartIcon aria-hidden color="primary" />}>
        {figures.days.length > 1 ? (
          <Stack spacing={2}>
            <SeoTrendChart
              points={figures.days}
              measure="visits"
              name={t("days.chart")}
              tip={(point) => t("days.tip", { when: day(point.from), visits: point.visits })}
              figure={count}
              locale={locale}
              data-testid="statistics-chart"
            />
            {/* The same days as figures: a phone and a keyboard have no mouse to hold over a line. */}
            <Box component="details" sx={PUBLIC_FOLD_SX} data-testid="statistics-table">
              <summary>
                <DateRangeIcon aria-hidden sx={FOLD_GLYPH_SX} />
                {t("days.table")}
              </summary>
              <Box
                component="table"
                sx={{
                  width: "100%",
                  borderCollapse: "collapse",
                  "& th, & td": { textAlign: "right", verticalAlign: "bottom", py: 0.75, pl: 1.5, borderBottom: 1, borderColor: "divider", fontSize: "0.9375rem", fontVariantNumeric: "tabular-nums" },
                  "& thead th": { fontSize: "0.8125rem", fontWeight: 600, color: "text.secondary" },
                  "& tbody th": { fontWeight: 400 },
                  "& th:first-of-type": { textAlign: "left", pl: 0 },
                }}
              >
                <Box component="caption" sx={SR_ONLY_SX}>
                  {t("days.table")}
                </Box>
                <thead>
                  <tr>
                    <th scope="col">{t("days.day")}</th>
                    <th scope="col">{t("visits")}</th>
                    <th scope="col">{t("views")}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...figures.days].reverse().map((point) => (
                    <tr key={point.from} data-testid="statistics-day">
                      <th scope="row">{day(point.from)}</th>
                      <td>{count(point.visits)}</td>
                      <td>{count(point.views)}</td>
                    </tr>
                  ))}
                </tbody>
              </Box>
            </Box>
          </Stack>
        ) : (
          <Typography variant="body2">{t("days.soon")}</Typography>
        )}
      </Card>

      {lists > 0 && (
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: `repeat(${lists}, minmax(0, 1fr))` } }}>
          {figures.pages.length > 0 && (
            <Card id="pages" title={t("opened.title")} intro={t("opened.intro")} icon={<WebIcon aria-hidden color="primary" />}>
              <BarRows rows={figures.pages.map(({ title, href, views }) => ({ name: title, href, value: views }))} figure={count} testId="statistics-page" />
            </Card>
          )}
          {figures.sources.length > 0 && (
            <Card id="sources" title={t("sources.title")} intro={t("sources.intro")} icon={<AltRouteIcon aria-hidden color="primary" />}>
              <BarRows rows={figures.sources.map(({ source, visits }) => ({ name: sourceName(source), value: visits }))} figure={count} testId="statistics-source" />
            </Card>
          )}
        </Box>
      )}

      {how}
    </Stack>
  );
}
