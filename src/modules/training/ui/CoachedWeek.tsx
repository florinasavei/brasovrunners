import NotesIcon from "@mui/icons-material/Notes";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Link from "next/link";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { SeenOnDay } from "@/modules/member-workouts/seen";
import type { Pictures } from "@/modules/runner-profile/picture";
import Initials from "@/shared/ui/Initials";
import { whyAWordNow, WORDS_DAYS } from "../domain/attention";
import { addDays, daysBetween, mondayOf } from "../domain/week";
import { planHref } from "../plan-views";
import type { Coached, CoachedPlan } from "../repository";
import { distanceWords, type TrainingWords } from "../workout-words";
import { calendarSx, DayPills, Legend, PutLooks, StepHead, WeekdayHeads } from "./CalendarParts";
import FactLine from "./FactLine";
import { weekTotalWords } from "./PlanWeek";
import ReplyBox from "./ReplyBox";
import { SaidAt } from "./When";
import { dayName, weekDates } from "./WeekNav";
import { onPlanDay, titleOf } from "./whole-plan";
import WhyAWord from "./WhyAWord";

/** The days read for a week: its own, and as far back before it as a line without an answer is still worth one. */
export const coachedDays = (monday: string) => ({ from: addDays(monday, -WORDS_DAYS), to: addDays(monday, 6) });

const WORDS_SHOWN = 3;

/**
 * «Pe cine antrenezi» (§1194; the owner, 2027-01-01: «vreau să văd mai ușor și perspectiva unui antrenor și ce oameni antrenez și cum merg
 * antrenamentele lor»): everybody in a plan the reader leads, one under the other, each with the week's seven days as the calendars draw them,
 * what it comes to, and what they wrote, to answer on the spot. Whoever is worth a word stands first, and it says why. A name opens the plan as that person has it,
 * a day that day of it. `seen`: what they put in alone and let their coach see, the gym included.
 */
