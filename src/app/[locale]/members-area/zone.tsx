import BadgeIcon from "@mui/icons-material/Badge";
import DirectionsRunIcon from "@mui/icons-material/DirectionsRun";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import EventNoteIcon from "@mui/icons-material/EventNote";
import LocalOfferIcon from "@mui/icons-material/LocalOffer";
import LogoutIcon from "@mui/icons-material/Logout";
import SettingsIcon from "@mui/icons-material/Settings";
import SportsIcon from "@mui/icons-material/Sports";
import StorefrontIcon from "@mui/icons-material/Storefront";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import type { SignInBack } from "@/modules/staff-identity/domain/landing";
import { canCoach, canOpenMembersZone } from "@/modules/staff-identity/domain/roles";
import { assertTeamAgreementAccepted, getCurrentAccount, getCurrentApplicant, getCurrentStaffUser, teamAgreementOwedFor } from "@/modules/staff-identity/session";
import { isDatabaseAwayError } from "@/modules/resilience/domain/database-away";
import { findMemberTier, type TierView, tierViewOf } from "@/modules/content/member-tiers/repository";
import TierBadge from "@/modules/content/member-tiers/ui/TierBadge";
import { readMembersZone } from "@/modules/content/members/page-settings";
import type { RichTextDoc } from "@/modules/content/rich-text/domain/schema";
import RichText from "@/modules/content/rich-text/ui/RichText";
import { memberHasOrders } from "@/modules/content/shop/repository";
import { noticeDescribesMemberRaces, noticeDescribesMembershipRequests, noticeDescribesMembersShop, noticeDescribesRunnerProfile, noticeDescribesTrainingPlans } from "@/modules/legal-documents/repository";
import { picturesOf } from "@/modules/runner-profile/picture";
import { findOwnProfile } from "@/modules/runner-profile/repository";
import OwnCircle from "@/modules/runner-profile/ui/OwnCircle";
import { env } from "@/shared/config/env";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import SubNav from "@/shared/ui/SubNav";
import Initials from "@/shared/ui/Initials";
import SubmitButton from "@/shared/ui/SubmitButton";
import { PAGE_WIDTH } from "@/theme/brand";
import { DENSITY } from "@/theme/density";
import { headingRule } from "@/theme/surfaces";
import { signOutAction } from "../admin/actions";

/**
 * The members' zone's parts (§715, §1162), in the owner's order since §1190 (2027-01-01: «tabul ăsta cu "alergări" ar trebui să fie al doilea
 * și să se numească "alergările de grup"»): their own training first, then the club's runs, their races, the coaches' tab, theirs alone —
 * before the codes, so a phone shows it without a swipe —, the codes, the shop and «Setări» (§1191). Each is a page at an address of its own,
 * and the zone's own (`/members-area`) draws the first of them (`page.tsx`). Below `sm` a long one says a shorter word (`tabsShort`, §731).
 */
export const ZONE_TABS = ["training", "runs", "races", "coach", "codes", "shop", "settings"] as const;
export type ZoneTab = (typeof ZONE_TABS)[number];

const TAB_ROUTE = {
  training: "/members-area/training",
  runs: "/members-area/runs",
  races: "/members-area/races",
  codes: "/members-area/codes",
  shop: "/members-area/shop",
  coach: "/members-area/coach",
  settings: "/members-area/settings",
} as const satisfies Record<ZoneTab, string>;

/** The «Members» words, read by the page that draws the frame, which needs them too. */
type MembersWords = Awaited<ReturnType<typeof getTranslations<"Members">>>;

type Account = NonNullable<Awaited<ReturnType<typeof getCurrentAccount>>>;

/**
 * The door, asserted by every one of the three tabs' pages and never by the frame around them (§524,
 * BR-REQ-060-01): a layout is not re-run when a member moves between tabs, so each page asks for the
 * account itself. Signed out, the visitor goes to the sign-in in the members' words, which lands
 * back on the zone, or on the page whose link they opened (`back`, §1181); a deployment with no sign-in at all answers 404; an account that may not open
 * the zone, 404. While the database is away (§447) the answer is `{ resting }`, a page to return as
 * it is: the zone cannot say who is signed in, so it says that, and keeps the sign-out.
 */
