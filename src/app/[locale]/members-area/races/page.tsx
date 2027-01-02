import AddIcon from "@mui/icons-material/Add";
import BadgeIcon from "@mui/icons-material/Badge";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import EventRepeatIcon from "@mui/icons-material/EventRepeat";
import FlagIcon from "@mui/icons-material/Flag";
import GroupsIcon from "@mui/icons-material/Groups";
import HistoryIcon from "@mui/icons-material/History";
import SortIcon from "@mui/icons-material/Sort";
import TuneIcon from "@mui/icons-material/Tune";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound, unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { currentMonth, dayKey, parseMonth } from "@/modules/events/domain/calendar";
import { listUpcomingEvents } from "@/modules/events/repository";
import { noticeDescribesRunnerProfile } from "@/modules/legal-documents/repository";
import { clubRacesOf } from "@/modules/member-races/club-races";
import { commonRaces, onMonth, ownAnchor } from "@/modules/member-races/domain/common";
import { inOrder, RACE_ORDERS, readRaceOrder } from "@/modules/member-races/domain/order";
import { RACE_OUTCOME_ANCHOR, readRaceOutcome } from "@/modules/member-races/outcome";
import { listOwnRaces, listShownRaces } from "@/modules/member-races/repository";
import CommonRaces from "@/modules/member-races/ui/CommonRaces";
import EarlierRace from "@/modules/member-races/ui/EarlierRace";
import OwnRaceRow from "@/modules/member-races/ui/OwnRaceRow";
import RaceForm, { type RaceStart } from "@/modules/member-races/ui/RaceForm";
import RaceMonth from "@/modules/member-races/ui/RaceMonth";
import { ROWS_SX } from "@/modules/member-races/ui/RaceRow";
import RunOfTheDay from "@/modules/member-races/ui/RunOfTheDay";
import { resultClock } from "@/modules/member-races/words";
import { isDatabaseAwayError } from "@/modules/resilience/domain/database-away";
import { filterQuery, narrowed, readRaceFilter } from "@/modules/runner-profile/domain/filter";
import { eachRaceOnce, isEditionOf, seriesOf, withoutEdition } from "@/modules/runner-profile/domain/history";
import { picturesOf } from "@/modules/runner-profile/picture";
import { findOwnProfile, findRacePicture } from "@/modules/runner-profile/repository";
import ProfileAudienceForm from "@/modules/runner-profile/ui/ProfileAudience";
import ProfileState from "@/modules/runner-profile/ui/ProfileState";
import RaceEditions from "@/modules/runner-profile/ui/RaceEditions";
import RaceFilters, { ChoiceRow } from "@/modules/runner-profile/ui/RaceFilters";
import YearFold from "@/modules/runner-profile/ui/YearFold";
import { beforeWords, raceDate, sumWords, yearOf } from "@/modules/runner-profile/words";
import { stravaClient } from "@/modules/strava/keys";
import { hasStravaLink, readStravaRuns } from "@/modules/strava/service";
import { daysBetween } from "@/modules/training/domain/week";
import { listPlansToRaces } from "@/modules/training/plan-race";
import { howFarOff } from "@/modules/training/workout-words";
import { listWatchRuns } from "@/modules/watch/repository";
import { isUuid } from "@/shared/ids";
import ChipLink from "@/shared/ui/ChipLink";
import { FOLD_GLYPH_SX, PILL_FOLD_SX } from "@/shared/ui/disclosure";
import OpenFoldFromHash from "@/shared/ui/OpenFoldFromHash";
import SectionFold from "@/shared/ui/SectionFold";
import SubmitButton from "@/shared/ui/SubmitButton";
import { CLUB_SHORT_NAME, HEADER_CLEARANCE_PX } from "@/theme/brand";
import { DENSITY } from "@/theme/density";
import ZoneFrame, { frameParts, openZone } from "../zone";
import { deleteRaceAction } from "./actions";

/**
 * `past`: a race already run, asked for from the runner's own page (§1176) — the form open, «Cum a fost» too. `sort` and the four after it are
 * «Curse alergate»'s (§1191): with a `sort` its part stands open, which is why every choice there carries one. `month` is the one on the calendar,
 * `view=all` opens «Cine unde merge» (§1192) and `new` is the empty form. `again`: one of their own from an earlier year, whose next edition
 * the form is for (§1193).
 */
type Query = Partial<Record<"race" | "view" | "month" | "new" | "again" | "edit" | "like" | "event" | "past" | "sort" | "year" | "kind" | "distance" | "best", string | string[]>>;
/** What `RaceFilters` and the orders write, and nothing else: changed together. */
const CHOICES = ["sort", "year", "kind", "distance", "best"] as const;
type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<Query> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

