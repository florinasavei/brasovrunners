import InsightsIcon from "@mui/icons-material/Insights";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SeoTrendChart } from "@/modules/seo/ui/SeoTrendChart";
import { addDays } from "@/modules/training/domain/week";
import { weekDates } from "@/modules/training/ui/WeekNav";
import { distanceWords, type TrainingWords } from "@/modules/training/workout-words";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import { softCard } from "@/theme/surfaces";
import type { TrainingRecord } from "../domain/record";

/**
 * «Evidența mea» (§1171): the kilometres of this week, month and year, the last twelve weeks as a line — «Evoluția»'s own chart —
 * and the same weeks in figures, each a way back to its days. Read by its owner alone. `byWatch`: some of it was measured by their
 * watch (§1175), and then the card says how a day told by both is counted, and names the watch's maker.
 */
export default function MyRecord({ record, byWatch, locale, t }: { record: TrainingRecord; byWatch: boolean; locale: Locale; t: TrainingWords }) {
  const km = (metres: number) => (metres === 0 ? "0 km" : distanceWords(metres, locale));
  const facts = ({ metres, workouts }: { metres: number; workouts: number }) => `${km(metres)} · ${t("record.workouts", { count: workouts })}`;
  const nothing = record.year.workouts === 0 && record.weeks.every((week) => week.workouts === 0);
  return (
    <Card component="section" aria-labelledby="my-record" variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 } }} data-testid="my-record">
      <Typography id="my-record" variant="h2" sx={{ fontSize: "1.125rem", fontWeight: 700, mb: 1 }}>
        {t("record.title")}
      </Typography>
      {nothing ? (
        <Typography variant="body2" color="text.secondary">
          {t("record.empty")}
        </Typography>
      ) : (
        <>
          <Box component="dl" sx={{ m: 0, mb: 2, display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 1 }}>
            {(["week", "month", "year"] as const).map((span) => (
              <Box key={span} sx={{ px: { xs: 0.75, sm: 1.5 }, py: { xs: 1, sm: 1.5 }, borderRadius: "12px", bgcolor: "action.hover" }}>
                <Typography component="dt" variant="caption" color="text.secondary" sx={{ display: "block", lineHeight: 1.3, fontSize: { xs: "0.6875rem", sm: "0.75rem" }, whiteSpace: "nowrap" }}>
                  {t(`record.${span}`)}
                </Typography>
                <Box component="dd" sx={{ m: 0 }}>
                  <Typography component="span" sx={{ display: "block", fontSize: { xs: "1.125rem", sm: "1.5rem" }, fontWeight: 700, lineHeight: 1.3, color: "primary.main", whiteSpace: "nowrap" }}>
                    {km(record[span].metres)}
                  </Typography>
                  <Typography component="span" variant="caption" sx={{ display: "block", lineHeight: 1.3 }}>
                    {t("record.workouts", { count: record[span].workouts })}
                  </Typography>
                </Box>
              </Box>
            ))}
          </Box>
          <SeoTrendChart
            points={record.weeks.map(({ monday, metres }) => ({ from: monday, to: addDays(monday, 6), before: false, km: metres / 1000 }))}
            measure="km"
            name={t("record.chart")}
            tip={(point) => `${weekDates(point.from, 0, locale)}: ${km(point.km * 1000)}`}
            figure={(value) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)}
            locale={locale}
            data-testid="my-record-chart"
          />
          <Box component="details" sx={DISCLOSURE_SX}>
            <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
              <InsightsIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
              {t("record.weeks")}
            </Typography>
            <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0 }}>
              {record.weeks.toReversed().map((week) => (
                <Box component="li" key={week.monday} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 2 }}>
                  <MuiLink variant="body2" href={getPathname({ locale, href: { pathname: "/members-area/training", query: { week: week.monday } } })} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
                    {weekDates(week.monday, 0, locale)}
                  </MuiLink>
                  <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
                    {facts(week)}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Box>
          {byWatch && (
            <Box data-testid="my-record-watch">
              <Typography variant="body2" color="text.secondary">
                {t("watch.counted")}
              </Typography>
              {/* The maker's own words for a sum made of its watches' figures: the same in every language, never translated. */}
              <Typography variant="caption" color="text.secondary" lang="en" sx={{ display: "block", mt: 0.5 }}>
                Insights derived in part from Garmin device-sourced data.
              </Typography>
            </Box>
          )}
        </>
      )}
    </Card>
  );
}
