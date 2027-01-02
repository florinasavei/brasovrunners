import AddIcon from "@mui/icons-material/Add";
import BlockIcon from "@mui/icons-material/Block";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Container from "@mui/material/Container";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import { type Locale, routing } from "@/i18n/routing";
import { dayKey } from "@/modules/events/domain/calendar";
import { noticeDescribesProfileWorkouts, noticeDescribesRunnerProfile, noticeDescribesWantedRaces } from "@/modules/legal-documents/repository";
import { listOnProfile } from "@/modules/member-workouts/repository";
import { seriesOf } from "@/modules/runner-profile/domain/history";
import { readProfileOutcome } from "@/modules/runner-profile/outcome";
import { picturesOf } from "@/modules/runner-profile/picture";
import { isPublic, linkHead } from "@/modules/runner-profile/public-page";
import { findProfile, listProfileRaces, listWantedRaces, opensFor, type Profile } from "@/modules/runner-profile/repository";
import { STOP_REASON_MAX } from "@/modules/runner-profile/service";
import { drawAhead } from "@/modules/runner-profile/share-image";
import ProfileBests from "@/modules/runner-profile/ui/ProfileBests";
import ProfileHead from "@/modules/runner-profile/ui/ProfileHead";
import ProfilePortfolio from "@/modules/runner-profile/ui/ProfilePortfolio";
import ProfileState from "@/modules/runner-profile/ui/ProfileState";
import ProfileWanted from "@/modules/runner-profile/ui/ProfileWanted";
import ProfileWorkouts, { WORKOUTS_SHOWN } from "@/modules/runner-profile/ui/ProfileWorkouts";
import { ProfileEditions } from "@/modules/runner-profile/ui/RaceEditions";
import type { ProfileWords } from "@/modules/runner-profile/words";
import { canManageStaff, canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount, getCurrentStaffUser } from "@/modules/staff-identity/session";
import ButtonLink from "@/shared/ui/ButtonLink";
import OpenFoldFromHash from "@/shared/ui/OpenFoldFromHash";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { PAGE_WIDTH } from "@/theme/brand";
import { DENSITY } from "@/theme/density";
import { softCard } from "@/theme/surfaces";
import { restartProfileAction, stopProfileAction } from "../actions";

type Props = { params: Promise<{ locale: string; address: string }>; searchParams?: Promise<{ [name: string]: string | string[] | undefined }> };

/** Who asks decides what is answered, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";

/** The page and who asks for it, once a request: the head and the body ask the same. Null is a page that is not there, or not for them. */
const atTheDoor = cache(async (address: string) => {
  const db = getDb();
  const [profile, account, staff, described] = await Promise.all([findProfile(db, address), getCurrentAccount(), getCurrentStaffUser(), noticeDescribesRunnerProfile(db, new Date())]);
  if (!profile || !described) return null;
  const administrator = staff !== null && canManageStaff(staff);
  const open = opensFor(profile, { id: account?.id ?? null, inZone: account !== null && canOpenMembersZone(account), administrator });
  return open ? { profile, own: account?.id === profile.staffUserId, administrator } : null;
});

/** The races on a page, once a request: what is said under its link and its body read the same. */
const racesOn = cache((personId: string, locale: Locale) => listProfileRaces(getDb(), personId, locale, dayKey(new Date(), CLUB_TIME_ZONE)));

/** …and those its runner still means to run, only while the notice in force says that they are there (§1183, BR-REQ-053-01). */
async function wantedOn(personId: string, locale: Locale, ran: Awaited<ReturnType<typeof racesOn>>) {
  const [db, now] = [getDb(), new Date()];
  return (await noticeDescribesWantedRaces(db, now)) ? listWantedRaces(db, personId, locale, dayKey(now, CLUB_TIME_ZONE), ran) : [];
}

/** …and the latest workouts they did, as they ticked and while that notice says so (§1196); null where the page has none of it. */
async function workoutsOn({ staffUserId, workoutsShownAt }: Profile) {
  const [db, now] = [getDb(), new Date()];
  return workoutsShownAt !== null && (await noticeDescribesProfileWorkouts(db, now)) ? listOnProfile(db, staffUserId, dayKey(now, CLUB_TIME_ZONE), WORKOUTS_SHOWN) : null;
}

/** Never indexed, whoever may open it (BR-REQ-038-01 criterion 3); its name in the tab only for whoever reads the page, and a card under its link (§1180) only where anybody may. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, address } = await params;
  const robots = { index: false, follow: false };
  if (!hasLocale(routing.locales, locale)) return { robots };
  const found = await atTheDoor(address);
  if (!found) return { robots };
  const { profile } = found;
  if (!isPublic(profile)) return { title: profile.name, robots };
  const [t, races] = await Promise.all([getTranslations({ locale, namespace: "RunnerProfile" }), racesOn(profile.staffUserId, locale)]);
  return { title: profile.name, robots, ...linkHead(profile, races, locale, t) };
}

/**
 * A member's own page (§1176, amended §1178 and §1183; BR-REQ-038-01, -03): the bests they named, the races they still mean to run, the latest
 * workouts they did (§1196), the races they have been at in more years than one (§1193), and the portfolio of those they ran, by year, each with its
 * picture and what they wrote of it — every one of them ticked. For whom they chose; anybody else gets the 404 of a page that never was
 * (`not-found.tsx`). Its owner reads who sees it now.
 */
