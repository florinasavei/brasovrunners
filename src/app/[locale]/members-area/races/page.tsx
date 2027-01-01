import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import HistoryIcon from "@mui/icons-material/History";
import SortIcon from "@mui/icons-material/Sort";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound, unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE, formatCalendarDay } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { currentMonth, dayKey, parseMonth } from "@/modules/events/domain/calendar";
import { listUpcomingEvents } from "@/modules/events/repository";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import { clubRacesOf } from "@/modules/member-races/club-races";
import { commonRaces } from "@/modules/member-races/domain/common";
import { inOrder, RACE_ORDERS, type RaceOrder, readRaceOrder } from "@/modules/member-races/domain/order";
import { RACE_OUTCOME_ANCHOR, readRaceOutcome } from "@/modules/member-races/outcome";
import { noticeDescribesRunnerProfile } from "@/modules/legal-documents/repository";
import { listOwnRaces, listShownRaces, type OwnRace, type RaceResult } from "@/modules/member-races/repository";
import CommonMonth from "@/modules/member-races/ui/CommonMonth";
import CommonRaces from "@/modules/member-races/ui/CommonRaces";
import RaceForm, { type RaceStart } from "@/modules/member-races/ui/RaceForm";
import RaceGoal, { wantedFacts } from "@/modules/member-races/ui/RaceGoal";
import { RaceName } from "@/modules/member-races/ui/RaceLine";
import { GoalTick, RaceTick, type Readers } from "@/modules/member-races/ui/RaceSeen";
import { goalWords, kilometreWords, metreWords, paceOf, type RaceWords, resultClock } from "@/modules/member-races/words";
import { isDatabaseAwayError } from "@/modules/resilience/domain/database-away";
import { filterQuery, narrowed, type RaceFilter, readRaceFilter } from "@/modules/runner-profile/domain/filter";
import { findOwnProfile, findRacePicture } from "@/modules/runner-profile/repository";
import ProfileAudienceForm from "@/modules/runner-profile/ui/ProfileAudience";
import ProfileState from "@/modules/runner-profile/ui/ProfileState";
import RaceFilters, { ChoiceRow } from "@/modules/runner-profile/ui/RaceFilters";
import ViewOnStrava from "@/modules/strava/ui/ViewOnStrava";
import { isUuid } from "@/shared/ids";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import ChipLink from "@/shared/ui/ChipLink";
import { FOLD_GLYPH_SX, PUBLIC_FOLD_SX } from "@/shared/ui/disclosure";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import SubmitButton from "@/shared/ui/SubmitButton";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { HEADER_CLEARANCE_PX } from "@/theme/brand";
import { DENSITY } from "@/theme/density";
import ZoneFrame, { frameParts, openZone } from "../zone";
import { deleteRaceAction } from "./actions";

/**
 * `past`: a race already run, asked for from the runner's own page (§1176) — the form open, «Cum a fost» too. `sort` and the four after it are
 * «Curse alergate»'s (§1191): with a `sort` its fold stands open, which is why every choice there carries one.
 * `view=all` is the common calendar, `month` the one on it, and `new` the empty form, asked for from there (§1192).
 */
type Query = Partial<Record<"race" | "view" | "month" | "new" | "edit" | "like" | "event" | "past" | "sort" | "year" | "kind" | "distance" | "best", string | string[]>>;
type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<Query> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

const SECTION_SX = { mb: { xs: DENSITY.sectionGap, sm: 3 } } as const;
const LIST_SX = { listStyle: "none", p: 0, m: 0, display: "grid", gap: 1 } as const;
type FormHref = { pathname: "/members-area/races"; query: Record<string, string> };

async function racesOrAway(personId: string, locale: Locale, today: string, now: Date, edited: string | string[] | undefined) {
  try {
    const db = getDb();
    const [own, shown, upcoming, described, profile, picture] = await Promise.all([
      listOwnRaces(db, personId, locale),
      listShownRaces(db, locale, today),
      listUpcomingEvents(db, locale, now),
      noticeDescribesRunnerProfile(db, now),
      findOwnProfile(db, personId),
      typeof edited === "string" && isUuid(edited) ? findRacePicture(db, personId, edited) : null,
    ]);
    return { own, shown, club: clubRacesOf(upcoming), described, profile: profile ?? null, picture };
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    return "away" as const;
  }
}

