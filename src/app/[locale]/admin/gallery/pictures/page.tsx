import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { CLUB_TIME_ZONE, formatDay } from "@/i18n/dates";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname, Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import GallerySubNav from "@/modules/content/gallery/ui/GallerySubNav";
import {
  listMediaAssetsForAdmin,
  type MediaAssetRow,
  type MediaReference,
  totalMediaBytes,
} from "@/modules/media/references";
import { isLadderKeyPrefix, topRungWidth } from "@/modules/media/ladder";
import { isStorageConfigured } from "@/modules/media/storage";
import { canManageVolunteers, isEditorial } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { parseListQuery, pageCount } from "@/modules/staff-identity/domain/admin-list-query";
import AdminTable, { type AdminColumn } from "@/modules/staff-identity/ui/AdminTable";
import { confirmWords } from "@/shared/feedback/confirm-words";
import ActionForm from "@/shared/forms/ActionForm";
import GlyphButton from "@/shared/ui/GlyphButton";
import { deletePictureAction } from "../actions";

/** The widest rung stored below a picture's master, or `null` for a picture from before §414. */
function topRungOf(row: MediaAssetRow): number | null {
  return isLadderKeyPrefix(row.keyPrefix) ? topRungWidth(row.width) : null;
}

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

export const dynamic = "force-dynamic";

/**
 * Every stored picture and where it is used (`DECISIONS.md` §73). The owner's ask: "I don't
 * see these uploaded pictures in the gallery so I can review and delete them — I need to know
 * what picture and where it's used." So: the thumbnail, the file, when and by whom, and one
 * line per page, event or album it appears in, each a link to the editor of that thing.
 * Delete is offered only for a picture used nowhere; the sweep takes those anyway after a
 * week, and this is for the organizer who wants it gone now.
 */
