import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Link from "next/link";
import type { ReactNode } from "react";
import { capitalizeFirst, intlLocale } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import type { YearMonth } from "@/modules/events/domain/calendar";
import CalendarStepLink from "@/modules/events/ui/CalendarStepLink";
import { addDays } from "../domain/week";
import type { LogOutcome, WorkoutKind } from "../fields";
import type { TrainingWords } from "../workout-words";
import KindMark, { KindGlyph, TINT } from "./KindMark";
import { type PutBy, PutByGlyph } from "./PutBy";

/** What the training calendars are made of: «Antrenamente»'s month (§1177) and a whole plan (§1190) look the same, a day for a day, and so does the month of «Curse» (§1193). */

/** How a thing on a day stands: what they said of it, or that their watch did it; still ahead; or its day gone by with nothing said (`open`). */
export type DayState = LogOutcome | "ahead" | "open";

/** «Aprilie 2027». */
export const monthName = ({ year, month }: YearMonth, locale: Locale) => capitalizeFirst(new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(year, month - 1, 1, 12))), locale);

type Steps = { before: string; after: string; today: string };

/** A month's name and, `under` it, what it holds, beside the arrows to the months around it and the way back to today's: each an address. */
export function MonthHead({ month, locale, t, ...rest }: Steps & { id: string; level?: "h2" | "h3"; month: YearMonth; under: ReactNode; locale: Locale; t: TrainingWords }) {
  return <StepHead {...rest} name={monthName(month, locale)} words={{ steps: t("calendar.steps"), before: t("calendar.before"), after: t("calendar.after"), today: t("calendar.today") }} />;
}

/** What is looked at, by `name`, and the ways around it: a month's, or a coach's week (§1194). */
export function StepHead({ id, level = "h2", name, under, before, after, today, words }: Steps & { id: string; level?: "h2" | "h3"; name: string; under: ReactNode; words: { steps: string; before: string; after: string; today: string } }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, pl: { xs: 1, sm: 0 }, mb: { xs: 0.5, sm: 1 } }}>
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography id={id} variant={level} sx={{ fontSize: { xs: "1.25rem", sm: "1.5rem" }, fontWeight: 700, lineHeight: 1.2 }}>
          {name}
        </Typography>
        <Typography variant="body2" color="text.secondary" data-testid={`${id}-total`}>
          {under}
        </Typography>
      </Box>
      <Box component="nav" aria-label={words.steps} sx={{ display: "flex", alignItems: "center" }}>
        <CalendarStepLink href={before} label={words.before} direction="previous" scroll={false} />
        <Box component="span" sx={{ "& > a": TODAY_SX }}>
          <Link href={today} prefetch={false} scroll={false}>
            {words.today}
          </Link>
        </Box>
        <CalendarStepLink href={after} label={words.after} direction="next" scroll={false} />
      </Box>
    </Box>
  );
}

const TODAY_SX = { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 44, minHeight: 44, px: 1, borderRadius: 5, color: "primary.main", fontWeight: 600, fontSize: "0.875rem", textDecoration: "none", "&:hover": { bgcolor: "action.hover" } } as const;

/** Monday to Sunday over the columns: a letter on a phone, the short name from `sm`; the whole one is read out. `from`, a Monday, where the columns are one week's own days. */
export function WeekdayHeads({ locale, from, today }: { locale: Locale; from?: string; today?: string }) {
  const weekday = (index: number, style: "narrow" | "short" | "long") => capitalizeFirst(new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", weekday: style }).format(new Date(Date.UTC(2024, 0, 1 + index, 12))), locale);
  return Array.from({ length: 7 }, (_, index) => (
    <th key={index} scope="col" abbr={weekday(index, "long")}>
      <Box component="span" sx={{ display: { sm: "none" } }}>
        {weekday(index, "narrow")}
      </Box>
      <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
        {weekday(index, "short")}
      </Box>
      {from && (
        <span data-day="" data-today={addDays(from, index) === today || undefined}>
          {Number(addDays(from, index).slice(8))}
        </span>
      )}
    </th>
  ));
}

const figure = (metres: number, locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: metres >= 100_000 ? 0 : 1 }).format(metres / 1000);

/** How many of a day's things a cell shows before it counts the rest. */
const SHOWN = 2;

/** `by`: who put it there, said where more than one may (§1190); a whole plan is its coach's. */
export type OnDay = { id: string; kind: WorkoutKind; title: string; metres: number; state: DayState; byWatch?: boolean; by?: PutBy; /** Somebody else's race, on the month of «Curse» (§1193). */ others?: boolean };

