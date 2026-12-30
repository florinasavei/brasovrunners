import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import LoginIcon from "@mui/icons-material/Login";
import LogoutIcon from "@mui/icons-material/Logout";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE, formatDateInWords } from "@/i18n/dates";
import { getPathname, Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { listAllMemberTiers, tierViewOf } from "@/modules/content/member-tiers/repository";
import { readRequestOutcome } from "@/modules/membership/fields";
import { membershipRequestsOpen } from "@/modules/membership/gate";
import { findRequestByEmail } from "@/modules/membership/repository";
import RequestForm from "@/modules/membership/ui/RequestForm";
import { getCurrentAccount, getCurrentApplicant } from "@/modules/staff-identity/session";
import { FOLD_GLYPH_SX, PUBLIC_FOLD_SX } from "@/shared/ui/disclosure";
import SubmitButton from "@/shared/ui/SubmitButton";
import { PAGE_WIDTH } from "@/theme/brand";
import { DENSITY } from "@/theme/density";
import { headingRule } from "@/theme/surfaces";
import { signOutAction } from "../../admin/actions";
import { startRequestAction, withdrawRequestAction } from "./actions";

type Props = { params: Promise<{ locale: string }>; searchParams?: Promise<{ request?: string | string[] }> };

/** Reads the session, so it is never prerendered or cached (AGENTS.md §14.5). */
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * «Vreau să fiu membru» (§1165; the owner, 2026-12-30: «a sign-up option, with an approval stage», «let people sign up using
 * Google»): the sign-in first — it proves the address, so no stranger's is ever written down — then the request, then the
 * request as it waits, which the person may change or delete. It gives no access to anything: an Administrator's approval on
 * «Echipa» does. 404 while requests are not taken (`membershipRequestsOpen`), except to somebody signed in for one: a request that
 * waits can always be taken back, and every sign-in door sends an applicant here, so the way out of that session is here too (§1167).
 * A member already in goes to the zone.
 */
export default async function JoinPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (await getCurrentAccount()) redirect(getPathname({ locale, href: "/members-area" }));

  const db = getDb();
  const applicant = await getCurrentApplicant();
  const [open, request, tiers, t, tZone, query] = await Promise.all([
    membershipRequestsOpen(db, new Date()),
    applicant ? findRequestByEmail(db, applicant.email) : undefined,
    listAllMemberTiers(db),
    getTranslations("Membership"),
    getTranslations("Members"),
    searchParams,
  ]);
  const pressed = readRequestOutcome(query?.request);
  if (!open && !request && !pressed && !applicant) notFound();
  const outcome = pressed ?? (!open && !request ? "closed" : null);

  // The levels still given, and the one this request holds even if hidden since. Names alone: the description is the staff's note.
  const offered = tiers.filter((tier) => !tier.hidden || tier.id === request?.memberTierId).map((tier) => ({ id: tier.id, name: tierViewOf(tier, locale).name }));
  const asked = offered.find((tier) => tier.id === request?.memberTierId);

  const card = (title: string, body: ReactNode) => (
    <Paper variant="outlined" component="section" aria-labelledby="membership-card" sx={{ p: { xs: DENSITY.cardPadTop, sm: 2 }, mb: 2 }}>
      <Typography id="membership-card" variant="h2" sx={{ fontSize: { xs: "1.125rem", sm: "1.375rem" }, mb: 1 }}>
        {title}
      </Typography>
      {body}
    </Paper>
  );

  return (
    <Container id="main" component="main" maxWidth={PAGE_WIDTH} sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      <Typography variant="h1" gutterBottom sx={headingRule}>
        {t("title")}
      </Typography>
      {outcome && (
        <Alert role="status" severity={outcome === "wrong" || outcome === "closed" ? "warning" : "success"} sx={{ mb: 2 }} data-testid="membership-outcome">
          {t(`outcome.${outcome}`)}
        </Alert>
      )}
      {open && !request && (
        <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
          {t("intro")}
        </Typography>
      )}

      {request && applicant ? (
        <Box data-testid="membership-waiting">
          {card(
            t("waitingTitle"),
            <Stack spacing={1}>
              <Typography variant="body1">{t("waitingBody", { day: formatDateInWords(request.createdAt, { locale, timeZone: CLUB_TIME_ZONE }), email: request.email })}</Typography>
              {asked && <Typography variant="body1">{t("waitingTier", { tier: asked.name })}</Typography>}
              {request.about && (
                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
                  {request.about}
                </Typography>
              )}
              {open && (
                <Box component="details" sx={PUBLIC_FOLD_SX} data-testid="membership-edit">
                  <summary>
                    <EditIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
                    {t("edit")}
                  </summary>
                  <RequestForm locale={locale} name={applicant.name} request={request} tiers={offered} />
                </Box>
              )}
              <Box component="details" sx={PUBLIC_FOLD_SX} data-testid="membership-withdraw">
                <summary>
                  <DeleteIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
                  {t("withdrawFold")}
                </summary>
                <Typography variant="body2" sx={{ my: 1 }}>
                  {t("withdrawHelp")}
                </Typography>
                <form action={withdrawRequestAction}>
                  <input type="hidden" name="uiLocale" value={locale} />
                  <SubmitButton label={t("withdraw")} pendingLabel={t("withdrawing")} variant="outlined" size="medium">
                    <DeleteIcon />
                  </SubmitButton>
                </form>
              </Box>
            </Stack>,
          )}
        </Box>
      ) : applicant && open ? (
        card(
          t("formTitle"),
          <>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1, overflowWrap: "anywhere" }}>
              {t("signedInAs", { email: applicant.email })}
            </Typography>
            <RequestForm locale={locale} name={applicant.name} tiers={offered} />
          </>,
        )
      ) : (
        !applicant &&
        open && (
          <Stack spacing={1.5} sx={{ alignItems: "flex-start", mb: 2 }}>
            <Typography variant="body1">{t("signInHelp")}</Typography>
            <form action={startRequestAction}>
              <input type="hidden" name="uiLocale" value={locale} />
              <Box data-testid="membership-start">
                <SubmitButton label={t("signIn")} pendingLabel={t("signIn")} size="medium">
                  <LoginIcon />
                </SubmitButton>
              </Box>
            </form>
          </Stack>
        )
      )}

      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t.rich("privacy", { link: (chunks) => <Link href="/legal/privacy">{chunks}</Link> })}
      </Typography>

      {applicant && (
        <form action={signOutAction}>
          <input type="hidden" name="uiLocale" value={locale} />
          <input type="hidden" name="from" value="members" />
          <SubmitButton label={tZone("signOut")} pendingLabel={tZone("signOutPending")} variant="text" size="medium">
            <LogoutIcon />
          </SubmitButton>
        </form>
      )}
    </Container>
  );
}