export async function openZone(rawLocale: string, back: SignInBack | null = null): Promise<{ locale: Locale; account: Account } | { locale: Locale; resting: ReactNode }> {
  if (!hasLocale(routing.locales, rawLocale)) notFound();
  const locale: Locale = rawLocale;
  setRequestLocale(locale);
  if (env.STAFF_AUTH_MODE === "disabled") notFound();
  let account: Awaited<ReturnType<typeof getCurrentAccount>>;
  try {
    account = await getCurrentAccount();
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    return { locale, resting: <Resting locale={locale} /> };
  }
  // Signed in, and not a member yet (§1165): their request is the one page they have.
  if (!account && (await getCurrentApplicant())) redirect(getPathname({ locale, href: "/members-area/join" }));
  if (!account) redirect(getPathname({ locale, href: { pathname: "/sign-in", query: { to: "members", ...(back ? { back: back.page, slug: back.slug } : {}) } } }));
  if (!canOpenMembersZone(account.role)) notFound();
  return { locale, account };
}

/**
 * The coaches' door (§1162): the zone's, and the tick «Antrenor» — anybody else gets a 404, on every page of the tab (BR-REQ-060-01).
 * A coach is a colleague who reads members' words, so the team's undertaking is asked here as in the backoffice (§1006, §1167). It is
 * accepted in the backoffice, which a session from the members' door does not open (§1160): sent there, that coach came straight back
 * to the zone with no word, so the tab itself says where to sign in (§1167).
 */
export async function openCoachZone(rawLocale: string): ReturnType<typeof openZone> {
  const opened = await openZone(rawLocale);
  if (!("account" in opened)) return opened;
  const { locale, account } = opened;
  if (!canCoach(account)) notFound();
  if ((await teamAgreementOwedFor(account)) && !(await getCurrentStaffUser())) return { locale, resting: <TeamDoorFirst locale={locale} account={account} /> };
  await assertTeamAgreementAccepted(account);
  return opened;
}

/** The zone's words, or `"away"` while the database is (§447): read per request, never through the shared public cache (`page-settings.ts`). */
async function zoneOrAway(locale: Locale): Promise<RichTextDoc | null | "away"> {
  try {
    return await readMembersZone(getDb(), locale);
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    console.error("[members-area] the database is away; the zone rests", error);
    return "away";
  }
}

/**
 * Whether «Magazin» is among the tabs (§715, §683): while the privacy notice in force names
 * `{{membersShop}}` in every language, or the member has orders of their own — the zone draws no shop
 * before the notice describes it (BR-REQ-053-01). False while the database is away.
 */
async function shopTabShown(accountId: string, now: Date): Promise<boolean> {
  try {
    const db = getDb();
    if (await noticeDescribesMembersShop(db, now)) return true;
    return await memberHasOrders(db, accountId);
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    return false;
  }
}

/**
 * Whether «Antrenamente» or «Curse» is among the tabs (§1162): only while the privacy notice in force names `{{trainingPlans}}`,
 * `{{memberRaces}}`, in every language — what others read of a member is described before anybody is asked for it (BR-REQ-053-01).
 */
async function describedTabShown(describes: typeof noticeDescribesTrainingPlans, now: Date): Promise<boolean> {
  try {
    return await describes(getDb(), now);
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    return false;
  }
}

/** Whether the zone's first tab is «Antrenamente»: what its own address draws (`page.tsx`, §1190). */
export const trainingTabShown = (now: Date): Promise<boolean> => describedTabShown(noticeDescribesTrainingPlans, now);

/** The member's own level in their language (§1165), or null: none given, or the notice in force does not say yet that they see it. */
async function ownTier(tierId: string | null, locale: Locale, now: Date): Promise<TierView | null> {
  if (tierId === null || !(await describedTabShown(noticeDescribesMembershipRequests, now))) return null;
  try {
    const tier = await findMemberTier(getDb(), tierId);
    return tier ? tierViewOf(tier, locale) : null;
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    return null;
  }
}

