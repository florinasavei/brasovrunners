import Stack from "@mui/material/Stack";
import { getLocale, getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import type { Locale } from "@/i18n/routing";
import { REQUEST_PATH_HEADER } from "@/modules/resilience/domain/resting-page";
import SeoTabs from "@/modules/seo/ui/SeoTabs";
import { AdminListSkeleton } from "@/modules/staff-identity/ui/AdminSkeleton";

/**
 * What a press on either tab shows until Google or Azure has answered (§1151): the row with the pressed tab already the current one, and
 * the runner under it. One sign for both, so the tab is read from the address asked for. No client JavaScript (§1.5).
 */
export default async function Loading() {
  const [locale, t, asked] = await Promise.all([getLocale(), getTranslations("Admin"), headers()]);
  const [path] = (asked.get(REQUEST_PATH_HEADER) ?? "").split("?");
  return (
    <Stack spacing={3}>
      <SeoTabs locale={locale as Locale} active={path.endsWith("/visits") ? "visits" : "google"} words={(key) => t(`visits.tabs.${key}`)} />
      <AdminListSkeleton label={t("loading")} />
    </Stack>
  );
}