/**
 * «Curse» in the members' zone (§1162), looked at two ways since §1192 (the owner: «un bucket de competiții definit la comun, cumva trebuie să
 * vedem cine la ce curse merge»): «Cursele mele», the member's own, and «Calendar comun», the club's races and the ones members ticked
 * «Publică», each once, with who goes. Drawn only while the privacy notice in force describes
 * them (`parts.races`, BR-REQ-053-01).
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

  const { own, shown, club, described, profile, picture } = found;
  const ahead = own.filter((race) => race.raceOn >= today);
  const past = own.filter((race) => race.raceOn < today);
  const filter = readRaceFilter(query, past);
  const order = readRaceOrder(query?.sort);
  const ranShown = inOrder(narrowed(past, filter), order ?? "newest");
  const pastAt = (chosen: RaceFilter, sort: RaceOrder) => `${getPathname({ locale, href: { pathname: "/members-area/races", query: { sort, ...filterQuery(chosen) } } })}#past-races`;
  const editing = own.find((race) => race.id === query?.edit);
  const liked = editing ? undefined : shown.find((race) => race.id === query?.like);
  const eventId = editing ? editing.eventId : (liked?.eventId ?? club.find((race) => race.id === query?.event)?.id ?? null);
  const picked = eventId ? club.find((race) => race.id === eventId) : undefined;
  // Of somebody else's race only what it is, never their goal or their ticks.
  const start: RaceStart | null = editing ?? (picked ? { ...picked, link: null } : liked ? { name: liked.name, raceOn: liked.raceOn, place: liked.place, metres: liked.metres, link: liked.link } : null);
  const ran = editing ? editing.raceOn < today : query?.past === "1" && start === null;
  const asked = start !== null || ran || query?.new === "1";
  const common = commonRaces({ shown, club, own, reader: account.id });
  const commonAt = (month?: string) => getPathname({ locale, href: { pathname: "/members-area/races", query: { view: "all", ...(month ? { month } : {}) } } });
  const view = query?.view === "all" && !asked ? "all" : "mine";
  const views = (
    <Box role="group" aria-label={t("views.label")} sx={{ display: "flex", flexWrap: "wrap", columnGap: 0.75, mb: 1 }} data-testid="race-views">
      <ChipLink href={getPathname({ locale, href: "/members-area/races" })} label={`${t("views.mine")} · ${ahead.length}`} glyph="person" active={view === "mine"} current={view === "mine" ? "page" : undefined} keepScroll />
      <ChipLink href={commonAt()} label={`${t("views.all")} · ${common.length}`} glyph="view:month" active={view === "all"} current={view === "all" ? "page" : undefined} keepScroll />
    </Box>
  );
  if (view === "all") {
    const nearest = common[0]?.raceOn;
    const month = query?.month ? parseMonth(query.month, now, CLUB_TIME_ZONE) : nearest ? { year: Number(nearest.slice(0, 4)), month: Number(nearest.slice(5, 7)) } : currentMonth(now, CLUB_TIME_ZONE);
    return frame(
      <>
        {views}
        <Box component="section" aria-labelledby="common-calendar" sx={SECTION_SX}>
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 2, rowGap: 1, mb: 1.5 }}>
            <Box sx={{ flex: "1 1 260px", minWidth: 0 }}>
              <Typography id="common-calendar" variant="h2" sx={{ fontSize: "1.25rem", mb: 0.25 }}>
                {t("views.all")}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t("common.intro")}
              </Typography>
            </Box>
            <ButtonLink href={{ pathname: "/members-area/races", query: { new: "1" } }} variant="contained" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
              <AddIcon aria-hidden="true" sx={glyphSx("medium")} />
              {t("add")}
            </ButtonLink>
          </Box>
          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) minmax(0, 1fr)" }, alignItems: "start" }}>
            <Box sx={{ minWidth: 0, position: { md: "sticky" }, top: { md: HEADER_CLEARANCE_PX.sm + 8 } }}>
              <CommonMonth month={month} today={today} races={common} hrefOf={commonAt} locale={locale} t={t} tTraining={tTraining} />
            </Box>
            {common.length === 0 ? (
              <Typography color="text.secondary" data-testid="common-empty">
                {t("common.empty")}
              </Typography>
            ) : (
              <CommonRaces races={common} profiles={described} locale={locale} t={t} />
            )}
          </Box>
        </Box>
      </>,
    );
  }
  const formAt = (query: Record<string, string>): FormHref => ({ pathname: "/members-area/races", query });
  // Whoever their page is open to; one they have not made, keep to themselves, or that was stopped, is open to nobody.
  const readers = described && profile && profile.stoppedAt === null ? profile.shownTo : "nobody";
  // Asked for a race by name, the form stands first on the page it opens; otherwise it waits in its fold under the list.
  const formFold = (
    <Box component="details" key={editing?.id ?? liked?.id ?? eventId ?? "new"} open={asked || undefined} sx={PUBLIC_FOLD_SX}>
      <Typography component="summary" sx={{ fontWeight: 600 }}>
        {editing ? <EditIcon aria-hidden="true" sx={FOLD_GLYPH_SX} /> : <AddIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />}
        {start ? t(editing ? "changing" : "joining", { race: start.name }) : t("add")}
      </Typography>
      <RaceForm start={start} raceId={editing?.id} eventId={eventId} metres={(editing ?? picked)?.metres ?? null} ran={ran} result={described ? { picture: editing ? picture : null } : null} locale={locale} t={t} />
      {editing && (
        <Box component="form" action={deleteRaceAction} sx={{ mt: 1 }}>
          <input type="hidden" name="uiLocale" value={locale} />
          <input type="hidden" name="raceId" value={editing.id} />
          <SubmitButton label={t("delete")} pendingLabel={t("saving")} variant="text" color="error" size="medium">
            <DeleteIcon />
          </SubmitButton>
        </Box>
      )}
    </Box>
  );

  return frame(
    <>
      {views}
      {asked && <Box sx={{ mb: 2 }}>{formFold}</Box>}
      <Box component="section" aria-labelledby="my-races" sx={SECTION_SX}>
        <Typography id="my-races" variant="h2" sx={{ fontSize: "1.25rem", mb: 1 }}>
          {t("mine")}
        </Typography>
        {ahead.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }} data-testid="races-empty">
            {t("empty")}
          </Typography>
        ) : (
          <Box component="ul" sx={{ ...LIST_SX, mb: 1 }}>
            {ahead.map((race) => (
              <OwnRaceCard key={race.id} race={race} ahead readers={readers} editHref={formAt({ edit: race.id })} locale={locale} t={t} />
            ))}
          </Box>
        )}
        {!asked && formFold}
        {past.length > 0 && (
          <Box component="details" id="past-races" open={order !== null || undefined} sx={{ ...PUBLIC_FOLD_SX, mt: 1, scrollMarginTop: 72 }} data-testid="races-past">
            <Typography component="summary" sx={{ fontWeight: 600 }}>
              <HistoryIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
              {t("past", { count: past.length })}
            </Typography>
            {past.length > 3 && (
              <ChoiceRow glyph={SortIcon} label={t("order.label")} testId="races-order">
                {RACE_ORDERS.map((one) => (
                  <ChipLink key={one} href={pastAt(filter, one)} label={t(`order.${one}`)} glyph={`order:${one}`} active={one === (order ?? "newest")} current={one === (order ?? "newest") ? "page" : undefined} keepScroll />
                ))}
              </ChoiceRow>
            )}
            <RaceFilters races={past} filter={filter} byYear at={(chosen) => pastAt(chosen, order ?? "newest")} testId="races-filters" locale={locale} />
            {ranShown.length === 0 && (
              <Typography role="status" color="text.secondary">
                {tProfile("noneLeft")}
              </Typography>
            )}
            <Box component="ul" sx={LIST_SX}>
              {ranShown.map((race) => (
                <OwnRaceCard key={race.id} race={race} readers={readers} editHref={formAt({ edit: race.id })} locale={locale} t={t} />
              ))}
            </Box>
          </Box>
        )}
      </Box>

      {described && (
        <Box component="section" id="profile" aria-labelledby="my-profile" sx={{ ...SECTION_SX, scrollMarginTop: 16 }} data-testid="races-profile">
          <Typography id="my-profile" variant="h2" sx={{ fontSize: "1.25rem", mb: 0.5 }}>
            {tProfile("title")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {tProfile("intro")}
          </Typography>
          {profile ? <ProfileState profile={profile} locale={locale} t={tProfile} /> : <ProfileAudienceForm now={null} locale={locale} t={tProfile} />}
        </Box>
      )}

    </>,
  );
}

const ROW_SX = { p: 1.5, display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2, rowGap: 1 } as const;

type RaceFacts = { raceOn: string; place: string | null; metres: number | null };
function Facts({ race, locale }: { race: RaceFacts; locale: Locale }) {
  return (
    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
      {[formatCalendarDay(race.raceOn, { locale }), ...(race.place ? [race.place] : []), ...(race.metres ? [kilometreWords(race.metres, locale)] : [])].join(" · ")}
    </Typography>
  );
}

/** «Publică» on each of their own, and beside it, of one ahead, the tick of its goal (§1188). */
function WhoSees({ race, ahead, goal, readers, locale, t }: { race: OwnRace; ahead: boolean; goal: boolean; readers: Readers; locale: Locale; t: RaceWords }) {
  const of = <Box component="span" sx={SR_ONLY_SX}>{`: ${race.name}`}</Box>;
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", columnGap: 2, mt: 0.5 }} data-testid="race-seen">
      <RaceTick race={race} seen={{ ahead, readers }} locale={locale} t={t}>
        {t("tick.public")}
        {of}
      </RaceTick>
      {ahead && goal && race.shown && (
        <GoalTick race={race} locale={locale} t={t}>
          {t("tick.goal")}
          {of}
        </GoalTick>
      )}
    </Box>
  );
}