/** What the frame shows around a part: the club's words above the tabs and whether «Magazin» is one of them. `tier` is the member's own level (§1165, amending §817), theirs alone and only once the notice in force says they see it. */
export type FrameParts = { words: RichTextDoc | null | "away"; shop: boolean; training: boolean; races: boolean; tier?: TierView | null; profile?: OwnPage; picture?: OwnPicture };

/** «Setări» chooses about what the other tabs hold, so with neither of them there is nothing to choose. */
export const settingsTabShown = ({ training, races }: Pick<FrameParts, "training" | "races">): boolean => training || races;

/** Their own page (§1176): its address, `"none"` before they made it, null while the notice in force does not describe it. */
type OwnPage = { address: string } | "none" | null;

async function ownPage(accountId: string, now: Date): Promise<OwnPage> {
  if (!(await describedTabShown(noticeDescribesRunnerProfile, now))) return null;
  try {
    const profile = await findOwnProfile(getDb(), accountId);
    return profile ? { address: profile.address } : "none";
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    return null;
  }
}

/** Their own picture (§1196), or that they put none yet; null while the notice in force does not describe one. */
type OwnPicture = { url: string | null } | null;

async function ownPicture(accountId: string, now: Date): Promise<OwnPicture> {
  try {
    const pictures = await picturesOf(getDb(), [accountId], now);
    return pictures && { url: pictures.get(accountId) ?? null };
  } catch (error) {
    unstable_rethrow(error);
    if (!isDatabaseAwayError(error)) throw error;
    return null;
  }
}

/**
 * Read once per page, by the page, because the frame is drawn synchronously: the club's words for
 * its members (every tab shows them) and the tab list. The shop's own page passes `shop`: it reads
 * what decides the tab itself, in the same round as these (§715), so the frame does not ask twice.
 */
export async function frameParts(account: Pick<Account, "id" | "memberTierId">, locale: Locale, now: Date, shop?: boolean): Promise<FrameParts> {
  const [words, shown, training, races, tier, profile, picture] = await Promise.all([zoneOrAway(locale), shop ?? shopTabShown(account.id, now), trainingTabShown(now), describedTabShown(noticeDescribesMemberRaces, now), ownTier(account.memberTierId, locale, now), ownPage(account.id, now), ownPicture(account.id, now)]);
  return { words, shop: shown, training, races, tier, profile, picture };
}

