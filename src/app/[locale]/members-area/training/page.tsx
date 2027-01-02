import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { dayKey, monthGrid } from "@/modules/events/domain/calendar";
import { noticeDescribesGarminLink, noticeDescribesMemberWorkouts, noticeDescribesOwnWorkoutsSeen, noticeDescribesRunnerProfile, noticeDescribesStravaLink, noticeDescribesStravaSports, noticeDescribesStravaWriting } from "@/modules/legal-documents/repository";
import { listOwnRaces } from "@/modules/member-races/repository";
import { recordSince, trainingRecord, withWatch } from "@/modules/member-workouts/domain/record";
import { listOwnWorkouts, listRuns } from "@/modules/member-workouts/repository";
import { dayEntries, plannedAmong } from "@/modules/member-workouts/entries";
import type { CardsWith } from "@/modules/member-workouts/ui/DayCards";
import MyCalendar from "@/modules/member-workouts/ui/MyCalendar";
import MyDay from "@/modules/member-workouts/ui/MyDay";
import MyRecord from "@/modules/member-workouts/ui/MyRecord";
import MyWeek, { askedDay, MyWeekDays, type OwnSeen } from "@/modules/member-workouts/ui/MyWeek";
import ViewChoice from "@/modules/member-workouts/ui/ViewChoice";
import { askedView } from "@/modules/member-workouts/views";
import { isDatabaseAwayError } from "@/modules/resilience/domain/database-away";
import { signInBackOf } from "@/modules/staff-identity/domain/landing";
import { stravaClient } from "@/modules/strava/keys";
import { hasStravaLink, readStravaRuns } from "@/modules/strava/service";
import MyStrava, { StravaWaiting } from "@/modules/strava/ui/MyStrava";
import { addDays, planPhase } from "@/modules/training/domain/week";
import { type PlanRace, racesOfPlans } from "@/modules/training/plan-race";
import { planLine } from "@/modules/training/plan-words";
import { activePlansOf, coachOf, listOwnLogs, listPlansForMember, listWorkoutsOfPlan, type PlanCard } from "@/modules/training/repository";
import OutcomeAlert from "@/modules/training/ui/OutcomeAlert";
import PlanRaceLine from "@/modules/training/ui/PlanRaceLine";
import type { TrainingWords } from "@/modules/training/workout-words";
import { watchAdapter } from "@/modules/watch/keys";
import { listWatchRuns } from "@/modules/watch/repository";
import { readWatchLink } from "@/modules/watch/service";
import MyWatch from "@/modules/watch/ui/MyWatch";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { DENSITY } from "@/theme/density";
import { softCard } from "@/theme/surfaces";
import ZoneFrame, { frameParts, openZone } from "../zone";
import { linkStravaAction, writeOnStravaAction } from "./strava-actions";
import { chooseForWatchAction, removeWatchRunAction, sendToWatchAction } from "./watch-actions";

type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<Partial<Record<"training" | "day" | "week" | "view" | "edit", string | string[]>>> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