/** One of their own: a race still `ahead` in figures, with the goal's (§1180); one run, with how it went (§1176). */
function OwnRaceCard({ race, ahead = false, readers, editHref, locale, t }: { race: OwnRace & RaceResult; ahead?: boolean; readers: Readers; editHref: FormHref; locale: Locale; t: RaceWords }) {
  const goal = goalWords(race, t);
  const facts = ahead ? wantedFacts(race, locale, t) : [];
  const result = [race.resultSeconds && resultClock(race.resultSeconds), race.kind, race.elevationMetres !== null && facts.length === 0 && t("elevation", { metres: metreWords(race.elevationMetres, locale) }), race.paceSeconds && paceOf(race.paceSeconds)].filter(Boolean).join(" · ");
  return (
    <Card component="li" variant="outlined" sx={facts.length > 0 ? { ...ROW_SX, alignItems: "flex-start" } : ROW_SX} data-testid="own-race">
      <Box sx={{ flex: "1 1 220px", minWidth: 0 }}>
        <RaceName race={race} locale={locale} />
        <Facts race={facts.length > 0 ? { ...race, metres: null } : race} locale={locale} />
        {result && (
          <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: "anywhere" }} data-testid="race-ran">
            {result}
          </Typography>
        )}
        {race.stravaLink && <ViewOnStrava href={race.stravaLink} of={race.name} />}
        {facts.length > 0 && <RaceGoal race={race} facts={facts} locale={locale} t={t} />}
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mt: 0.5 }}>
          {race.personalBest && <GlyphChip glyph="tier:medal" color="success" label={race.personalBest} />}
          {race.cancelled && <GlyphChip glyph="cancelled" color="error" label={t("cancelled")} />}
          {goal && (race.goalSeconds === null || facts.length === 0) && <GlyphChip glyph="results" label={goal} />}
        </Box>
        <WhoSees race={race} ahead={ahead} goal={goal !== null} readers={readers} locale={locale} t={t} />
      </Box>
      <ButtonLink href={editHref} variant="outlined" aria-label={t("changeNamed", { race: race.name })} sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
        <EditIcon aria-hidden="true" sx={glyphSx("medium")} />
        {t("change")}
      </ButtonLink>
    </Card>
  );
}
