import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import PagesSubNav from "@/modules/content/pages/ui/PagesSubNav";
import { shownStatistics } from "@/modules/site-visits/shown-statistics";
import { statisticsPageState } from "@/modules/site-visits/statistics-on-site";
import SiteStatistics from "@/modules/site-visits/ui/SiteStatistics";
import { canPublishStatisticsPage, canReadContent, canReadSeo } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { confirmWords } from "@/shared/feedback/confirm-words";
import ActionForm from "@/shared/forms/ActionForm";
import GlyphButton from "@/shared/ui/GlyphButton";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import StatusChip from "@/shared/ui/StatusChip";
import { setStatisticsPagePublishedAction } from "./actions";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
};

export const dynamic = "force-dynamic";

/**
 * «Statistici» in the backoffice (§1134): a standard page like «Unelte» (§926) — its address, its words and its figures are the
 * platform's — so the screen is the page's switch, asked first (§384), and the page as a reader sees it, before and after it is on the
 * site. Published is not yet on the site: the privacy notice in force has to say that anyone may see the figures, and the host has to
 * be able to read them; the screen says which is missing.
 *
 * Read by whoever reads the club's content (§208). The figures only by who reads «Vizitatori» (`canReadSeo`), as the notice says, until
 * the page is on the site and they are everybody's. The switch is the Administrator's alone (`canPublishStatisticsPage`), which the
 * service asserts again (BR-REQ-060-01).
 */
export default async function AdminStatisticsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const actor = await requireStaff();
  if (!canReadContent(actor.role)) notFound();

  const { saved, error } = await searchParams;
  const [t, words, { published, described, readable, onSite }] = await Promise.all([getTranslations("Admin"), confirmWords(), statisticsPageState(getDb(), new Date())]);
  const shown = readable && (onSite || canReadSeo(actor.role)) ? await shownStatistics(locale) : null;
  const mayPublish = canPublishStatisticsPage(actor.role);
  const ro = getPathname({ locale: "ro", href: "/statistics" });
  const en = getPathname({ locale: "en", href: "/statistics" });

  return (
    <Stack spacing={3}>
      <PagesSubNav locale={locale} active="statistics" />

      <Box id="admin-alert" tabIndex={-1} sx={{ scrollMarginTop: 16 }}>
        {saved && <Alert severity="success">{t("saved")}</Alert>}
        {error && <Alert severity="error">{t(`errors.${error}`)}</Alert>}
      </Box>

      <Stack spacing={1}>
        <Typography variant="h2" sx={HEADING_SX.title}>
          {t("statisticsPage.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t("statisticsPage.intro")}
        </Typography>
        {onSite && (
          <Typography variant="body2">
            <MuiLink href={getPathname({ locale, href: "/statistics" })} sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
              {t("statisticsPage.viewPublic")}
            </MuiLink>
          </Typography>
        )}
        {!mayPublish && <Alert severity="info">{t("statisticsPage.readOnly")}</Alert>}
        {!described && (
          <Alert severity="info" data-testid="statistics-silent">
            {t("statisticsPage.silent")}{" "}
            <MuiLink href={getPathname({ locale, href: "/admin/legal" })} color="inherit">
              {t("statisticsPage.silentLink")}
            </MuiLink>
          </Alert>
        )}
        {!readable && (
          <Alert severity="info" data-testid="statistics-unreadable">
            {t("statisticsPage.unreadable")}
          </Alert>
        )}
      </Stack>

      <Paper variant="outlined" id="statistics-switch" sx={{ p: { xs: 1.5, sm: 2 }, scrollMarginTop: 16 }}>
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {t("statisticsPage.pageHeading")}
            </Typography>
            <StatusChip
              glyph={published ? "visible" : "hidden"}
              color={published ? "success" : "default"}
              label={published ? t("statisticsPage.pagePublished") : t("statisticsPage.pageDraft")}
            />
          </Stack>
          {/* Published and not on the site: the alert above says what it waits for. */}
          {(onSite || !published) && (
            <Typography variant="body2" color="text.secondary">
              {onSite ? t("statisticsPage.pagePublishedHelp", { ro, en }) : t("statisticsPage.pageDraftHelp")}
            </Typography>
          )}
          {mayPublish && (
            <ActionForm
              action={setStatisticsPagePublishedAction}
              confirm={
                published
                  ? {
                      title: t("statisticsPage.unpublishTitle"),
                      body: t("statisticsPage.unpublishBody"),
                      confirmLabel: t("statisticsPage.unpublish"),
                      cancelLabel: words.cancel,
                      destructive: true,
                    }
                  : {
                      title: t("statisticsPage.publishTitle"),
                      body: readable ? t(described ? "statisticsPage.publishBody" : "statisticsPage.publishBodySilent", { ro, en }) : t("statisticsPage.unreadable"),
                      confirmLabel: t("statisticsPage.publish"),
                      cancelLabel: words.cancel,
                    }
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
                {published ? t("statisticsPage.unpublish") : t("statisticsPage.publish")}
              </GlyphButton>
            </ActionForm>
          )}
        </Stack>
      </Paper>

      {shown && (
        <Stack spacing={1.5} data-testid="statistics-preview">
          <Box>
            <Typography variant="h2" sx={HEADING_SX[2]}>
              {t("statisticsPage.previewHeading")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("statisticsPage.previewHelp")}
            </Typography>
          </Box>
          <SiteStatistics locale={locale} shown={shown} />
        </Stack>
      )}
    </Stack>
  );
}
