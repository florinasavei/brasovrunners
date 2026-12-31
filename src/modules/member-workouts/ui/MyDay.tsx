import AddIcon from "@mui/icons-material/Add";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { Locale } from "@/i18n/routing";
import type { Press } from "@/modules/member-connections/ui/LinkCard";
import { daysBetween } from "@/modules/training/domain/week";
import { coachOf } from "@/modules/training/repository";
import { PlanWorkout, RaceOnDay } from "@/modules/training/ui/OnTheDay";
import { dayName } from "@/modules/training/ui/WeekNav";
import type { TrainingWords } from "@/modules/training/workout-words";
import WatchRunOnDay from "@/modules/watch/ui/WatchRunOnDay";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { softCard } from "@/theme/surfaces";
import type { DayEntry } from "../entries";
import OwnWorkoutCard from "./OwnWorkoutCard";

/** The day chosen on the calendar (§1177), today's until another is: all of what it holds, and the way to put a workout on it. */
export default function MyDay({
  day,
  today,
  entries,
  removeRun,
  mayAdd,
  linkDescribed = false,
  locale,
  t,
}: {
  day: string;
  today: string;
  entries: readonly DayEntry[];
  removeRun: Press;
  mayAdd: boolean;
  /** Whether the notice in force describes a workout's link to Strava (§1176). */
  linkDescribed?: boolean;
  locale: Locale;
  t: TrainingWords;
}) {
  const near = { "-1": "yesterday", "0": "today", "1": "tomorrow" }[String(daysBetween(today, day))] as "yesterday" | "today" | "tomorrow" | undefined;
  return (
    <Box component="section" aria-labelledby="my-day" id="day" data-testid="my-day" sx={{ scrollMarginTop: 72 }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 2, rowGap: 1, mb: 1.5 }}>
        <Typography id="my-day" variant="h2" sx={{ fontSize: "1.25rem", fontWeight: 700, lineHeight: 1.25 }}>
          {near ? t(`calendar.${near}`) : dayName(day, locale)}
          {near && (
            <Box component="span" sx={{ fontWeight: 400, color: "text.secondary" }}>
              {` · ${dayName(day, locale, "inline")}`}
            </Box>
          )}
        </Typography>
        {mayAdd && (
          <ButtonLink href={{ pathname: "/members-area/training/own", query: { day } }} variant={entries.length > 0 ? "outlined" : "contained"} size="medium" aria-label={t("mine.add")} sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, borderRadius: "22px" }}>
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
        <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.5 }}>
          {entries.map((entry) => {
            const { from, run } = entry;
            if (from.by === "race") return <RaceOnDay key={entry.id} race={from.race} locale={locale} t={t} />;
            if (from.by === "watch") return <WatchRunOnDay key={entry.id} run={from.run} takeOut={removeRun} locale={locale} t={t} />;
            if (from.by === "own") return <OwnWorkoutCard key={entry.id} workout={from.workout} run={run} takeOut={removeRun} linkDescribed={linkDescribed} locale={locale} t={t} />;
            return (
              <PlanWorkout
                key={entry.id}
                workout={from.workout}
                log={from.log}
                run={run && { ...run, takeOut: removeRun }}
                member={{ planId: from.plan.id, coach: coachOf(from.plan) }}
                plan={locale === "en" ? from.plan.titleEn : from.plan.titleRo}
                mine={day}
                locale={locale}
                t={t}
              />
            );
          })}
        </Box>
      )}
    </Box>
  );
}