/** Who it is, the club's words, the tabs, then the part, then the sign-out. */
export default function ZoneFrame({
  t,
  locale,
  account,
  active,
  parts,
  children,
}: {
  t: MembersWords;
  locale: Locale;
  account: Account;
  active: ZoneTab;
  parts: FrameParts;
  children: ReactNode;
}) {
  const glyphs = { training: <EventNoteIcon />, runs: <DirectionsRunIcon />, races: <EmojiEventsIcon />, codes: <LocalOfferIcon />, shop: <StorefrontIcon />, coach: <SportsIcon />, settings: <SettingsIcon /> } as const;
  const shown: Partial<Record<ZoneTab, boolean>> = { shop: parts.shop, training: parts.training, races: parts.races, coach: canCoach(account), settings: settingsTabShown(parts) };
  const tabs = ZONE_TABS.filter((tab) => shown[tab] ?? true);
  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2, rowGap: 0.5, mb: { xs: DENSITY.gapSm, sm: 2 } }}>
        {parts.picture && settingsTabShown(parts) ? (
          <OwnCircle name={account.displayName} picture={parts.picture.url} label={t(parts.picture.url ? "ownPicture.change" : "ownPicture.add")} locale={locale} />
        ) : (
          <Initials of={account.displayName} picture={parts.picture?.url} />
        )}
        <Box sx={{ minWidth: 0, flex: "1 1 200px" }}>
          <Typography variant="h1" sx={{ fontSize: { xs: "1.375rem", sm: "1.875rem" }, lineHeight: 1.2 }}>
            {t("zoneTitle")}
          </Typography>
          <Typography variant="body2" color="text.secondary" data-testid="members-greeting">
            {t("zoneGreeting", { name: account.displayName })}
          </Typography>
        </Box>
        {parts.tier && <TierBadge tier={{ ...parts.tier, name: t("yourTier", { tier: parts.tier.name }) }} testId="members-own-tier" />}
        {parts.profile && parts.races && (
          // On every tab, beside the name it belongs to (the owner: «aș vrea gen profilul meu de alergător»): the page itself, or where it is made.
          <ButtonLink href={parts.profile === "none" ? { pathname: "/members-area/races", hash: "profile" } : { pathname: "/runners/[address]", params: { address: parts.profile.address } }} variant="text" size="medium" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, mx: -0.5 }} data-testid="members-own-page">
            <BadgeIcon aria-hidden="true" sx={glyphSx("medium")} />
            {t("ownPage")}
          </ButtonLink>
        )}
      </Box>
      {parts.words !== "away" && parts.words && (
        // The club's words, through the renderer's allowlist, never markup the club did not type (§11.3).
        <Box sx={{ mb: { xs: DENSITY.sectionGap, sm: 3 }, "& > :last-child": { mb: 0 } }} data-testid="members-zone">
          <RichText body={parts.words} />
        </Box>
      )}
      <Box sx={{ mb: { xs: DENSITY.sectionGap, sm: 3 } }} data-testid="members-tabs">
        <SubNav
          label={t("tabsLabel")}
          items={tabs.map((tab) => ({
            href: getPathname({ locale, href: TAB_ROUTE[tab] }),
            label: t(`tabs.${tab}`),
            short: t(`tabsShort.${tab}`),
            active: tab === active,
            glyph: glyphs[tab],
          }))}
        />
      </Box>
      {children}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>
        <SignOut locale={locale} t={t} />
      </Stack>
    </Container>
  );
}

/** The sign-out, landing on «Beneficiile membrilor» rather than the team's door (§524) — on that door for a coach who must sign in there (`toTeam`). */
function SignOut({ locale, t, toTeam = false }: { locale: Locale; t: MembersWords; toTeam?: boolean }) {
  return (
    <form action={signOutAction}>
      <input type="hidden" name="uiLocale" value={locale} />
      {!toTeam && <input type="hidden" name="from" value="members" />}
      <Box data-testid={toTeam ? "members-sign-out-to-team" : "members-sign-out"} sx={{ display: "inline-block" }}>
        <SubmitButton label={t(toTeam ? "signOutToTeam" : "signOut")} pendingLabel={t("signOutPending")} variant={toTeam ? "outlined" : "text"} size="medium">
          <LogoutIcon />
        </SubmitButton>
      </Box>
    </form>
  );
}

/** «Antrenor» for somebody signed in at the members' door who still owes the team's undertaking (§1167): where it is accepted, and the press that takes them there. */
async function TeamDoorFirst({ locale, account }: { locale: Locale; account: Account }) {
  const [t, parts] = await Promise.all([getTranslations("Members"), frameParts(account, locale, new Date())]);
  return (
    <ZoneFrame t={t} locale={locale} account={account} active="coach" parts={parts}>
      <Alert severity="info" sx={{ mb: 3 }} data-testid="coach-team-door">
        <Typography variant="body2" sx={{ mb: 1 }}>
          {t("coachTeamDoor")}
        </Typography>
        <SignOut locale={locale} t={t} toTeam />
      </Alert>
    </ZoneFrame>
  );
}

/** The database is away (§447): the zone cannot say who is signed in, so it says that, and offers the sign-out. */
async function Resting({ locale }: { locale: Locale }) {
  const t = await getTranslations("Members");
  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      <Typography variant="h1" gutterBottom sx={headingRule}>
        {t("zoneTitle")}
      </Typography>
      <Alert severity="info" sx={{ mb: 3 }}>
        {t("zoneAway")}
      </Alert>
      <SignOut locale={locale} t={t} />
    </Container>
  );
}
