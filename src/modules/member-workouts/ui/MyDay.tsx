import AddIcon from "@mui/icons-material/Add";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import CalendarStepLink from "@/modules/events/ui/CalendarStepLink";
import { addDays, daysBetween } from "@/modules/training/domain/week";
import { dayName } from "@/modules/training/ui/WeekNav";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { softCard } from "@/theme/surfaces";
import type { DayEntry } from "../entries";
import { dayHref, viewQuery } from "../views";
import DayCards, { type CardsWith } from "./DayCards";

/**
 * The day chosen on the calendar (§1177), today's until another is: all of what it holds, and the way to put a workout on it. Looked at by
 * itself (`view` is `day`, §1178), it has the days either side at its head.
 */
export default function MyDay({ day, entries, mayAdd, ...cards }: { day: string; entries: readonly DayEntry[]; mayAdd: boolean } & CardsWith) {
  const { today, view, locale, t } = cards;
  const near = { "-1": "yesterday", "0": "today", "1": "tomorrow" }[String(daysBetween(today, day))] as "yesterday" | "today" | "tomorrow" | undefined;
  return (
    <Box component="section" aria-labelledby="my-day" id="day" data-testid="my-day" sx={{ scrollMarginTop: 72 }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 2, rowGap: 1, mb: 1.5 }}>
        <Box sx={{ display: "flex", alignItems: "center", minWidth: 0 }}>
          {view === "day" && <CalendarStepLink href={dayHref(addDays(day, -1), today, locale, view)} label={t("calendar.dayBefore")} direction="previous" />}
          <Typography id="my-day" variant="h2" sx={{ fontSize: "1.25rem", fontWeight: 700, lineHeight: 1.25 }}>
            {near ? t(`calendar.${near}`) : dayName(day, locale)}
            {near && (
              <Box component="span" sx={{ fontWeight: 400, color: "text.secondary" }}>
                {` · ${dayName(day, locale, "inline")}`}
              </Box>
            )}
          </Typography>
          {view === "day" && <CalendarStepLink href={dayHref(addDays(day, 1), today, locale, view)} label={t("calendar.dayAfter")} direction="next" />}
        </Box>
        {mayAdd && (
          <ButtonLink href={{ pathname: "/members-area/training/own", query: { day, ...viewQuery(view) } }} variant={entries.length > 0 ? "outlined" : "contained"} size="medium" aria-label={t("mine.add")} sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, borderRadius: "22px" }}>
            <AddIcon aria-hidden="true" sx={glyphSx("medium")} />
            {/* Beside the date on a phone too, where the whole of it would take a line of its own. */}
            <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
              {t("mine.add")}
            </Box>
            <Box component="span" sx={{ display: { sm: "none" } }}>
              {t("calendar.add")}
            </Box>
          </ButtonLink>
        )}
      </Box>
      {entries.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 2.5, px: 2, border: "1px dashed", borderColor: "divider", ...softCard, textAlign: "center" }} data-testid="my-day-empty">
          {t("calendar.freeDay")}
        </Typography>
      ) : (
        <DayCards day={day} entries={entries} {...cards} />
      )}
    </Box>
  );
}