export default function CoachedWeek({ people, pictures, seen, monday, today, readerId, locale, t }: { people: readonly Coached[]; /** By person, of those who put one (§1196). */ pictures: Pictures | null; seen: readonly SeenOnDay[]; monday: string; today: string; readerId: string; locale: Locale; t: TrainingWords }) {
  const thisWeek = mondayOf(today);
  const at = (day: string) => getPathname({ locale, href: { pathname: "/members-area/coach", query: day === thisWeek ? {} : { from: day } } });
  const sunday = addDays(monday, 6);
  const rows = people
    .map((person) => {
      const written = person.plans.flatMap((plan) => plan.workouts.filter(({ kind }) => kind !== "rest").map((workout) => ({ plan, workout, day: addDays(plan.startsOn, workout.day ?? 0), log: plan.logs.get(workout.id) })));
      const ofWeek = written.filter(({ day }) => day >= monday && day <= sunday);
      // The week's own lines, and on the week we are in those of the two before it that still wait.
      const words = written.filter(({ day, log }) => log?.note && (day >= monday || (monday === thisWeek && log.reply === null))).reverse();
      // The plan these days are on, or the next one there is.
      const first = person.plans.find((plan) => plan.startsOn <= sunday) ?? person.plans[0];
      const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index)).map((day) => ({
        day,
        things: [
          ...person.plans.flatMap((plan) => onPlanDay(daysBetween(plan.startsOn, day), { ...plan, followed: true, today, locale }).map((thing) => ({ ...thing, plan }))),
          ...seen.filter((one) => one.personId === person.id && one.day === day).map((thing) => ({ ...thing, plan: first })),
        ],
      }));
      return { person, ofWeek, words, first, days, why: monday === thisWeek ? whyAWordNow(written, today) : null };
    })
    .sort((a, b) => Number(b.why !== null) - Number(a.why !== null));
  const whoHref = (plan: CoachedPlan, who: string, day: number, anchor?: string) => planHref("/members-area/coach/[planId]", plan.id, { week: Math.min(Math.max(Math.floor(day / 7), 0), plan.weeks - 1), who, anchor }, locale);
  return (
    <Box component="section" id="people" aria-labelledby="coach-people" sx={{ mb: { xs: 2, sm: 3 }, scrollMarginTop: 72 }} data-testid="coach-people">
      <StepHead
        id="coach-people"
        name={t("coached.title")}
        under={[weekDates(monday, 0, locale), t("group.count", { count: people.length })].join(" · ")}
        before={`${at(addDays(monday, -7))}#people`}
        after={`${at(addDays(monday, 7))}#people`}
        today={`${at(thisWeek)}#people`}
        words={{ steps: t("weeks"), before: t("weekBefore"), after: t("weekAfter"), today: t("calendar.today") }}
      />
      {rows.length === 0 ? (
        <Typography variant="body2" color="text.secondary" data-testid="coach-people-empty">
          {t("coached.empty")}
        </Typography>
      ) : (
        <>
          <Legend things={rows.flatMap(({ days }) => days.flatMap(({ things }) => things))} t={t}>
            {seen.length > 0 && <PutLooks by={["ownOfRunner"]} t={t} />}
          </Legend>
          <Box component="table" aria-labelledby="coach-people" sx={PEOPLE_SX}>
            <thead>
              <tr>
                <WeekdayHeads locale={locale} from={monday} today={today} />
              </tr>
            </thead>
            {rows.map(({ person, ofWeek, words, first, days, why }) => {
              const done = ofWeek.filter(({ log }) => log && log.outcome !== "skipped").length;
              const logs = new Map(ofWeek.flatMap(({ workout, log }) => (log ? [[workout.id, log] as const] : [])));
              const total = weekTotalWords(
                ofWeek.map(({ workout }) => workout),
                logs,
                locale,
                t,
              );
              const facts = [...(ofWeek.length > 0 ? [t("coached.done", { done, count: ofWeek.length })] : []), ...(total ? [total] : [])];
              return (
                <tbody key={person.id} id={`person-${person.id}`} data-testid="coach-person">
                  <tr>
                    <th colSpan={7} scope="rowgroup">
                      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
                        <Initials of={person.name} picture={pictures?.get(person.id)} size="small" />
                        <Box component="span" sx={{ minWidth: 0 }} data-person="">
                          <span>
                            <Link href={whoHref(first, person.id, daysBetween(first.startsOn, monday))} prefetch={false}>
                              {person.name}
                            </Link>
                            <WhyAWord why={why} t={t} />
                          </span>
                          {facts.length > 0 && <b>{facts.join(" · ")}</b>}
                          <small>
                            {person.plans.map((plan) => [titleOf(plan, locale), ...(plan.startsOn > sunday ? [t("coached.starts", { day: dayName(plan.startsOn, locale, "inline") })] : [])].join(", ")).join(" · ")}
                          </small>
                        </Box>
                      </Box>
                    </th>
                  </tr>
                  <tr>
                    {days.map(({ day, things }) => {
                      if (things.length === 0) return <td key={day} />;
                      const { plan } = things[0];
                      const said = things.map(({ title, metres, kind, state, by }) => [title, ...(metres > 0 ? [distanceWords(metres, locale)] : []), ...(kind === "rest" ? [] : [t(`state.${state}`)]), ...(by === "own" ? [t("by.ownOfRunner")] : [])].join(", "));
                      const number = daysBetween(plan.startsOn, day);
                      return (
                        <td key={day}>
                          <Link href={whoHref(plan, person.id, number, `day-${number}`)} prefetch={false} aria-label={`${person.name}, ${dayName(day, locale, "inline")}: ${said.join("; ")}`}>
                            <DayPills things={things} locale={locale} t={t} />
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                  {words.length > 0 && (
                    <tr>
                      <td colSpan={7} data-words="">
                        {words.slice(0, WORDS_SHOWN).map(({ workout, day, log }) => log && (
                          <Box key={workout.id} data-testid="coach-person-word">
                            <FactLine glyph={NotesIcon}>
                              <b>
                                {dayName(day, locale)}, {titleOf(workout, locale)}:
                              </b>{" "}
                              {log.note}
                              <SaidAt at={log.updatedAt} locale={locale} />
                            </FactLine>
                            <ReplyBox log={log} name={person.name} readerId={readerId} back={{ from: monday, who: person.id }} locale={locale} t={t} />
                          </Box>
                        ))}
                      </td>
                    </tr>
                  )}
                </tbody>
              );
            })}
          </Box>
        </>
      )}
    </Box>
  );
}

/** On a phone a person's line stands over their days; from `md` beside them, in a column of its own. */
const COLUMNS = { xs: "repeat(7, minmax(0, 1fr))", md: "minmax(0, 2.4fr) repeat(7, minmax(0, 1fr))" };

const PEOPLE_SX = {
  ...calendarSx({ xs: 44, sm: 56 }),
  display: "block",
  "& > thead, & > tbody": { display: "grid", gridTemplateColumns: COLUMNS },
  "& > * > tr": { display: "contents" },
  "& > thead th:first-of-type": { gridColumnStart: { md: 2 } },
  "& > tbody": { borderTop: 1, borderColor: "divider", pt: 1, pb: 1, scrollMarginTop: 72 },
  "& > tbody th": { gridColumn: { xs: "1 / -1", md: "1" }, gridRow: { md: "1 / span 2" }, p: 0, pb: { xs: 0.5, md: 0 }, pr: { md: 2 }, fontWeight: 400, textAlign: "left" },
  "& thead th [data-day]": { display: "grid", placeItems: "center", mx: "auto", width: 26, height: 26, borderRadius: "50%", fontSize: "0.875rem", color: "text.primary", fontVariantNumeric: "tabular-nums" },
  "& thead th [data-today]": { bgcolor: "primary.main", color: "primary.contrastText" },
  "& [data-person] > span": { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1, minHeight: 28 },
  // A finger's height by its padding, so that a name of two rows keeps the room both take.
  "& [data-person] a": { py: 1.25, my: -1, color: "primary.main", fontWeight: 700, overflowWrap: "anywhere" },
  "& [data-person] > b": { display: "block", fontSize: "0.875rem", fontWeight: 600 },
  "& [data-person] > small": { display: "block", fontSize: "0.8125rem", color: "text.secondary", overflowWrap: "anywhere" },
  // A height is a table's least and a grid's whole: two things on a day would be cut to it.
  "& td": { p: 0 },
  "& td > a": { justifyContent: "center" },
  "& td[data-words]": { gridColumn: { xs: "1 / -1", md: "2 / -1" }, pt: 0.5, px: { md: 0.75 } },
} as const;
