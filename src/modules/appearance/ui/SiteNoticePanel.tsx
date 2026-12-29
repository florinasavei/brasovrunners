import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import { updateSiteNoticeAction } from "@/app/[locale]/admin/settings/appearance/actions";
import { CLUB_TIME_ZONE, formatDay } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import { noticeIn, SITE_NOTICE_FIELDS, SITE_NOTICE_MAX, SITE_NOTICE_TITLE_MAX } from "@/modules/appearance/domain/site-notice";
import type { SiteNoticeState } from "@/modules/appearance/site-notice";
import LazyRichTextEditor from "@/modules/content/rich-text/ui/LazyRichTextEditor";
import { richTextEditorLabels } from "@/modules/content/rich-text/ui/labels";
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
/** Each language's boxes, named as the service refuses them: a plain title and a rich text «Tradu cardul» already translates (§1059). */
const { title: TITLE_FIELD, body: BODY_FIELD } = SITE_NOTICE_FIELDS;
const TITLE_LABEL = { ro: "siteNotice.titleRo", en: "siteNotice.titleEn" } as const;
const TEXT_LABEL = { ro: "siteNotice.textRo", en: "siteNotice.textEn" } as const;

/** A tick box in its label, a thumb's height (the sections' ticks on «Pagina principală»). */
const TICK_SX = { display: "flex", alignItems: "center", gap: 1.25, minHeight: 44, cursor: "pointer" } as const;

/**
 * «Anunț fixat» (§1057): the notice at the top of the «Alergări» page — two ticks (on the page; open
 * rather than folded) and, a language a tab (`LocaleTabPanels`, «Tradu cardul» included), its title of
 * one line and its text in the site's rich-text editor (§1059: bold, italic, headings, lists, links), Save
 * behind the §384 confirmation. Above the form, the saved notice as the page draws it in this page's
 * language (`NoticeFold`). A fold, closed on arrival with «Pe «Alergări»» or «Oprit» on its line, like
 * every card of «Aspect»; it opens by itself after its own save. A role that may not change it reads
 * what is saved.
 */
export default async function SiteNoticePanel({ locale, state, mayEdit, openWhen }: Props) {
  const t = await getTranslations("Admin");
  const words = await confirmWords();
  const rich = richTextEditorLabels(await getTranslations("Admin.richText"));
  const { setting } = state;
  // The saved notice in this page's language, on or off: the page's own rule, read as if it were on.
  const preview = noticeIn({ ...setting, on: true }, locale);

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

      {preview && (
        <Box sx={{ mt: 1.5 }} data-testid="site-notice-preview">
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
            {t(setting.on ? "siteNotice.previewOn" : "siteNotice.previewOff")}
          </Typography>
          <NoticeFold title={preview.title} body={preview.body} open={setting.open} titleId="site-notice-preview-title" />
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
            messages={await refusalMessages({
              [TITLE_FIELD.ro]: t(TITLE_LABEL.ro),
              [TITLE_FIELD.en]: t(TITLE_LABEL.en),
              [BODY_FIELD.ro]: t(TEXT_LABEL.ro),
              [BODY_FIELD.en]: t(TEXT_LABEL.en),
            })}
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
                    <Stack spacing={1.5} sx={{ pt: 2 }}>
                      <RecallField
                        name={TITLE_FIELD[language]}
                        label={t(TITLE_LABEL[language])}
                        fullWidth
                        defaultValue={setting.title[language]}
                        helperText={t("siteNotice.titleHelp", { max: SITE_NOTICE_TITLE_MAX })}
                        slotProps={{ htmlInput: { maxLength: SITE_NOTICE_TITLE_MAX, lang: language }, inputLabel: { shrink: true } }}
                      />
                      {/* The words only (§1059): no picture, film or table on the bar, and the save refuses one a paste brought in. */}
                      <LazyRichTextEditor
                        name={BODY_FIELD[language]}
                        label={t(TEXT_LABEL[language])}
                        summary={t(TEXT_LABEL[language])}
                        emptyHint={t("siteNotice.textEmpty")}
                        initialBody={setting.body[language]}
                        accessibleSuffix={language.toUpperCase()}
                        features={{ media: false, tables: false }}
                        labels={rich}
                      />
                      <Typography variant="caption" color="text.secondary" sx={{ px: 1.75 }}>
                        {t("siteNotice.textHelp", { max: SITE_NOTICE_MAX })}
                      </Typography>
                    </Stack>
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
