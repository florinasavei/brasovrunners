import CardMembershipIcon from "@mui/icons-material/CardMembership";
import LoginIcon from "@mui/icons-material/Login";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { signIn } from "@/auth";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { DEV_IDENTITIES, isDevStaffSwitcherEnabled } from "@/modules/staff-identity/dev-switcher";
import { landingFor, signInBackOf, signInTargetOf, stoppedSignInOf, TEAM_AT_MEMBERS_DOOR } from "@/modules/staff-identity/domain/landing";
import { ENTRA_PROVIDER_ID, membersSignInByEntra } from "@/modules/staff-identity/members-sign-in";
import { getCurrentAccount, getCurrentApplicant } from "@/modules/staff-identity/session";
import { getDb } from "@/db/client";
import { membershipRequestsOpen } from "@/modules/membership/gate";
import ButtonLink from "@/shared/ui/ButtonLink";
import { env } from "@/shared/config/env";
import { signInAsDevIdentityAction } from "../admin/actions";
import { STAFF_ROLE_LABEL } from "@/modules/staff-identity/domain/staff-labels";
import { DENSITY } from "@/theme/density";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string; to?: string; back?: string; slug?: string }>;
};

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/**
 * Sign-in — for the team, and since §524 for the club's members.
 *
 * `STAFF_AUTH_MODE=provider` renders the real thing: a single button that hands off to
 * Zitadel through Auth.js (AGENTS.md §13.1, DECISIONS.md §26). `dev-switcher` keeps the
 * synthetic, password-free identities for local and test. Anything else — the safe default
 * for an environment nobody has turned sign-in on for — says so plainly rather than showing a
 * form that cannot work.
 *
 * It sits outside `/admin` on purpose. Inside, the backoffice layout would redirect an
 * anonymous visitor here, and here would redirect them back.
 *
 * One page for both, with the members' words when «Beneficiile membrilor» sent the visitor
 * (`?to=members`, a closed set: `domain/landing.ts`). Where the sign-in lands is the same rule for
 * both mechanisms: the page the person came from, and a member always the members' zone.
 *
 * A sign-in that stopped comes back here too (§1170): one sentence whatever the cause, so the page never says whether an address
 * is on the list (AGENTS.md §13.1) — except to a colleague at the members' door, who has just proved theirs and is shown the team's.
 */
