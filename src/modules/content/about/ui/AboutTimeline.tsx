import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { CLUB_TIME_ZONE, calendarDayIn, calendarDayWords, formatCalendarDay } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import RichText from "@/modules/content/rich-text/ui/RichText";
import { type Timeline, type TimelineStep, todayIndex, yearsAgoWords } from "../timeline";
import { TimelineToday, TimelineYearsAgo } from "./TimelineNow";

/**
 * «Cronologie» as a line (§1081, `timeline.ts`): one rail down the left, a point on it for each year, each step and today. A year
 * is a filled point with its number and how long ago it was («acum 3 ani»); a step a ring with its day over its words; the
 * landmark (§1069) a filled point over a pale band; «Azi» the last point, filled and haloed, with today's date. The rail runs from
 * the first point to the last, never past them. The words are the club's, drawn by the site's renderer as the editor wrote them;
 * what depends on the day is the browser's (`TimelineNow`). A Server Component: the line is CSS on lists, no picture.
 *
 * The colours are the theme's variables, so the line follows the club's accent and the dark scheme (§711).
 */

/** Where the words start, and where the rail runs, from each row's left edge. */
const GUTTER = 36;
const RAIL = 11;
const LINE = "rgba(var(--mui-palette-primary-mainChannel) / 0.35)";
const TINT = "rgba(var(--mui-palette-primary-mainChannel) / 0.08)";
const HALO = "rgba(var(--mui-palette-primary-mainChannel) / 0.2)";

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
      ...(dot.look === "today" ? { boxShadow: `0 0 0 5px ${HALO}` } : {}),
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
            bgcolor: LINE,
          },
        }),
  } as const;
}

const DAY_SX = { m: 0, fontSize: "0.875rem", fontWeight: 700, lineHeight: "22px", color: "text.secondary" } as const;
/** The step's words as the renderer draws them, without the space a paragraph leaves under itself. */
const WORDS_SX = { "& > :last-child": { mb: 0 }, "& p": { mb: 0 }, "& p + p": { mt: 0.5 } } as const;
const LANDMARK_SX = { bgcolor: TINT, borderRadius: 2, px: 1.5, py: 1, ml: -1.5 } as const;
const YEAR_SX = { m: 0, fontSize: "1.25rem", fontWeight: 800, lineHeight: "28px", color: "primary.main" } as const;
const AGO_SX = { fontSize: "0.8125rem", fontWeight: 600, lineHeight: "22px", px: 1, borderRadius: 999, bgcolor: TINT, color: "text.secondary" } as const;

function stepDot(step: TimelineStep): Dot {
  if (step.landmark) return LANDMARK_DOT;
  return step.day ? DAY_DOT : WORDS_DOT;
}

function Step({ step }: { step: TimelineStep }) {
  const content = (
    <>
      {step.day && (
        <Typography component="p" sx={step.landmark ? { ...DAY_SX, color: "primary.main" } : DAY_SX}>
          {step.day}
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

export default function AboutTimeline({ timeline, locale, now, todayWord }: { timeline: Timeline; locale: Locale; now: Date; todayWord: string }) {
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

  return (
    <Box data-testid="about-timeline">
      {timeline.intro && (
        <Box sx={{ mb: 2, "& > p:last-of-type": { mb: 0 } }}>
          <RichText body={timeline.intro} pictures="prose" />
        </Box>
      )}
      <Box component="ol" sx={LIST_SX}>
        {entries.map((entry, index) => {
          if (entry.kind === "today") {
            return (
              <Box key="today" component="li" data-testid="timeline-today" sx={rowSx(TODAY_DOT, place(starts[index]!), 3)}>
                <Typography component="p" sx={{ m: 0, lineHeight: "24px" }}>
                  <Box component="strong" sx={{ color: "primary.main" }}>
                    {todayWord}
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
            <Box key={`${entry.year}-${index}`} component="li" data-testid="timeline-year">
              <Box sx={{ ...rowSx(YEAR_DOT, place(starts[index]!), entry.steps.length > 0 ? 1.5 : 3), display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 1 }}>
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
    </Box>
  );
}
