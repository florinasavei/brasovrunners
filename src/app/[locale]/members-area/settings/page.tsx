import BadgeIcon from "@mui/icons-material/Badge";
import ChecklistIcon from "@mui/icons-material/Checklist";
import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import EventNoteIcon from "@mui/icons-material/EventNote";
import HandshakeIcon from "@mui/icons-material/Handshake";
import PhotoCameraIcon from "@mui/icons-material/PhotoCamera";
import VisibilityIcon from "@mui/icons-material/Visibility";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound, unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE, formatCalendarDay } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { dayKey } from "@/modules/events/domain/calendar";
import { noticeDescribesGarminLink, noticeDescribesOwnWorkoutsSeen, noticeDescribesProfileWorkouts, noticeDescribesStravaLink, noticeDescribesStravaWriting } from "@/modules/legal-documents/repository";
import { LINK_SX } from "@/modules/member-connections/ui/LinkCard";
import SeenRow from "@/modules/member-connections/ui/SeenRow";
import { listOwnRaces } from "@/modules/member-races/repository";
import { RaceTick } from "@/modules/member-races/ui/RaceSeen";
import { isDatabaseAwayError } from "@/modules/resilience/domain/database-away";
import { PROFILE_OUTCOME_ANCHOR, readProfileOutcome } from "@/modules/runner-profile/outcome";
import { findOwnProfile } from "@/modules/runner-profile/repository";
import { OWN_PICTURE_ANCHOR } from "@/modules/runner-profile/ui/OwnCircle";
import OwnPicture from "@/modules/runner-profile/ui/OwnPicture";
import ProfileAudienceForm from "@/modules/runner-profile/ui/ProfileAudience";
import { stravaClient } from "@/modules/strava/keys";
import { hasStravaLink } from "@/modules/strava/service";
import { StravaAccount } from "@/modules/strava/ui/MyStrava";
import { activePlansOf, coachOf, listPlansForMember } from "@/modules/training/repository";
import OutcomeAlert from "@/modules/training/ui/OutcomeAlert";
import OwnSeenTick from "@/modules/training/ui/OwnSeenTick";
import { watchAdapter } from "@/modules/watch/keys";
import { readWatchLink } from "@/modules/watch/service";
import { WatchAccount } from "@/modules/watch/ui/MyWatch";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SavedTick from "@/shared/ui/SavedTick";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import { DENSITY } from "@/theme/density";
import { setWorkoutsShownAction } from "../../runners/actions";
import { linkStravaAction, unlinkStravaAction } from "../training/strava-actions";
import { linkWatchAction, unlinkWatchAction } from "../training/watch-actions";
import ZoneFrame, { frameParts, openZone, settingsTabShown } from "../zone";

type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<Partial<Record<"training" | "profile", string | string[]>>> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

async function settingsOrAway(personId: string, locale: Locale, now: Date) {
  try {
    const db = getDb();
    const strava = stravaClient() !== null;
    const [watch, mayLinkWatch, mayLinkStrava, mayWriteStrava, linkedStrava, races, profile, plans, mine, mayShowOwn, mayShowDone] = await Promise.all([
      readWatchLink(db, personId, now),
      watchAdapter() !== null && noticeDescribesGarminLink(db, now),
      strava && noticeDescribesStravaLink(db, now),
      strava && noticeDescribesStravaWriting(db, now),
      strava && hasStravaLink(db, personId),
      listOwnRaces(db, personId, locale),
      findOwnProfile(db, personId),
      listPlansForMember(db, personId),
      activePlansOf(db, personId),
      noticeDescribesOwnWorkoutsSeen(db, now),
      noticeDescribesProfileWorkouts(db, now),
    ]);
    return { watch, mayLinkWatch, mayLinkStrava, mayWriteStrava, linkedStrava, races, profile: profile ?? null, plans: plans.filter((plan) => mine.has(plan.id)).map((plan) => ({ ...plan, ownSeen: mine.get(plan.id)?.ownSeen ?? false })), mayShowOwn, mayShowDone };
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    return "away" as const;
  }
}

/**
 * «Setări» in the members' zone (§1191; the owner: «vreau o pagină de setări aici ca să pot lega/dezlega conturile de Strava și de Garmin», «și
 * vreau să aleg cine vede alergările, profilul, și chestiile mele»): the accounts linked with the site, then «Cine ce vede» — each thing of
 * theirs, who sees it now, and the choice beside it where there is one. What nobody may choose is said too: a thing left out would be a question.
 * A part the privacy notice in force does not describe is not drawn (BR-REQ-053-01), as on its own tab.
 */
