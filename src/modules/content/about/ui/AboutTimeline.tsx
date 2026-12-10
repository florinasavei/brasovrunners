import FlagIcon from "@mui/icons-material/Flag";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { CLUB_TIME_ZONE, calendarDayIn, calendarDayWords, formatCalendarDay } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import RichText from "@/modules/content/rich-text/ui/RichText";
import { FOLD_GLYPH_INLINE_SX } from "@/shared/ui/disclosure";
import { TIMELINE_LINE } from "@/theme/brand";
import { type Timeline, type TimelineStep, todayIndex, yearsAgoWords } from "../timeline";
import { TimelineFilter, type TimelineFilterOption } from "./TimelineFilter";
import { TimelineToday, TimelineYearsAgo } from "./TimelineNow";

/**
 * «Cronologie» as a line (§1081, `timeline.ts`): one rail down the left, a point on it for each year, each step and today. A year
 * is a filled point with its number and how long ago it was («acum 3 ani»); a step a ring with its day over its words; the
 * landmark (§1069) a filled point over a pale band, its day after a flag (§1101; the owner, 2026-12-10, of the club's first run:
 * «eventual și ceva icon aici»); «Azi» the last point, filled and haloed, with today's date. The rail runs from
 * the first point to the last, never past them. The words are the club's, drawn by the site's renderer as the editor wrote them;
 * what depends on the day is the browser's (`TimelineNow`). A Server Component: the line is CSS on lists, no picture. A step of an
 * event (§1083) says the event by its day, and over a line that names any, the filters (`TimelineFilter`): the club's own steps,
 * then each event, its rows marked with its id.
 *
 * The colours are the theme's (`TIMELINE_LINE`), so the line follows the club's accent and the dark scheme (§711).
 */

/** Where the words start, and where the rail runs, from each row's left edge. */
const GUTTER = 36;
const RAIL = 11;

/** A point: its size, the height of its centre from the row's top (the middle of the row's first line), and how it is drawn. */
type Dot = { size: number; center: number; look: "ring" | "filled" | "today" };

const YEAR_DOT: Dot = { size: 18, center: 14, look: "filled" };
const DAY_DOT: Dot = { size: 12, center: 11, look: "ring" };
const WORDS_DOT: Dot = { size: 12, center: 12, look: "ring" };
/** The landmark's band starts 8 px over its day's line. */
const LANDMARK_DOT: Dot = { size: 14, center: 19, look: "filled" };
const TODAY_DOT: Dot = { size: 14, center: 12, look: "today" };

const LIST_SX = { listStyle: "none", m: 0, p: 0 } as const;

/**
 * A row of the line: its point on the rail, and the rail through it — from the row above to the row below, from the point down on
 * the first row and down to the point on the last. The space under a row is its own padding, so the rail has no gap.
 */
function rowSx(dot: Dot, place: { first: boolean; last: boolean }, gap: number) {
  return {
    position: "relative",
    pl: `${GUTTER}px`,
    pb: place.last ? 0 : gap,
    "&::before": {
      content: '""',
      position: "absolute",
      zIndex: 1,
      left: RAIL - dot.size / 2,
      top: dot.center - dot.size / 2,
      width: dot.size,
      height: dot.size,
      boxSizing: "border-box",
      borderRadius: "50%",
      border: "2px solid var(--mui-palette-primary-main)",
      bgcolor: dot.look === "ring" ? "background.paper" : "primary.main",
      ...(dot.look === "today" ? { boxShadow: `0 0 0 5px ${TIMELINE_LINE.halo}` } : {}),
    },
    ...(place.first && place.last
      ? {}
      : {
          "&::after": {
            content: '""',
            position: "absolute",
            left: RAIL - 1,
            width: 2,
            top: place.first ? dot.center : 0,
            bottom: place.last ? `calc(100% - ${dot.center}px)` : 0,
            bgcolor: TIMELINE_LINE.rail,
          },
        }),
  } as const;
}

const DAY_SX = { m: 0, fontSize: "0.875rem", fontWeight: 700, lineHeight: "22px", color: "text.secondary" } as const;
/** The step's words as the renderer draws them, without the space a paragraph leaves under itself. */
const WORDS_SX = { "& > :last-child": { mb: 0 }, "& p": { mb: 0 }, "& p + p": { mt: 0.5 } } as const;
const LANDMARK_SX = { bgcolor: TIMELINE_LINE.tint, borderRadius: 2, px: 1.5, py: 1, ml: -1.5 } as const;
const YEAR_SX = { m: 0, fontSize: "1.25rem", fontWeight: 800, lineHeight: "28px", color: "primary.main" } as const;
const AGO_SX = { fontSize: "0.8125rem", fontWeight: 600, lineHeight: "22px", px: 1, borderRadius: 999, bgcolor: TIMELINE_LINE.tint, color: "text.secondary" } as const;

function stepDot(step: TimelineStep): Dot {
  if (step.landmark) return LANDMARK_DOT;
  return step.day || step.category ? DAY_DOT : WORDS_DOT;
}

