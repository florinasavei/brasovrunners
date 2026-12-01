import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import { updateSiteNoticeAction } from "@/app/[locale]/admin/settings/appearance/actions";
import { CLUB_TIME_ZONE, formatDay } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import { SITE_NOTICE_MAX } from "@/modules/appearance/domain/site-notice";
import type { SiteNoticeState } from "@/modules/appearance/site-notice";
import ActionForm from "@/shared/forms/ActionForm";
import RecallField, { RecallCheckbox } from "@/shared/forms/recall";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import { confirmWords } from "@/shared/feedback/confirm-words";
import GlyphSubmitButton from "@/shared/ui/GlyphSubmitButton";
import type { FoldOpenWhen } from "@/shared/ui/fold";
import LocaleTabPanels from "@/shared/ui/LocaleTabPanels";
import Panel from "@/shared/ui/Panel";
import { NoticeFold } from "@/shared/ui/SiteNotice";

type Props = {
  locale: Locale;
  state: SiteNoticeState;
  /** Administrator only (§450); the action and the service refuse anybody else. */
  mayEdit: boolean;
  /** Why the fold opens on arrival (§336). */
  openWhen?: FoldOpenWhen;
};

const LANGUAGES = ["ro", "en"] as const;
/** Each language's box: a pair «Tradu cardul» already translates (`translate/domain/fields.ts`), named as the service refuses them. */
const TEXT_FIELD = { ro: "bodyRo", en: "bodyEn" } as const;
const TEXT_LABEL = { ro: "siteNotice.textRo", en: "siteNotice.textEn" } as const;

/** A tick box in its label, a thumb's height (the sections' ticks on «Pagina principală»). */
const TICK_SX = { display: "flex", alignItems: "center", gap: 1.25, minHeight: 44, cursor: "pointer" } as const;

/**
 * «Anunț fixat» (§1057): the notice at the top of the «Alergări» page — two ticks (on the page; open
 * rather than folded) and its words, a language a tab (`LocaleTabPanels`, «Tradu cardul» included),
 * Save behind the §384 confirmation. Above the form, the saved notice as the page draws it in this
 * page's language (`NoticeFold`). A fold, closed on arrival with «Pe «Alergări»» or «Oprit» on its
 * line, like every card of «Aspect»; it opens by itself after its own save. A role that may not
 * change it reads what is saved.
 */
export default async function SiteNoticePanel({ locale, state, mayEdit, openWhen }: Props) {
  const t = await getTranslations("Admin");
  const words = await confirmWords();
  const { setting } = state;
  const preview = setting.text[locale].trim();

  return (
    <Panel
      glyph="notices"
      collapsible
      title={t("siteNotice.title")}
      aside={t(setting.on ? "siteNotice.asideOn" : "siteNotice.asideOff")}
      intro={t("siteNotice.intro")}
      introMore={t("siteNotice.introMore")}
      id="site-notice"
      data-testid="site-notice-panel"
      openWhen={openWhen}
    >
      {state.updatedAt && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
          {t("siteNotice.updatedAt", {
            when: formatDay(state.updatedAt, { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true, position: "inline" }),
          })}
        </Typography>
      )}

      {preview !== "" && (
        <Box sx={{ mt: 1.5 }} data-testid="site-notice-preview">
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
            {t(setting.on ? "siteNotice.previewOn" : "siteNotice.previewOff")}
          </Typography>
          <NoticeFold text={preview} open={setting.open} titleId="site-notice-preview-title" />
        </Box>
      )}

      {!mayEdit ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          {t("siteNotice.readOnly")}
        </Typography>
      ) : (
        <Box sx={{ mt: 1.5 }}>
          <ActionForm
            action={updateSiteNoticeAction}
            messages={await refusalMessages({ bodyRo: t(TEXT_LABEL.ro), bodyEn: t(TEXT_LABEL.en) })}
            confirm={{
              title: t("confirm.siteNoticeTitle"),
              body: t("confirm.siteNoticeBody"),
              confirmLabel: t("siteNotice.save"),
              cancelLabel: words.cancel,
            }}
            scope="siteNotice"
            data-testid="site-notice-form"
          >
            <input type="hidden" name="uiLocale" value={locale} />
            <Stack spacing={1.5}>
              <Box>
                <Box component="label" sx={TICK_SX} data-testid="site-notice-on">
                  <RecallCheckbox name="on" defaultChecked={setting.on} style={{ width: 20, height: 20, flexShrink: 0 }} />
                  <Typography component="span" variant="body2" sx={{ fontWeight: 500 }}>
                    {t("siteNotice.on")}
                  </Typography>
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                  {t("siteNotice.onHelp")}
                </Typography>
              </Box>
              <Box>
                <Box component="label" sx={TICK_SX} data-testid="site-notice-open">
                  <RecallCheckbox name="open" defaultChecked={setting.open} style={{ width: 20, height: 20, flexShrink: 0 }} />
                  <Typography component="span" variant="body2" sx={{ fontWeight: 500 }}>
                    {t("siteNotice.open")}
                  </Typography>
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                  {t("siteNotice.openHelp")}
                </Typography>
              </Box>
              <LocaleTabPanels
                idPrefix="site-notice"
                translateCard
                panels={LANGUAGES.map((language) => ({
                  locale: language,
                  label: t(`siteNotice.language.${language}`),
                  content: (
                    <RecallField
                      name={TEXT_FIELD[language]}
                      label={t(TEXT_LABEL[language])}
                      fullWidth
                      multiline
                      minRows={8}
                      defaultValue={setting.text[language]}
                      helperText={t("siteNotice.textHelp", { max: SITE_NOTICE_MAX })}
                      slotProps={{ htmlInput: { maxLength: SITE_NOTICE_MAX, lang: language }, inputLabel: { shrink: true } }}
                    />
                  ),
                }))}
              />
              <Box>
                <GlyphSubmitButton label={t("siteNotice.save")} pendingLabel={t("siteNotice.saving")} icon="save" />
              </Box>
            </Stack>
          </ActionForm>
        </Box>
      )}
    </Panel>
  );
}
