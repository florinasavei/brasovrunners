import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE, formatDay } from "@/i18n/dates";
import { getPathname, Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { listAllSignedDeclarations, type SignedDeclarationLine } from "@/modules/registrations/all-signed-declarations";
import { pageCount, parseListQuery } from "@/modules/staff-identity/domain/admin-list-query";
import { canReadRegistrations } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import AdminTable, { type AdminColumn } from "@/modules/staff-identity/ui/AdminTable";
import GlyphButton from "@/shared/ui/GlyphButton";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import { TAP_TARGET } from "@/shared/ui/tap-target";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * «Declarații semnate» (§NNN; the owner, 2026-12-26: «in backoffice am nevoie sa vad toate declaratiile semnate si cand au fost
 * semnate»): the races' and the group runs' declarations as one read-only list, newest first. For whoever may read the
 * registrations (§289), asserted here and again in the read; the erase and the hold stay on the event's own page.
 */
export default async function SignedDeclarationsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const actor = await requireStaff();
  if (!canReadRegistrations(actor.role)) notFound();

  const search = await searchParams;
  const name = one(search.q)?.trim().slice(0, 100) || undefined;
  const query = parseListQuery({ page: one(search.page), perPage: one(search.perPage) }, { sortable: [], defaultSort: "signedAt", defaultPerPage: 50 });
  const { rows, total } = await listAllSignedDeclarations(getDb(), actor, { locale, name, limit: query.limit, offset: query.offset });
  const t = await getTranslations("Admin");
  const basePath = getPathname({ locale, href: "/admin/registrations/declarations" });

  const columns: readonly AdminColumn<SignedDeclarationLine>[] = [
    {
      key: "name",
      label: t("signedDeclarations.name"),
      primary: true,
      render: (row) => (
        <>
          {row.registrationId ? <Link href={{ pathname: "/admin/registrations/[id]", params: { id: row.registrationId } }}>{row.name}</Link> : row.name}
          {row.parentName && ` (${t("signedDeclarations.parent", { parent: row.parentName })})`}
        </>
      ),
    },
    {
      key: "event",
      label: t("signedDeclarations.event"),
      render: (row) => `${row.eventTitle ?? "—"}${row.series ? ` · ${t("signedDeclarations.series")}` : ""}`,
    },
    {
      key: "signedAt",
      label: t("signedDeclarations.signedAt"),
      essential: true,
      render: (row) =>
        `${formatDay(row.acceptedAt, { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true })}${row.paper ? ` · ${t("signedDeclarations.paper")}` : ""}`,
    },
    { key: "version", label: t("signedDeclarations.version"), render: (row) => `v${row.version}` },
  ];

  return (
    <Stack spacing={2}>
      <Typography variant="body2">
        <Link href="/admin/registrations">{t("registrations.backToList")}</Link>
      </Typography>
      <Typography variant="h2" sx={HEADING_SX.title}>
        {t("signedDeclarations.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t("signedDeclarations.intro")}
      </Typography>
      <Box component="form" key={name ?? ""} method="get" action={basePath}>
        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5, alignItems: "center" }}>
          <TextField name="q" type="search" size="small" label={t("list.searchByName")} defaultValue={name ?? ""} slotProps={{ htmlInput: { maxLength: 100 } }} sx={{ minWidth: 220, flex: "0 1 360px" }} />
          <GlyphButton icon="search" type="submit" variant="outlined" sx={TAP_TARGET}>
            {t("signedDeclarations.search")}
          </GlyphButton>
        </Stack>
      </Box>
      <AdminTable
        caption={t("signedDeclarations.title")}
        tableId="signed-declarations"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        basePath={basePath}
        currentParams={{ q: name, perPage: one(search.perPage) }}
        query={query}
        total={total}
        labels={{
          results: t("list.results", { count: total }),
          page: t("list.page", { page: query.page, pages: pageCount(total, query.perPage) }),
          previous: t("list.previous"),
          next: t("list.next"),
          perPage: t("list.perPage"),
          actions: t("list.actions"),
          sortBy: (column) => t("list.sortBy", { column }),
        }}
        rowActions={(row) => (
          <GlyphButton
            icon="pdf"
            href={row.registrationId ? `/api/admin/registrations/${row.registrationId}/declaration` : `/api/admin/events/${row.eventId}/group-run-declarations/${row.id}`}
            variant="text"
            size="small"
            sx={TAP_TARGET}
          >
            {t("signedDeclarations.pdf")}
          </GlyphButton>
        )}
        empty={<Typography variant="body2">{t(name ? "signedDeclarations.emptySearch" : "signedDeclarations.empty")}</Typography>}
      />
    </Stack>
  );
}
