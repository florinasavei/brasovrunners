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
import { catalogueOf } from "@/i18n/catalogue";
import { getPathname } from "@/i18n/navigation";
import { type Locale, routing } from "@/i18n/routing";
import { ABOUT_PAGE_TITLE_BOXES, ABOUT_TITLE_MAX, type AboutBox, aboutBoxName } from "@/modules/content/about/fields";
import { type AboutSection, aboutFileText, aboutPageOnSite, aboutSectionTitle, readAboutPageSettings } from "@/modules/content/about/page-settings";
import { type AboutRoots, aboutRoots } from "@/modules/content/about/roots";
import { timelineOf } from "@/modules/content/about/timeline";
import PagesSubNav from "@/modules/content/pages/ui/PagesSubNav";
import { hasRichTextContent, richTextToPlainText } from "@/modules/content/rich-text/domain/schema";
import LazyRichTextEditor from "@/modules/content/rich-text/ui/LazyRichTextEditor";
import { richTextEditorLabels } from "@/modules/content/rich-text/ui/labels";
import RichText from "@/modules/content/rich-text/ui/RichText";
import { canEditAboutPage, canPublishAboutPage, canReadContent } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import TranslateAllButton from "@/modules/translate/ui/TranslateAllButton";
import { confirmWords } from "@/shared/feedback/confirm-words";
import type { ConfirmSpec } from "@/shared/feedback/notice";
import ActionForm from "@/shared/forms/ActionForm";
import RecallField, { RecallHidden } from "@/shared/forms/recall";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import { ACTION_ICONS } from "@/shared/ui/action-icons";
import CheckboxField from "@/shared/ui/CheckboxField";
import GlyphButton from "@/shared/ui/GlyphButton";
import GlyphSubmitButton from "@/shared/ui/GlyphSubmitButton";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import LocaleTabPanels from "@/shared/ui/LocaleTabPanels";
import Panel from "@/shared/ui/Panel";
import QuietHelp from "@/shared/ui/QuietHelp";
import { FACTS_SX, PENCIL_SX, ROW_SX, SUMMARY_SX } from "@/shared/ui/row-fold";
import StatusChip from "@/shared/ui/StatusChip";
import { saveAboutPageAction, setAboutPagePublishedAction } from "./actions";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
};

export const dynamic = "force-dynamic";

type Words = Awaited<ReturnType<typeof getTranslations<"Admin">>>;
type AboutWords = Awaited<ReturnType<typeof getTranslations<"About">>>;
type RichLabels = ReturnType<typeof richTextEditorLabels>;

/** The pencil at the end of a section's line: the edit verb's glyph, by name (§318). */
const PencilIcon = ACTION_ICONS.edit;

/** A card's two languages, as the tabs draw them. */
const LANGUAGES = [
  { locale: "ro", suffix: "Ro" },
  { locale: "en", suffix: "En" },
] as const;

