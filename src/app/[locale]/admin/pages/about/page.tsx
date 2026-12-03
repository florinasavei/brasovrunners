import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { ABOUT_PAGE_FIELDS, aboutPageOnSite, aboutTextFor, readAboutPageSettings } from "@/modules/content/about/page-settings";
import { aboutRoots } from "@/modules/content/about/roots";
import PagesSubNav from "@/modules/content/pages/ui/PagesSubNav";
import LazyRichTextEditor from "@/modules/content/rich-text/ui/LazyRichTextEditor";
import { richTextEditorLabels } from "@/modules/content/rich-text/ui/labels";
import RichText from "@/modules/content/rich-text/ui/RichText";
import { canEditAboutPage, canPublishAboutPage, canReadContent } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import TranslateAllButton from "@/modules/translate/ui/TranslateAllButton";
import { confirmWords } from "@/shared/feedback/confirm-words";
import ActionForm from "@/shared/forms/ActionForm";
import { RecallHidden } from "@/shared/forms/recall";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import GlyphButton from "@/shared/ui/GlyphButton";
import GlyphSubmitButton from "@/shared/ui/GlyphSubmitButton";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import LocaleTabPanels from "@/shared/ui/LocaleTabPanels";
import StatusChip from "@/shared/ui/StatusChip";
import { saveAboutPageTextsAction, setAboutPagePublishedAction } from "./actions";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
};

export const dynamic = "force-dynamic";

const LANGUAGES = ["ro", "en"] as const;
const LABEL = {
  body: { ro: "aboutPage.bodyRo", en: "aboutPage.bodyEn" },
  roots: { ro: "aboutPage.rootsRo", en: "aboutPage.rootsEn" },
} as const;

/**
 * «Despre noi» in the backoffice (§1063; the owner, 2026-12-03: «pagina "despre noi" trebuie să fie o pagină standard … și să
 * putem avea o secțiune "rădăcini"»): a standard page like «Unelte» (§926) — its address and its title are the platform's — so
 * the screen is the page's switch, published or a draft, asked first (§384); what «Rădăcini» states by itself, read here as
 * the page prints it; and the club's two texts, a language a tab (`LocaleTabPanels`, «Tradu cardul» and «Copiază și tradu tot»
 * included), one save against the version the form was loaded with.
 *
 * Read by whoever reads the club's content (§208); the texts are the Redactor's and the Administrator's (`canEditAboutPage`),
 * the switch the Administrator's alone (`canPublishAboutPage`), each asserted again in the service (BR-REQ-060-01).
 */
