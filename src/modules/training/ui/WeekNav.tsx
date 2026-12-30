import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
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

/** «Săptămâna 3 din 10», its dates, and the weeks either side — plain links, so a week has an address. */
export default function WeekNav({ startsOn, week, weeks, locale, hrefOf, t }: { startsOn: string; week: number; weeks: number; locale: string; hrefOf: (week: number) => string; t: TrainingWords }) {
  const linkSx = { display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 44, minWidth: 44 } as const;
  return (
    <Box component="nav" aria-label={t("weeks")} sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
      {week > 0 ? (
        <MuiLink href={hrefOf(week - 1)} aria-label={t("weekBefore")} sx={linkSx}>
          <ArrowBackIcon fontSize="small" />
        </MuiLink>
      ) : (
        <Box sx={linkSx} />
      )}
      <Box sx={{ textAlign: "center", minWidth: 150 }}>
        <Typography variant="h3" sx={{ fontSize: "1rem", fontWeight: 700 }} data-testid="training-week">
          {t("week", { week: week + 1, weeks })}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {weekDates(startsOn, week, locale)}
        </Typography>
      </Box>
      {week < weeks - 1 && (
        <MuiLink href={hrefOf(week + 1)} aria-label={t("weekAfter")} sx={linkSx}>
          <ArrowForwardIcon fontSize="small" />
        </MuiLink>
      )}
    </Box>
  );
}
