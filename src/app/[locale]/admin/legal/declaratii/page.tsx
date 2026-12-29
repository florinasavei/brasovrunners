import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { countForm } from "@/i18n/count-form";
import { formatDay } from "@/i18n/dates";
import { getPathname, Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { typedStartOrNull } from "@/modules/events/domain/provisional-start";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import { shortTextHash } from "@/modules/legal-documents/domain/signed-text";
import { isTerminalStatus } from "@/modules/registrations/domain/state-machine";
import RegistrationStatusChip from "@/modules/registrations/ui/RegistrationStatusChip";
import TextHashTip from "@/modules/registrations/ui/TextHashTip";
import { readSignedDeclarations } from "@/modules/signed-declarations/declarations";
import {
  type DeclarationEvent,
  matchesName,
  runsOf,
  runsOfEvent,
  SIGNED_DECLARATION_SORT_KEYS,
  type SignedDeclarationRow,
  type SignedDeclarationSortKey,
  type SignedRun,
  sortDeclarations,
} from "@/modules/signed-declarations/domain/declarations";
import { buildListHref, pageCount, parseListQuery } from "@/modules/staff-identity/domain/admin-list-query";
import { canReadRegistrations } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import AdminTable, { type AdminColumn } from "@/modules/staff-identity/ui/AdminTable";
import { isUuid } from "@/shared/ids";
import GlyphButton from "@/shared/ui/GlyphButton";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import QuietHelp from "@/shared/ui/QuietHelp";
import { TAP_TARGET } from "@/shared/ui/tap-target";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

/** Reads the declarations as they stand at every visit. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * «Declarații» in the backoffice's menu (§1154; the owner, 2026-12-28: «vreau pe site ceva sectiune unde sa vad toate declaratiile
 * semnate, in caz ca am ceva control!»): every declaration signed for the club's races and group runs on one list — who, for which run,
 * when, which text — with its PDF one press away, and a run's all in one PDF once the run is chosen. A section of its own since §1157: as
 * a sub-tab of «Documente legale» nobody found it (the owner, 2026-12-29: «am zis ca vreau sa vad declaratile in app»).
 *
 * Until now they stood in as many places as the club has events: a race's on «Ziua cursei» → «Declarații» (§1018) and behind its
 * registrations, a weekly run's in a fold of its own page (§393). Those stay; this is the page to open when somebody asks for all of
 * them. The race-day list keeps the numbers and the states, which this one leaves out.
 *
 * A GET form — the run, a name — works before hydration, on a phone, and the address says what is shown. «Eveniment» lists the runs
 * somebody signed for, the one signed last first, a weekly run once with all its dates (§523), each with how many it holds. The list is
 * the house's (`AdminTable`: sorted and paged through the address, a block a row on a phone).
 *
 * The Organizer, the Administrator and the Superadministrator open it (`canReadRegistrations`, §289); every other role meets a 404 and
 * is drawn no tab (BR-REQ-060-01). **No identity document is on it**: it stays in the PDF, each download on the trail. Nothing here
 * changes anything, and nothing on it is public.
 */
export default async function SignedDeclarationsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const actor = await requireStaff();
  if (!canReadRegistrations(actor.role)) notFound();

  const current = await searchParams;
  const t = await getTranslations("Admin");
  const all = await readSignedDeclarations(getDb(), actor, locale);

  const runs = runsOf(all);
  // An event nobody signed for, or an address typed by hand, is no filter.
  const chosen = typeof current.eventId === "string" && isUuid(current.eventId) ? runsOfEvent(runs, current.eventId) : [];
  const q = typeof current.q === "string" ? current.q.trim() : "";
  const filtered = chosen.length > 0 || q !== "";
  const query = parseListQuery(current, { sortable: SIGNED_DECLARATION_SORT_KEYS, defaultSort: "signedAt", defaultDir: "desc" });
  const found = sortDeclarations(
    (chosen.length > 0 ? chosen.flatMap((run) => run.rows) : all).filter((row) => matchesName(row, q)),
    query.sort as SignedDeclarationSortKey,
    query.dir,
    locale,
  );

  const basePath = getPathname({ locale, href: "/admin/legal/declaratii" });
  const listParams = {
    // The run's newest event, as its option says it: a link kept from another of its dates still marks the option.
    eventId: chosen[0]?.newest.event.id,
    q: q || undefined,
    sort: current.sort,
    dir: current.dir,
    page: current.page,
    perPage: current.perPage,
  };

  const titleOf = (event: DeclarationEvent) => event.title ?? event.seriesTitle ?? event.id;
  const dayOf = (event: DeclarationEvent) =>
    typedStartOrNull(event) ? formatDay(event.startsAt, { locale, timeZone: event.timezone, style: "short" }) : t("editor.dateToBeAnnounced");
  const runLabel = (run: SignedRun) => `${titleOf(run.newest.event)} · ${run.recurring ? t("groupRunDeclarations.series") : dayOf(run.newest.event)} (${run.rows.length})`;
  /** A run's declarations in one PDF: the race's own route (§95) or the group run's; each asserts the reading right and records the download. */
  const bundleHref = (run: SignedRun) => `/api/admin/events/${run.newest.event.id}/${run.source === "registration" ? "declarations" : "group-run-declarations"}?locale=${locale}`;
  const pdfHref = (row: SignedDeclarationRow) =>
    row.source === "registration" ? `/api/admin/registrations/${row.id}/declaration` : `/api/admin/events/${row.event.id}/group-run-declarations/${row.id}`;

  const columns: readonly AdminColumn<SignedDeclarationRow>[] = [
    {
      key: "name",
      label: t("registrations.columnName"),
      sortable: true,
      initialDir: "asc",
      primary: true,
      render: (row) => (
        <Stack spacing={0.25}>
          <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 0.5 }}>
            {/* A race's runner has a page of their own; a group run registers nobody. Never prefetched: a page of rows would each wake one. */}
            {row.source === "registration" ? (
              <Link href={{ pathname: "/admin/registrations/[id]", params: { id: row.id } }} prefetch={false}>
                {row.name}
              </Link>
            ) : (
              <span>{row.name}</span>
            )}
            {/* The declaration stays when the registration is over (§95): said, so it does not read as somebody who runs. */}
            {row.status !== null && isTerminalStatus(row.status) && <RegistrationStatusChip status={row.status} testId="signed-declaration-status" />}
          </Stack>
          {row.guardian !== null && (
            <Typography component="span" variant="body2" color="text.secondary" data-testid="signed-declaration-guardian">
              {t("groupRunDeclarations.minorOf", { parent: row.guardian })}
            </Typography>
          )}
        </Stack>
      ),
    },
    {
      key: "event",
      label: t("registrations.columnEvent"),
      hint: t("signedDeclarations.seriesHint"),
      sortable: true,
      initialDir: "asc",
      render: (row) => (
        <Stack spacing={0.25} sx={{ alignItems: { xs: "flex-end", md: "flex-start" } }}>
          <span>{titleOf(row.event)}</span>
          <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 0.5 }}>
            <Typography component="span" variant="body2" color="text.secondary">
              {dayOf(row.event)}
            </Typography>
            {row.series && <GlyphChip glyph="repeat" variant="outlined" label={t("groupRunDeclarations.series")} testId="signed-declaration-series" />}
          </Stack>
        </Stack>
      ),
    },
    {
      key: "signedAt",
      label: t("signedDeclarations.columnSigned"),
      sortable: true,
      initialDir: "desc",
      render: (row) => formatDay(row.signedAt, { locale, timeZone: row.event.timezone, style: "short", withTime: true }),
    },
    {
      key: "text",
      label: t("signedDeclarations.columnText"),
      render: (row) => {
        const version = t("raceDay.declarations.version", { version: row.version });
        return (
          <Stack spacing={0.25} sx={{ alignItems: { xs: "flex-end", md: "flex-start" } }}>
            {/* The very text they signed, whatever is in force today: a version somebody signed is never deleted (§53, §567). */}
            <Link href={{ pathname: "/admin/legal/[id]", params: { id: row.documentId } }} prefetch={false} aria-label={`${version} — ${t(`legal.keys.${row.documentKey}`)}`}>
              {version}
            </Link>
            {row.paper && (
              <Typography component="span" variant="body2" color="text.secondary" data-testid="signed-declaration-paper">
                {t("registrations.declarationPaper", { who: row.recordedByName ?? t("registrations.auditActorRemoved") })}
              </Typography>
            )}
            {row.textHash !== null && (
              <Typography component="span" variant="body2" color="text.secondary">
                <TextHashTip label={t("declarationHold.textHash")} hash={row.textHash} short={shortTextHash(row.textHash)} />
              </Typography>
            )}
          </Stack>
        );
      },
    },
  ];

  return (
    <Stack spacing={3}>
      <Typography variant="h2" sx={HEADING_SX.title} data-testid="signed-declarations-title">
        {t("signedDeclarations.title")}
      </Typography>

      <Typography variant="body2" color="text.secondary">
        {t("signedDeclarations.intro")}
        <QuietHelp text={t("signedDeclarations.help")} />
      </Typography>

      {all.length > 0 && (
        // Keyed by what it filters: the boxes read their first value once, and «Șterge filtrele» changes only the address.
        <Box component="form" key={buildListHref("", listParams, {})} method="get" action={basePath} data-testid="signed-declarations-filters">
          <input type="hidden" name="sort" value={query.sort} />
          <input type="hidden" name="dir" value={query.dir} />
          <input type="hidden" name="perPage" value={String(query.perPage)} />
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "flex-start" } }}>
            {/* Native, as on the desk: it works before hydration, and the form is a GET anyway. */}
            <TextField
              select
              name="eventId"
              label={t("desk.event")}
              helperText={t("signedDeclarations.eventHelp")}
              defaultValue={chosen[0]?.newest.event.id ?? ""}
              size="small"
              slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
              sx={{ flex: { md: 1 }, minWidth: 0 }}
            >
              <option value="">{t("volunteers.screen.filterAll")}</option>
              {runs.map((run) => (
                <option key={run.key} value={run.newest.event.id}>
                  {runLabel(run)}
                </option>
              ))}
            </TextField>
            <TextField name="q" type="search" label={t("list.searchByName")} defaultValue={q} size="small" autoComplete="off" sx={{ flex: { md: 1 }, minWidth: 0 }} />
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
              <GlyphButton icon="search" type="submit" variant="outlined" sx={TAP_TARGET}>
                {t("list.search")}
              </GlyphButton>
              {filtered && (
                <GlyphButton icon="clearFilter" href={basePath} variant="text" sx={TAP_TARGET}>
                  {t("list.clear")}
                </GlyphButton>
              )}
            </Stack>
          </Stack>
        </Box>
      )}

      {all.length > 0 && (
        <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", columnGap: 2, rowGap: 1 }}>
          <Typography sx={{ fontWeight: 600 }} data-testid="signed-declarations-count">
            {t(`raceDay.declarations.count.${countForm(found.length, locale)}`, { count: found.length })}
          </Typography>
          {chosen.map((run) => (
            <GlyphButton key={run.key} icon="pdf" href={bundleHref(run)} variant="outlined" size="small" sx={TAP_TARGET} data-testid="signed-declarations-bundle">
              {t("signedDeclarations.bundle")}
            </GlyphButton>
          ))}
        </Stack>
      )}

      <AdminTable
        caption={t("signedDeclarations.tableCaption")}
        tableId="signed-declarations"
        columns={columns}
        rows={found.slice(query.offset, query.offset + query.limit)}
        rowKey={(row) => `${row.source}-${row.id}`}
        basePath={basePath}
        currentParams={listParams}
        query={query}
        total={found.length}
        labels={{
          results: t("list.results", { count: found.length }),
          page: t("list.page", { page: query.page, pages: pageCount(found.length, query.perPage) }),
          previous: t("list.previous"),
          next: t("list.next"),
          perPage: t("list.perPage"),
          actions: t("list.actions"),
          sortBy: (column) => t("list.sortBy", { column }),
        }}
        rowActions={(row) => (
          <GlyphButton icon="pdf" href={pdfHref(row)} target="_blank" rel="noopener" variant="outlined" size="small" sx={{ ...TAP_TARGET, whiteSpace: "nowrap" }} data-testid="signed-declaration-pdf">
            {t("raceDay.declarations.pdf")}
          </GlyphButton>
        )}
        empty={<Typography color="text.secondary">{t(all.length === 0 ? "groupRunDeclarations.none" : "desk.nobody")}</Typography>}
      />
    </Stack>
  );
}
