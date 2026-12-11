import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { routing, type Locale } from "@/i18n/routing";
import { buildSeoCsv, seoCsvFileName } from "@/modules/seo/csv";
import { parseSeoQuery } from "@/modules/seo/query";
import { readSeoView } from "@/modules/seo/search-console";
import { canReadSeo } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { env } from "@/shared/config/env";
import { isDomainError } from "@/shared/errors/domain-error";
import { contentDisposition } from "@/shared/http/content-disposition";

/**
 * «Descarcă CSV» on «SEO»: the question the page's address asks (`query.ts`, the same parameters), in the reader's language
 * (`lang`), every row Google gave for it. The page's gate asserted again (`canReadSeo`, BR-REQ-060-01): every other role gets
 * a 403 whatever the link. Search Console's figures name no person, so nothing is audited; nothing is written.
 */
export async function GET(request: Request): Promise<Response> {
  let actor;
  try {
    actor = await requireStaff();
  } catch (error) {
    if (isDomainError(error)) return NextResponse.json({ error: error.code }, { status: 401 });
    throw error;
  }
  if (!canReadSeo(actor.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const url = new URL(request.url);
  const lang = url.searchParams.get("lang");
  const locale: Locale = (routing.locales as readonly string[]).includes(lang ?? "") ? (lang as Locale) : routing.defaultLocale;
  const query = parseSeoQuery(Object.fromEntries(url.searchParams), new Date());
  const answer = await readSeoView(env, query);
  if (!answer.ok) return NextResponse.json({ error: answer.reason }, { status: 502 });

  const t = await getTranslations({ locale, namespace: "Admin" });
  const csv = buildSeoCsv(
    {
      key: t(`seo.by.${query.by}`),
      clicks: t("seo.columns.clicks"),
      impressions: t("seo.columns.impressions"),
      ctr: t("seo.columns.ctrPercent"),
      position: t("seo.columns.position"),
      previousClicks: t("seo.columns.previousClicks"),
    },
    answer.value.rows,
    query.by !== "date",
  );
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": contentDisposition("attachment", seoCsvFileName(t(`seo.file.${query.by}`), query.from, query.to), "seo"),
      "X-Robots-Tag": "noindex",
      "Cache-Control": "private, no-store",
    },
  });
}
