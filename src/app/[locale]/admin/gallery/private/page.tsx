import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CLUB_TIME_ZONE, formatDay } from "@/i18n/dates";
import { getPathname, Link } from "@/i18n/navigation";
import { type Locale, routing } from "@/i18n/routing";
import GallerySubNav from "@/modules/content/gallery/ui/GallerySubNav";
import { MAX_ORIGINAL_BYTES, SHARP_ENOUGH } from "@/modules/media/limits";
import {
  albumNameOf,
  hasPrivatePhotos,
  listPrivateAlbums,
  listPrivatePhotos,
  type PrivateAlbum,
  type PrivatePhoto,
} from "@/modules/media/private-photos";
import PrivatePhotoUploader from "@/modules/media/ui/PrivatePhotoUploader";
import { formatBytes } from "@/modules/media/ui/stored-facts";
import { parseListQuery } from "@/modules/staff-identity/domain/admin-list-query";
import { canKeepPrivatePhotos } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import AdminTable, { type AdminColumn } from "@/modules/staff-identity/ui/AdminTable";
import { confirmWords } from "@/shared/feedback/confirm-words";
import ActionForm from "@/shared/forms/ActionForm";
import GlyphButton from "@/shared/ui/GlyphButton";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import Panel from "@/shared/ui/Panel";
import QuietHelp from "@/shared/ui/QuietHelp";
import { deletePrivateAlbumAction, deletePrivatePhotoAction } from "../actions";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const dynamic = "force-dynamic";

/**
 * «Poze private» (§1145; the owner, 2026-12-27, of a post that went out from a preview's pixels: «de aia vreau să faci acele albume private
 * în blob în Azure, ca să am poze pentru Happy Monday și orice am nevoie»): the club's originals, album by album, for its Administrators
 * alone. Without `?album=` the albums; with it, that album's photographs.
 */
export default async function PrivatePhotosPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const actor = await requireStaff();
  if (!canKeepPrivatePhotos(actor.role)) notFound();

  const { album: asked, saved, error } = await searchParams;
  const album = typeof asked === "string" ? albumNameOf(asked) : null;
  if (asked !== undefined && album !== asked) notFound();

  const t = await getTranslations("Admin");
  const albumsHref = getPathname({ locale, href: "/admin/gallery/private" });
  const labels = {
    choose: t("gallery.upload"),
    uploading: t.raw("gallery.uploading") as string,
    done: t.raw("gallery.uploaded") as string,
    failed: t("privatePhotos.failed", { names: "{names}", max: MAX_ORIGINAL_BYTES / 1024 / 1024 }),
    albumName: t("privatePhotos.albumName"),
    albumNameHelp: t("privatePhotos.albumNameHelp"),
    albumNameFirst: t("privatePhotos.albumNameFirst"),
  };
  /** What Azure keeps, or null when it did not answer: the page then says so, and the log says why. */
  const unread = (reason: unknown) => {
    console.error("[private-photos] the archive could not be read", reason);
    return null;
  };
  const uploader = <PrivatePhotoUploader album={album} albumsHref={albumsHref} labels={labels} />;
  const silent = <Alert severity="error">{t("privatePhotos.unread")}</Alert>;

  let content;
  if (!hasPrivatePhotos()) {
    content = <Alert severity="warning">{t("privatePhotos.notReady")}</Alert>;
  } else if (album === null) {
    const albums = await listPrivateAlbums().catch(unread);
    content = (
      <>
        <Panel title={t("gallery.create")} glyph="albums">
          {uploader}
        </Panel>
        {albums ? <Albums albums={albums} locale={locale} albumsHref={albumsHref} /> : silent}
      </>
    );
  } else {
    const photos = await listPrivatePhotos(album).catch(unread);
    content = (
      <>
        <Typography variant="body2">
          <Link href="/admin/gallery/private">{t("privatePhotos.back")}</Link>
        </Typography>
        <Box>
          <Typography variant="h3" sx={HEADING_SX[2]}>
            {album}
          </Typography>
          {photos && photos.length > 0 && (
            <Typography variant="body2" color="text.secondary">
              {t("privatePhotos.figures", { count: photos.length, size: formatBytes(photos.reduce((sum, photo) => sum + photo.bytes, 0), locale) })}
            </Typography>
          )}
        </Box>
        {uploader}
        {photos ? <Photos album={album} photos={photos} locale={locale} /> : silent}
      </>
    );
  }

  return (
    <Stack spacing={3}>
      <Box id="admin-alert" tabIndex={-1} sx={{ scrollMarginTop: 16 }}>
        {saved && <Alert severity="success">{t("saved")}</Alert>}
        {typeof error === "string" && <Alert severity="error">{t(`errors.${error}`)}</Alert>}
      </Box>

      <Typography variant="h2" sx={HEADING_SX.title}>
        {t("privatePhotos.title")}
      </Typography>

      <GallerySubNav locale={locale} active="private" reader={actor.role} />

      <Typography variant="body2" color="text.secondary">
        {t("privatePhotos.intro")}
        <QuietHelp text={t("privatePhotos.introMore")} />
      </Typography>

      {content}
    </Stack>
  );
}