export default async function MemberSettingsPage({ params, searchParams }: Props) {
  const opened = await openZone((await params).locale);
  if ("resting" in opened) return opened.resting;
  const { locale, account } = opened;
  const now = new Date();
  const today = dayKey(now, CLUB_TIME_ZONE);
  const query = await searchParams;
  const [t, tTraining, tRaces, tProfile, parts, found] = await Promise.all([getTranslations("Members"), getTranslations("Training"), getTranslations("Races"), getTranslations("RunnerProfile"), frameParts(account, locale, now), settingsOrAway(account.id, locale, now)]);
  if (!settingsTabShown(parts)) notFound();
  const profileOutcome = readProfileOutcome(query?.profile);
  const frame = (children: ReactNode) => (
    <ZoneFrame t={t} locale={locale} account={account} active="settings" parts={parts}>
      <OutcomeAlert value={query?.training} t={tTraining} />
      {(profileOutcome === "saved" || profileOutcome === "wrong") && (
        <Alert id={PROFILE_OUTCOME_ANCHOR} role="status" severity={profileOutcome === "saved" ? "success" : "warning"} sx={{ mb: 2, scrollMarginTop: 16 }} data-testid="settings-profile-outcome">
          {tProfile(`outcome.${profileOutcome}`)}
        </Alert>
      )}
      {children}
    </ZoneFrame>
  );
  if (found === "away") {
    return frame(
      <Alert severity="info" sx={{ mb: 3 }}>
        {t("zoneAway")}
      </Alert>,
    );
  }
  const { watch, mayLinkWatch, mayLinkStrava, mayWriteStrava, linkedStrava, races, profile, plans, mayShowOwn, mayShowDone } = found;
  const coached = plans.filter((plan) => coachOf(plan) !== null);
  const readers = profile && profile.stoppedAt === null ? profile.shownTo : "nobody";
  const workoutsShown = mayShowDone && profile !== null && profile.workoutsShownAt !== null;
  // The widest of the two they may have ticked: whoever their page is open to, or the coach of a plan.
  const workoutsSeen = workoutsShown && readers !== "nobody" ? readers : mayShowOwn && coached.some((plan) => plan.ownSeen) ? "coach" : "you";
  const shown = races.filter((race) => race.shown).length;
  // The ones ahead, the nearest at the top, then the ones run, the latest at the top: as «Curse» has them.
  const ahead = races.filter((race) => race.raceOn >= today);
  const ran = races.filter((race) => race.raceOn < today).reverse();
  const who = (seen: "anyone" | "members" | "you" | "coach" | "each") => t(`settings.who.${seen}`, { short: CLUB_SHORT_NAME });
  return frame(
    <>
      {parts.training && (linkedStrava || mayLinkStrava || watch.state !== "none" || mayLinkWatch) && (
        <Section id="accounts" title={t("settings.accounts")} help={t("settings.accountsHelp")}>
          <Box sx={PAIRS_SX}>
            <StravaAccount linked={linkedStrava} mayLink={mayLinkStrava} mayWrite={mayWriteStrava} link={linkStravaAction} unlink={unlinkStravaAction} locale={locale} t={tTraining} />
            <WatchAccount found={watch} mayLink={mayLinkWatch} link={linkWatchAction} unlink={unlinkWatchAction} locale={locale} t={tTraining} />
          </Box>
        </Section>
      )}
      <Section id="who-sees" title={t("settings.seen")} help={t("settings.seenHelp")}>
        <Box component="ul" role="list" sx={{ listStyle: "none", m: 0, p: 0, ...PAIRS_SX }}>
          {parts.picture && (
            <SeenRow id={OWN_PICTURE_ANCHOR} glyph={PhotoCameraIcon} title={t("settings.picture")} seen={readers === "anyone" ? "anyone" : "members"} who={who(readers === "anyone" ? "anyone" : "members")} testId="seen-picture">
              <Typography variant="body2" color="text.secondary">
                {t("settings.pictureHelp")}
              </Typography>
              <OwnPicture name={account.displayName} picture={parts.picture.url} kept={t("settings.pictureKept")} locale={locale} t={tRaces} />
            </SeenRow>
          )}
          {parts.profile !== null && (
            <SeenRow glyph={BadgeIcon} title={tProfile("title")} seen={readers === "nobody" ? "you" : readers} who={who(readers === "nobody" ? "you" : readers)} testId="seen-profile">
              {profile && profile.stoppedReason !== null && <Alert severity="warning">{tProfile("stopped", { reason: profile.stoppedReason })}</Alert>}
              <Typography variant="body2" color="text.secondary">
                {tProfile("intro")}
              </Typography>
              <Box component="details" open={profile === null || undefined} sx={DISCLOSURE_SX}>
                <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
                  <VisibilityIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
                  {tProfile(profile === null ? "whoSees" : "change")}
                </Typography>
                <ProfileAudienceForm now={profile?.shownTo ?? null} onSettings locale={locale} t={tProfile} />
              </Box>
            </SeenRow>
          )}
          {parts.races && (
            <SeenRow glyph={EmojiEventsIcon} title={t("settings.races")} seen="each" who={races.length === 0 ? who("each") : t("settings.racesCount", { shown, all: races.length })} testId="seen-races">
              <Typography variant="body2" color="text.secondary">
                {t(races.length === 0 ? "settings.racesNone" : "settings.racesHelp")}
              </Typography>
              {races.length > 0 && (
                <Box component="details" sx={DISCLOSURE_SX}>
                  <Typography component="summary" variant="body2" sx={{ fontWeight: 600 }}>
                    <ChecklistIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
                    {t("settings.racesChoose")}
                  </Typography>
                  {[
                    { title: tRaces("mine"), those: ahead },
                    { title: tRaces("past"), those: ran, help: readers === "nobody" ? t("settings.racesClosed") : null },
                  ].map(({ title, those, help }) => those.length > 0 && (
                    <Box key={title} sx={{ mt: 1 }}>
                      <Typography variant="h4" sx={{ fontSize: "0.875rem", fontWeight: 700 }}>
                        {title}
                      </Typography>
                      {help && (
                        <Typography variant="body2" color="text.secondary">
                          {help}
                        </Typography>
                      )}
                      <Box component="ul" role="list" sx={{ listStyle: "none", m: 0, p: 0 }}>
                        {those.map((race) => (
                          <li key={race.id}>
                            <RaceTick race={race} locale={locale} t={tRaces}>
                              <Typography component="span" variant="body2" sx={{ fontWeight: 600 }}>
                                {race.name}
                              </Typography>
                              <Typography component="span" variant="body2" color="text.secondary">
                                {` · ${formatCalendarDay(race.raceOn, { locale })}`}
                              </Typography>
                            </RaceTick>
                          </li>
                        ))}
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
            </SeenRow>
          )}
          {parts.training && (
            <SeenRow glyph={DirectionsRunIcon} title={t("settings.workouts")} seen={workoutsSeen} who={who(workoutsSeen)} testId="seen-workouts">
              <Typography variant="body2" color="text.secondary">
                {t("settings.workoutsHelp")}
              </Typography>
              {mayShowOwn && coached.map((plan) => <OwnSeenTick key={plan.id} planId={plan.id} coach={coachOf(plan)?.name ?? ""} on={plan.ownSeen} locale={locale} t={tTraining} />)}
              {mayShowDone && profile !== null && (
                <SavedTick action={setWorkoutsShownAction} fields={{ uiLocale: locale }} name="on" on={workoutsShown} lines={{ on: tProfile("workouts.on", { shows: tProfile("workouts.shows") }), off: tProfile("workouts.off") }} words={{ saving: tTraining("saving"), unsent: tTraining("watch.unsent"), save: tTraining("watch.save") }} data-testid="workouts-shown">
                  {tProfile("workouts.label")}
                </SavedTick>
              )}
            </SeenRow>
          )}
          {parts.training && (
            <SeenRow glyph={EventNoteIcon} title={t("settings.plans")} seen={coached.length > 0 ? "coach" : "you"} who={who(coached.length > 0 ? "coach" : "you")} testId="seen-plans">
              <Typography variant="body2" color="text.secondary">
                {t(plans.length === 0 ? "settings.plansNone" : "settings.plansHelp")}
              </Typography>
              {plans.length > 0 && (
                <Box component="ul" role="list" sx={{ listStyle: "none", m: 0, p: 0 }}>
                  {plans.map((plan) => (
                    <li key={plan.id}>
                      <MuiLink href={getPathname({ locale, href: { pathname: "/members-area/training/[planId]", params: { planId: plan.id } } })} variant="body2" sx={{ ...LINK_SX, overflowWrap: "anywhere" }}>
                        {[locale === "en" ? plan.titleEn : plan.titleRo, ...(coachOf(plan) ? [tTraining("ledBy", { coach: coachOf(plan)?.name ?? "" })] : [])].join(" · ")}
                      </MuiLink>
                    </li>
                  ))}
                </Box>
              )}
            </SeenRow>
          )}
          <SeenRow glyph={HandshakeIcon} title={t("settings.coming")} seen="each" who={who("each")} testId="seen-coming">
            <Typography variant="body2" color="text.secondary">
              {t("settings.comingHelp")}
            </Typography>
            <Box>
              <MuiLink href={getPathname({ locale, href: "/members-area/runs" })} variant="body2" sx={LINK_SX}>
                {t("tabs.runs")}
              </MuiLink>
            </Box>
          </SeenRow>
        </Box>
      </Section>
    </>,
  );
}

/** Cards side by side where there is room for two. */
const PAIRS_SX = { display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" }, gap: 1.5, alignItems: "start" } as const;

function Section({ id, title, help, children }: { id: string; title: string; help: string; children: ReactNode }) {
  return (
    <Box component="section" id={id} aria-labelledby={`${id}-title`} sx={{ mb: { xs: DENSITY.sectionGap, sm: 3 }, scrollMarginTop: 72 }} data-testid={`settings-${id}`}>
      <Typography id={`${id}-title`} variant="h2" sx={{ fontSize: "1.25rem", mb: 0.5 }}>
        {title}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {help}
      </Typography>
      {children}
    </Box>
  );
}