/** What stands on a day, in its cell: the first two, then how many more. */
export function DayPills({ things, locale }: { things: readonly OnDay[]; locale: string }) {
  return (
    <>
      {things.slice(0, SHOWN).map((thing) => (
        <Pill key={thing.id} {...thing} locale={locale} />
      ))}
      {things.length > SHOWN && <span data-more="">+{things.length - SHOWN}</span>}
    </>
  );
}

/** One thing on a day: the kilometres on a phone — its glyph when it has none, and for a race its cup, which says more — and its name over them from `sm`. */
function Pill({ kind, title, metres, state, byWatch = false, by, others = false, locale }: OnDay & { locale: string }) {
  const km = metres > 0 ? figure(metres, locale) : null;
  const race = kind === "race";
  const marks = [...(by === "coach" || by === "own" ? [by] : []), ...(byWatch ? (["watch"] as const) : [])];
  return (
    <Box component="span" data-state={race ? (others ? "others" : "race") : state} sx={PILL_SX}>
      <Box component="span" sx={{ display: { xs: "none", sm: "block" }, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
        {title}
      </Box>
      <Box component="span" sx={FACTS_SX}>
        {(km === null || race) && (
          <Box component="span" sx={{ display: { xs: "flex", sm: km && marks.length > 0 ? "none" : "flex" }, "& > svg": { fontSize: { xs: race ? 16 : 12, sm: 12 } } }}>
            <KindGlyph kind={kind} size={12} />
          </Box>
        )}
        {km && (
          <Box component="span" sx={race ? { display: { xs: "none", sm: "inline" } } : undefined}>
            {km}
            <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
              {" km"}
            </Box>
          </Box>
        )}
        {marks.length > 0 && (
          <Box component="span" sx={{ display: { xs: "none", sm: "flex" }, gap: 0.25, ml: "auto" }}>
            {marks.map((mark) => (
              <PutByGlyph key={mark} by={mark} size={12} />
            ))}
          </Box>
        )}
      </Box>
    </Box>
  );
}

/** One line and no more: where a cell is too narrow for who put it there, the glyph goes under the line whole, and is not seen, in place of half of it. */
const FACTS_SX = { display: "flex", flexWrap: { sm: "wrap" }, alignItems: "center", justifyContent: { xs: "center", sm: "flex-start" }, columnGap: 0.375, height: { sm: "1.3em" }, overflow: "hidden" } as const;

/** What the looks mean, for whoever sees them the first time. */
export function Legend({ label, looks, children }: { label: string; looks: readonly { state: DayState | "race" | "others"; word: string }[]; children?: ReactNode }) {
  return (
    <Box component="ul" role="list" aria-label={label} sx={{ listStyle: "none", m: 0, mt: 1, p: 0, px: { xs: 1, sm: 0 }, display: "flex", flexWrap: "wrap", columnGap: 2, rowGap: 0.5, "& > li": { display: "inline-flex", alignItems: "center", gap: 0.75, fontSize: "0.75rem", color: "text.secondary" } }}>
      {looks.map(({ state, word }) => (
        <li key={state}>
          <Box component="span" data-state={state} sx={{ ...PILL_SX, display: "inline-block", width: 18, height: 10, minHeight: 0, m: 0, p: 0 }} /> {word}
        </li>
      ))}
      {children}
    </Box>
  );
}

type PutLook = "coach" | "own" | "watch" | "ownOfRunner";

export function DayLegend({ by = [], t }: { by?: readonly PutLook[]; t: TrainingWords }) {
  return (
    <Legend label={t("calendar.legend")} looks={[{ state: "done", word: t("state.done") }, { state: "ahead", word: t("state.ahead") }, { state: "race", word: t("kind.race") }]}>
      <PutLooks by={by} t={t} />
    </Legend>
  );
}

/** Who put a thing on its day, in a legend: from `sm`, where the day has room for the glyph. `ownOfRunner` is how somebody's own reads to their coach (§1195). */
export function PutLooks({ by, t }: { by: readonly PutLook[]; t: TrainingWords }) {
  return by.map((one) => (
    <Box component="li" key={one} sx={{ display: { xs: "none !important", sm: "inline-flex !important" } }}>
      <PutByGlyph by={one === "ownOfRunner" ? "own" : one} size={14} /> {t(`by.${one}`)}
    </Box>
  ));
}

/** A race under a calendar (§1188): its cup, its name, what is said of it, all of it the way to its day. */
export function RaceLink({ href, name, facts }: { href: string; name: string; facts: readonly string[] }) {
  return (
    <Box component="span" sx={RACE_SX}>
      <Link href={href} prefetch={false} scroll={href.includes("#") ? undefined : false}>
        <KindMark kind="race" size={32} />
        <span>
          <b>{name}</b>
          <small>{facts.join(" · ")}</small>
        </span>
      </Link>
    </Box>
  );
}

const RACE_SX = {
  display: "block",
  "& > a": { display: "flex", alignItems: "center", gap: 1, minHeight: 52, py: 0.5, px: 1, mx: { sm: -1 }, borderRadius: "12px", color: "text.primary", textDecoration: "none", WebkitTapHighlightColor: "transparent" },
  "& > a:hover": { bgcolor: "action.hover" },
  "& > a:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
  "& > a > span": { minWidth: 0 },
  "& b": { display: "block", fontSize: "0.9375rem", fontWeight: 600, lineHeight: 1.3, overflowWrap: "anywhere" },
  "& small": { display: "block", fontSize: "0.8125rem", color: "text.secondary" },
} as const;

/** A full pill is run; a faint one is ahead; a dashed one is a day gone by with nothing said of it; a struck one was skipped. */
const PILL_SX = {
  position: "relative",
  display: "flex",
  flexDirection: { xs: "row", sm: "column" },
  alignItems: { xs: "center", sm: "flex-start" },
  justifyContent: "center",
  gap: { xs: 0.25, sm: 0 },
  minHeight: 20,
  boxSizing: "border-box",
  px: { xs: 0.25, sm: 0.75 },
  py: { xs: 0, sm: 0.375 },
  borderRadius: { xs: 2.5, sm: 1.5 },
  border: 1,
  borderColor: "transparent",
  fontSize: { xs: "0.75rem", sm: "0.6875rem" },
  fontWeight: { xs: 700, sm: 500 },
  lineHeight: 1.3,
  whiteSpace: "nowrap",
  overflow: "hidden",
  maxWidth: "100%",
  textAlign: "left",
  "& > span": { maxWidth: "100%", width: { sm: "100%" } },
  "&[data-state=done]": { bgcolor: "primary.main", color: "primary.contrastText" },
  "&[data-state=partly]": { bgcolor: "primary.main", color: "primary.contrastText", opacity: 0.75 },
  "&[data-state=ahead]": { bgcolor: TINT.blue, borderColor: TINT.blueEdge, color: "text.primary" },
  "&[data-state=open]": { borderColor: "text.disabled", borderStyle: "dashed", color: "text.secondary" },
  "&[data-state=skipped]": { borderColor: "divider", color: "text.secondary", textDecoration: "line-through" },
  "&[data-state=race]": { bgcolor: "secondary.main", color: "secondary.contrastText" },
  "&[data-state=others]": { borderColor: "secondary.main", color: "text.primary" },
} as const;

/** The table, with its days `height` tall: a day is what fills its cell, a link or (`data-free`) a day with nothing to open. */
export const calendarSx = (height: { xs: number; sm: number }) =>
  ({
    width: "100%",
    tableLayout: "fixed",
    borderCollapse: "separate",
    borderSpacing: 0,
    "& thead th": { fontSize: "0.75rem", fontWeight: 600, color: "text.secondary", py: 0.75, textTransform: { sm: "capitalize" } },
    "& td": { p: 0, height, verticalAlign: "top" },
    // The chosen week is one soft band, end to end.
    "& td:first-of-type": { borderRadius: "14px 0 0 14px" },
    "& td:last-of-type": { borderRadius: "0 14px 14px 0" },
    "& td > a, & td > [data-free]": {
      display: "flex",
      flexDirection: "column",
      alignItems: { xs: "stretch" },
      gap: "2px",
      height: "100%",
      minHeight: height,
      boxSizing: "border-box",
      p: { xs: "2px", sm: "4px" },
      borderRadius: "14px",
      border: "2px solid transparent",
      color: "text.primary",
      textDecoration: "none",
      WebkitTapHighlightColor: "transparent",
    },
    "& td > a:hover": { bgcolor: "action.hover" },
    "& td > a[aria-current]": { borderColor: "primary.main", bgcolor: "background.paper" },
    "& td > a:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 1 },
    "& [data-day]": { alignSelf: "center", display: "grid", placeItems: "center", width: 26, height: 26, borderRadius: "50%", fontSize: "0.875rem", fontVariantNumeric: "tabular-nums" },
    // Named twice, so that no calendar's own ink for a free day takes today's number off its blue.
    "& td > [data-today][data-today] > [data-day]": { bgcolor: "primary.main", color: "primary.contrastText", fontWeight: 700 },
    "& [data-more]": { alignSelf: "center", fontSize: "0.6875rem", color: "text.secondary", lineHeight: 1.1 },
  }) as const;