/** A line's first words, cut on a word within `max` characters. */
function excerpt(words: string, max = 60): string {
  if (words.length <= max) return words;
  const cut = words.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * What a section is called on this screen, in its language: its title; else, for a text, its first line; for the facts,
 * «Rădăcini», as the page names them.
 */
function sectionName(section: AboutSection, locale: Locale, fallback: { roots: string; untitled: string }): string {
  const title = aboutSectionTitle(section, locale);
  if (title) return title;
  if (section.kind === "facts") return fallback.roots;
  const first = (language: Locale) =>
    richTextToPlainText(section.body[language])
      .split("\n")
      .find((line) => line.trim() !== "")
      ?.trim();
  const words = first(locale) ?? first(locale === "ro" ? "en" : "ro");
  return words ? excerpt(words) : fallback.untitled;
}

/**
 * «Despre noi» in the backoffice (§1063), in sections since §1065 (the owner, 2026-12-04: «vreau ca la această pagină "despre noi"
 * să fie gen secțiuni, poate editabile cu rich text ca să putem modifica orice oricând»): a standard page like «Unelte» (§926) —
 * its address is the platform's — so the screen is the page's switch, published or a draft, asked first (§384), then the page's
 * **one form** (§28), «Întrebări frecvente»'s (§525): «Copiază și tradu tot: RO → EN» at the top (§482), the page's own title
 * (§1071), every section as a row in the page's order, «Adaugă o secțiune» for a new one, and one save.
 *
 * Each section is the house's row fold (§842, `shared/ui/row-fold.ts`): its line is its number and its name — the title, else its
 * first words —, «Ascunsă» while it is off the site, «Fără engleză» should a language be missing, the pencil; a press opens a
 * Română | English strip with «Tradu cardul» (§514): the title, optional, and the text in the site's editor — words, links,
 * pictures, films, tables. The facts' row has no text box: the site writes it, so the row shows what it says and takes a title
 * alone. Under the strip the arrows (the save's own buttons, so a move keeps every word typed), «Pe site» for the Administrator,
 * and «Șterge la salvare» last, which the facts' row has not: it has, for the Administrator, «Transformă în text la salvare»
 * (§1071), its words made a text of the club's under it, the card off the site. A save that puts a section on the site, takes one
 * off or deletes
 * one asks first, naming it (§384); while the page is published, any other save asks too, as its words reach the site at once.
 *
 * Read by whoever reads the club's content (§208); the words are the Redactor's and the Administrator's (`canEditAboutPage`),
 * «Pe site» and the page's switch the Administrator's alone (`canPublishAboutPage`, §201), each asserted again in the service
 * (BR-REQ-060-01).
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
  const mayShow = canPublishAboutPage(actor.role);
  const published = aboutPageOnSite(settings);
  const sections = settings.sections;
  // The saved sections whose text the club's file writes (§1087): «Cronologie» and «În presă», whose «Textul vine din fișierul
  // clubului» follows it, a tick that stays (§1102).
  const fromFileIds = new Set(sections.flatMap((section) => (section.kind === "text" && aboutFileText(section.id) ? [section.id] : [])));
  const ro = getPathname({ locale: "ro", href: "/about" });
  const en = getPathname({ locale: "en", href: "/about" });
  // The old custom page's address this page took over (migration 0233), in this screen's language when it had one there.
  const movedLocale = settings.movedFrom[locale] ? locale : settings.movedFrom.ro ? "ro" : null;
  const movedSlug = movedLocale ? settings.movedFrom[movedLocale] : null;
  const movedAddress = movedLocale && movedSlug ? getPathname({ locale: movedLocale, href: { pathname: "/pages/[slug]", params: { slug: movedSlug } } }) : null;
  const rich = richTextEditorLabels(await getTranslations("Admin.richText"));
  const fallback = { roots: tAbout("rootsTitle"), untitled: t("aboutPage.untitled") };
  const nameOf = (section: AboutSection) => sectionName(section, locale, fallback);

  // The refusal summary's words, by each card's own boxes, so a link names the section's number.
  const labels: Record<string, string> = {};
  for (let index = 0; index <= sections.length; index += 1) {
    const n = ` · ${index + 1}`;
    labels[aboutBoxName(index, "titleRo")] = `${t("aboutPage.titleRo")}${n}`;
    labels[aboutBoxName(index, "titleEn")] = `${t("aboutPage.titleEn")}${n}`;
    labels[aboutBoxName(index, "bodyRoBody")] = `${t("aboutPage.bodyRo")}${n}`;
    labels[aboutBoxName(index, "bodyEnBody")] = `${t("aboutPage.bodyEn")}${n}`;
    labels[aboutBoxName(index, "remove")] = `${t("aboutPage.remove")}${n}`;
  }
  labels[ABOUT_PAGE_TITLE_BOXES.ro] = t("aboutPage.pageTitleRo");
  labels[ABOUT_PAGE_TITLE_BOXES.en] = t("aboutPage.pageTitleEn");
  const messages = await refusalMessages(labels);
  // The platform's title, which an empty pair of boxes leaves the page (§1071).
  const platformTitle = { ro: catalogueOf("ro").About.title, en: catalogueOf("en").About.title };

  // Ask first for what reaches the site (§384): a deletion, a section taken off, one put on — and, while the page is published,
  // any save, whose words appear at once. The first question that holds is the one asked.
  const confirm: ConfirmSpec[] = [];
  // «Transformă în text la salvare» (§1071) first: the card's words become a text in its place, the card off the site.
  if (mayShow) {
    sections.forEach((section, index) => {
      if (section.kind !== "facts") return;
      confirm.push({
        title: t("aboutPage.toTextTitle", { section: nameOf(section) }),
        body: t("aboutPage.toTextBody"),
        confirmLabel: t("aboutPage.toTextConfirm"),
        cancelLabel: words.cancel,
        when: [{ field: aboutBoxName(index, "toText"), equals: "on" }],
      });
    });
  }
  // «Textul vine din fișierul clubului» ticked on a section the club wrote (§1087): what was written in it goes, so it asks — a
  // deletion's own; not on one that follows the file already (§1102), whose tick stays on at every save and loses nothing.
  sections.forEach((section, index) => {
    if (!fromFileIds.has(section.id) || (section.kind === "text" && section.followsFile)) return;
    confirm.push({
      title: t("aboutPage.fromFileTitle", { section: nameOf(section) }),
      body: t("aboutPage.fromFileBody"),
      confirmLabel: t("aboutPage.fromFileConfirm"),
      cancelLabel: words.cancel,
      destructive: true,
      when: [
        { field: aboutBoxName(index, "fromFile"), equals: "on" },
        { field: aboutBoxName(index, "remove"), notEquals: "on" },
      ],
    });
  });
  sections.forEach((section, index) => {
    if (section.kind === "text" && (!section.visible || mayShow)) {
      confirm.push({
        title: t("aboutPage.deleteTitle", { section: nameOf(section) }),
        body: t("aboutPage.deleteBody"),
        confirmLabel: t("aboutPage.deleteConfirm"),
        cancelLabel: words.cancel,
        destructive: true,
        when: [{ field: aboutBoxName(index, "remove"), equals: "on" }],
      });
    }
  });
  if (mayShow) {
    sections.forEach((section, index) => {
      const name = nameOf(section);
      confirm.push(
        section.visible
          ? {
              title: t("aboutPage.hideTitle", { section: name }),
              body: t("aboutPage.hideBody"),
              confirmLabel: t("aboutPage.hideConfirm"),
              cancelLabel: words.cancel,
              destructive: true,
              when: [
                { field: aboutBoxName(index, "visible"), notEquals: "on" },
                { field: aboutBoxName(index, "remove"), notEquals: "on" },
              ],
            }
          : {
              title: t("aboutPage.showTitle", { section: name }),
              body: t("aboutPage.showBody"),
              confirmLabel: t("aboutPage.showConfirm"),
              cancelLabel: words.cancel,
              when: [
                { field: aboutBoxName(index, "visible"), equals: "on" },
                { field: aboutBoxName(index, "remove"), notEquals: "on" },
              ],
            },
      );
    });
    // The spare card asks once «Pe site» is ticked on it: left empty, it saves nothing.
    confirm.push({
      title: t("aboutPage.showTitle", { section: t("aboutPage.newHeading") }),
      body: t("aboutPage.showBody"),
      confirmLabel: t("aboutPage.showConfirm"),
      cancelLabel: words.cancel,
      when: [{ field: aboutBoxName(sections.length, "visible"), equals: "on" }],
    });
  }
  if (published) confirm.push({ title: t("aboutPage.saveTitle"), body: t("aboutPage.saveBody"), confirmLabel: t("aboutPage.save"), cancelLabel: words.cancel });

  const rowProps = { count: sections.length, words: t, tAbout, rich, mayShow, roots, rootsTitle: tAbout("rootsTitle") };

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
        {!mayEdit && <Alert severity="info">{t("aboutPage.readOnly")}</Alert>}
        {mayEdit && !mayShow && <Alert severity="info">{t("aboutPage.showIsAdmin")}</Alert>}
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
          {mayShow && (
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

      {mayEdit ? (
        <ActionForm action={saveAboutPageAction} messages={messages} confirm={confirm} data-testid="about-page-form">
          <input type="hidden" name="uiLocale" value={locale} />
          <RecallHidden name="expectedVersion" value={settings.version} />
          {/*
            The form's default button, first in tree order: Enter in a box presses the first submit button, and without this one
            that was card 1's ↓ — a move nobody asked for. Out of sight, out of the tab order and nameless; «Salvează pagina» below
            is the one seen and named (as on «Întrebări frecvente»).
          */}
          <Box component="button" type="submit" tabIndex={-1} aria-hidden="true" data-testid="about-default-save" hidden />
          <Stack spacing={2}>
            {/* «Copiază și tradu tot: RO → EN» (§464, §482): once, at the top — every English box of the page. */}
            <TranslateAllButton />

            {/* The page's own title (§1071): one line in each language, or none — the platform's, which the menu keeps. */}
            <Stack spacing={1} id="about-page-title" sx={{ scrollMarginTop: 16 }}>
              <Typography variant="h3" sx={HEADING_SX[2]}>
                {t("aboutPage.pageTitleHeading")}
              </Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                {LANGUAGES.map((language) => (
                  <RecallField
                    key={language.locale}
                    name={ABOUT_PAGE_TITLE_BOXES[language.locale]}
                    label={t(`aboutPage.pageTitle${language.suffix}`)}
                    fullWidth
                    defaultValue={settings.title[language.locale]}
                    slotProps={{ htmlInput: { maxLength: ABOUT_TITLE_MAX, lang: language.locale } }}
                  />
                ))}
              </Stack>
              <Typography variant="caption" color="text.secondary">
                {t("aboutPage.pageTitleHelp", platformTitle)}
              </Typography>
            </Stack>

            <Stack spacing={1} id="about-sections" sx={{ scrollMarginTop: 16 }}>
              {/* How the rows work stays behind the «?» (§511): the heading is the only line the list needs above it. */}
              <Typography variant="h3" sx={HEADING_SX[2]}>
                {t("aboutPage.sectionsHeading")}
                <QuietHelp text={t("aboutPage.sectionsHelp")} />
              </Typography>
              <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0 }} aria-label={t("aboutPage.listLabel")}>
                {sections.map((section, index) => (
                  <SectionRow
                    key={section.id}
                    section={section}
                    index={index}
                    name={nameOf(section)}
                    version={settings.version}
                    fromFile={fromFileIds.has(section.id)}
                    {...rowProps}
                  />
                ))}
              </Box>
            </Stack>

            {/* «Adaugă o secțiune» (§842): the blank boxes behind a fold, open by itself only while the club has written no section. */}
            <Panel
              glyph="add"
              collapsible
              level={3}
              title={t("aboutPage.addTitle")}
              intro={t("aboutPage.newHelp")}
              openWhen={{ primary: !sections.some((section) => section.kind === "text") }}
              id="about-new"
              data-testid="about-new-card"
            >
              <SectionBoxes section={null} index={sections.length} name={t("aboutPage.newHeading")} {...rowProps} />
            </Panel>

            <Box>
              <GlyphSubmitButton label={t("aboutPage.save")} pendingLabel={t("aboutPage.saving")} icon="save" size="medium" />
            </Box>
          </Stack>
        </ActionForm>
      ) : (
        // A reader of the club's content sees the sections in the page's order, in this screen's language, as the site draws them.
        <Stack spacing={1.5} data-testid="about-sections-read-only">
          {sections.map((section) => {
            const doc = section.kind === "text" && hasRichTextContent(section.body[locale]) ? section.body[locale] : null;
            return (
              <Paper variant="outlined" key={section.id} sx={{ p: { xs: 1.5, sm: 2 } }}>
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                      {nameOf(section)}
                    </Typography>
                    {!section.visible && <StatusChip glyph="hidden" label={t("aboutPage.hidden")} />}
                  </Stack>
                  {section.kind === "facts" ? (
                    <FactsList roots={roots} words={tAbout} />
                  ) : doc ? (
                    <RichText body={doc} pictures="prose" />
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      {t("aboutPage.textEmpty")}
                    </Typography>
                  )}
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}

/** What the facts' section says, as the page prints it in this language: the association's records, no box. */
function FactsList({ roots, words: tAbout }: { roots: AboutRoots; words: AboutWords }) {
  return (
    <Stack spacing={1} data-testid="about-roots-facts-card">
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
    </Stack>
  );
}

type SectionProps = {
  section: AboutSection | null;
  index: number;
  count: number;
  /** «3. Cronologie»: what the arrows name the section by, in the reader's language. */
  name: string;
  words: Words;
  tAbout: AboutWords;
  rich: RichLabels;
  mayShow: boolean;
  roots: AboutRoots;
  rootsTitle: string;
  /** A saved section the club's file writes a text for (§1087): its card offers «Textul vine din fișierul clubului» (§1102). */
  fromFile?: boolean;
};

/**
 * One saved section's row (§842): the house's row fold — the line in words (its number and its name, «Din actele asociației» on
 * the facts, «Ascunsă» while it is off the site, «Fără engleză» should a language be missing, the pencil) over the section's
 * boxes (`SectionBoxes`). Keyed on what the line says, so a save that changed it draws the row closed; a refusal opens the folds
 * around the box it names.
 */
function SectionRow(props: SectionProps & { section: AboutSection; version: number }) {
  const { section, index, name, version, words: t } = props;
  // The save asks for both languages, so this marks only a text stored before that rule, or one that no longer reads.
  const englishMissing = section.kind === "text" && (!hasRichTextContent(section.body.en) || !hasRichTextContent(section.body.ro));
  return (
    <Box component="li" sx={ROW_SX}>
      <Box
        component="details"
        key={[section.id, section.title.ro, section.title.en, section.visible, index, version].join("\u0001")}
        id={`about-section-${section.id}`}
        data-testid="about-card"
        data-section={section.kind}
        sx={{ scrollMarginTop: 16 }}
      >
        <Box component="summary" title={t("aboutPage.edit")} data-testid="about-card-toggle" sx={SUMMARY_SX}>
          <Box sx={{ gridArea: "words", minWidth: 0 }}>
            <Typography component="span" sx={{ fontWeight: 600, wordBreak: "break-word" }} data-testid="about-card-name">
              {`${index + 1}. ${name}`}
            </Typography>
          </Box>
          <Box sx={FACTS_SX}>
            {section.kind === "facts" && <StatusChip glyph="club" variant="outlined" label={t("aboutPage.factsChip")} testId="about-card-facts" />}
            {/* The page draws this text as a line (§1081): the years its headings, a list under each. */}
            {section.kind === "text" && (timelineOf(section.body.ro) || timelineOf(section.body.en)) && (
              <StatusChip glyph="timeline" variant="outlined" label={t("aboutPage.timelineChip")} testId="about-card-timeline" />
            )}
            {!section.visible && <StatusChip glyph="hidden" label={t("aboutPage.hidden")} testId="about-card-hidden" />}
            {englishMissing && <StatusChip glyph="language" variant="outlined" color="warning" label={t("aboutPage.englishMissing")} testId="about-card-no-english" />}
          </Box>
          <PencilIcon aria-hidden fontSize="small" sx={PENCIL_SX} />
        </Box>
        <Box sx={{ pb: 1.5, pt: 0.5 }}>
          <SectionBoxes {...props} />
        </Box>
      </Box>
    </Box>
  );
}

/**
 * One section's boxes — or, with no `section`, the blank ones a new section is written on: for the facts, what they say and why
 * no box writes them; a Română | English strip with «Tradu cardul», the title and, but on the facts, the text; then the arrows,
 * «Pe site» and «Șterge la salvare» last. No box is `required`: a saved row's boxes sit in a closed fold, where the browser could
 * neither show nor focus a refused one — the server says what is missing and opens its fold.
 */
function SectionBoxes({ section, index, count, name, words: t, tAbout, rich, mayShow, roots, rootsTitle, fromFile = false }: SectionProps) {
  const box = (one: AboutBox) => aboutBoxName(index, one);
  const facts = section?.kind === "facts";
  const mayRemove = section !== null && section.kind === "text" && (!section.visible || mayShow);

  return (
    <>
      {section && <input type="hidden" name={box("id")} value={section.id} />}
      {facts && (
        <Stack spacing={1} sx={{ pb: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {t("aboutPage.factsHelp")}
          </Typography>
          <FactsList roots={roots} words={tAbout} />
        </Stack>
      )}
      <LocaleTabPanels
        idPrefix={`about-s${index}`}
        // «Tradu cardul: RO → EN» in the tab row (§514): this section's English from its Romanian.
        translateCard
        panels={LANGUAGES.map((language) => ({
          locale: language.locale,
          label: t(`aboutPage.language.${language.locale}`),
          content: (
            <Stack spacing={2} sx={{ pt: 2 }}>
              <RecallField
                name={box(`title${language.suffix}`)}
                label={t(`aboutPage.title${language.suffix}`)}
                fullWidth
                defaultValue={section ? section.title[language.locale] : ""}
                helperText={facts ? t("aboutPage.factsTitleHelp", { title: rootsTitle }) : t("aboutPage.titleHelp")}
                slotProps={{ htmlInput: { maxLength: ABOUT_TITLE_MAX, lang: language.locale } }}
              />
              {!facts && (
                <>
                  <LazyRichTextEditor
                    name={box(`body${language.suffix}Body`)}
                    label={t(`aboutPage.body${language.suffix}`)}
                    summary={t(`aboutPage.body${language.suffix}`)}
                    emptyHint={t("aboutPage.textEmpty")}
                    initialBody={section?.kind === "text" ? section.body[language.locale] : null}
                    accessibleSuffix={`${language.suffix.toUpperCase()} ${index + 1}`}
                    features={{ media: true, tables: true }}
                    labels={rich}
                  />
                  <Typography variant="caption" color="text.secondary" sx={{ px: 1.75 }}>
                    {t("aboutPage.bodyHelp")}
                  </Typography>
                </>
              )}
            </Stack>
          ),
        }))}
      />

      <Stack direction="row" sx={{ mt: 1.5, flexWrap: "wrap", alignItems: "center", gap: 1 }}>
        {/* The arrows are the save itself, with the move (`parseAboutMove`): nothing typed is lost. */}
        {section && index > 0 && (
          <GlyphSubmitButton
            icon="moveUp"
            name="move"
            value={`${index}:up`}
            label={t("aboutPage.moveUpWord")}
            pendingLabel={t("aboutPage.moveUpWord")}
            tooltip={t("aboutPage.moveUpTip")}
            variant="outlined"
            ariaLabel={t("aboutPage.moveUpNamed", { section: name })}
          />
        )}
        {section && index < count - 1 && (
          <GlyphSubmitButton
            icon="moveDown"
            name="move"
            value={`${index}:down`}
            label={t("aboutPage.moveDownWord")}
            pendingLabel={t("aboutPage.moveDownWord")}
            tooltip={t("aboutPage.moveDownTip")}
            variant="outlined"
            ariaLabel={t("aboutPage.moveDownNamed", { section: name })}
          />
        )}
        {mayShow && (
          <CheckboxField name={box("visible")} defaultChecked={section?.visible ?? false}>
            {t("aboutPage.onSite")}
          </CheckboxField>
        )}
        {/* The facts' row alone (§1071): its words made a text the club writes, at the save, which asks first. */}
        {facts && mayShow && (
          <CheckboxField name={box("toText")} help={t("aboutPage.toTextHelp")}>
            {t("aboutPage.toText")}
          </CheckboxField>
        )}
        {/* «Cronologie»'s and «În presă»'s (§1087): the text, in both languages, the club's file's at every read while ticked — a tick
            that stays (§1102); ticking it on a text the club wrote asks first. */}
        {fromFile && (
          <CheckboxField name={box("fromFile")} defaultChecked={section?.kind === "text" && section.followsFile === true} help={t("aboutPage.fromFileHelp")}>
            {t("aboutPage.fromFile")}
          </CheckboxField>
        )}
        {/* «Șterge la salvare» last, in the error colour: the row's one destructive choice, asked first by the save (§384). */}
        {mayRemove && (
          <CheckboxField name={box("remove")}>
            <Box component="span" sx={{ color: "error.main" }}>
              {t("aboutPage.remove")}
            </Box>
          </CheckboxField>
        )}
      </Stack>
    </>
  );
}