async function Albums({ albums, locale, albumsHref }: { albums: PrivateAlbum[]; locale: Locale; albumsHref: string }) {
  const t = await getTranslations("Admin");
  const columns: readonly AdminColumn<PrivateAlbum>[] = [
    {
      key: "album",
      label: t("privatePhotos.columnAlbum"),
      primary: true,
      render: (row) => <Link href={{ pathname: "/admin/gallery/private", query: { album: row.album } }}>{row.album}</Link>,
    },
    { key: "photos", label: t("gallery.columnPhotos"), align: "right", render: (row) => row.photos },
    { key: "size", label: t("privatePhotos.columnSize"), align: "right", render: (row) => formatBytes(row.bytes, locale) },
    {
      key: "lastAdded",
      label: t("privatePhotos.columnLastAdded"),
      render: (row) => formatDay(row.lastAdded, { locale, timeZone: CLUB_TIME_ZONE, style: "short" }),
    },
  ];
  return (
    <AdminTable
      caption={t("privatePhotos.title")}
      tableId="private-albums"
      columns={columns}
      rows={albums}
      rowKey={(row) => row.album}
      basePath={albumsHref}
      currentParams={{}}
      query={parseListQuery({}, { sortable: [], defaultSort: "lastAdded", defaultPerPage: 100 })}
      total={albums.length}
      paged={false}
      labels={{
        results: t("list.results", { count: albums.length }),
        page: t("list.page", { page: 1, pages: 1 }),
        previous: t("list.previous"),
        next: t("list.next"),
        perPage: t("list.perPage"),
        actions: t("list.actions"),
        sortBy: (column) => t("list.sortBy", { column }),
      }}
      empty={<Typography variant="body1">{t("privatePhotos.empty")}</Typography>}
    />
  );
}

async function Photos({ album, photos, locale }: { album: string; photos: PrivatePhoto[]; locale: Locale }) {
  const t = await getTranslations("Admin");
  const words = await confirmWords();
  if (photos.length === 0) return <Typography variant="body1">{t("privatePhotos.albumEmpty")}</Typography>;

  return (
    <>
      {/* No `m: 0`: the gap above is the page's own Stack, which a zero written here takes away. */}
      <Box component="ul" sx={{ listStyle: "none", mx: 0, mb: 0, p: 0, display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(auto-fill, minmax(220px, 1fr))" }, gap: 2 }}>
        {photos.map(({ photo, name, width, height, bytes }) => {
          const preview = `/api/admin/private-photos?${new URLSearchParams({ album, photo })}`;
          const original = `${preview}&size=original`;
          return (
            <Box component="li" key={photo} data-testid="private-photo">
              <Box component="a" href={original} target="_blank" rel="noopener noreferrer" aria-label={t("privatePhotos.open", { name })} sx={{ display: "block", bgcolor: "action.hover", borderRadius: 1, overflow: "hidden" }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a private file from this site's own route, already 640 pixels */}
                <img src={preview} alt="" width={width} height={height} loading="lazy" style={{ display: "block", width: "100%", height: "auto", aspectRatio: "1", objectFit: "contain" }} />
              </Box>
              <Typography variant="body2" sx={{ mt: 1, overflowWrap: "anywhere" }}>
                {name}
              </Typography>
              <Typography variant="caption" color="text.secondary" component="p">
                {t("privatePhotos.facts", { width: String(width), height: String(height), size: formatBytes(bytes, locale) })}
              </Typography>
              {Math.max(width, height) < SHARP_ENOUGH && (
                <Typography variant="caption" component="p" sx={{ fontWeight: 600 }}>
                  {t("privatePhotos.small")}
                  <QuietHelp text={t("privatePhotos.smallHelp", { limit: String(SHARP_ENOUGH) })} />
                </Typography>
              )}
              <Stack direction="row" sx={{ mt: 1, flexWrap: "wrap", gap: 0.5 }}>
                <GlyphButton icon="download" href={original} download={name} size="small" variant="outlined" sx={{ minHeight: 44 }}>
                  {t("privatePhotos.download")}
                </GlyphButton>
                <ActionForm
                  action={deletePrivatePhotoAction}
                  confirm={{ title: t("gallery.removePhotoTitle"), body: t("privatePhotos.deleteBody", { name }), confirmLabel: t("gallery.removePhoto"), cancelLabel: words.cancel, destructive: true }}
                >
                  <input type="hidden" name="uiLocale" value={locale} />
                  <input type="hidden" name="album" value={album} />
                  <input type="hidden" name="photo" value={photo} />
                  <GlyphButton icon="delete" type="submit" size="small" variant="outlined" color="error" sx={{ minHeight: 44 }}>
                    {t("gallery.removePhoto")}
                  </GlyphButton>
                </ActionForm>
              </Stack>
            </Box>
          );
        })}
      </Box>

      <ActionForm
        action={deletePrivateAlbumAction}
        confirm={{ title: t("gallery.deleteAlbumTitle"), body: t("privatePhotos.deleteAlbumBody", { album, count: photos.length }), confirmLabel: t("gallery.deleteAlbum"), cancelLabel: words.cancel, destructive: true }}
      >
        <input type="hidden" name="uiLocale" value={locale} />
        <input type="hidden" name="album" value={album} />
        <GlyphButton icon="delete" type="submit" size="small" variant="outlined" color="error" sx={{ minHeight: 44 }}>
          {t("gallery.deleteAlbum")}
        </GlyphButton>
      </ActionForm>
    </>
  );
}
