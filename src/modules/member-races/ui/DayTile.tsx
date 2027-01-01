import Box from "@mui/material/Box";
import { formatCalendarDay, intlLocale } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";

/** How a race stands to its reader: theirs and ahead, theirs and run, or somebody else's — in the looks the month gives them. */
export type TileLook = "mine" | "ran" | "others";

const LOOK = {
  mine: { bgcolor: "secondary.main", color: "secondary.contrastText" },
  ran: { bgcolor: "action.hover" },
  others: { borderColor: "secondary.main" },
} as const;

/** The day, large, at the head of its race, over its month — or, where the month stands over the list, its weekday. A screen reader hears the date whole. */
export default function DayTile({ day, look, under, locale }: { day: string; look: TileLook; under: "month" | "weekday"; locale: Locale }) {
  return (
    <Box component="time" dateTime={day} sx={{ ...TILE_SX, ...LOOK[look] }}>
      <Box component="span" sx={SR_ONLY_SX}>
        {formatCalendarDay(day, { locale })}
      </Box>
      <b aria-hidden="true">{Number(day.slice(8))}</b>
      <span aria-hidden="true">{new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", [under]: "short" }).format(new Date(`${day}T12:00:00Z`))}</span>
    </Box>
  );
}

const TILE_SX = { position: "relative", display: "grid", justifyItems: "center", alignContent: "center", flexShrink: 0, width: 46, height: 48, boxSizing: "border-box", border: 1, borderColor: "transparent", borderRadius: "12px", "& > b": { fontSize: "1.125rem", lineHeight: 1.1 }, "& > span:last-of-type": { fontSize: "0.75rem", lineHeight: 1.2 } } as const;