export default async function AdminPicturesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const actor = await requireStaff();
  if (!isEditorial(actor.role)) notFound();

  const current = await searchParams;
  const { saved, error } = current;
  const t = await getTranslations("Admin");
  const words = await confirmWords();
  const format = await getFormatter();
  const rows = isStorageConfigured() ? await listMediaAssetsForAdmin(getDb(), locale) : [];
  const query = parseListQuery(current, { sortable: [], defaultSort: "createdAt", defaultPerPage: 50 });
  const page = rows.slice((query.page - 1) * query.perPage, query.page * query.perPage);
  const mayDelete = isEditorial(actor.role);
  const mayOpenPlans = canManageVolunteers(actor.role);

  const referenceLink = (reference: MediaReference) => {
    const title = reference.title ?? t("pictures.untitled");
    switch (reference.kind) {
      case "album":
        return (
          <Link href={{ pathname: "/admin/gallery/[id]", params: { id: reference.id } }}>
            {t("pictures.usedInAlbum", { title })}
          </Link>
        );
      case "page":
        return (
          <Link href={{ pathname: "/admin/pages/[id]", params: { id: reference.id } }}>
            {t("pictures.usedInPage", { title })}
          </Link>
        );
      case "event":
        return (
          <Link href={{ pathname: "/admin/events/[id]", params: { id: reference.id } }}>
            {t("pictures.usedInEvent", { title })}
          </Link>
        );
      case "team":
        // A card of «Echipa» (§459): the screen that holds every card, at this one.
        return <Link href={{ pathname: "/admin/pages/team", hash: `team-${reference.id}` }}>{t("pictures.usedInTeam", { title })}</Link>;
      case "teamIntro":
        // The team page's introduction (§474): the screen, at the page's own card.
        return <Link href={{ pathname: "/admin/pages/team", hash: "team-page" }}>{t("pictures.usedInTeamIntro")}</Link>;
      case "teamBox":
        // A box under the team page's chart (§691): the screen, at that box.
        return <Link href={{ pathname: "/admin/pages/team", hash: `team-box-${reference.id}` }}>{t("pictures.usedInTeamBox", { title })}</Link>;
      case "faq":
        // «Întrebări frecvente» (§525): an answer or the introduction — the page's one screen.
        return <Link href="/admin/pages/faq">{t("pictures.usedInFaq")}</Link>;
      case "membersPage":
        // The members' pages (§524): the screen that holds both texts.
        return <Link href="/admin/pages/members">{t("pictures.usedInMembersPage")}</Link>;
      case "homePage":
        // The home page's hero or photo strip (§714): «Setări» → «Aspect», at its card.
        return <Link href={{ pathname: "/admin/settings/appearance", hash: "home-page" }}>{t("pictures.usedInHomePage")}</Link>;
      case "aboutPage":
        // «Despre noi» (§1063): its text or its «Rădăcini» — the page's one screen.
        return <Link href="/admin/pages/about">{t("pictures.usedInAboutPage")}</Link>;
      case "newsletter":
        // A newsletter sent (§550): its letter keeps the picture for the inboxes that hold it.
        return <Link href={{ pathname: "/admin/newsletter", hash: "newsletter" }}>{t("pictures.usedInNewsletter")}</Link>;
      case "volunteerPlan":
        // The picture of an event's «Planul voluntarilor» (§952): the plan's page, where the picture is changed or taken off. A
        // link only for whoever may open the plan — the page is a 404 for anybody else (BR-REQ-060-01), so they read the words.
        return mayOpenPlans ? (
          <Link href={{ pathname: "/admin/events/[id]/plan-voluntari", params: { id: reference.id } }}>{t("pictures.usedInVolunteerPlan", { title })}</Link>
        ) : (
          t("pictures.usedInVolunteerPlan", { title })
        );
    }
  };

  const topRungLine = (row: MediaAssetRow) => {
    const width = topRungOf(row);
    if (width === null) return null;
    return (
      <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block" }} data-testid="picture-top-rung">
        {t("pictures.topRung", { width })}
      </Typography>
    );
  };

  const columns: readonly AdminColumn<MediaAssetRow>[] = [
    {
      key: "picture",
      label: t("pictures.columnPicture"),
      render: (row) => (
        <Box
          component="a"
          href={row.webUrl}
          target="_blank"
          rel="noopener noreferrer"
          sx={{ display: "inline-block", lineHeight: 0 }}
        >
          <Box
            component="img"
            src={row.thumbUrl}
            alt={row.originalFilename}
            width={72}
            height={72}
            loading="lazy"
            sx={{ width: 72, height: 72, objectFit: "cover", borderRadius: 1, border: 1, borderColor: "divider" }}
          />
        </Box>
      ),
    },
    {
      key: "name",
      label: t("pictures.columnName"),
      primary: true,
      render: (row) => (
        <>
          <Typography component="span" sx={{ display: "block", wordBreak: "break-all" }}>
            {row.originalFilename}
          </Typography>
          <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block" }}>
            {t("pictures.size", { width: row.width, height: row.height, kb: Math.round(row.byteSize / 1024) })}
          </Typography>
          {/*
            The widest smaller copy (§437), what a laptop at 2× loads in place of the master — only
            for a picture stored with a ladder; its weight is not recorded, so the width alone.
          */}
          {topRungLine(row)}
          {/*
            The whole address of the large variant, so a picture already in the bucket can go
            into a newsletter or a post without being uploaded somewhere a second time. Text
            rather than a copy button: a button here is a client island per row, and
            `user-select: all` makes one click take the whole address — which is what the
            button would have done, with no JavaScript and nothing to hydrate.
          */}
          <Typography
            component="span"
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", fontFamily: "monospace", wordBreak: "break-all", userSelect: "all" }}
          >
            {row.publicWebUrl}
          </Typography>
        </>
      ),
    },
    {
      key: "uploaded",
      label: t("pictures.columnUploaded"),
      hideBelow: "md",
      render: (row) => (
        <>
          {formatDay(row.createdAt, { locale, timeZone: CLUB_TIME_ZONE, style: "short" })}
          {row.uploadedByName ? ` · ${row.uploadedByName}` : ""}
        </>
      ),
    },
    {
      key: "usedIn",
      label: t("pictures.columnUsedIn"),
      render: (row) =>
        row.references.length === 0 ? (
          <Typography component="span" variant="body2" color="text.secondary">
            {t("pictures.unused")}
          </Typography>
        ) : (
          <Stack component="ul" spacing={0.5} sx={{ listStyle: "none", m: 0, p: 0 }}>
            {row.references.map((reference) => (
              <li key={`${reference.kind}:${reference.id}`}>{referenceLink(reference)}</li>
            ))}
          </Stack>
        ),
    },
  ];

  return (
    <Stack spacing={3}>
      <Box id="admin-alert" tabIndex={-1} sx={{ scrollMarginTop: 16 }}>
        {saved && <Alert severity="success">{t("saved")}</Alert>}
        {error && <Alert severity="error">{t(`errors.${error}`)}</Alert>}
      </Box>

      <Typography variant="h2" sx={{ fontSize: "1.25rem" }}>
        {t("pictures.title")}
      </Typography>

      <GallerySubNav locale={locale} active="pictures" reader={actor.role} />

      <Typography variant="body2" color="text.secondary">
        {t("pictures.intro")}
      </Typography>

      {/*
        What the club is actually storing, before the list of it — the figure an organizer
        wants when they wonder whether the bucket is filling up. Summed from the same rows the
        table pages through, so it counts every picture and not the fifty on this page.
      */}
      <Box>
        <Typography variant="body2">
          {t("pictures.total", {
            count: rows.length,
            size: format.number(totalMediaBytes(rows) / 1024 / 1024, { maximumFractionDigits: 1 }),
          })}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {t("pictures.totalHelp")}
        </Typography>
      </Box>

      {!isStorageConfigured() && <Alert severity="warning">{t("gallery.storageUnconfigured")}</Alert>}

      <AdminTable
        caption={t("pictures.tableCaption")}
        tableId="pictures"
        columns={columns}
        rows={page}
        rowKey={(row) => row.id}
        basePath={getPathname({ locale, href: "/admin/gallery/pictures" })}
        currentParams={{}}
        query={query}
        total={rows.length}
        labels={{
          results: t("list.results", { count: rows.length }),
          page: t("list.page", { page: query.page, pages: pageCount(rows.length, query.perPage) }),
          previous: t("list.previous"),
          next: t("list.next"),
          perPage: t("list.perPage"),
          actions: t("list.actions"),
          sortBy: (column) => t("list.sortBy", { column }),
        }}
        empty={<Typography variant="body1">{t("pictures.empty")}</Typography>}
        rowActions={
          mayDelete
            ? (row) =>
                row.references.length === 0 ? (
                  <ActionForm
                    action={deletePictureAction}
                    confirm={{ title: t("pictures.deleteConfirm"), body: t("pictures.deleteBody", { name: row.originalFilename }), confirmLabel: t("pictures.delete"), cancelLabel: words.cancel, destructive: true }}
                  >
                    <input type="hidden" name="uiLocale" value={locale} />
                    <input type="hidden" name="assetId" value={row.id} />
                    <GlyphButton icon="delete" type="submit" size="small" variant="outlined" color="error" sx={{ minHeight: 44 }}>
                      {t("pictures.delete")}
                    </GlyphButton>
                  </ActionForm>
                ) : null
            : undefined
        }
      />
    </Stack>
  );
}