function Step({ step }: { step: TimelineStep }) {
  const content = (
    <>
      {(step.day || step.category) && (
        <Typography component="p" sx={step.landmark ? { ...DAY_SX, color: "primary.main" } : DAY_SX}>
          {step.landmark && <FlagIcon aria-hidden data-testid="timeline-landmark-flag" sx={FOLD_GLYPH_INLINE_SX} />}
          {step.day}
          {step.day && step.category && " · "}
          {step.category && (
            <Box component="span" sx={{ color: "primary.main" }} data-testid="timeline-category">
              {step.event}
            </Box>
          )}
        </Typography>
      )}
      <Box sx={WORDS_SX}>
        <RichText body={step.body} pictures="prose" />
      </Box>
    </>
  );
  return step.landmark ? <Box sx={LANDMARK_SX}>{content}</Box> : content;
}

type Entry = { kind: "year"; year: number; steps: TimelineStep[] } | { kind: "today" };

/** The id the club's own steps carry; an event's is `e` and its place among the line's events. */
const CLUB_STEPS = "club";

/** The page's words for the line: «Azi», and the filters' — «Toate», the club's own steps, the group's name. */
export type TimelineWords = { today: string; all: string; club: string; filter: string };

export default function AboutTimeline({ timeline, locale, now, words }: { timeline: Timeline; locale: Locale; now: Date; words: TimelineWords }) {
  // The server's day, the words the browser starts from (`TimelineNow`).
  const serverDay = calendarDayIn(now, CLUB_TIME_ZONE);
  const serverYear = Number(serverDay.slice(0, 4));
  const at = todayIndex(timeline.years, serverYear);
  const entries: Entry[] = [
    ...timeline.years.slice(0, at).map((year) => ({ kind: "year" as const, ...year })),
    { kind: "today" },
    ...timeline.years.slice(at).map((year) => ({ kind: "year" as const, ...year })),
  ];
  // Every row's place in the whole line — a year's heading, then its steps — so each knows whether the rail starts or ends at it.
  const size = (entry: Entry) => (entry.kind === "year" ? 1 + entry.steps.length : 1);
  const starts = entries.map((_, index) => entries.slice(0, index).reduce((count, before) => count + size(before), 0));
  const rows = entries.reduce((count, entry) => count + size(entry), 0);
  const place = (row: number) => ({ first: row === 0, last: row === rows - 1 });
  const idOf = (step: TimelineStep) => (step.category === null ? CLUB_STEPS : `e${timeline.categories.indexOf(step.category)}`);
  const clubSteps = timeline.years.some((year) => year.steps.some((step) => step.category === null));
  // Filters only over a line that names an event; the club's own steps one of them where there are any.
  const options: TimelineFilterOption[] =
    timeline.categories.length === 0
      ? []
      : [
          ...(clubSteps ? [{ id: CLUB_STEPS, label: words.club, kind: "club" as const }] : []),
          ...timeline.categories.map((category, index) => ({ id: `e${index}`, label: category, kind: "event" as const })),
        ];

  const line = (
      <Box component="ol" sx={LIST_SX}>
        {entries.map((entry, index) => {
          if (entry.kind === "today") {
            return (
              <Box key="today" component="li" data-testid="timeline-today" sx={rowSx(TODAY_DOT, place(starts[index]!), 3)}>
                <Typography component="p" sx={{ m: 0, lineHeight: "24px" }}>
                  <Box component="strong" sx={{ color: "primary.main" }}>
                    {words.today}
                  </Box>
                  <Box component="span" sx={{ color: "text.secondary" }}>
                    {" · "}
                    <TimelineToday
                      serverDay={serverDay}
                      serverWords={formatCalendarDay(serverDay, { locale, style: "long" })}
                      dayWords={calendarDayWords(locale, "long")}
                      locale={locale}
                    />
                  </Box>
                </Typography>
              </Box>
            );
          }
          const ago = [yearsAgoWords(locale, entry.year, serverYear), yearsAgoWords(locale, entry.year, serverYear + 1)] as const;
          return (
            <Box
              key={`${entry.year}-${index}`}
              component="li"
              data-testid="timeline-year"
              data-year-categories={[...new Set(entry.steps.map(idOf))].join(" ")}
            >
              <Box
                data-year-row
                sx={{ ...rowSx(YEAR_DOT, place(starts[index]!), entry.steps.length > 0 ? 1.5 : 3), display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 1 }}
              >
                <Typography component="h3" sx={YEAR_SX}>
                  {entry.year}
                </Typography>
                <Box component="span" sx={AGO_SX} data-testid="timeline-ago">
                  <TimelineYearsAgo serverDay={serverDay} words={ago} />
                </Box>
              </Box>
              {entry.steps.length > 0 && (
                <Box component="ol" sx={LIST_SX}>
                  {entry.steps.map((step, stepIndex) => (
                    <Box
                      key={stepIndex}
                      component="li"
                      data-testid="timeline-step"
                      data-landmark={step.landmark || undefined}
                      data-step-category={idOf(step)}
                      sx={rowSx(stepDot(step), place(starts[index]! + 1 + stepIndex), stepIndex === entry.steps.length - 1 ? 3 : 2)}
                    >
                      <Step step={step} />
                    </Box>
                  ))}
                </Box>
              )}
            </Box>
          );
        })}
      </Box>
  );

  return (
    <Box data-testid="about-timeline">
      {timeline.intro && (
        <Box sx={{ mb: 2, "& > p:last-of-type": { mb: 0 } }}>
          <RichText body={timeline.intro} pictures="prose" />
        </Box>
      )}
      {options.length > 0 ? (
        <TimelineFilter options={options} all={words.all} label={words.filter} railStart={YEAR_DOT.center}>
          {line}
        </TimelineFilter>
      ) : (
        line
      )}
    </Box>
  );
}
