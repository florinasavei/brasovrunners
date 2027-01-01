import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { findAlbumForEditor, listEventsForAlbumSelect } from "@/modules/content/gallery/repository";
import AlbumFieldsForm from "@/modules/content/gallery/ui/AlbumFieldsForm";
import { albumFormFieldLabels } from "@/modules/content/gallery/ui/field-labels";
import PhotoReplaceButton from "@/modules/content/gallery/ui/PhotoReplaceButton";
import PhotoUploader from "@/modules/content/gallery/ui/PhotoUploader";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import ActionForm from "@/shared/forms/ActionForm";
import { RecallHidden } from "@/shared/forms/recall";
import GlyphSubmitButton from "@/shared/ui/GlyphSubmitButton";
import { isStorageConfigured, pictureStoreName } from "@/modules/media/storage";
import { allowedTransitions, isEditorial } from "@/modules/staff-identity/domain/roles";
import {
  EDITORIAL_STATUS_LABEL,
  EDITORIAL_TRANSITION_ICON,
  EDITORIAL_TRANSITION_LABEL,
} from "@/modules/staff-identity/domain/staff-labels";
import { requireStaff } from "@/modules/staff-identity/session";
import { confirmWords } from "@/shared/feedback/confirm-words";
import { HIGH_WEB_MAX, LOW_WEB_MAX, ORIGINAL_WEB_MAX, WEB_MAX } from "@/modules/media/limits";
import { isUuid } from "@/shared/ids";
import GlyphButton from "@/shared/ui/GlyphButton";
import { deleteAlbumAction, deletePhotoAction, saveAlbumAction, setCoverAction, transitionAlbumAction } from "../actions";
import { actionKeyOf } from "@/shared/forms/action-key";

type Props = {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
};

export const dynamic = "force-dynamic";

/**
 * One album: its fields, its workflow, and its photos — upload, remove, choose the cover
 * (BR-REQ-054-01). The photo grid is plain images in a CSS grid; the only client code on the
 * page is the uploader, which has to run where the original photo is.
 */