export default async function RunnerPage({ params, searchParams }: Props) {
  const { locale, address } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [t, found, query] = await Promise.all([getTranslations("RunnerProfile"), atTheDoor(address), searchParams]);
  if (!found) notFound();
  const { profile, own, administrator } = found;
  const page = getPathname({ locale, href: { pathname: "/runners/[address]", params: { address: profile.address } } });
  if (profile.address !== address) permanentRedirect(page);
  const [races, pictures, workouts, tZone, tTraining] = await Promise.all([racesOn(profile.staffUserId, locale), picturesOf(getDb(), [profile.staffUserId], new Date()), workoutsOn(profile), own ? getTranslations("Members") : null, getTranslations("Training")]);
  const wanted = await wantedOn(profile.staffUserId, locale, races);
  const picture = pictures?.get(profile.staffUserId) ?? null;
  const series = seriesOf([...races.map((race) => ({ ...race, goalSeconds: null })), ...wanted.map((race) => ({ ...race, resultSeconds: null, paceSeconds: null, personalBest: null }))], dayKey(new Date(), CLUB_TIME_ZONE));
  if (isPublic(profile)) drawAhead({ name: profile.name, races }, locale, t);
  const outcome = own || administrator ? readProfileOutcome(query?.profile) : null;
  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 }, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: { xs: DENSITY.sectionGap, sm: 3 } }}>
      {outcome && (
        <Alert role="status" severity={outcome === "wrong" ? "warning" : "success"} data-testid="profile-outcome">
          {t(`outcome.${outcome}`)}
        </Alert>
      )}
      <ProfileHead name={profile.name} picture={picture} change={pictures && tZone && tZone(picture ? "ownPicture.change" : "ownPicture.add")} locale={locale} t={t} />
      {own && (
        <Card variant="outlined" sx={{ ...softCard, p: 2 }}>
          <ProfileState profile={profile} onPage locale={locale} t={t} />
          <ButtonLink href={{ pathname: "/members-area/races", query: { past: "1" } }} variant="contained" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, mt: 1 }}>
            <AddIcon aria-hidden="true" sx={glyphSx("medium")} />
            {t("add")}
          </ButtonLink>
        </Card>
      )}
      {administrator && !own && <Moderation address={address} reason={profile.stoppedReason} locale={locale} t={t} />}
      <ProfileBests races={races} page={page} locale={locale} t={t} />
      <ProfileWanted races={wanted} ran={races} editable={own} locale={locale} t={t} />
      {workouts && <ProfileWorkouts workouts={workouts} own={own} locale={locale} t={t} tTraining={tTraining} />}
      <ProfileEditions series={series} locale={locale} t={t} />
      {races.length > 0 && <ProfilePortfolio races={races} query={query} address={address} editable={own} locale={locale} />}
      {races.length === 0 && wanted.length === 0 && (
        <Typography color="text.secondary" data-testid="profile-empty">
          {t(own ? "emptyOwn" : "empty")}
        </Typography>
      )}
      <OpenFoldFromHash />
    </Container>
  );
}

/** An Administrator's word on somebody's page (BR-REQ-038-03): stopped with a reason the member reads, or let go again. Asked first by the fold itself. */
function Moderation({ address, reason, locale, t }: { address: string; reason: string | null; locale: Locale; t: ProfileWords }) {
  const hidden = (
    <>
      <input type="hidden" name="uiLocale" value={locale} />
      <input type="hidden" name="address" value={address} />
    </>
  );
  if (reason !== null) {
    return (
      <Alert severity="warning" data-testid="profile-moderation">
        <Box component="form" action={restartProfileAction} sx={{ display: "grid", gap: 1 }}>
          {hidden}
          {t("admin.stoppedFor", { reason })}
          <Box>
            <SubmitButton label={t("admin.restart")} pendingLabel={t("saving")} variant="outlined" size="medium">
              <RestartAltIcon />
            </SubmitButton>
          </Box>
        </Box>
      </Alert>
    );
  }
  return (
    <Box component="details" sx={{ ...DISCLOSURE_SX, maxWidth: 640 }} data-testid="profile-moderation">
      <Typography component="summary" variant="body2">
        <BlockIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
        {t("admin.stop")}
      </Typography>
      <Box component="form" action={stopProfileAction} sx={{ display: "grid", gap: 1 }}>
        {hidden}
        <TextField name="reason" id="profile-stop-reason" size="small" required label={t("admin.reason")} slotProps={{ htmlInput: { maxLength: STOP_REASON_MAX } }} />
        <Box>
          <SubmitButton label={t("admin.stopYes")} pendingLabel={t("saving")} variant="outlined" color="error" size="medium">
            <BlockIcon />
          </SubmitButton>
        </Box>
      </Box>
    </Box>
  );
}
