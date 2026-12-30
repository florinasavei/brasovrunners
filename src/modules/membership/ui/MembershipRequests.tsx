import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import { approveMembershipAction, declineMembershipAction } from "@/app/[locale]/admin/staff/membership-actions";
import type { MembershipRequest } from "@/db/schema/membership-requests";
import { CLUB_TIME_ZONE, formatDateInWords } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import MemberTierSelect, { type TierChoice } from "@/modules/content/member-tiers/ui/MemberTierSelect";
import { confirmWords } from "@/shared/feedback/confirm-words";
import ActionForm from "@/shared/forms/ActionForm";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import GlyphSubmitButton from "@/shared/ui/GlyphSubmitButton";
import Panel from "@/shared/ui/Panel";
import { ROW_SX } from "@/shared/ui/row-fold";

/**
 * «Cereri de membru» on «Echipa» (§1165): who asked, the oldest first, with what they wrote and the level they picked, and the
 * two answers. The page asked the Administrator's door; both presses ask it again. Nothing is drawn while nobody waits.
 */
export default async function MembershipRequests({ locale, requests, tiers }: { locale: Locale; requests: readonly MembershipRequest[]; tiers: readonly TierChoice[] }) {
  if (requests.length === 0) return null;
  const t = await getTranslations("Admin");
  const words = await confirmWords();
  const boxes = await refusalMessages({ tierId: t("staff.memberTier") });
  return (
    <Panel glyph="members" title={t("staff.requests.title")} id="membership-requests" data-testid="membership-requests">
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {requests.map((request) => {
          const asked = tiers.find((tier) => tier.id === request.memberTierId);
          const to = { name: request.displayName, address: request.email };
          const ids = (
            <>
              <input type="hidden" name="uiLocale" value={locale} />
              <input type="hidden" name="requestId" value={request.id} />
            </>
          );
          return (
            <Box component="li" key={request.id} sx={{ ...ROW_SX, py: 1.5 }} data-testid="membership-request">
              <Typography sx={{ overflowWrap: "anywhere" }}>
                <Box component="span" sx={{ fontWeight: 600 }}>
                  {request.displayName}
                </Box>
                {" · "}
                {request.email}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t("staff.requests.sentOn", { day: formatDateInWords(request.createdAt, { locale, timeZone: CLUB_TIME_ZONE }) })}
                {tiers.length > 0 && ` · ${asked ? t("staff.requests.asked", { tier: asked.name }) : t("staff.requests.askedNone")}`}
              </Typography>
              {request.about && (
                <Typography variant="body1" sx={{ my: 1, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
                  {request.about}
                </Typography>
              )}
              <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 1, mt: 1 }}>
                <ActionForm
                  action={approveMembershipAction}
                  messages={boxes}
                  confirm={{
                    title: t("staff.requests.approveTitle"),
                    body: t("staff.requests.approveBody", { name: request.displayName }),
                    ...words.mail({ to, type: "MEMBERSHIP_APPROVED", optOut: true }),
                    confirmLabel: t("staff.requests.approve"),
                    cancelLabel: words.cancel,
                  }}
                  data-testid="membership-approve"
                >
                  {ids}
                  <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                    {tiers.length > 0 && (
                      <MemberTierSelect
                        tiers={tiers}
                        noneLabel={t("staff.memberTierNone")}
                        hiddenOption={(name) => t("staff.memberTierHiddenOption", { name })}
                        keepId={request.memberTierId}
                        id={`membership-tier-${request.id}`}
                        label={t("staff.memberTier")}
                        defaultValue={request.memberTierId ?? ""}
                        size="small"
                        sx={{ minWidth: 150 }}
                      />
                    )}
                    <GlyphSubmitButton label={t("staff.requests.approve")} pendingLabel={t("staff.requests.approving")} icon="approve" />
                  </Stack>
                </ActionForm>
                <ActionForm
                  action={declineMembershipAction}
                  confirm={{
                    title: t("staff.requests.declineTitle"),
                    body: t("staff.requests.declineBody", { name: request.displayName }),
                    ...words.mail({ to, type: "MEMBERSHIP_DECLINED", optOut: true }),
                    confirmLabel: t("staff.requests.decline"),
                    cancelLabel: words.cancel,
                    destructive: true,
                  }}
                  data-testid="membership-decline"
                >
                  {ids}
                  <GlyphSubmitButton label={t("staff.requests.decline")} pendingLabel={t("staff.requests.declining")} icon="dismiss" variant="outlined" color="error" />
                </ActionForm>
              </Stack>
            </Box>
          );
        })}
      </Box>
    </Panel>
  );
}
