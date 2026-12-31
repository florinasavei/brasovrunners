import AddIcon from "@mui/icons-material/Add";
import BlockIcon from "@mui/icons-material/Block";
import LoginIcon from "@mui/icons-material/Login";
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
import { notFound } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import { type Locale, routing } from "@/i18n/routing";
import { dayKey } from "@/modules/events/domain/calendar";
import { noticeDescribesRunnerProfile } from "@/modules/legal-documents/repository";
import { readProfileOutcome } from "@/modules/runner-profile/outcome";
import { findProfile, listProfileRaces, profileDoor } from "@/modules/runner-profile/repository";
import { STOP_REASON_MAX } from "@/modules/runner-profile/service";
import ProfileRaceCard from "@/modules/runner-profile/ui/ProfileRaceCard";
import ProfileState from "@/modules/runner-profile/ui/ProfileState";
import type { ProfileWords } from "@/modules/runner-profile/words";
import { canManageStaff, canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { getCurrentAccount, getCurrentStaffUser } from "@/modules/staff-identity/session";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { CLUB_SHORT_NAME, PAGE_WIDTH } from "@/theme/brand";
import { DENSITY } from "@/theme/density";
import { headingRule } from "@/theme/surfaces";
import { restartProfileAction, stopProfileAction } from "../actions";

type Props = { params: Promise<{ locale: string; address: string }>; searchParams?: Promise<{ profile?: string | string[] }> };

/** Who asks decides what is answered, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";

/** The page and who stands at its door, once a request: the head and the body ask the same. Null is a page that is not there. */
const atTheDoor = cache(async (address: string) => {
  const db = getDb();
  const [profile, account, staff, described] = await Promise.all([findProfile(db, address), getCurrentAccount(), getCurrentStaffUser(), noticeDescribesRunnerProfile(db, new Date())]);
  if (!profile || !described) return null;
  const administrator = staff !== null && canManageStaff(staff);
  const door = profileDoor(profile, { id: account?.id ?? null, inZone: account !== null && canOpenMembersZone(account), administrator });
  return door === "closed" ? null : { profile, door, own: account?.id === profile.staffUserId, administrator };
});

/** Never indexed, whoever may open it (BR-REQ-038-01 criterion 3); its name in the tab only for whoever reads the page. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, address } = await params;
  const robots = { index: false, follow: false };
  if (!hasLocale(routing.locales, locale)) return { robots };
  const found = await atTheDoor(address);
  return found?.door === "open" ? { title: found.profile.name, robots } : { robots };
}

/**
 * A member's own page (§1176; BR-REQ-038-01, -03): the races they ticked, the latest first, each with its picture and what they wrote of
 * it. For whom they chose; anybody else gets the 404 of a page that never was, but for a visitor signed out at a page of the members',
 * who is told to sign in and not whose it is. Its owner reads above it who sees it now.
 */
export default async function RunnerPage({ params, searchParams }: Props) {
  const { locale, address } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [t, found, query] = await Promise.all([getTranslations("RunnerProfile"), atTheDoor(address), searchParams]);
  if (!found) notFound();
  if (found.door === "signIn") return <MembersOnly t={t} />;
  const { profile, own, administrator } = found;
  const races = await listProfileRaces(getDb(), profile.staffUserId, locale, dayKey(new Date(), CLUB_TIME_ZONE));
  const years = [...new Set(races.map((race) => race.raceOn.slice(0, 4)))];
  const outcome = own || administrator ? readProfileOutcome(query?.profile) : null;
  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      <Typography variant="h1" gutterBottom sx={headingRule}>
        {profile.name}
      </Typography>
      {outcome && (
        <Alert role="status" severity={outcome === "wrong" ? "warning" : "success"} sx={{ mb: 2 }} data-testid="profile-outcome">
          {t(`outcome.${outcome}`)}
        </Alert>
      )}
      {own && (
        <Card variant="outlined" sx={{ p: 2, mb: { xs: DENSITY.sectionGap, sm: 3 } }}>
          <ProfileState profile={profile} onPage locale={locale} t={t} />
          <ButtonLink href={{ pathname: "/members-area/races", query: { past: "1" } }} variant="contained" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, mt: 1 }}>
            <AddIcon aria-hidden="true" sx={glyphSx("medium")} />
            {t("add")}
          </ButtonLink>
        </Card>
      )}
      {administrator && !own && <Moderation address={address} reason={profile.stoppedReason} locale={locale} t={t} />}
      {races.length === 0 && (
        <Typography color="text.secondary" data-testid="profile-empty">
          {t(own ? "emptyOwn" : "empty")}
        </Typography>
      )}
      {years.map((year) => {
        const ofYear = races.filter((race) => race.raceOn.startsWith(year));
        return (
          <Box key={year} component="section" aria-labelledby={`year-${year}`} sx={{ mb: { xs: DENSITY.sectionGap, sm: 4 } }}>
            <Typography id={`year-${year}`} variant="h2" sx={{ fontSize: "1.25rem", mb: 1.5 }}>
              {`${year} · ${t("count", { count: ofYear.length })}`}
            </Typography>
            <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: { xs: DENSITY.sectionGap, sm: 3 }, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))" } }}>
              {ofYear.map((race) => (
                <ProfileRaceCard key={race.id} race={race} first={race === races[0]} editable={own} locale={locale} t={t} />
              ))}
            </Box>
          </Box>
        );
      })}
    </Container>
  );
}

/** A page of the members', asked for by somebody signed out: that it is theirs, and never whose. */
function MembersOnly({ t }: { t: ProfileWords }) {
  return (
    <Container id="main" component="main" maxWidth="sm" sx={{ py: { xs: DENSITY.pagePadY, sm: 6 } }}>
      <Typography variant="h1" gutterBottom>
        {t("membersOnly", { short: CLUB_SHORT_NAME })}
      </Typography>
      <Typography sx={{ mb: 2 }}>{t("membersOnlyHelp")}</Typography>
      <ButtonLink href={{ pathname: "/sign-in", query: { to: "members" } }} variant="contained" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
        <LoginIcon aria-hidden="true" sx={glyphSx("medium")} />
        {t("signIn")}
      </ButtonLink>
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
      <Alert severity="warning" sx={{ mb: 2 }} data-testid="profile-moderation">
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
    <Box component="details" sx={{ ...DISCLOSURE_SX, mb: 2, maxWidth: 640 }} data-testid="profile-moderation">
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