async function trainingOrAway(personId: string, locale: Locale, today: string, { from, to, since }: { from: string; to: string; since: string }, now: Date) {
  try {
    const db = getDb();
    const strava = stravaClient() !== null;
    const [plans, mine, races, ownWorkouts, runs, measured, watch, mayLinkWatch, mayAdd, mayShowOwn, linkDescribed, mayLink, everySport, mayWrite, linked] = await Promise.all([
      listPlansForMember(db, personId),
      activePlansOf(db, personId),
      listOwnRaces(db, personId, locale),
      listOwnWorkouts(db, personId, from, to),
      listRuns(db, personId, since),
      listWatchRuns(db, personId, from),
      readWatchLink(db, personId, now),
      watchAdapter() !== null && noticeDescribesGarminLink(db, now),
      noticeDescribesMemberWorkouts(db, now),
      noticeDescribesOwnWorkoutsSeen(db, now),
      noticeDescribesRunnerProfile(db, now),
      strava && noticeDescribesStravaLink(db, now),
      strava && noticeDescribesStravaSports(db, now),
      strava && noticeDescribesStravaWriting(db, now),
      strava && hasStravaLink(db, personId),
    ]);
    const ledTo = racesOfPlans(db, plans, personId, locale);
    const own = await Promise.all(
      plans
        .filter((plan) => mine.has(plan.id))
        .map(async (plan) => {
          const [workouts, logs] = await Promise.all([listWorkoutsOfPlan(db, plan.id), listOwnLogs(db, plan.id, personId)]);
          return { plan, workouts, logs };
        }),
    );
    const coached = own.filter(({ plan }) => coachOf(plan) !== null);
    const ownSeen: OwnSeen = !mayShowOwn || coached.length === 0 ? null : coached.some(({ plan }) => mine.get(plan.id)?.ownSeen) ? "coach" : "you";
    const counted = measured.filter(({ day }) => day >= since).map(({ day, metres }) => ({ day, metres: metres ?? 0 }));
    return { own, ledTo: await ledTo, ownWorkouts, ownSeen, record: trainingRecord(withWatch(runs, counted), today), byWatch: counted.length > 0, measured, watch, mayLinkWatch, mayAdd, linkDescribed, mayLink, everySport, mayWrite, linked, races: races.filter((race) => !race.cancelled), others: plans.filter((plan) => !mine.has(plan.id) && (plan.wrote || planPhase(plan.startsOn, plan.weeks, today) !== "ended")) };
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    return "away" as const;
  }
}

/**
 * «Antrenamente» in the members' zone (§1162, §1171): «Săptămâna mea» — their plans' workouts, their races and the workouts they
 * put in themselves, on one calendar — and «Evidența mea» beside it; then the plans this member is in and the ones they can take
 * — and the ones they left with words in them, ended or hidden since: only there can they delete them (§1167). Drawn only while the
 * privacy notice in force describes the plans (`parts.training`, BR-REQ-053-01); a workout of their own is taken only while it
 * describes those too (`mayAdd`), and until then somebody in no plan has no week to fill. The runs their watch sent are on their days
 * and in the record (`modules/watch`, §1175). Their Strava runs stand under it and on the workout they did, never in a sum
 * (`modules/strava`): Strava is asked once, and what waits for it is drawn by itself, so the page never does. It is looked at by the month,
 * the week or the day (`?view=`, §1178). A workout of their own is changed in its place on its day (`?edit=`, §1181).
 */
