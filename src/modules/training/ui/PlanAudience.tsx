import SaveIcon from "@mui/icons-material/Save";
import VisibilityIcon from "@mui/icons-material/Visibility";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { setPlanPublishedAction } from "@/app/[locale]/members-area/training/actions";
import type { Locale } from "@/i18n/routing";
import { FOLD_GLYPH_SX, PUBLIC_FOLD_SX } from "@/shared/ui/disclosure";
import RadioField from "@/shared/ui/RadioField";
import SubmitButton from "@/shared/ui/SubmitButton";
import { sendingOfPlan } from "../plan-words";
import type { PlanCard } from "../repository";
import type { TrainingWords } from "../workout-words";
import SendButton from "./SendButton";

/**
 * Who finds a plan, as its coach chooses (§1182; the owner: «pe echipe sau individuale și să setez vizibilitatea»): whoever has its link,
 * so a team or one person, or every member, in their list. Nobody is written down as chosen: each joins by their own tick. Closed under
 * the choice in force; beside it the press that sends the link, once somebody leads the plan, for before that nobody can join.
 */
export default function PlanAudience({ plan, today, locale, t }: { plan: PlanCard; today: string; locale: Locale; t: TrainingWords }) {
  const who = plan.publishedAt === null ? "link" : "members";
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 1, mb: 1.5 }}>
      <Box component="details" sx={{ ...PUBLIC_FOLD_SX, flex: "1 1 280px", maxWidth: 640 }} data-testid="plan-audience">
        <Typography component="summary" sx={{ fontWeight: 600 }}>
          <VisibilityIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
          {t(who === "link" ? "audience.nowLink" : "audience.nowMembers")}
        </Typography>
        <Box component="form" action={setPlanPublishedAction} sx={{ display: "grid", gap: 1 }}>
          <input type="hidden" name="uiLocale" value={locale} />
          <input type="hidden" name="planId" value={plan.id} />
          <Box role="radiogroup" aria-label={t("audience.title")}>
            <RadioField name="on" value="0" defaultChecked={who === "link"}>
              {t("audience.link")}
            </RadioField>
            <RadioField name="on" value="1" defaultChecked={who === "members"}>
              {t("audience.members")}
            </RadioField>
          </Box>
          <Typography variant="body2" color="text.secondary">
            {t("audience.help", { join: t("join.action") })}
          </Typography>
          <Box>
            <SubmitButton label={t("audience.save")} pendingLabel={t("saving")} size="medium">
              <SaveIcon />
            </SubmitButton>
          </Box>
        </Box>
      </Box>
      {plan.coachStaffUserId !== null && <SendButton sending={sendingOfPlan(plan, locale, t, today)} label={t("send.action")} named={`${t("send.action")}: ${locale === "en" ? plan.titleEn : plan.titleRo}`} copiedLabel={t("send.copied")} linkLabel={t("send.link")} variant="outlined" />}
    </Box>
  );
}
