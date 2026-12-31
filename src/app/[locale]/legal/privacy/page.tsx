import Alert from "@mui/material/Alert";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CLUB_TIME_ZONE, formatDateInWords } from "@/i18n/dates";
import { readWithLastGood } from "@/modules/resilience/last-good";
import LastGoodNotice from "@/modules/resilience/ui/LastGoodNotice";
import { routing } from "@/i18n/routing";
import { legalPageMetadata, readLegalDocumentsInForce } from "@/modules/legal-documents/public-page";
import LegalDocumentBody from "@/modules/legal-documents/ui/LegalDocumentBody";
import { deadlineMergeValues } from "@/modules/legal-documents/domain/merge-fields";
import { teamPageMergeValues } from "@/modules/content/team/notice-words";
import { membersSignInMergeValues } from "@/modules/staff-identity/members-sign-in";
import { listStatesMergeValues } from "@/modules/registrations/list-state-words";
import { listSocialsMergeValues } from "@/modules/registrations/list-socials-words";
import { listNumbersMergeValues } from "@/modules/registrations/list-number-words";
import { promotionalMaterialsMergeValues } from "@/modules/registrations/promo-consent-words";
import { adMeasurementMergeValues } from "@/modules/ad-measurement/notice-words";
import { siteVisitsMergeValues } from "@/modules/site-visits/notice-words";
import { gmailFallbackMergeValues } from "@/modules/notifications/fallback-notice-words";
import { eventInvitationsMergeValues } from "@/modules/registrations/invitation-words";
import { feedbackFormsMergeValues } from "@/modules/feedback/notice-words";
import { membersShopMergeValues } from "@/modules/content/shop/notice-words";
import { memberRacesMergeValues } from "@/modules/member-races/notice-words";
import { memberWorkoutsMergeValues } from "@/modules/member-workouts/notice-words";
import { stravaLinkMergeValues } from "@/modules/strava/notice-words";
import { garminLinkMergeValues } from "@/modules/watch/notice-words";
import { runnerProfileMergeValues } from "@/modules/runner-profile/notice-words";
import { membershipRequestsMergeValues } from "@/modules/membership/notice-words";
import { trainingPlansMergeValues } from "@/modules/training/notice-words";
import { volunteersMergeValues } from "@/modules/volunteers/notice-words";
import { resultsMergeValues } from "@/modules/results/notice-words";
import { rsvpMergeValues } from "@/modules/rsvp/notice-words";
import { newsletterMergeValues } from "@/modules/newsletter/topic-words";
import { cachedCurrentApprovedDocument, cachedDeadlines } from "@/modules/public-cache/reads";
import { env } from "@/shared/config/env";
import { PAGE_WIDTH } from "@/theme/brand";
import { DENSITY } from "@/theme/density";

type Props = { params: Promise<{ locale: string }> };

// The current approved version can change without a deploy (a new version becoming
// effective), so this is never made at build time. The text comes from the public cache (§333),
// which an approval expires and whose key is the stretch between effective dates; the page is
// static and kept by the CDN (§549, amending §333), made again after an approval, when the next
// version takes effect (the read holds it to that instant) and a day at most — so a version
// approved ahead of time takes over on its day with nobody saving anything. A literal, as Next
// requires: it equals `PUBLIC_PAGE_CEILING_SECONDS` (a test holds them together).
export const revalidate = 86400;

/**
 * Its own title, and indexed only while a notice is in force in this language — with a
 * canonical and hreflang to the languages that have one (§342). See `public-page.ts`.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Legal" });
  return legalPageMetadata({
    baseUrl: env.APP_BASE_URL,
    key: "PRIVACY_NOTICE",
    locale,
    inForce: await readLegalDocumentsInForce("PRIVACY_NOTICE", new Date()),
    fallbackTitle: t("privacyTitle"),
    describe: (text) => t("searchDescription", text),
  });
}

/**
 * The privacy notice (AGENTS.md §9.2, §12.5; BR-REQ-053-01 criterion 5).
 *
 * Never 404s: an environment with no approved version yet says so plainly, because this route
 * is reachable from the footer of every public page and a 404 there would look like a broken
 * link rather than "the club has not published this yet."
 */
export default async function PrivacyNoticePage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return null;
  }
  setRequestLocale(locale);

  const t = await getTranslations("Legal");
  /*
    The text in effect, with the last copy of it behind it (§281). A legal document changes a
    handful of times a year, so a copy of one is as true as the live read in every case but the
    hour after an approval — and a privacy notice nobody can read is worse than one that is a
    few hours behind, which the banner says anyway.
  */
  const read = await readWithLastGood(`legal:PRIVACY_NOTICE:${locale}`, () =>
    cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, new Date()),
  );
  const document = read.value;

  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      <LastGoodNotice read={read} />

      {document ? (
        <>
          <Typography variant="h1" gutterBottom>
            {document.title}
          </Typography>
          {/* Which text this is (§323): a registration records the version it was shown, and a
              reader comparing the two needs the number and the day it took effect. */}
          <Typography variant="body2" color="text.secondary" sx={{ mb: { xs: DENSITY.gapSm, sm: 2 } }}>
            {t("inForce", {
              version: document.version,
              // The whole date, the month in words, no weekday (§534).
              date: formatDateInWords(new Date(document.effectiveAt), { locale, timeZone: CLUB_TIME_ZONE }),
            })}
          </Typography>
          {/* The club's deadlines in the text's merge fields (§377), from the data cache like the text
              itself, and the public list's three state words (§396), from the catalogue the list reads. */}
          <LegalDocumentBody
            body={document.body}
            values={{ ...deadlineMergeValues(locale, await cachedDeadlines()), ...listStatesMergeValues(locale), ...listSocialsMergeValues(locale), ...listNumbersMergeValues(locale), ...gmailFallbackMergeValues(locale), ...eventInvitationsMergeValues(locale), ...feedbackFormsMergeValues(locale), ...membersShopMergeValues(locale), ...trainingPlansMergeValues(locale), ...memberRacesMergeValues(locale), ...memberWorkoutsMergeValues(locale), ...stravaLinkMergeValues(locale), ...garminLinkMergeValues(locale), ...runnerProfileMergeValues(locale), ...membershipRequestsMergeValues(locale), ...volunteersMergeValues(locale), ...resultsMergeValues(locale), ...rsvpMergeValues(locale), ...promotionalMaterialsMergeValues(locale), ...newsletterMergeValues(locale), ...teamPageMergeValues(locale), ...membersSignInMergeValues(locale), ...adMeasurementMergeValues(locale), ...siteVisitsMergeValues(locale) }}
            emphasizeFilled={false}
          />
        </>
      ) : (
        <>
          {/* The document's name even when there is no text yet (§342): the two legal pages
              were one page twice without it. */}
          <Typography variant="h1" gutterBottom>
            {t("privacyTitle")}
          </Typography>
          <Alert severity="info">{t("unavailable")}</Alert>
        </>
      )}
    </Container>
  );
}