export default async function TrainingPage({ params, searchParams }: Props) {
  const query = await searchParams;
  const opened = await openZone((await params).locale, signInBackOf("day", query?.day));
  if ("resting" in opened) return opened.resting;
  const { locale, account } = opened;
  const now = new Date();
  const today = dayKey(now, CLUB_TIME_ZONE);
  const chosen = askedDay(query, today);
  const view = askedView(query?.view);
  const month = { year: Number(chosen.slice(0, 4)), month: Number(chosen.slice(5, 7)) };
  // Every day the month's rows show, its neighbours' too: the chosen week is always one of them.
  const shown = monthGrid(month).flat();
  const [first, last] = [shown[0].key, shown[shown.length - 1].key];
  // And a week more on each side, read but not drawn: a run done a day late stands for a workout of the row before, or after (§1187).
  const [from, to] = [addDays(first, -7), addDays(last, 7)];
  // As far back as the record goes: what Strava tells of is as old as that, and is looked up among the days it may already be on (§1195).
  const since = recordSince(today);
  const back = from < since ? from : since;
  const [t, tZone, parts, found] = await Promise.all([getTranslations("Training"), getTranslations("Members"), frameParts(account, locale, now), trainingOrAway(account.id, locale, today, { from: back, to, since }, now)]);
  if (!parts.training) notFound();
  const inPlan = found !== "away" && found.own.length > 0;
  const reading = found !== "away" && (found.mayLink || found.linked) ? readStravaRuns(getDb(), stravaClient(), account.id, now, { everySport: found.everySport }) : null;
  const all = found === "away" ? [] : dayEntries({ from: back, to, today, own: found.ownWorkouts, plans: found.own, races: parts.races ? found.races : [], watch: found.measured, locale, t });
  const around = all.filter(({ day }) => day >= from);
  const entries = around.filter(({ day }) => day >= first && day <= last);
  const editing = typeof query?.edit === "string" ? query.edit : null;
  const cards: CardsWith | null = found === "away" ? null : {
    today,
    reader: account.id,
    view,
    removeRun: removeWatchRunAction,
    editing,
    stepsOpen: view !== "week",
    described: found.mayAdd,
    linkDescribed: found.linkDescribed,
    sending: found.watch.state === "linked" && found.watch.grants.workouts ? { there: found.watch.sentAt, onTheWay: new Set(found.watch.onTheWay), off: new Set(found.watch.off), leaving: new Set(found.watch.leaving), send: sendToWatchAction, choose: chooseForWatchAction } : null,
    runsCome: found.watch.state === "linked" && found.watch.grants.runs,
    strava: reading && found.linked ? { reading, planned: plannedAmong(around), writing: found.mayWrite ? { write: writeOnStravaAction, allow: linkStravaAction } : null } : null,
    locale,
    t,
  };
  return (
    <ZoneFrame t={tZone} locale={locale} account={account} active="training" parts={parts}>
      <OutcomeAlert value={query?.training} t={t} />
      {found === "away" || cards === null ? (
        <Alert severity="info" sx={{ mb: 3 }}>
          {tZone("zoneAway")}
        </Alert>
      ) : (
        <>
          {(inPlan || found.mayAdd || found.record.year.workouts > 0 || found.mayLink || found.linked || found.mayLinkWatch || found.watch.state !== "none") && (
            <>
              <ViewChoice view={view} chosen={chosen} today={today} locale={locale} t={t} />
              {/* On a phone one under the other, in the order they are read; from `md` in two columns, the long one of the view alone in its own. */}
              <Box sx={{ display: "grid", ...APART, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 8fr) minmax(0, 5fr)" }, gridTemplateRows: { md: view === "day" ? "auto" : "auto 1fr" }, alignItems: "start", ...ABOVE_NEXT }}>
                {view === "month" && (
                  <>
                    <MyCalendar month={month} chosen={chosen} today={today} entries={entries} wanted={parts.races ? found.races.filter(({ raceOn, resultSeconds }) => raceOn >= today && resultSeconds === null) : []} watch={found.measured} locale={locale} t={t} />
                    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", ...APART, gridColumn: { md: 2 }, gridRow: { md: "1 / span 2" } }}>
                      {/* The day under the week it is chosen in (§1189; the owner: «detaliile să fie jos, sub săptămâna mea»), its steps on its card (§1190). */}
                      <MyWeek chosen={chosen} today={today} entries={entries} watch={found.measured} mayAdd={found.mayAdd} ownSeen={found.ownSeen} editing={editing} locale={locale} t={t} />
                      <MyDay day={chosen} entries={entries.filter((entry) => entry.day === chosen)} mayAdd={found.mayAdd} {...cards} />
                    </Box>
                  </>
                )}
                {view === "week" && (
                  <Box sx={{ minWidth: 0, gridRow: { md: "1 / span 2" } }}>
                    <MyWeekDays chosen={chosen} entries={entries} watch={found.measured} mayAdd={found.mayAdd} ownSeen={found.ownSeen} {...cards} />
                  </Box>
                )}
                {view === "day" && <MyDay day={chosen} entries={entries.filter((entry) => entry.day === chosen)} mayAdd={found.mayAdd} {...cards} />}
                <MyRecord record={found.record} byWatch={found.byWatch} locale={locale} t={t} />
                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: view === "week" ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))" }, ...APART, alignItems: "start", gridColumn: { md: view === "week" ? 2 : "1 / -1" } }}>
                  <MyWatch found={found.watch} mayLink={found.mayLinkWatch} choose={chooseForWatchAction} today={today} locale={locale} t={t} />
                  {reading && (
                    <Suspense fallback={<StravaWaiting t={t} />}>
                      <MyStrava reading={reading} watch={found.measured} calendar={found.mayAdd ? { has: new Set(all.map(({ day, kind }) => `${day} ${kind}`)), today, view } : null} mayLink={found.mayLink} locale={locale} t={t} />
                    </Suspense>
                  )}
                </Box>
              </Box>
            </>
          )}
          <Box sx={{ display: "grid", ...APART, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: inPlan ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)" }, alignItems: "start", ...ABOVE_NEXT }}>
            {inPlan && (
              <Box component="section" aria-labelledby="training-mine">
                <Typography id="training-mine" variant="h2" sx={{ fontSize: "1.25rem", mb: 1 }}>
                  {t("myPlans")}
                </Typography>
                <Box component="ul" sx={plansSx(1)}>
                  {found.own.map(({ plan }) => (
                    <PlanChoice key={plan.id} plan={plan} race={parts.races ? found.ledTo.get(plan.raceId) : undefined} mine locale={locale} t={t} today={today} />
                  ))}
                </Box>
              </Box>
            )}
            <Box component="section" aria-labelledby="training-others">
              <Typography id="training-others" variant="h2" sx={{ fontSize: "1.25rem", mb: 1 }}>
                {t(inPlan ? "others" : "plans")}
              </Typography>
              {found.others.length === 0 ? (
                <Typography variant="body2" color="text.secondary" data-testid="training-empty">
                  {t(inPlan ? "othersEmpty" : "empty")}
                </Typography>
              ) : (
                <Box component="ul" sx={plansSx(inPlan ? 1 : 2)}>
                  {found.others.map((plan) => (
                    <PlanChoice key={plan.id} plan={plan} race={parts.races ? found.ledTo.get(plan.raceId) : undefined} locale={locale} t={t} today={today} />
                  ))}
                </Box>
              )}
            </Box>
          </Box>
        </>
      )}
    </ZoneFrame>
  );
}