async function racesOrAway(personId: string, locale: Locale, today: string, now: Date, edited: string | string[] | undefined) {
  try {
    const db = getDb();
    const [own, shown, upcoming, described, profile, plans, picture] = await Promise.all([
      listOwnRaces(db, personId, locale),
      listShownRaces(db, locale, today),
      listUpcomingEvents(db, locale, now),
      noticeDescribesRunnerProfile(db, now),
      findOwnProfile(db, personId),
      listPlansToRaces(db, personId, locale),
      typeof edited === "string" && isUuid(edited) ? findRacePicture(db, personId, edited) : null,
    ]);
    const day = own.find(({ id }) => id === edited)?.raceOn;
    const [told, pictures] = await Promise.all([day && day <= today ? toldOf(personId, day, now) : null, picturesOf(db, shown.map((race) => race.personId), now)]);
    return { own, shown, club: clubRacesOf(upcoming), described, profile: profile ?? null, plans, picture, told, pictures };
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    return "away" as const;
  }
}

/** What their watch and Strava have of a race's day (§1193); Strava is asked only while an account is linked, and the page never waits for it. */
async function toldOf(personId: string, day: string, now: Date) {
  const [db, strava] = [getDb(), stravaClient()];
  const [watch, linked] = await Promise.all([listWatchRuns(db, personId, day), strava !== null && hasStravaLink(db, personId)]);
  return { watch, strava: linked ? readStravaRuns(db, strava, personId, now) : null };
}

/**
 * «Curse» in the members' zone (§1162), on one page since §1193 (the owner, 2027-01-01: «pe pagina asta de curse vreau mai multe secțiuni
 * colapsabile și un calendar, man! nu înțeleg nimic din pagina asta»): the month of them all, and beside it — under it on a phone — one fold for each
 * thing: a race to add, the ones wanted, the ones run, their editions, who goes where (§1192) and the runner's own page. Each says on its
 * closed line what it holds, and a race is one line that opens. Drawn only while the privacy notice in force describes them (`parts.races`,
 * BR-REQ-053-01).
 */