export default async function AdminAboutPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const actor = await requireStaff();
  if (!canReadContent(actor.role)) notFound();

  const { saved, error } = await searchParams;
  const t = await getTranslations("Admin");
  const tAbout = await getTranslations("About");
  const words = await confirmWords();
  const [settings, roots] = await Promise.all([readAboutPageSettings(getDb()), aboutRoots(locale)]);
  const mayEdit = canEditAboutPage(actor.role);
  const mayPublish = canPublishAboutPage(actor.role);
  const published = aboutPageOnSite(settings);
  const ro = getPathname({ locale: "ro", href: "/about" });
  const en = getPathname({ locale: "en", href: "/about" });
  // The old custom page's address this page took over (migration 0233), in this screen's language when it had one there.
  const movedLocale = settings.movedFrom[locale] ? locale : settings.movedFrom.ro ? "ro" : null;
  const movedSlug = movedLocale ? settings.movedFrom[movedLocale] : null;
  const movedAddress = movedLocale && movedSlug ? getPathname({ locale: movedLocale, href: { pathname: "/pages/[slug]", params: { slug: movedSlug } } }) : null;
  const rich = richTextEditorLabels(await getTranslations("Admin.richText"));
  const messages = await refusalMessages(
    Object.fromEntries(
      (["body", "roots"] as const).flatMap((text) => LANGUAGES.map((language) => [ABOUT_PAGE_FIELDS[text][language], t(LABEL[text][language])])),
    ),
  );

  return (
    <Stack spacing={3}>
      <PagesSubNav locale={locale} active="about" />

      <Box id="admin-alert" tabIndex={-1} sx={{ scrollMarginTop: 16 }}>
        {saved && <Alert severity="success">{t("saved")}</Alert>}
        {error && <Alert severity="error">{t(`errors.${error}`)}</Alert>}
      </Box>

      <Stack spacing={1}>
        <Typography variant="h2" sx={HEADING_SX.title}>
          {t("aboutPage.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t("aboutPage.intro")}
        </Typography>
        {published && (
          <Typography variant="body2">
            <MuiLink href={getPathname({ locale, href: "/about" })} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
              {t("aboutPage.viewPublic")}
            </MuiLink>
          </Typography>
        )}
        {movedAddress && (
          <Alert severity="info" data-testid="about-moved-from">
            {t("aboutPage.movedFrom", { address: movedAddress })}
          </Alert>
        )}
        {!mayPublish && <Alert severity="info">{t("aboutPage.readOnly")}</Alert>}
      </Stack>

      {/* The page as a whole: whether it is on the site, and the switch that puts it there — «Unelte»'s. */}
      <Paper variant="outlined" id="about-page" sx={{ p: { xs: 1.5, sm: 2 }, scrollMarginTop: 16 }}>
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {t("aboutPage.pageHeading")}
            </Typography>
            <StatusChip glyph={published ? "visible" : "hidden"} color={published ? "success" : "default"} label={published ? t("aboutPage.pagePublished") : t("aboutPage.pageDraft")} />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {published ? t("aboutPage.pagePublishedHelp", { ro, en }) : t("aboutPage.pageDraftHelp")}
          </Typography>
          {mayPublish && (
            <ActionForm
              action={setAboutPagePublishedAction}
              confirm={
                published
                  ? { title: t("aboutPage.unpublishTitle"), body: t("aboutPage.unpublishBody"), confirmLabel: t("aboutPage.unpublish"), cancelLabel: words.cancel, destructive: true }
                  : { title: t("aboutPage.publishTitle"), body: t("aboutPage.publishBody", { ro, en }), confirmLabel: t("aboutPage.publish"), cancelLabel: words.cancel }
              }
            >
              <input type="hidden" name="uiLocale" value={locale} />
              <input type="hidden" name="published" value={published ? "false" : "true"} />
              <GlyphButton
                icon={published ? "unpublish" : "publish"}
                type="submit"
                variant={published ? "outlined" : "contained"}
                color={published ? "warning" : "primary"}
                sx={{ minHeight: 44 }}
              >
                {published ? t("aboutPage.unpublish") : t("aboutPage.publish")}
              </GlyphButton>
            </ActionForm>
          )}
        </Stack>
      </Paper>

      {/* What «Rădăcini» states by itself, as the page prints it in this language: the association's records, no box. */}
      <Paper variant="outlined" id="about-roots-facts" sx={{ p: { xs: 1.5, sm: 2 }, scrollMarginTop: 16 }} data-testid="about-roots-facts-card">
        <Stack spacing={1.5}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {t("aboutPage.factsHeading")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t("aboutPage.factsHelp")}
          </Typography>
          {roots.statement && <Typography variant="body2">{roots.statement}</Typography>}
          <Box component="dl" sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "max-content minmax(0, 1fr)" }, columnGap: 2, rowGap: 0.5, m: 0 }}>
            {roots.facts.map((fact) => (
              <Fragment key={fact.key}>
                <Typography component="dt" variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                  {tAbout(`facts.${fact.key}`)}
                </Typography>
                <Typography component="dd" variant="body2" sx={{ m: 0, overflowWrap: "anywhere" }}>
                  {fact.href ? (
                    <>
                      <MuiLink href={fact.href} target="_blank" rel="noopener noreferrer">
                        {fact.value}
                      </MuiLink>
                      {fact.note && `, ${fact.note}`}
                    </>
                  ) : (
                    fact.value
                  )}
                </Typography>
              </Fragment>
            ))}
          </Box>
          {/* How the club began, as the page lists it under the facts: the club's file, each step with the page that shows it. */}
          {roots.origins.length > 0 && (
            <Box data-testid="about-origins-card">
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {tAbout("originsTitle")}
              </Typography>
              <Box component="ol" sx={{ m: 0, pl: 2.5 }}>
                {roots.origins.map((step) => (
                  <Typography component="li" variant="body2" key={`${step.on} ${step.url ?? step.text}`} sx={{ overflowWrap: "anywhere" }}>
                    <time dateTime={step.on}>{step.day}</time>:{" "}
                    {step.url ? (
                      <>
                        <MuiLink href={step.url} target="_blank" rel="noopener noreferrer">
                          {step.text}
                        </MuiLink>{" "}
                        ({step.source})
                      </>
                    ) : (
                      step.text
                    )}
                    {step.quote && (
                      <Typography component="blockquote" cite={step.url ?? undefined} variant="body2" color="text.secondary" sx={{ m: 0, fontStyle: "italic" }}>
                        {step.quote}
                      </Typography>
                    )}
                  </Typography>
                ))}
              </Box>
            </Box>
          )}
        </Stack>
      </Paper>

      {/* The club's two texts: the page's own on top, «Rădăcini» under the facts. */}
      <Paper variant="outlined" id="about-texts" sx={{ p: { xs: 1.5, sm: 2 }, scrollMarginTop: 16 }}>
        <Stack spacing={1.5}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {t("aboutPage.textsHeading")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t("aboutPage.textsHelp")}
          </Typography>
          {mayEdit ? (
            <ActionForm
              action={saveAboutPageTextsAction}
              messages={messages}
              confirm={published ? { title: t("aboutPage.saveTitle"), body: t("aboutPage.saveBody"), confirmLabel: t("aboutPage.save"), cancelLabel: words.cancel } : undefined}
              data-testid="about-texts-form"
            >
              <input type="hidden" name="uiLocale" value={locale} />
              <RecallHidden name="expectedVersion" value={settings.version} />
              <Stack spacing={2}>
                {/* «Copiază și tradu tot: RO → EN» (§464, §482): once, at the top — both texts' English boxes. */}
                <TranslateAllButton />
                <LocaleTabPanels
                  idPrefix="about-texts"
                  translateCard
                  panels={LANGUAGES.map((language) => ({
                    locale: language,
                    label: t(`aboutPage.language.${language}`),
                    content: (
                      <Stack spacing={2} sx={{ pt: 2 }}>
                        {(["body", "roots"] as const).map((text) => (
                          <LazyRichTextEditor
                            key={text}
                            name={ABOUT_PAGE_FIELDS[text][language]}
                            label={t(LABEL[text][language])}
                            summary={t(LABEL[text][language])}
                            emptyHint={t(text === "body" ? "aboutPage.bodyEmpty" : "aboutPage.rootsEmpty")}
                            initialBody={settings[text][language]}
                            accessibleSuffix={language.toUpperCase()}
                            features={{ media: true, tables: true }}
                            labels={rich}
                          />
                        ))}
                      </Stack>
                    ),
                  }))}
                />
                <Box>
                  <GlyphSubmitButton label={t("aboutPage.save")} pendingLabel={t("aboutPage.saving")} icon="save" size="medium" />
                </Box>
              </Stack>
            </ActionForm>
          ) : (
            // A reader of the club's content sees what is saved, in this page's language, as the site draws it.
            <Stack spacing={1.5} data-testid="about-texts-read-only">
              {(["body", "roots"] as const).map((text) => {
                const doc = aboutTextFor(settings, text, locale);
                return (
                  <Box key={text}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t(LABEL[text][locale])}
                    </Typography>
                    {doc ? (
                      <RichText body={doc} pictures="prose" />
                    ) : (
                      <Typography variant="body2" color="text.secondary">
                        {t(text === "body" ? "aboutPage.bodyEmpty" : "aboutPage.rootsEmpty")}
                      </Typography>
                    )}
                  </Box>
                );
              })}
            </Stack>
          )}
        </Stack>
      </Paper>
    </Stack>
  );
}