export default async function SignInPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const { error, to, back: backTo, slug: backSlug } = await searchParams;
  if (error && to === undefined) {
    // Auth.js names neither the language nor the door: they are read from where the sign-in was to land.
    const jar = await cookies();
    const stopped = stoppedSignInOf((jar.get("__Secure-authjs.callback-url") ?? jar.get("authjs.callback-url"))?.value);
    if (stopped) redirect(getPathname({ locale: stopped.locale, href: { pathname: "/sign-in", query: { to: stopped.target, error } } }));
  }
  const target = signInTargetOf(to);
  // The volunteers' page of an event the visitor came from (§820): a closed way back, never a path from the address.
  const back = signInBackOf(backTo, backSlug);
  const backHref = back ? ({ pathname: "/events/[slug]/volunteers", params: { slug: back.slug } } as const) : null;

  // Already signed in: there is nothing to do here, and a sign-in button shown to somebody who
  // is signed in is how a redirect loop starts. A member asks the account, not the staff session
  // (§524): the backoffice would send them back here, and here back to it.
  const account = await getCurrentAccount();
  if (account) redirect(getPathname({ locale, href: backHref ?? landingFor(account.role, target) }));

  // Signed in to ask for membership (§1165): their request, never the sign-in button again.
  if (await getCurrentApplicant()) redirect(getPathname({ locale, href: "/members-area/join" }));

  const t = await getTranslations("Admin");
  const forMembers = target === "members";
  // The members' own door (§1160): Entra, once configured and named by the notice in force; Zitadel until then, for both.
  const membersAtEntra = env.STAFF_AUTH_MODE === "provider" && (await membersSignInByEntra(getDb(), new Date()));
  // A colleague sent back from the members' door: the page's one button is the team's.
  const team = forMembers && membersAtEntra && error === TEAM_AT_MEMBERS_DOOR;
  const membersDoor = forMembers && membersAtEntra && !team;
  const mayAsk = membersDoor && (await membershipRequestsOpen(getDb(), new Date()));
  const provider = membersDoor ? ENTRA_PROVIDER_ID : "zitadel";

  return (
    <Container id="main" component="main" maxWidth="sm" sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      <Typography variant="h1" sx={{ fontSize: { xs: "1.5rem", sm: "2rem" }, mb: 2 }}>
        {forMembers ? t("signIn.membersTitle") : t("signIn.title")}
      </Typography>
      {forMembers && !team && (
        <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
          {membersAtEntra ? t("signIn.membersCodeLead") : t("signIn.membersLead")}
        </Typography>
      )}

      {error && (
        <Alert severity={team ? "info" : "warning"} sx={{ mb: 2 }} data-testid="sign-in-stopped">
          {team ? t("signIn.teamHere") : t("signIn.stopped")}
        </Alert>
      )}

      {env.STAFF_AUTH_MODE === "provider" ? (
        <>
          <form
            action={async () => {
              "use server";
              // Back where the person came from, in the language the sign-in page was opened in.
              // Without `redirectTo`, Auth.js returns the visitor to this page, which then sends them
              // to Zitadel again — a signed-in visitor looking at a sign-in button. A member sent to
              // `/admin` is passed on to the members' zone by its layout (§524).
              await signIn(provider, { redirectTo: getPathname({ locale, href: backHref ?? (target === "members" ? "/members-area" : "/admin") }) });
            }}
          >
            <Button type="submit" variant="contained" fullWidth sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
              <LoginIcon aria-hidden="true" sx={glyphSx("medium")} />
              {team ? t("signIn.teamAction") : t("signIn.action")}
            </Button>
            {mayAsk && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                {t("signIn.noAccountYet")}{" "}
                <ButtonLink href="/members-area/join" variant="text" size="small" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }} data-testid="sign-in-ask">
                  <CardMembershipIcon aria-hidden="true" sx={glyphSx("small")} />
                  {(await getTranslations("Members"))("ask")}
                </ButtonLink>
              </Typography>
            )}
            {/* The team's page points a member to theirs (§1160): Zitadel would refuse them now. */}
            {!forMembers && membersAtEntra && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                {t("signIn.membersElsewhere")}{" "}
                <Button
                  component="a"
                  href={getPathname({ locale, href: { pathname: "/sign-in", query: { to: "members" } } })}
                  variant="text"
                  size="small"
                  sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}
                >
                  <LoginIcon aria-hidden="true" sx={glyphSx("small")} />
                  {t("signIn.membersElsewhereAction")}
                </Button>
              </Typography>
            )}
          </form>
          {/* And the members' page points a colleague to theirs (§1170): it lands in the same place. */}
          {membersDoor && (
            <form
              action={async () => {
                "use server";
                await signIn("zitadel", { redirectTo: getPathname({ locale, href: backHref ?? "/members-area" }) });
              }}
            >
              <Typography variant="body2" color="text.secondary" component="div" sx={{ mt: 1 }}>
                {t("signIn.teamElsewhere")}{" "}
                <Button type="submit" variant="text" size="small" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }} data-testid="sign-in-team">
                  <LoginIcon aria-hidden="true" sx={glyphSx("small")} />
                  {t("signIn.teamAction")}
                </Button>
              </Typography>
            </form>
          )}
        </>
      ) : isDevStaffSwitcherEnabled() ? (
        <Stack spacing={2}>
          <Alert severity="warning">{t("signIn.developmentOnly")}</Alert>

          {DEV_IDENTITIES.map((identity) => (
            <form action={signInAsDevIdentityAction} key={identity.key}>
              <input type="hidden" name="uiLocale" value={locale} />
              <input type="hidden" name="identity" value={identity.key} />
              <input type="hidden" name="to" value={target} />
              {back && <input type="hidden" name="back" value={back.page} />}
              {back && <input type="hidden" name="slug" value={back.slug} />}
              <Button type="submit" variant="outlined" fullWidth sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
                <LoginIcon aria-hidden="true" sx={glyphSx("medium")} />
                {identity.displayName} · {STAFF_ROLE_LABEL[identity.role]}
              </Button>
            </form>
          ))}
        </Stack>
      ) : (
        <Alert severity="info">{t("signIn.unavailable")}</Alert>
      )}
    </Container>
  );
}