function PlanLink({ plan, label }: { plan: PlanCard; label: string }) {
  return (
    <ButtonLink href={{ pathname: "/members-area/training/[planId]", params: { planId: plan.id } }} variant="outlined" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, mt: 1.5 }}>
      <ArrowForwardIcon aria-hidden="true" sx={glyphSx("medium")} />
      {label}
    </ButtonLink>
  );
}

/** The page's one distance: between its cards, and under each group of them. */
const APART = { gap: { xs: DENSITY.sectionGap, sm: 3 } } as const;
const ABOVE_NEXT = { mb: { xs: DENSITY.sectionGap, sm: 3 } } as const;

/** The plans in one column beside each other's list, or in two when there is one list. */
const plansSx = (columns: 1 | 2) => ({ listStyle: "none", p: 0, m: 0, display: "grid", gap: 1.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: `repeat(${columns}, minmax(0, 1fr))` } }) as const;

/** One plan's card: one to choose, or — `mine` — one they are in, whose workouts already stand on their week. */
function PlanChoice({ plan, race, mine = false, locale, t, today }: { plan: PlanCard; race: PlanRace | undefined; mine?: boolean; locale: Locale; t: TrainingWords; today: string }) {
  const description = locale === "en" ? plan.descriptionEn : plan.descriptionRo;
  return (
    <Card component="li" variant="outlined" sx={{ ...softCard, p: 2 }} data-testid={mine ? "training-own-plan" : "training-plan"}>
      <Typography variant="h3" sx={{ fontSize: "1.0625rem", fontWeight: 700 }}>
        <Box component="a" href={getPathname({ locale, href: { pathname: "/members-area/training/[planId]", params: { planId: plan.id } } })} sx={{ color: "inherit", textDecoration: "none", "&:hover": { textDecoration: "underline" } }}>
          {locale === "en" ? plan.titleEn : plan.titleRo}
        </Box>
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {planLine(plan, locale, t, today)}
      </Typography>
      <PlanRaceLine race={race} today={today} locale={locale} t={t} />
      {mine && !plan.coachName && (
        <Typography variant="body2" sx={{ mt: 0.5 }} data-testid="training-no-coach">
          {t("noCoachNow")}
        </Typography>
      )}
      {!mine && description && (
        <Typography variant="body2" sx={{ mt: 0.5, whiteSpace: "pre-line", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
          {description}
        </Typography>
      )}
      <PlanLink plan={plan} label={t(mine ? "wholePlan" : "seePlan")} />
    </Card>
  );
}