export default async function RacesPage({ params, searchParams }: Props) {
  const opened = await openZone((await params).locale);
  if ("resting" in opened) return opened.resting;
  const { locale, account } = opened;
  const now = new Date();
  const today = dayKey(now, CLUB_TIME_ZONE);
  const query = await searchParams;
  const [t, tTraining, tProfile, tZone, parts, found] = await Promise.all([getTranslations("Races"), getTranslations("Training"), getTranslations("RunnerProfile"), getTranslations("Members"), frameParts(account, locale, now), racesOrAway(account.id, locale, today, now, query?.edit)]);
  if (!parts.races) notFound();
  const outcome = readRaceOutcome(query?.race);
  const frame = (children: ReactNode) => (
    <ZoneFrame t={tZone} locale={locale} account={account} active="races" parts={parts}>
      {outcome && (
        <Alert id={RACE_OUTCOME_ANCHOR} role="status" severity={outcome === "saved" || outcome === "deleted" ? "success" : "warning"} sx={{ mb: 2, scrollMarginTop: 16 }} data-testid="race-outcome">
          {t(`outcome.${outcome}`)}
        </Alert>
      )}
      {children}
    </ZoneFrame>
  );
  if (found === "away") {
    return frame(
      <Alert severity="info" sx={{ mb: 3 }}>
        {tZone("zoneAway")}
      </Alert>,
    );
  }

  const { own, shown, club, described, profile, picture, told, pictures } = found;
  const plans = parts.training ? found.plans : [];
  const ahead = own.filter((race) => race.raceOn >= today);
  const past = inOrder(
    own.filter((race) => race.raceOn < today),
    "newest",
  );
  const filter = readRaceFilter(query, past);
  const narrowing = Object.keys(filterQuery(filter)).length > 0;
  const order = readRaceOrder(query?.sort);
  const ranShown = inOrder(narrowed(past, filter), order ?? "newest");
  // The page as it stands with one thing changed: a month stepped closes neither the form being written nor what was narrowed.
  const at = (change: Record<string, string>, without: readonly string[] = []) => {
    const kept = Object.entries(query ?? {}).filter((one): one is [string, string] => typeof one[1] === "string" && one[0] !== "race" && !without.includes(one[0]));
    return getPathname({ locale, href: { pathname: "/members-area/races", query: { ...Object.fromEntries(kept), ...change } } });
  };
  const pastAt = (change: Record<string, string>) => `${at(change, CHOICES)}#past-races`;
  // A race the list leaves out just now still stands on the month: its day leads to the page with nothing narrowed.
  const leftOut = past.filter((race) => !ranShown.includes(race)).map(ownAnchor);
  const editing = own.find((race) => race.id === query?.edit);
  const liked = editing ? undefined : shown.find((race) => race.id === query?.like);
  const eventId = editing ? editing.eventId : (liked?.eventId ?? club.find((race) => race.id === query?.event)?.id ?? null);
  const picked = eventId ? club.find((race) => race.id === eventId) : undefined;
  // Of somebody else's race only what it is, never their goal or their ticks.
  const joined: RaceStart | null = picked ? { ...picked, link: null } : liked ? { name: liked.name, raceOn: liked.raceOn, place: liked.place, metres: liked.metres, link: liked.link } : null;
  // The next edition of one they ran is the same race under the same name; of one being changed, what they wrote of it stays.
  const again = eventId ? undefined : past.find((race) => race.id === query?.again && race.id !== editing?.id);
  const next = again && { name: withoutEdition(again.name), raceOn: editing?.raceOn ?? "", place: editing?.place ?? again.place, metres: editing?.metres ?? again.metres, link: editing?.link ?? again.link, elevationMetres: editing?.elevationMetres ?? again.elevationMetres, kind: editing?.kind ?? again.kind };
  const start: RaceStart | null = editing ? { ...editing, ...next } : (joined ?? next ?? null);
  // One already told apart as an edition of another has nothing to be asked.
  const earlier = eventId !== null || joined !== null || (editing && past.some((race) => isEditionOf(race, editing))) ? [] : eachRaceOnce(past.filter((race) => race.eventId === null && race.id !== editing?.id), locale);
  const ran = editing ? editing.raceOn < today : query?.past === "1" && joined === null;
  const asked = start !== null || ran || query?.new === "1" || query?.again !== undefined;
  const common = commonRaces({ shown, club, own, reader: account.id });
  const nearest = [ahead[0], common[0]].flatMap((race) => race?.raceOn ?? []).sort()[0];
  const month = query?.month ? parseMonth(query.month, now, CLUB_TIME_ZONE) : nearest ? { year: Number(nearest.slice(0, 4)), month: Number(nearest.slice(5, 7)) } : currentMonth(now, CLUB_TIME_ZONE);
  const series = seriesOf(
    own.filter((race) => !race.cancelled),
    today,
  );
  // Whoever their page is open to; one they have not made, keep to themselves, or that was stopped, is open to nobody.
  const readers = described && profile && profile.stoppedAt === null ? profile.shownTo : "nobody";
  const rows = (races: typeof own, ofYear = false) => (
    <Box component="ul" role="list" sx={ROWS_SX}>
      {races.map((race) => (
        <OwnRaceRow key={race.id} race={race} today={today} before={beforeWords(past, race, tProfile)} plans={plans} ofYear={ofYear} readers={readers} locale={locale} t={t} tTraining={tTraining} tProfile={tProfile} />
      ))}
    </Box>
  );
  // A list by its length or its speed has no years to fold.
  const years = order === "longest" || order === "fastest" ? [] : [...new Set(ranShown.map(yearOf))];
  const latest = past.filter((race) => yearOf(race) === yearOf(past[0]));
  // Asked for a race by name, the form stands first on the page it opens; otherwise it waits in its fold beside the month.
  const form = (
    <SectionFold key={editing?.id ?? liked?.id ?? eventId ?? again?.id ?? "new"} id="add-race" glyph={editing ? EditIcon : AddIcon} title={start ? t(editing ? "changing" : joined ? "joining" : "again", { race: start.name }) : t("add")} line={asked ? undefined : t("addHelp")} open={asked}>
      <EarlierRace races={earlier} chosen={again?.id ?? null} keep={{ ...(editing ? { edit: editing.id } : {}), ...(ran && !editing ? { past: "1" } : {}) }} locale={locale} t={t} />
      {again && (
        <Alert severity="info" sx={{ mb: 1 }} data-testid="race-last-time">
          {again.resultSeconds === null ? t("lastDay", { day: raceDate(again, locale) }) : t("lastTime", { day: raceDate(again, locale), time: resultClock(again.resultSeconds) })}
        </Alert>
      )}
      <RaceForm
        key={again?.id}
        start={start}
        raceId={editing?.id}
        eventId={eventId}
        metres={(editing ?? picked)?.metres ?? null}
        ran={ran}
        result={described ? { picture: editing ? picture : null } : null}
        told={editing && told && <RunOfTheDay race={editing} {...told} locale={locale} t={t} tTraining={tTraining} />}
        locale={locale}
        t={t}
      />
      {editing && (
        <Box component="form" action={deleteRaceAction} sx={{ mt: 1 }}>
          <input type="hidden" name="uiLocale" value={locale} />
          <input type="hidden" name="raceId" value={editing.id} />
          <SubmitButton label={t("delete")} pendingLabel={t("saving")} variant="text" color="error" size="medium">
            <DeleteIcon />
          </SubmitButton>
        </Box>
      )}
    </SectionFold>
  );

  return frame(
    <>
      <OpenFoldFromHash />
      {asked && <Box sx={{ mb: 1.5 }}>{form}</Box>}
      <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) minmax(0, 1fr)" }, alignItems: "start", mb: { xs: DENSITY.sectionGap, sm: 3 } }}>
        <Box sx={{ minWidth: 0, position: { md: "sticky" }, top: { md: HEADER_CLEARANCE_PX.sm + 8 } }}>
          <RaceMonth month={month} today={today} races={onMonth(own, common)} hrefOf={(month) => at({ month })} lineOf={(line) => `${leftOut.includes(line) ? at({}, CHOICES) : ""}#${line}`} locale={locale} t={t} tTraining={tTraining} />
        </Box>
        <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: "minmax(0, 1fr)" }}>
          {!asked && form}
          <SectionFold id="wanted-races" glyph={FlagIcon} title={t("mine")} count={ahead.length} line={ahead.length > 0 ? t("next", { when: howFarOff(daysBetween(today, ahead[0].raceOn), tTraining).toLocaleLowerCase(locale) }) : undefined} open data-testid="races-wanted">
            {ahead.length > 0 ? (
              rows(ahead)
            ) : (
              <Typography variant="body2" color="text.secondary" data-testid="races-empty">
                {t("empty")}
              </Typography>
            )}
          </SectionFold>
          {past.length > 0 && (
            <SectionFold id="past-races" glyph={HistoryIcon} title={t("past")} count={past.length} line={`${yearOf(past[0])}: ${sumWords(latest, locale, tProfile).slice(0, 2).join(" · ")}`} open={order !== null} data-testid="races-past">
              {(past.length > 3 || narrowing) && (
                <Box component="details" open={order !== null || undefined} sx={{ ...PILL_FOLD_SX, mb: 1 }} data-testid="races-sorting">
                  <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
                    <TuneIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
                    {t("filter")}
                  </Typography>
                  <ChoiceRow glyph={SortIcon} label={t("order.label")} testId="races-order">
                    {RACE_ORDERS.map((one) => (
                      <ChipLink key={one} href={pastAt({ sort: one, ...filterQuery(filter) })} label={t(`order.${one}`)} glyph={`order:${one}`} active={one === (order ?? "newest")} current={one === (order ?? "newest") ? "page" : undefined} keepScroll />
                    ))}
                  </ChoiceRow>
                  <RaceFilters races={past} filter={filter} byYear at={(chosen) => pastAt({ sort: order ?? "newest", ...filterQuery(chosen) })} testId="races-filters" locale={locale} />
                </Box>
              )}
              {ranShown.length === 0 && (
                <Typography role="status" color="text.secondary">
                  {tProfile("noneLeft")}
                </Typography>
              )}
              {years.length > 1
                ? years.map((year, index) => {
                    const races = ranShown.filter((race) => yearOf(race) === year);
                    return (
                      <YearFold key={year} year={year} line={sumWords(races, locale, tProfile).join(" · ")} open={index === 0 || narrowing} data-testid="races-year">
                        {rows(races, true)}
                      </YearFold>
                    );
                  })
                : rows(ranShown)}
            </SectionFold>
          )}
          {series.length > 0 && (
            <SectionFold id="race-editions" glyph={EventRepeatIcon} title={t("editions")} count={series.length} line={tProfile("editions.intro")} data-testid="races-editions">
              <RaceEditions series={series} locale={locale} t={tProfile} />
            </SectionFold>
          )}
          <SectionFold id="common-races" glyph={GroupsIcon} title={t("common.title")} count={common.length} line={t("common.intro")} open={query?.view === "all"} data-testid="races-common">
            {common.length > 0 ? (
              <CommonRaces races={common} profiles={described} pictures={pictures} plans={plans} locale={locale} t={t} tTraining={tTraining} tProfile={tProfile} />
            ) : (
              <Typography variant="body2" color="text.secondary" data-testid="common-empty">
                {t("common.empty")}
              </Typography>
            )}
          </SectionFold>
          {described && (
            <SectionFold id="profile" glyph={BadgeIcon} title={tProfile("title")} line={profile && profile.stoppedAt === null ? tProfile(`now.${profile.shownTo}`, { short: CLUB_SHORT_NAME }) : undefined} open={!profile || profile.stoppedAt !== null} data-testid="races-profile">
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {tProfile("intro")}
              </Typography>
              {profile ? <ProfileState profile={profile} locale={locale} t={tProfile} /> : <ProfileAudienceForm now={null} locale={locale} t={tProfile} />}
            </SectionFold>
          )}
        </Box>
      </Box>
    </>,
  );
}