export default async function EditAlbumPage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const actor = await requireStaff();
  if (!isEditorial(actor.role)) notFound();
  // A malformed id is the same 404 an unknown one gets, not the query Postgres refuses (§376).
  if (!isUuid(id)) notFound();

  const db = getDb();
  const found = await findAlbumForEditor(db, id);
  if (!found) notFound();
  const { album, translations, photos } = found;
  const events = await listEventsForAlbumSelect(db, locale);

  const { saved, error } = await searchParams;
  const t = await getTranslations("Admin");
  const words = await confirmWords();
  const isOwnDraft = album.createdByStaffUserId === actor.id;
  const transitions = allowedTransitions(actor.role, album.editorialStatus, isOwnDraft);
  const mayEdit = isEditorial(actor.role);
  const title = translations.find((row) => row.locale === locale)?.title ?? "";
  // «Înlocuiește» on each photo (§673); the refusal is the uploader's own words.
  const replaceLabels = {
    replace: t("gallery.replacePhoto"),
    replacing: t("gallery.replacing"),
    replaced: t("gallery.replaced"),
    changed: t("gallery.replaceChanged"),
    failed: t.raw("gallery.uploadFailed") as string,
  };

  return (
    <Stack spacing={3}>
      <Typography variant="body2">
        <Link href="/admin/gallery">{t("gallery.backToList")}</Link>
      </Typography>

      <Box id="admin-alert" tabIndex={-1} sx={{ scrollMarginTop: 16 }}>
        {saved && <Alert severity="success">{t("saved")}</Alert>}
        {error && <Alert severity="error">{t(`errors.${error}`)}</Alert>}
      </Box>

      <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
        <Typography variant="h2" sx={{ fontSize: "1.25rem" }}>
          {title}
        </Typography>
        <Chip size="small" label={EDITORIAL_STATUS_LABEL[album.editorialStatus]} />
        <Chip size="small" variant="outlined" label={t("editor.version", { version: album.version })} />
      </Stack>

      {/* Said before the publish button: an album with no photo goes live saying «Pozele vin în curând» (§1041). */}
      {photos.length === 0 && <Alert severity="info">{t("gallery.noPhotosYet")}</Alert>}

      {transitions.length > 0 && (
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
          {transitions.map((to) => (
            // Publishing, taking off the site and archiving ask first (§384); review asks nothing.
            <ActionForm
              action={transitionAlbumAction}
              key={to}
              confirm={
                to === "PUBLISHED"
                  ? { title: t("confirm.publishTitle", { title }), body: t("confirm.publishBody"), confirmLabel: EDITORIAL_TRANSITION_LABEL[to], cancelLabel: words.cancel }
                  : to === "DRAFT" && album.editorialStatus === "PUBLISHED"
                    ? { title: t("confirm.unpublishTitle", { title }), body: t("confirm.unpublishBody"), confirmLabel: EDITORIAL_TRANSITION_LABEL[to], cancelLabel: words.cancel, destructive: true }
                    : to === "ARCHIVED"
                      ? { title: t("confirm.archiveContentTitle", { title }), body: t("confirm.archiveContentBody"), confirmLabel: EDITORIAL_TRANSITION_LABEL[to], cancelLabel: words.cancel, destructive: true }
                      : undefined
              }
              data-testid={`transition-${to}`}
            >
              <input type="hidden" name="uiLocale" value={locale} />
              <input type="hidden" name="albumId" value={album.id} />
              <input type="hidden" name="expectedVersion" value={album.version} />
              <input type="hidden" name="to" value={to} />
              <GlyphButton icon={EDITORIAL_TRANSITION_ICON[to]} type="submit" size="small" variant="outlined" sx={{ minHeight: 44 }}>
                {EDITORIAL_TRANSITION_LABEL[to]}
              </GlyphButton>
            </ActionForm>
          ))}
        </Stack>
      )}

      <Divider />

      {/* The photos: what the page exists for, so before the fields. */}
      <Box component="section">
        <Typography variant="h3" sx={{ fontSize: "1.125rem", mb: 1 }}>
          {t("gallery.photos", { count: photos.length })}
        </Typography>
        {mayEdit &&
          (isStorageConfigured() ? (
            <Box sx={{ mb: 2 }}>
              <PhotoUploader
                uploadUrl={`/api/admin/gallery/${album.id}/photos`}
                albumId={album.id}
                onGooglePhotos={album.externalUrl !== null && photos.length === 0}
                labels={{
                  // Where the photos are: on the site, or in an album on Google Photos (§1142).
                  place: {
                    legend: t("gallery.placeLegend"),
                    here: t("gallery.placeHere", { store: pictureStoreName() }),
                    google: t("gallery.placeGoogle"),
                    note: t("gallery.placeGoogleNote"),
                    goToLink: t("gallery.placeGoogleGoToLink"),
                  },
                  choose: t("gallery.upload"),
                  uploading: t.raw("gallery.uploading") as string,
                  done: t.raw("gallery.uploaded") as string,
                  failed: t.raw("gallery.uploadFailed") as string,
                  // The quality beside the button and what the photo became (§414).
                  // Four levels, and the chosen photo's pixels and weight before it goes up (§437).
                  quality: {
                    legend: t("gallery.qualityLegend"),
                    low: t("gallery.qualityLow"),
                    normal: t("gallery.qualityNormal"),
                    high: t("gallery.qualityHigh"),
                    original: t("gallery.qualityOriginal"),
                    help: t("gallery.qualityHelp", {
                      lowMax: String(LOW_WEB_MAX),
                      normalMax: String(WEB_MAX),
                      highMax: String(HIGH_WEB_MAX),
                      originalMax: String(ORIGINAL_WEB_MAX),
                    }),
                  },
                  chosen: {
                    chosen: t.raw("gallery.chosen") as string,
                    sent: t.raw("gallery.sent") as string,
                    lighter: t.raw("gallery.lighter") as string,
                  },
                  stored: {
                    template: t.raw("gallery.stored") as string,
                    topRung: t.raw("gallery.storedTopRung") as string,
                    low: t("gallery.storedLow"),
                    normal: t("gallery.storedNormal"),
                    high: t("gallery.storedHigh"),
                    original: t("gallery.storedOriginal"),
                    nearLossless: t.raw("gallery.storedNearLossless") as string,
                  },
                  // A picture the club already stored, into this album (§485).
                  fromGallery: t("gallery.fromGallery"),
                  gallery: {
                    loading: t("richText.imageGalleryLoading"),
                    empty: t("richText.imageGalleryEmpty"),
                    close: t("richText.linkCancel"),
                    filter: t("richText.imageGalleryFilter"),
                    noMatch: t("richText.imageGalleryNoMatch"),
                    sourceLegend: t("richText.imageGallerySourceLegend"),
                    sources: {
                      all: t("richText.imageGallerySourceAll"),
                      event: t("richText.imageGallerySourceEvent"),
                      album: t("richText.imageGallerySourceAlbum"),
                      page: t("richText.imageGallerySourcePage"),
                      team: t("richText.imageGallerySourceTeam"),
                    },
                    here: t("richText.imageGalleryHereAlbum"),
                  },
                  galleryAdded: t.raw("gallery.galleryAdded") as string,
                  galleryAlready: t.raw("gallery.galleryAlready") as string,
                  galleryFailed: t.raw("gallery.galleryFailed") as string,
                }}
              />
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {t("gallery.uploadHelp")}
              </Typography>
              {/* «Înlocuiește» on each photo below (§673): what it keeps, and which quality it uses. */}
              {photos.length > 0 && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {t("gallery.replaceHelp")}
                </Typography>
              )}
            </Box>
          ) : (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {t("gallery.storageUnconfigured")}
            </Alert>
          ))}

        {photos.length > 0 && (
          <Box
            component="ul"
            sx={{
              listStyle: "none",
              m: 0,
              p: 0,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
              gap: 1.5,
            }}
          >
            {photos.map((photo) => {
              return (
                <Box component="li" key={photo.id} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own WebP variant, sized on upload */}
                  <img
                    src={photo.thumbUrl}
                    alt={t("gallery.photoAlt", { n: photo.position, title })}
                    width={photo.width}
                    height={photo.height}
                    loading="lazy"
                    style={{ display: "block", width: "100%", height: "auto", borderRadius: 4 }}
                  />
                  {mayEdit && (
                    <Stack direction="row" spacing={0.5} sx={{ mt: 1, flexWrap: "wrap", gap: 0.5 }}>
                      <form action={setCoverAction} data-action-key={actionKeyOf(setCoverAction)}>
                        <input type="hidden" name="uiLocale" value={locale} />
                        <input type="hidden" name="albumId" value={album.id} />
                        <input type="hidden" name="itemId" value={photo.id} />
                        <GlyphButton icon="cover" type="submit" size="small" variant="text" sx={{ minHeight: 44 }}>
                          {t("gallery.setCover")}
                        </GlyphButton>
                      </form>
                      {/* Beside «Șterge» (§673): the photo's place and cover role kept, storage needed like the upload. */}
                      {isStorageConfigured() && (
                        <PhotoReplaceButton uploadUrl={`/api/admin/gallery/${album.id}/photos`} itemId={photo.id} labels={replaceLabels} />
                      )}
                      <ActionForm
                        action={deletePhotoAction}
                        confirm={{ title: t("gallery.removePhotoTitle"), body: t("gallery.removePhotoBody"), confirmLabel: t("gallery.removePhoto"), cancelLabel: words.cancel, destructive: true }}
                      >
                        <input type="hidden" name="uiLocale" value={locale} />
                        <input type="hidden" name="albumId" value={album.id} />
                        <input type="hidden" name="itemId" value={photo.id} />
                        <GlyphButton icon="delete" type="submit" size="small" variant="outlined" color="error" sx={{ minHeight: 44 }}>
                          {t("gallery.removePhoto")}
                        </GlyphButton>
                      </ActionForm>
                    </Stack>
                  )}
                </Box>
              );
            })}
          </Box>
        )}
      </Box>

      <Divider />

      {mayEdit ? (
        // A refusal comes back with every box still filled (§315).
        <ActionForm action={saveAlbumAction} messages={await refusalMessages(await albumFormFieldLabels())} data-testid="album-save-form">
          <Stack spacing={3}>
            <input type="hidden" name="uiLocale" value={locale} />
            <input type="hidden" name="albumId" value={album.id} />
            {/* The posted version after a refusal, with the edits made against it (§315). */}
            <RecallHidden name="expectedVersion" value={album.version} />
            <AlbumFieldsForm
              takenOn={album.takenOn.toISOString().slice(0, 10)}
              eventId={album.eventId}
              externalUrl={album.externalUrl}
              events={events}
              translations={translations}
              slugLocked={album.publishedAt !== null}
            />
            <Box>
              <GlyphSubmitButton
                label={t("editor.save")}
                pendingLabel={t("editor.saving")}
                icon="save"
                incompleteHintNamed={t.raw("forms.incompleteFirst") as string}
                size="medium"
              />
            </Box>
          </Stack>
        </ActionForm>
      ) : (
        <Alert severity="info">{t("gallery.readOnly")}</Alert>
      )}

      <Divider />

      {mayEdit && (
        <Box>
          <ActionForm
            action={deleteAlbumAction}
            confirm={{ title: t("gallery.deleteTitle"), body: t("gallery.deleteBody"), confirmLabel: t("gallery.delete"), cancelLabel: words.cancel, destructive: true }}
            data-testid="delete-album-form"
          >
            <input type="hidden" name="uiLocale" value={locale} />
            <input type="hidden" name="albumId" value={album.id} />
            <GlyphButton icon="delete" type="submit" size="small" variant="outlined" color="error" sx={{ minHeight: 44 }}>
              {t("gallery.delete")}
            </GlyphButton>
          </ActionForm>
        </Box>
      )}

      {album.editorialStatus === "PUBLISHED" && (
        <Typography variant="body2">
          {/* No prefetch (§673): scrolled into view beside «Șterge albumul», a prefetch renders the public
              album while the delete runs, and a render in flight across the write is stored as fresh
              (§583) — the deleted album answered 200 for three seconds, and so did CI. The backoffice has
              no business rendering the public site before anybody asks for it. */}
          <Link prefetch={false} href={{ pathname: "/gallery/[slug]", params: { slug: translations.find((row) => row.locale === locale)?.slug ?? "" } }}>
            {t("gallery.viewPublic")}
          </Link>
        </Typography>
      )}
    </Stack>
  );
}
