import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { formatCalendarDay, formatDayRange } from "@/i18n/dates";
import { addDays } from "../domain/week";
import type { TrainingWords } from "../workout-words";

/** `Lun., 4 ian. – dum., 10 ian.`: a week's first and last day, in the reader's language. */
export function weekDates(startsOn: string, week: number, locale: string): string {
  const monday = addDays(startsOn, week * 7);
  const options = { locale, timeZone: "UTC", style: "short", year: false } as const;
  return formatDayRange(new Date(`${monday}T12:00:00Z`), new Date(`${addDays(monday, 6)}T12:00:00Z`), options);
}

export function dayName(day: string, locale: string, position: "start" | "inline" = "start"): string {
  return formatCalendarDay(day, { locale, year: false, position });
}

const ARROW_SX = { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 44, minWidth: 44 } as const;

/** The week on screen between the ones either side — plain links, so a week has an address. */
export function WeekSteps({ label, before, after, children, t }: { label: string; before: string | null; after: string | null; children: ReactNode; t: TrainingWords }) {
  return (
    <Box component="nav" aria-label={label} sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
      {before ? (
        <MuiLink href={before} aria-label={t("weekBefore")} sx={ARROW_SX}>
          <ArrowBackIcon fontSize="small" />
        </MuiLink>
      ) : (
        <Box sx={ARROW_SX} />
      )}
      <Box sx={{ textAlign: "center", minWidth: 150 }}>{children}</Box>
      {after && (
        <MuiLink href={after} aria-label={t("weekAfter")} sx={ARROW_SX}>
          <ArrowForwardIcon fontSize="small" />
        </MuiLink>
      )}
    </Box>
  );
}

/** «Săptămâna 3 din 10» of a plan, and its dates. */
export default function WeekNav({ startsOn, week, weeks, locale, hrefOf, t }: { startsOn: string; week: number; weeks: number; locale: string; hrefOf: (week: number) => string; t: TrainingWords }) {
  return (
    <WeekSteps label={t("weeks")} before={week > 0 ? hrefOf(week - 1) : null} after={week < weeks - 1 ? hrefOf(week + 1) : null} t={t}>
      <Typography variant="h3" sx={{ fontSize: "1rem", fontWeight: 700 }} data-testid="training-week">
        {t("week", { week: week + 1, weeks })}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {weekDates(startsOn, week, locale)}
      </Typography>
    </WeekSteps>
  );
}
